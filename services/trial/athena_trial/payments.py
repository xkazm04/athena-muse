"""The payment service, behind a small interface so that another one can take its place: a page to pay on, a
page to look after a plan, what its messages say, and an end to everything one person has there.

`StripePayments` is Stripe with Managed Payments, where Stripe is the seller. It speaks plain HTTPS and
knows few names of Stripe's; which of its pages they were read from stands in services/trial/README.md.

Two things about Stripe's messages shape `read`. They come in any order and more than once, and their times
say nothing about the order. So a message about a subscription only says *that* something changed, and what
holds now is asked for. And a refund or a dispute names a payment and not its invoice, so the invoice is
asked for too. When Stripe cannot be asked the message fails, and Stripe sends it again."""

from __future__ import annotations

import hashlib
import hmac
import json
import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal, Protocol

import httpx

from athena_trial.refusal import Refuse
from athena_trial.secret import Secrets

# -- what a payment service tells, in our own words --------------------------------------------------------


@dataclass(frozen=True)
class Paid:
    """Money came for one month."""

    invoice: str
    subscription: str
    customer: str
    payer: str  # our random reference of a person, "" when the message has none
    start: int  # the month that is paid, as the service says it
    end: int
    amount: int  # in the smallest unit of the currency, tax included
    net: int  # the same without tax
    currency: str


@dataclass(frozen=True)
class PlanNow:
    """How a plan stands at the moment `asked`, by our clock."""

    subscription: str
    customer: str
    payer: str
    status: Literal["runs", "late", "over"]
    ending: bool  # cancelled, and running to the end of what is paid
    asked: float


@dataclass(frozen=True)
class Returned:
    """Money went back, for these invoices."""

    invoices: tuple[str, ...]
    full: bool
    why: Literal["refund", "dispute"]


@dataclass(frozen=True)
class Noted:
    """Something the owner should know and nothing here has to do."""

    what: str


@dataclass(frozen=True)
class Unclear:
    """A message that cannot be used; it is kept for the owner."""

    why: str


@dataclass(frozen=True)
class Message:
    id: str
    kind: str  # the service's own name for it
    about: str  # the id of the thing it is about
    said: Paid | PlanNow | Returned | Noted | Unclear | None  # None: nothing of ours


@dataclass(frozen=True)
class Page:
    """A page to pay on, for one person and a short while."""

    key: str
    url: str
    until: int


class PaymentsDown(Exception):
    """The payment service cannot be reached or did not do what was asked. Never carries what it said."""


class Payments(Protocol):
    async def take(self, payer: str, price: str, open_s: int) -> Page:
        """A new page to take the monthly plan on."""

    async def look(self, page: str) -> Literal["open", "done", "gone"]:
        """Whether somebody can still pay on this page, or has."""

    async def manage(self, customer: str) -> str:
        """A page to look after a plan, also to cancel it."""

    async def read(self, body: bytes, signature: str) -> Message:
        """What a message says, once its signature holds. `Refuse("signature_wrong")` when it does not."""

    async def end(self, subscriptions: Sequence[str], page: str) -> None:
        """Ends these plans at once, closes the page, and ends also what was just taken on it. Returns only
        when nothing of it can ask for money again."""


# -- Stripe ------------------------------------------------------------------------------------------------

API = "https://api.stripe.com"
#: The version our requests ask for, and the oldest whose messages have the shape read here.
API_VERSION = "2026-12-16.endive"
#: How far a message's time may be off, as in Stripe's own libraries.
TOLERANCE_S = 300
#: Seconds to wait for an answer of Stripe's.
WAIT_S = 15.0
#: The name our reference of a person has in a subscription's metadata.
PAYER = "athena_payer"
#: The messages the owner subscribes the service to (README).
KINDS = (
    "invoice.paid",
    "invoice.payment_failed",
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "charge.refunded",
    "refund.failed",
    "charge.dispute.created",
    "charge.dispute.closed",
)
_ID = re.compile(r"[A-Za-z0-9_]{1,200}")
#: A subscription's own status in our words. Any other, also one that is new, counts as late: nothing is
#: granted for a status anyway, only for a payment.
_STATUS: Mapping[str, Literal["runs", "late", "over"]] = {
    "active": "runs",
    "trialing": "runs",
    "canceled": "over",
    "incomplete_expired": "over",
}


def _id(value: Any) -> str:
    """An id, also out of an object that was sent whole; "" when there is none."""
    if isinstance(value, dict):
        value = value.get("id")
    return value if isinstance(value, str) and _ID.fullmatch(value) else ""


def _whole(value: Any) -> int:
    if type(value) is not int:
        raise ValueError
    return value


