"""The whole gateway on one computer, to try the app against: nothing of it leaves the computer, nobody is
asked and nothing is paid. Everything is forgotten when it ends.

    cd services/trial
    uv run python -m athena_trial.local --port 8900

It prints a code to redeem, for one invited person. While it runs it takes the owner's commands on its
input (`pause`, `stop-account trial`, `spend`, everything `athena_trial.admin` knows) and `code` for a new
code. The page our website will have, where a person signs in, is played too. `--gift 0.05` gives a package
that is soon used up. A monthly plan can be taken: its page has two buttons, "pay" and "cancel", and the
page to look after a plan can end it, renew it or give its money back."""

from __future__ import annotations

import argparse
import html
import secrets
import shlex
import sys
import threading
import time
from collections.abc import Callable
from urllib.parse import urlencode

import httpx
import uvicorn
from starlette.requests import Request
from starlette.responses import HTMLResponse, RedirectResponse, Response
from starlette.routing import Mount, Route, Router
from starlette.types import ASGIApp

from athena_trial import admin, passes, people, settings
from athena_trial.app import create_app, quiet_logs
from athena_trial.contract import back
from athena_trial.gate import Gate
from athena_trial.google import FakeSignIn, Person
from athena_trial.payments import StripePayments
from athena_trial.secret import EnvSecrets, Secret
from athena_trial.standin import StandIn
from athena_trial.store import MemoryStore, Tx
from athena_trial.stripe_standin import StripeStandIn

EMAIL = "you@example.com"


PAGE = """<!doctype html><meta charset="utf-8"><title>Simulated payment</title>
<style>body{{font:18px system-ui;max-width:32rem;margin:15vh auto;padding:0 1rem}}
button{{font:inherit;margin:.3rem}}</style>
<h1>{title}</h1><p>{words}</p><p>This page is simulated. Nothing is paid and nobody is asked.</p>{buttons}"""


def _page(title: str, words: str, *buttons: tuple[str, str]) -> Response:
    """Each button sends an empty form to its address."""
    forms = "".join(
        f'<form method="post" action="{html.escape(to)}"><button>{name}</button></form>'
        for name, to in buttons
    )
    return HTMLResponse(PAGE.format(title=title, words=words, buttons=forms))


class Pages:
    """The pages of the stand-in for Stripe, the two of our website it sends a person back to, and the one
    where a person signs in: `new_code` makes a code for the challenge the app asked with."""

    def __init__(self, stripe: StripeStandIn, new_code: Callable[[str], str]) -> None:
        self.stripe, self.new_code = stripe, new_code
        self.app = Router(
            routes=[
                Route("/try", self.sign_in),
                Route("/try/{what}", self.signed_in, methods=["POST"]),
                Route("/pay/{name}", self.pay),
                Route("/pay/{name}/{what}", self.paid, methods=["POST"]),
                Route("/manage/{customer}", self.manage),
                Route("/manage/{customer}/{what}", self.managed, methods=["POST"]),
                Route("/plan/thanks", self.thanks),
                Route("/plan/back", self.back),
            ]
        )

    async def sign_in(self, request: Request) -> Response:
        at, asked = request.url.path, urlencode(dict(request.query_params))
        return _page(
            "Try Athena",
            "In place of the sign-in with Google.",
            (f"come in as {EMAIL}", f"{at}/yes?{asked}"),
            ("no, thank you", f"{at}/no?{asked}"),
        )

    async def signed_in(self, request: Request) -> Response:
        asked = request.query_params
        to, state = asked.get("redirect_uri", ""), asked.get("state", "")
        if request.path_params["what"] != "yes":
            there = back(to, state, error="access_denied")
            return RedirectResponse(there, 303) if there else _page("Nothing was made", "")
        if not to:
            return _page("Your code", f"{self.new_code('')} works once, for ten minutes. Type it in Athena.")
        if back(to, state) is None:
            return _page("This is not Athena", "A code goes to Athena on this computer only.")
        code = self.new_code(asked.get("code_challenge", ""))
        return RedirectResponse(back(to, state, code=code) or "", 303)

    async def pay(self, request: Request) -> Response:
        at = request.url.path
        return _page(
            "A month of Athena, $15", "The tax is in it.", ("pay", f"{at}/pay"), ("cancel", f"{at}/cancel")
        )

    async def paid(self, request: Request) -> Response:
        session = self.stripe.sessions.get(request.path_params["name"])
        if session is None:
            return _page("There is no such page", "Please ask for a new one.")
        if request.path_params["what"] != "pay":
            return RedirectResponse(session["cancel_url"], 303)
        try:
            self.stripe.pay(session["id"])
        except LookupError:
            return _page("This page is over", "It was paid already, or it was open too long.")
        await self.stripe.post()
        return RedirectResponse(session["success_url"], 303)

    def _plan(self, request: Request) -> str:
        mine = [
            n
            for n, s in self.stripe.subscriptions.items()
            if s["customer"] == request.path_params["customer"]
        ]
        return mine[-1] if mine else ""

    async def manage(self, request: Request) -> Response:
        plan = self.stripe.subscriptions.get(self._plan(request))
        if plan is None:
            return _page("There is no such plan", "")
        words = f"It is {plan['status']}" + (
            ", and ends with its month" if plan["cancel_at_period_end"] else ""
        )
        buttons = {
            "end it with its month": "end",
            "end it now": "over",
            "next month, paid": "paid",
            "next month, payment fails": "fails",
            "give the money back": "refund",
        }
        return _page(
            "Your monthly plan", f"{words}.", *((n, f"{request.url.path}/{to}") for n, to in buttons.items())
        )

    async def managed(self, request: Request) -> Response:
        plan, what = self._plan(request), request.path_params["what"]
        if plan:
            if what == "end":
                self.stripe.cancel(plan)
            elif what == "over":
                self.stripe.over(plan)
            elif what in ("paid", "fails"):
                self.stripe.renew(plan, paid=what == "paid")
            elif what == "refund":
                self.stripe.refund(self.stripe.last(plan))
            await self.stripe.post()
        return RedirectResponse(request.url.path.rpartition("/")[0], 303)

    async def thanks(self, _request: Request) -> Response:
        return _page("Thank you", "You can go back to Athena.")

    async def back(self, _request: Request) -> Response:
        return _page("Nothing was paid", "You can go back to Athena.")


