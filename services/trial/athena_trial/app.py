"""The gateway's routes. `create_app` puts them together from its parts; `from_env` from the cloud's.

A fault of ours is answered as `paused` and logged by its kind and place alone: a traceback's last line can
carry what somebody sent."""

from __future__ import annotations

import logging
import os
import secrets as random
import sys
import time
import traceback
from collections.abc import Sequence
from typing import Any, Literal

import httpx
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route, Router
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from athena_trial import passes, people, plans
from athena_trial.clock import iso
from athena_trial.contract import PASS_FIELD, PATHS, Code, Listed, PlanPage, Standing
from athena_trial.gate import Gate, note, read_body, read_json, tell_owner
from athena_trial.google import GoogleSignIn
from athena_trial.payments import PaymentsDown, StripePayments
from athena_trial.proxy import Messages
from athena_trial.refusal import Refuse, answer
from athena_trial.secret import EnvSecrets, ManagerSecrets, SecretMissing, Secrets
from athena_trial.store import Store, Tx

PRIVATE = {"cache-control": "no-store"}
#: The largest message of the payment service that is read.
MESSAGE_BYTES = 1_000_000
#: A page to pay on is handed out again only while it stays open for so many seconds.
PAGE_LEFT_S = 120
#: One call to Anthropic for each call of a person; the store's threads and Cloud Run's own limit of calls
#: at once stay well below.
CONNECTIONS = httpx.Limits(max_connections=1_000, max_keepalive_connections=50)