def _address(url: Any) -> bool:
    """A page a browser can be sent to: over HTTPS, or the stand-in's on this computer."""
    return isinstance(url, str) and url.startswith(("https://", "http://127.0.0.1:"))


def _payer(metadata: Any) -> str:
    return _id(metadata.get(PAYER)) if isinstance(metadata, dict) else ""


class StripePayments:
    """`key` and `signing` are the NAMES of the two secrets; `pages` is where our own pages stand to which
    Stripe sends a person back. Nothing here believes that return: only a signed message counts."""

    def __init__(
        self,
        http: httpx.AsyncClient,
        secrets: Secrets,
        key: str,
        signing: str,
        pages: str,
        now: Callable[[], float],
    ) -> None:
        self._http = http
        self._secrets = secrets
        self._key = key
        self._signing = signing
        self._pages = pages.rstrip("/")
        self._now = now

    async def _ask(
        self, method: str, path: str, data: Mapping[str, str] | None = None
    ) -> dict[str, Any] | None:
        """One request; None when Stripe does not know the thing, or not in this state."""
        key = await self._secrets.get(self._key)
        headers = {"authorization": f"Bearer {key.open()}", "stripe-version": API_VERSION}
        try:
            response = await self._http.request(
                method,
                f"{API}{path}",
                params=data if method == "GET" else None,
                data=data if method == "POST" else None,
                headers=headers,
                timeout=WAIT_S,
            )
            if response.status_code in (400, 404):
                return None
            response.raise_for_status()
            found = response.json()
        except (httpx.HTTPError, ValueError) as e:
            raise PaymentsDown(type(e).__name__) from None
        if not isinstance(found, dict):
            raise PaymentsDown("not an object")
        return found

    # -- pages -----------------------------------------------------------------------------------------

    async def take(self, payer: str, price: str, open_s: int) -> Page:
        until = int(self._now()) + open_s
        made = await self._ask(
            "POST",
            "/v1/checkout/sessions",
            {
                "mode": "subscription",
                "managed_payments[enabled]": "true",
                "line_items[0][price]": price,
                "line_items[0][quantity]": "1",
                "client_reference_id": payer,
                f"metadata[{PAYER}]": payer,
                f"subscription_data[metadata][{PAYER}]": payer,
                "success_url": f"{self._pages}/thanks",
                "cancel_url": f"{self._pages}/back",
                "expires_at": str(until),
            },
        )
        url = (made or {}).get("url")
        if not made or not _id(made.get("id")) or not _address(url):
            raise PaymentsDown("no page")
        return Page(_id(made["id"]), str(url), until)

    async def look(self, page: str) -> Literal["open", "done", "gone"]:
        status = (await self._ask("GET", f"/v1/checkout/sessions/{page}") or {}).get("status")
        return "open" if status == "open" else "done" if status == "complete" else "gone"

    async def manage(self, customer: str) -> str:
        asked = {"customer": customer, "return_url": f"{self._pages}/back"}
        url = (await self._ask("POST", "/v1/billing_portal/sessions", asked) or {}).get("url")
        if not _address(url):
            raise PaymentsDown("no page")
        return str(url)

    async def end(self, subscriptions: Sequence[str], page: str) -> None:
        ending = list(subscriptions)
        if page:
            closed = await self._ask("POST", f"/v1/checkout/sessions/{page}/expire", {})
            if closed is None:  # it is not open any more: somebody may have paid on it a moment ago
                session = await self._ask("GET", f"/v1/checkout/sessions/{page}") or {}
                if session.get("status") == "open":
                    raise PaymentsDown("a page stays open")
                if taken := _id(session.get("subscription")):
                    ending.append(taken)
        for subscription in ending:
            ended = await self._ask("DELETE", f"/v1/subscriptions/{subscription}")
            if ended is None:  # not there, or ended before
                ended = await self._ask("GET", f"/v1/subscriptions/{subscription}")
            if ended is not None and _STATUS.get(str(ended.get("status"))) != "over":
                raise PaymentsDown("a plan does not end")

    # -- messages --------------------------------------------------------------------------------------

    async def read(self, body: bytes, signature: str) -> Message:
        secret = await self._secrets.get(self._signing)
        if not signed(body, signature, secret.open(), self._now()):
            raise Refuse("signature_wrong")
        try:
            event = json.loads(body)
            kind, about = event["type"], event["data"]["object"]
            found = Message(_id(event["id"]), str(kind)[:100], _id(about), None)
            if not found.id or not isinstance(about, dict):
                raise ValueError
        except (ValueError, KeyError, TypeError, RecursionError):
            # signed by Stripe and not understood: told by its digest, so that it is one message each time
            name = f"unread_{hashlib.sha256(body).hexdigest()[:32]}"
            return Message(name, "", "", Unclear("it is not a message this service knows"))
        try:
            said = await self._said(found.kind, about)
        except (ValueError, KeyError, TypeError, AttributeError):
            said = Unclear("it has not the shape this service was written for; look at its API version")
        return Message(found.id, found.kind, found.about, said)

    async def _said(self, kind: str, about: dict[str, Any]) -> Any:
        if kind == "invoice.paid":
            return self._paid(about)
        if kind == "invoice.payment_failed":
            return await self._plan(_subscription(about))
        if kind.startswith("customer.subscription."):
            return await self._plan(_id(about))
        if kind == "charge.refunded":
            invoices = await self._invoices(_id(about.get("payment_intent")))
            return Returned(invoices, about["refunded"] is True, "refund")
        if kind.startswith("charge.dispute."):
            if about["status"] != "lost":
                return Noted(f"a payment is disputed: {about['status']}"[:80])
            payment = _id(about.get("payment_intent"))
            if not payment:
                charge = await self._ask("GET", f"/v1/charges/{_id(about['charge'])}") or {}
                payment = _id(charge.get("payment_intent"))
            return Returned(await self._invoices(payment), True, "dispute")
        if kind == "refund.failed":
            return Noted("a refund failed; its month stays ended")
        return None

    def _paid(self, invoice: dict[str, Any]) -> Paid | Unclear:
        subscription = _subscription(invoice)
        # the invoice's own period is when its items were gathered; the month that is paid stands in the line
        periods = [
            line["period"]
            for line in invoice["lines"]["data"]
            if (line.get("parent") or {}).get("type") == "subscription_item_details"
            and not line["parent"]["subscription_item_details"].get("proration")
        ]
        if not subscription or not periods:
            return Unclear("an invoice that is not one of a plan")
        month = max(periods, key=lambda p: _whole(p["end"]))
        start, end = _whole(month["start"]), _whole(month["end"])
        amount = _whole(invoice["amount_paid"])
        net = invoice.get("total_excluding_tax")
        if not start < end:
            raise ValueError
        return Paid(
            invoice=_id(invoice),
            subscription=subscription,
            customer=_id(invoice.get("customer")),
            payer=_payer(invoice["parent"]["subscription_details"].get("metadata")),
            start=start,
            end=end,
            amount=amount,
            net=amount if net is None else _whole(net),
            currency=str(invoice["currency"])[:3],
        )

    async def _plan(self, subscription: str) -> PlanNow | Unclear:
        if not subscription:
            return Unclear("a subscription without an id")
        asked = self._now()
        now = await self._ask("GET", f"/v1/subscriptions/{subscription}")
        if now is None:  # deleted with all of the person's data at Stripe
            return PlanNow(subscription, "", "", "over", True, asked)
        ending = now.get("cancel_at_period_end") is True or now.get("cancel_at") is not None
        status = _STATUS.get(str(now["status"]), "late")
        return PlanNow(
            subscription, _id(now.get("customer")), _payer(now.get("metadata")), status, ending, asked
        )

    async def _invoices(self, payment: str) -> tuple[str, ...]:
        """The invoices one payment paid; since 2025-03-31.basil a charge does not name them."""
        if not payment:
            return ()
        asked = {
            "payment[type]": "payment_intent",
            "payment[payment_intent]": payment,
            "status": "paid",
            "limit": "100",
        }
        found = await self._ask("GET", "/v1/invoice_payments", asked) or {}
        return tuple(i for p in found.get("data") or [] if (i := _id(p.get("invoice"))))


def _subscription(invoice: dict[str, Any]) -> str:
    parent = invoice.get("parent") or {}
    if parent.get("type") != "subscription_details":
        return ""
    return _id(parent["subscription_details"]["subscription"])


def signed(body: bytes, header: str, secret: str, now: float) -> bool:
    """Whether one `v1` signature of the header is ours over the time and the raw body, and the time is not
    too far off. Every other entry of the header is left aside."""
    entries = [part.partition("=") for part in header.split(",")]
    times = [value for name, _, value in entries if name.strip() == "t"]
    if len(times) != 1 or not re.fullmatch(r"[0-9]{1,12}", times[0]):
        return False
    ours = hmac.new(secret.encode(), times[0].encode() + b"." + body, hashlib.sha256).hexdigest().encode()
    given = [value.strip().encode("utf-8", "replace") for name, _, value in entries if name.strip() == "v1"]
    matches = [hmac.compare_digest(ours, one) for one in given]
    return any(matches) and abs(now - int(times[0])) <= TOLERANCE_S