class Local:
    def __init__(self, gift: str = "5", pause_s: float = 0.05, port: int = 8900) -> None:
        self.store = MemoryStore()
        key, signing = secrets.token_hex(16), secrets.token_hex(16)
        self.prints = passes.Fingerprints(Secret(key))
        found = EnvSecrets(
            {"stand-in": "no-real-key", "fingerprints": key, "stripe": "no-real-key", "signing": signing}
        )
        pages = f"http://127.0.0.1:{port}/stand-in"
        self.stripe = StripeStandIn(pages, signing, time.time)
        paying = httpx.AsyncClient(transport=self.stripe)
        gateway = create_app(
            Gate(
                store=self.store,
                secrets=found,
                sign_in=FakeSignIn(),
                http=httpx.AsyncClient(transport=StandIn(pause_s)),
                fingerprint_secret="fingerprints",
                base_url="http://stand-in.localhost",
                payments=StripePayments(paying, found, "stripe", "signing", f"{pages}/plan", time.time),
            ),
            site=("http://localhost:5173", "http://127.0.0.1:5173"),
        )
        self.app: ASGIApp = Router(
            routes=[Mount("/stand-in", Pages(self.stripe, self.new_code).app), Mount("/", gateway)]
        )

        async def deliver(body: bytes, signature: str) -> None:
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(gateway), base_url="http://gateway"
            ) as http:
                await http.post("/v1/paid", content=body, headers={"stripe-signature": signature})

        self.stripe.deliver = deliver
        self.person = self.prints.person(f"number of {EMAIL}")  # as `FakeSignIn` numbers them
        for words in (
            f"settings gift_micro=${gift} plan_price=price_simulated",
            "add trial --secret stand-in --credit 100",
            "add bought --secret stand-in --credit 100 --kind paid",
            "open-plan",
        ):
            self.command(words)
        who = Person(f"number of {EMAIL}", EMAIL)
        self.store.run(lambda tx: people.join(tx, settings.read(tx), self.person, who, None, time.time()))
        self.command(f"invite {EMAIL}")

    def command(self, words: str) -> list[str]:
        if words.strip() == "code":
            return [f"code: {self.new_code('')}  (works once, for ten minutes)"]
        return admin.command(self.store, shlex.split(words), time.time())

    def new_code(self, challenge: str) -> str:
        code = passes.new_code()
        fingerprint = self.prints.of("code", passes.plain(code))

        def work(tx: Tx) -> int:
            return passes.keep_code(tx, settings.read(tx), self.person, fingerprint, challenge, time.time())

        self.store.run(work)
        return code


def _listen(local: Local) -> None:
    for line in sys.stdin:
        if line.strip():
            try:
                print("\n".join(local.command(line)), flush=True)
            except (admin.Wrong, ValueError) as e:
                print(e, flush=True)
            except SystemExit:  # `--help` has said what there is
                pass


def main() -> None:
    parser = argparse.ArgumentParser(prog="athena_trial.local", description=__doc__.split("\n")[0])
    parser.add_argument("--port", type=int, default=8900)
    parser.add_argument("--gift", default="5", help="the package of a person, in dollars")
    asked = parser.parse_args()
    quiet_logs()
    local = Local(asked.gift, port=asked.port)
    print(f"Athena's trial, simulated, on http://127.0.0.1:{asked.port}")
    print(f"signed in as {EMAIL}: authorization: Bearer fake:{EMAIL}")
    print(*local.command("code"))
    print(f"start Athena with ATHENA_TRIAL_URL=http://127.0.0.1:{asked.port}")
    print(f"and with ATHENA_TRIAL_PAGE=http://127.0.0.1:{asked.port}/stand-in/try", flush=True)
    threading.Thread(target=_listen, args=(local,), daemon=True).start()
    uvicorn.run(local.app, host="127.0.0.1", port=asked.port, log_level="warning", access_log=False)


if __name__ == "__main__":
    main()