class Outermost:
    """Turns whatever is raised into an answer of the gateway's own, and lets no text of a fault out."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def watched(message: Message) -> None:
            nonlocal started
            started = started or message["type"] == "http.response.start"
            await send(message)

        try:
            await self.app(scope, receive, watched)
        except Exception as e:
            refuse = _refusal(e)
            if refuse is None:
                tell_owner("a fault of the gateway", kind=type(e).__name__, at=_place(e))
                refuse = Refuse("paused")
            if not started:
                await answer(refuse)(scope, receive, send)


def _page(url: str, page: Literal["take", "manage"]) -> Response:
    made: PlanPage = {"url": url, "page": page}
    return JSONResponse(made, headers=PRIVATE)


def _refusal(e: BaseException) -> Refuse | None:
    """The refusal itself, also out of the group a task group makes of it."""
    if isinstance(e, Refuse):
        return e
    if isinstance(e, BaseExceptionGroup) and len(e.exceptions) == 1:
        return _refusal(e.exceptions[0])
    return None


def _place(e: BaseException) -> str:
    while isinstance(e, BaseExceptionGroup):
        e = e.exceptions[0]
    frames = traceback.extract_tb(e.__traceback__)
    ours = [f for f in frames if "athena_trial" in f.filename] or frames
    return f"{os.path.basename(ours[-1].filename)}:{ours[-1].lineno}" if ours else ""


class Routes:
    def __init__(self, gate: Gate) -> None:
        self.gate = gate

    async def health(self, _request: Request) -> Response:
        return JSONResponse({"ok": True}, headers=PRIVATE)

    async def missing(self, _request: Request) -> Response:
        raise Refuse("not_found")

    # -- the website, with a Google sign-in -----------------------------------------------------------

    async def where(self, request: Request) -> Response:
        person, _ = await self.gate.google(request)
        listed: Listed = {"state": await self.gate.look(lambda tx: people.where(tx, person))}
        return JSONResponse(listed, headers=PRIVATE)

    async def join(self, request: Request) -> Response:
        person, who = await self.gate.google(request)
        said = (await read_json(request, (), ("note",))).get("note")

        def work(tx: Tx) -> Listed:
            known = self.gate.known(tx)
            return {"state": people.join(tx, known, person, who, said, self.gate.now())}

        return JSONResponse(await self.gate.run(work), headers=PRIVATE)

    async def code(self, request: Request) -> Response:
        person, _ = await self.gate.google(request)
        challenge = (await read_json(request, (), ("challenge",))).get("challenge", "")
        if challenge and not passes.challenge_ok(challenge):
            raise Refuse("not_allowed", "The challenge is not one of S256.")
        code = passes.new_code()
        print_of = (await self.gate.prints()).of("code", passes.plain(code))
        until = await self.gate.run(
            lambda tx: passes.keep_code(tx, self.gate.known(tx), person, print_of, challenge, self.gate.now())
        )
        made: Code = {"code": code, "until": iso(until)}
        return JSONResponse(made, headers=PRIVATE)

    async def erase(self, request: Request) -> Response:
        person, _ = await self.gate.google(request)
        erased = None
        while erased is None:
            going, page = await self.gate.run(lambda tx: plans.leave(tx, person, self.gate.now()))
            if going or page:
                await self._end_payments(person, going, page)
            erased = await self._erase(person, going, page)
        while await self.gate.run(lambda tx: people.forget_calls(tx, person)):
            pass
        for what, facts in erased.notes:
            tell_owner(what, **facts)
        for account, profile in erased.profiles:
            await self._forget_profile(account, profile)
        return Response(status_code=204, headers=PRIVATE)

    async def _erase(self, person: str, going: list[str], page: str) -> people.Erased | None:
        return await self.gate.run(lambda tx: people.erase(tx, person, self.gate.now(), going, page))

    async def _end_payments(self, person: str, going: list[str], page: str) -> None:
        """Ends what could ask somebody for money, before their entry goes. When that cannot be made sure
        nothing is erased: the entry is all that ties a plan to the person who pays for it."""
        try:
            if self.gate.payments is None:
                raise PaymentsDown
            await self.gate.payments.end(going, page)
        except (PaymentsDown, SecretMissing):
            await self.gate.run(lambda tx: plans.stay(tx, person))
            said = (
                "Your monthly plan could not be cancelled just now, so nothing was erased. Please try again."
            )
            raise Refuse("paused", said) from None

    async def _forget_profile(self, account: str, profile: str) -> None:
        """Takes the random number at Anthropic away too. When that fails the owner is told: the entry here
        is gone already, so nobody could try again."""
        gate = self.gate
        try:
            held = await gate.look(lambda tx: tx.get("accounts", account)) or {}
            key = await gate.secrets.get(str(held["secret"]))
            response = await gate.http.delete(
                f"{gate.base_url}/v1/user_profiles/{profile}",
                headers={"x-api-key": key.open(), "anthropic-version": "2026-10-21"},
                timeout=10.0,
            )
            if response.status_code != 404:
                response.raise_for_status()
        except Exception as e:
            tell_owner(
                "an erased person's profile is still at Anthropic",
                account=account,
                profile=profile,
                kind=type(e).__name__,
            )

    # -- the app --------------------------------------------------------------------------------------

    async def redeem(self, request: Request) -> Response:
        said = await read_json(request, ("code", "public_key", "signature"), ("verifier",))
        passes.redeem_signed(said["code"], said["public_key"], said["signature"])
        prints = await self.gate.prints()
        door = prints.door(self.gate.address(request))
        code = prints.of("code", passes.plain(said["code"]))
        given = passes.b64(os.urandom(passes.PASS_BYTES))

        def work(tx: Tx) -> Standing | None:
            return people.redeem(
                tx,
                self.gate.known(tx),
                door,
                code,
                said.get("verifier", ""),
                said["public_key"],
                prints.of("pass", given),
                self.gate.now(),
            )

        standing = await self.gate.run(work)
        if standing is None:
            raise Refuse("code_wrong")
        return JSONResponse({PASS_FIELD: given, **standing}, headers=PRIVATE)

    async def standing(self, request: Request) -> Response:
        call, held, _ = await self.gate.app(request)

        def work(tx: Tx) -> Standing:
            now = self.gate.now()
            person = passes.admit(tx, call, held["public_key"], now)
            return people.standing(tx, self.gate.known(tx), person, now)

        return JSONResponse(await self.gate.run(work), headers=PRIVATE)

    async def give_back(self, request: Request) -> Response:
        call, held, _ = await self.gate.app(request)

        def work(tx: Tx) -> None:
            people.give_back(tx, passes.admit(tx, call, held["public_key"], self.gate.now()))

        await self.gate.run(work)
        return Response(status_code=204, headers=PRIVATE)

    # -- the monthly plan --------------------------------------------------

    async def plan(self, request: Request) -> Response:
        """A page to look after the plan there is, also for somebody who is stopped or while all is paused:
        who pays can always end it. Else a page to take one, the same page again while it is open."""
        gate = self.gate
        call, held, _ = await gate.app(request)
        ref = random.token_hex(16)

        def ask(tx: Tx) -> tuple[str, str, str | None, dict[str, Any], bool]:
            now = gate.now()
            person_id = passes.admit(tx, call, held["public_key"], now)
            person = tx.get("people", person_id)
            if person is None:
                raise Refuse("pass_unknown")
            if runs := plans.running(person, now):
                return person_id, "", str(runs[1]["customer"]), {}, False
            checkout = person.get("checkout", {})
            offered = plans.offered(tx, gate.known(tx), person, now)
            payer = plans.payer(tx, person_id, person, ref) if offered else ""
            return person_id, payer, None, checkout, offered

        person_id, payer, customer, checkout, offered = await gate.run(ask)
        if gate.payments is None:
            raise Refuse("no_plan")
        try:
            if customer is not None:
                if not customer:
                    raise Refuse("plan_exists")
                return _page(await gate.payments.manage(customer), "manage")
            if checkout:
                stands = await gate.payments.look(checkout["key"])
                if stands == "done":  # paid a moment ago, and the message is on its way
                    raise Refuse("plan_exists")
                if stands == "open" and offered and checkout["until"] > gate.now() + PAGE_LEFT_S:
                    return _page(checkout["url"], "take")
            if not offered:
                raise Refuse("no_plan")
            known = await gate.look(gate.known)
            made = await gate.payments.take(payer, known.plan_price, known.checkout_s)
        except (PaymentsDown, SecretMissing) as e:
            tell_owner("the payment service cannot be used", kind=type(e).__name__)
            raise Refuse("busy", "The page for the monthly plan cannot be opened just now.") from None

        def keep(tx: Tx) -> str:
            now = gate.now()
            person = tx.get("people", person_id)
            if (
                person is None
                or plans.running(person, now)
                or not plans.offered(tx, gate.known(tx), person, now)
            ):
                raise Refuse("no_plan")
            other = plans.page(person, now)
            if other and other["key"] != checkout.get("key"):
                return str(other["url"])  # asked twice at once: one page for both, or they could pay twice
            plans.keep_page(tx, person_id, person, made)
            return made.url

        return _page(await gate.run(keep), "take")

    async def paid(self, request: Request) -> Response:
        """A message of the payment service. Whatever goes wrong here answers 500, and it comes again."""
        gate = self.gate
        if gate.payments is None:
            raise Refuse("not_found")
        body = await read_body(request, MESSAGE_BYTES)
        try:
            message = await gate.payments.read(body, request.headers.get("stripe-signature", ""))
            notes = await gate.run(lambda tx: plans.apply(tx, gate.known(tx), message, gate.now()))
        except Exception as e:
            if isinstance(e, Refuse) and e.code == "signature_wrong":
                raise
            tell_owner("a message about a payment was not taken in; it comes again", kind=type(e).__name__)
            return JSONResponse({"ok": False}, 500, PRIVATE)
        note("payment message", kind=message.kind, about=message.about)
        for what, facts in notes:
            tell_owner(what, **facts)
        return JSONResponse({"ok": True}, headers=PRIVATE)


def create_app(gate: Gate, *, site: Sequence[str] = ()) -> ASGIApp:
    """`site`: the addresses of the website, whose pages may call this service from a browser."""
    routes = Routes(gate)
    table: list[tuple[str, Any, str]] = [
        ("health", routes.health, "GET"),
        ("list", routes.where, "GET"),
        ("list", routes.join, "POST"),
        ("codes", routes.code, "POST"),
        ("me", routes.erase, "DELETE"),
        ("passes", routes.redeem, "POST"),
        ("pass", routes.standing, "GET"),
        ("pass", routes.give_back, "DELETE"),
        ("plan", routes.plan, "POST"),
        ("paid", routes.paid, "POST"),
    ]
    # the router alone: Starlette's own outer layer answers a fault itself and hands its text to the server
    app = Router(
        routes=[
            *(Route(PATHS[name], endpoint, methods=[method]) for name, endpoint, method in table),
            Route(PATHS["messages"], Messages(gate)),
            Route("/{rest:path}", routes.missing, methods=["GET", "POST", "PUT", "PATCH", "DELETE"]),
        ],
    )
    inner = Outermost(app)
    if not site:
        return inner
    return CORSMiddleware(
        inner,
        allow_origins=list(site),
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["authorization", "content-type"],
        max_age=600,
    )


def quiet_logs() -> None:
    """Our own lines go out as they are, one JSON object each. The libraries' would name every address."""
    logging.basicConfig(level=logging.WARNING, format="%(message)s", stream=sys.stdout)
    logging.getLogger("athena_trial").setLevel(logging.INFO)
    for name in ("httpx", "httpcore", "uvicorn.access"):
        logging.getLogger(name).setLevel(logging.WARNING)


