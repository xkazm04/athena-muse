"""A stand-in for Stripe, for tests and for a try on one computer: the few addresses `payments.py` asks, and
what can happen to a plan, told in signed messages. Nothing is paid.

Its objects have only fields that Stripe's own have, with the same kinds of values; a test holds them against
the fixtures Stripe publishes (tests/stripe_fixtures.json). It is an httpx transport."""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
from collections.abc import Awaitable, Callable
from typing import Any
from urllib.parse import parse_qs

import httpx

from athena_trial.payments import PAYER

Json = dict[str, Any]
MONTH_S = 30 * 86_400
#: What a month costs here: $15 with 21% tax in it.
AMOUNT, NET = 1_500, 1_240


def signature(body: bytes, secret: str, at: float) -> str:
    """The `Stripe-Signature` of a message."""
    said = hmac.new(secret.encode(), f"{int(at)}.".encode() + body, hashlib.sha256).hexdigest()
    return f"t={int(at)},v1={said}"


class StripeStandIn(httpx.AsyncBaseTransport):
    """`pages` is where its own pages stand. `deliver` takes a message with its signature; without one they
    wait in `messages`, for whoever wants them late, twice or in another order."""

    def __init__(self, pages: str, secret: str, now: Callable[[], float]) -> None:
        self.pages = pages
        self.secret = secret
        self.now = now
        self.sessions: dict[str, Json] = {}
        self.subscriptions: dict[str, Json] = {}
        self.invoices: dict[str, Json] = {}
        self.payments: dict[str, str] = {}  # an invoice, by its payment
        self.messages: list[bytes] = []
        self.asked: list[tuple[str, str, Json]] = []
        self.down = False
        self.deliver: Callable[[bytes, str], Awaitable[None]] | None = None

    # -- what the gateway asks -------------------------------------------------------------------------

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        sent = (await request.aread()).decode() if request.method == "POST" else request.url.query.decode()
        data = {k: v[0] for k, v in parse_qs(sent).items()}
        path = request.url.path.removeprefix("/v1/")
        self.asked.append((request.method, path, data))
        if self.down:
            return httpx.Response(500, json={"error": {"type": "api_error"}})
        found = self._answer(request.method, path.split("/"), data)
        missing = {"error": {"type": "invalid_request_error", "code": "resource_missing"}}
        return httpx.Response(200, json=found) if found is not None else httpx.Response(404, json=missing)

    def _answer(self, method: str, path: list[str], data: Json) -> Json | None:
        match method, path:
            case "POST", ["checkout", "sessions"]:
                return self._session(data)
            case "GET", ["checkout", "sessions", name]:
                return self._opened(name)
            case "POST", ["checkout", "sessions", name, "expire"]:
                session = self._opened(name)
                if session is None or session["status"] != "open":
                    return None
                session["status"] = "expired"
                return session
            case "POST", ["billing_portal", "sessions"]:
                url = f"{self.pages}/manage/{data['customer']}"
                name = f"bps_{secrets.token_hex(8)}"
                return {
                    "id": name,
                    "object": "billing_portal.session",
                    "url": url,
                    "customer": data["customer"],
                }
            case "GET", ["subscriptions", name]:
                return self.subscriptions.get(name)
            case "DELETE", ["subscriptions", name]:
                plan = self.subscriptions.get(name)
                if plan is None or plan["status"] == "canceled":
                    return None
                plan["status"] = "canceled"
                self._tell("customer.subscription.deleted", plan)
                return plan
            case "GET", ["invoice_payments"]:
                invoice = self.payments.get(data["payment[payment_intent]"])
                paid = [{"id": "inpay_1", "object": "invoice_payment", "invoice": invoice, "status": "paid"}]
                return {"object": "list", "data": paid if invoice else [], "has_more": False}
        return None

    def _session(self, data: Json) -> Json:
        name = f"cs_test_{secrets.token_hex(12)}"
        self.sessions[name] = {
            "id": name,
            "object": "checkout.session",
            "mode": data["mode"],
            "status": "open",
            "url": f"{self.pages}/pay/{name}",
            "client_reference_id": data["client_reference_id"],
            "metadata": {PAYER: data[f"subscription_data[metadata][{PAYER}]"]},
            "success_url": data["success_url"],
            "cancel_url": data["cancel_url"],
            "expires_at": int(data["expires_at"]),
            "subscription": None,
        }
        return self.sessions[name]

    def _opened(self, name: str) -> Json | None:
        session = self.sessions.get(name)
        if session and session["status"] == "open" and session["expires_at"] <= self.now():
            session["status"] = "expired"
        return session

    # -- what can happen -------------------------------------------------------------------------------

    def _tell(self, kind: str, about: Json) -> None:
        event = {
            "id": f"evt_{secrets.token_hex(12)}",
            "object": "event",
            "api_version": "2026-12-16.endive",
            "created": int(self.now()),
            "type": kind,
            "data": {"object": about},
            "livemode": False,
        }
        self.messages.append(json.dumps(event).encode())

    async def post(self) -> None:
        """Sends what waits, in the order it happened."""
        while self.deliver and self.messages:
            body = self.messages.pop(0)
            await self.deliver(body, signature(body, self.secret, self.now()))

    def pay(self, session: str) -> str:
        """Somebody pays on a page. Answers the subscription."""
        opened = self._opened(session)
        if opened is None or opened["status"] != "open":
            raise LookupError("this page is not open")
        name = f"sub_{secrets.token_hex(8)}"
        opened |= {"status": "complete", "subscription": name}
        self.subscriptions[name] = {
            "id": name,
            "object": "subscription",
            "status": "active",
            "customer": f"cus_{secrets.token_hex(8)}",
            "metadata": opened["metadata"],
            "cancel_at_period_end": False,
            "cancel_at": None,
        }
        self._tell("customer.subscription.created", self.subscriptions[name])
        self._bill(name, int(self.now()))
        return name

    def _bill(self, subscription: str, start: int, *, paid: bool = True) -> str:
        plan = self.subscriptions[subscription]
        name, line = f"in_{secrets.token_hex(8)}", f"si_{secrets.token_hex(8)}"
        period = {"start": start, "end": start + MONTH_S}
        item = {"subscription": subscription, "subscription_item": line, "proration": False}
        self.invoices[name] = {
            "id": name,
            "object": "invoice",
            "status": "paid" if paid else "open",
            "customer": plan["customer"],
            "currency": "usd",
            "amount_paid": AMOUNT if paid else 0,
            "total_excluding_tax": NET,
            # not the month that is paid: when the items of the invoice were gathered
            "period_start": start - MONTH_S,
            "period_end": start,
            "parent": {
                "type": "subscription_details",
                "subscription_details": {"subscription": subscription, "metadata": plan["metadata"]},
            },
            "lines": {
                "object": "list",
                "data": [
                    {
                        "id": f"il_{secrets.token_hex(8)}",
                        "object": "line_item",
                        "period": period,
                        "parent": {"type": "subscription_item_details", "subscription_item_details": item},
                    }
                ],
                "has_more": False,
            },
        }
        if paid:
            self.payments[f"pi_{name}"] = name
        self._tell("invoice.paid" if paid else "invoice.payment_failed", self.invoices[name])
        return name

    def last(self, subscription: str) -> str:
        """The last invoice that was paid for a plan."""
        return [n for n, i in self.invoices.items() if _of(i) == subscription and i["status"] == "paid"][-1]

    def renew(self, subscription: str, *, paid: bool = True) -> str:
        """The next month begins where the last one ended; or its payment fails."""
        plan = self.subscriptions[subscription]
        plan["status"] = "active" if paid else "past_due"
        before = self.invoices[self.last(subscription)]["lines"]["data"][0]["period"]
        return self._bill(subscription, before["end"], paid=paid)

    def cancel(self, subscription: str) -> None:
        """At the end of what is paid, as a person does on the page to look after it."""
        self.subscriptions[subscription]["cancel_at_period_end"] = True
        self._tell("customer.subscription.updated", self.subscriptions[subscription])

    def over(self, subscription: str) -> None:
        self.subscriptions[subscription]["status"] = "canceled"
        self._tell("customer.subscription.deleted", self.subscriptions[subscription])

    def refund(self, invoice: str, amount: int | None = None) -> None:
        paid = self.invoices[invoice]["amount_paid"]
        back = paid if amount is None else amount
        charge = {"id": f"ch_{invoice}", "object": "charge", "amount": paid, "amount_refunded": back}
        self._tell("charge.refunded", {**charge, "refunded": back == paid, "payment_intent": f"pi_{invoice}"})

    def dispute(self, invoice: str, status: str) -> None:
        kind = "created" if status == "needs_response" else "closed"
        payment = {"charge": f"ch_{invoice}", "payment_intent": f"pi_{invoice}"}
        self._tell(
            f"charge.dispute.{kind}",
            {"id": f"dp_{invoice}", "object": "dispute", "status": status, **payment},
        )


def _of(invoice: Json) -> str:
    return str(invoice["parent"]["subscription_details"]["subscription"])