def from_env() -> ASGIApp:
    """The service in the cloud, by these variables: `TRIAL_PROJECT` (the Google Cloud project, also the one
    of the sign-in), `TRIAL_FINGERPRINT_SECRET` (the name of that secret), `TRIAL_SITE` (the website's
    addresses, with commas), `TRIAL_PROXIES` (1 on Cloud Run). With `TRIAL_SECRETS=env` secrets come from the
    environment. For the monthly plan, all three or none: `TRIAL_STRIPE_KEY_SECRET` and
    `TRIAL_STRIPE_SIGNING_SECRET` (the names of those secrets) and `TRIAL_PLAN_PAGES` (the address under which
    our pages `thanks` and `back` stand)."""
    from athena_trial.firestore import open_store

    quiet_logs()
    project = os.environ["TRIAL_PROJECT"]
    http = httpx.AsyncClient(limits=CONNECTIONS, trust_env=False)
    env = os.environ.get("TRIAL_SECRETS") == "env"
    found: Secrets = EnvSecrets() if env else ManagerSecrets(project, http)
    store: Store = open_store(project)
    names = ("TRIAL_STRIPE_KEY_SECRET", "TRIAL_STRIPE_SIGNING_SECRET", "TRIAL_PLAN_PAGES")
    key, signing, pages = (os.environ.get(name, "") for name in names)
    if len({bool(key), bool(signing), bool(pages)}) > 1:
        raise RuntimeError("the monthly plan needs all three of its variables")
    gate = Gate(
        store=store,
        secrets=found,
        sign_in=GoogleSignIn(project, http),
        http=http,
        fingerprint_secret=os.environ["TRIAL_FINGERPRINT_SECRET"],
        proxies=int(os.environ.get("TRIAL_PROXIES", "1")),
        payments=StripePayments(http, found, key, signing, pages, time.time) if key else None,
    )
    return create_app(
        gate, site=[s.strip() for s in os.environ.get("TRIAL_SITE", "").split(",") if s.strip()]
    )
