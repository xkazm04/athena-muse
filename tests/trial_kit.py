"""The trial's gateway in a test: a store in memory, a clock of its own, people with their computers, and a
stand-in for Anthropic that answers as it is told and remembers what it was asked."""

from __future__ import annotations

import hashlib
import json
import logging
import os
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from dataclasses import dataclass, field
from typing import Any

import anyio
import httpx
from nacl import signing
from starlette.types import ASGIApp

from athena_trial import accounts, admin, clock, passes, settings
from athena_trial.app import create_app
from athena_trial.contract import redeem_text, signed_text
from athena_trial.gate import Gate
from athena_trial.google import FakeSignIn
from athena_trial.money import Used
from athena_trial.payments import StripePayments
from athena_trial.secret import EnvSecrets, Secret
from athena_trial.standin import Pieces, end, sse, start, text
from athena_trial.store import MemoryStore
from athena_trial.stripe_standin import StripeStandIn, signature

#: 30 December 2026, noon.
NOON = 1_798_632_000.0
SONNET, OPUS, HAIKU = "claude-sonnet-5-6", "claude-opus-5-6", "claude-haiku-5-5"
SITE = "https://site.example"
SIGNING = "whsec_test_secret"
KEYS = {"key-a": "sk-ant-aaa-0123", "key-b": "sk-ant-bbb-0123", "key-c": "sk-ant-ccc-0123"}

Answer = Callable[[httpx.Request], Awaitable[httpx.Response]]


# -- Anthropic -----------------------------------------------------------------------------------------


def said(
    words: str = "Hello", *, model: str = SONNET, input_tokens: int = 10, output_tokens: int = 7
) -> bytes:
    """A whole streamed answer."""
    events = [
        start(model, input_tokens),
        {"type": "ping"},
        *text(0, [words]),
        *end(output_tokens=output_tokens),
    ]
    return b"".join(map(sse, events))


def streamed(*pieces: bytes | Exception | Callable[[], Awaitable[None]]) -> Answer:
    """An answer that sends these pieces; a function among them is waited for, an exception breaks it."""

    async def answer(_request: httpx.Request) -> httpx.Response:
        async def body() -> AsyncIterator[bytes]:
            for piece in pieces:
                if isinstance(piece, Exception):
                    raise piece
                if isinstance(piece, bytes):
                    yield piece
                else:
                    await piece()

        head = {
            "content-type": "text/event-stream",
            "request-id": "req_1",
            "anthropic-organization-id": "org_1",
        }
        return httpx.Response(200, headers=head, stream=Pieces(body()))

    return answer


def error(status: int, kind: str = "api_error", message: str = "no", **more: Any) -> Answer:
    async def answer(_request: httpx.Request) -> httpx.Response:
        body = {"type": "error", "error": {"type": kind, "message": message, **more}}
        return httpx.Response(status, json=body)

    return answer


def raises(exception: Exception) -> Answer:
    async def answer(_request: httpx.Request) -> httpx.Response:
        raise exception

    return answer


async def forever() -> None:
    await anyio.sleep_forever()


class Anthropic(httpx.AsyncBaseTransport):
    def __init__(self) -> None:
        self.asked: list[httpx.Request] = []  # calls of the model
        self.counted: list[httpx.Request] = []  # inputs it was asked to count
        self.count: int | Answer = error(500)  # what it counts, or answers instead
        self.profiles: list[httpx.Request] = []
        self.next: list[Answer] = []  # one for each coming call; then `always`
        self.always: Answer = streamed(said())
        self.profile: Answer | None = None  # what the profiles' address answers instead
        self.enforcement = "unrestricted"

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        await request.aread()
        if request.url.path.startswith("/v1/user_profiles"):
            self.profiles.append(request)
            if self.profile:
                return await self.profile(request)
            number = sum(r.method == "POST" for r in self.profiles)
            return httpx.Response(200, json={"id": f"uprof_{number}", "enforcement_status": self.enforcement})
        if request.url.path == "/v1/messages/count_tokens":
            self.counted.append(request)
            if isinstance(self.count, int):
                return httpx.Response(200, json={"input_tokens": self.count})
            return await self.count(request)
        self.asked.append(request)
        return await (self.next.pop(0) if self.next else self.always)(request)


# -- a caller ------------------------------------------------------------------------------------------


@dataclass
class Reply:
    status: int = 0
    headers: dict[str, str] = field(default_factory=dict)
    pieces: list[bytes] = field(default_factory=list)
    whole: bool = False  # its end came

    @property
    def body(self) -> bytes:
        return b"".join(self.pieces)

    def json(self) -> Any:
        return json.loads(self.body)

    @property
    def code(self) -> str:
        """The refusal's code, "" when this is none of the gateway's own."""
        try:
            error = self.json()["error"]
        except (ValueError, KeyError, TypeError):
            return ""
        return str(error["code"]) if error.get("type") == "athena_trial" else ""


async def ask(
    app: ASGIApp,
    method: str,
    path: str,
    headers: dict[str, str] | None = None,
    body: bytes = b"",
    *,
    leave: anyio.Event | None = None,
    leave_after: int | None = None,
    address: str = "203.0.113.7",
) -> Reply:
    """One call, straight into the app. The caller goes away at `leave`, or after so many pieces."""
    reply, gone, ended = Reply(), leave or anyio.Event(), anyio.Event()
    sent = False

    async def receive() -> dict[str, Any]:
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": body, "more_body": False}
        await gone.wait()
        return {"type": "http.disconnect"}

    async def send(message: Any) -> None:
        if gone.is_set():
            return
        if message["type"] == "http.response.start":
            reply.status = message["status"]
            reply.headers = {k.decode(): v.decode() for k, v in message["headers"]}
        elif message["type"] == "http.response.body":
            if message.get("body"):
                reply.pieces.append(message["body"])
                if leave_after is not None and len(reply.pieces) >= leave_after:
                    gone.set()
                    await anyio.sleep(0)
            if not message.get("more_body"):
                reply.whole = True
                ended.set()

    scope = {
        "type": "http",
        "http_version": "1.1",
        "method": method,
        "scheme": "https",
        "path": path,
        "raw_path": path.encode(),
        "root_path": "",
        "query_string": b"",
        "headers": [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()],
        "client": (address, 1),
        "server": ("trial.example", 443),
    }
    await app(scope, receive, send)
    return reply


class Computer:
    """A computer with the trial's key pair, and the pass it was given."""

    def __init__(self, world: World, seed: int = 1) -> None:
        self.world = world
        self.key = signing.SigningKey(hashlib.sha256(str(seed).encode()).digest())
        self.public_key = passes.b64(bytes(self.key.verify_key))
        self.held = ""

    def sign(self, text: bytes) -> str:
        return passes.b64(self.key.sign(text).signature)

    def headers(
        self, method: str, path: str, body: bytes = b"", *, once: str = "", at: float | None = None
    ) -> dict[str, str]:
        time = clock.iso(self.world.time if at is None else at)
        once = once or passes.b64(os.urandom(16))
        signature = self.sign(signed_text(method, path, time, once, hashlib.sha256(body).hexdigest()))
        return {
            "authorization": f"Bearer {self.held}",
            "athena-time": time,
            "athena-once": once,
            "athena-signature": signature,
        }

    async def redeem(self, code: str, *, verifier: str | None = None, address: str = "203.0.113.7") -> Reply:
        body = {
            "code": code,
            "public_key": self.public_key,
            "signature": self.sign(redeem_text(code, self.public_key)),
        }
        if verifier is not None:
            body["verifier"] = verifier
        reply = await ask(
            self.world.app, "POST", "/v1/passes", body=json.dumps(body).encode(), address=address
        )
        if reply.status == 200:
            self.held = reply.json()["pass"]
        return reply

    async def get(self, method: str, path: str, body: bytes = b"") -> Reply:
        return await ask(self.world.app, method, path, self.headers(method, path, body), body)

    async def standing(self) -> Any:
        return (await self.get("GET", "/v1/pass")).json()

    async def say(self, body: dict[str, Any] | bytes | None = None, **how: Any) -> Reply:
        raw = body if isinstance(body, bytes) else json.dumps(body or message()).encode()
        return await ask(
            self.world.app, "POST", "/v1/messages", self.headers("POST", "/v1/messages", raw), raw, **how
        )


def message(words: str = "hi", *, model: str = SONNET, max_tokens: int = 1000, **more: Any) -> dict[str, Any]:
    messages = [{"role": "user", "content": [{"type": "text", "text": words}]}]
    return {"model": model, "max_tokens": max_tokens, "messages": messages, "stream": True, **more}


def tool_results(*ids: str) -> list[dict[str, Any]]:
    """Messages that carry on a piece of work: they end with the results of these calls."""
    calls = [{"type": "tool_use", "id": i, "name": "recall", "input": {}} for i in ids]
    results = [{"type": "tool_result", "tool_use_id": i, "content": "found"} for i in ids]
    return [
        {"role": "user", "content": "look"},
        {"role": "assistant", "content": calls},
        {"role": "user", "content": results},
    ]


def called(*ids: str) -> bytes:
    """An answer that calls tools."""
    events: list[dict[str, Any]] = [start(SONNET, 10)]
    for n, i in enumerate(ids):
        call = {"type": "tool_use", "id": i, "name": "recall", "input": {}, "caller": {"type": "direct"}}
        events += [
            {"type": "content_block_start", "index": n, "content_block": call},
            {"type": "content_block_stop", "index": n},
        ]
    return b"".join(map(sse, [*events, *end("tool_use")]))


# -- the world -----------------------------------------------------------------------------------------


class World:
    def __init__(self, *, accounts_: tuple[str, ...] = ("a",), **changes: Any) -> None:
        self.time = NOON
        self.ticks = 0.0
        self.store = MemoryStore(lambda: self.time)
        self.anthropic = Anthropic()
        self.prints = passes.Fingerprints(Secret("the fingerprints' key"))
        self.secrets = EnvSecrets(
            {**KEYS, "prints": "the fingerprints' key", "stripe": "sk_test_0123", "signing": SIGNING}
        )
        self.stripe = StripeStandIn("https://stripe.example", SIGNING, lambda: self.time)
        paying = httpx.AsyncClient(transport=self.stripe)
        self.gate = Gate(
            store=self.store,
            secrets=self.secrets,
            sign_in=FakeSignIn(),
            http=httpx.AsyncClient(transport=self.anthropic),
            fingerprint_secret="prints",
            now=lambda: self.time,
            tick=lambda: self.ticks,
            payments=StripePayments(
                paying, self.secrets, "stripe", "signing", f"{SITE}/plan", lambda: self.time
            ),
        )
        self.app = create_app(self.gate, site=[SITE])
        if changes:
            self.store.run(lambda tx: settings.change(tx, **changes))
        for name in accounts_:
            self.owner(f"add {name} --secret key-{name} --credit 100")

    def owner(self, words: str) -> list[str]:
        return admin.command(self.store, words.split(), self.time)

    async def site(self, method: str, path: str, email: str, said: dict[str, Any] | None = None) -> Reply:
        body = json.dumps(said).encode() if said is not None else b""
        return await ask(self.app, method, path, {"authorization": f"Bearer fake:{email}"}, body)

    async def code(self, email: str, **said: str) -> str:
        reply = await self.site("POST", "/v1/codes", email, said)
        assert reply.status == 200, reply.body
        return str(reply.json()["code"])

    async def invited(self, email: str = "ann@example.com") -> None:
        assert (await self.site("POST", "/v1/list", email, {})).status == 200
        self.owner(f"invite {email}")

    async def person(self, email: str = "ann@example.com", seed: int = 1) -> Computer:
        """Somebody who was invited and has a pass."""
        await self.invited(email)
        computer = Computer(self, seed)
        reply = await computer.redeem(await self.code(email))
        assert reply.status == 200, reply.body
        return computer

    # -- the monthly plan ------------------------------------------------------------------------------

    def sell(self, credit: int = 50) -> None:
        """The owner opens the plan, with bought credit behind it."""
        self.owner(f"add bought --secret key-b --credit {credit} --kind paid")
        self.owner("settings plan_price=price_1")
        self.owner("open-plan")

    async def tell(self, *messages: bytes) -> list[Reply]:
        """Messages of the payment service, signed now: these, or all that wait, in their order."""
        waiting, self.stripe.messages = list(messages) or self.stripe.messages, []
        return [await self.message(body, signature(body, SIGNING, self.time)) for body in waiting]

    async def message(self, body: bytes, signed: str) -> Reply:
        return await ask(self.app, "POST", "/v1/paid", {"stripe-signature": signed}, body)

    async def subscribe(self, computer: Computer) -> str:
        """Somebody takes the plan and pays for it. Answers the subscription."""
        reply = await computer.get("POST", "/v1/plan")
        assert reply.json()["page"] == "take", reply.body
        plan = self.stripe.pay(reply.json()["url"].rpartition("/")[2])
        assert {r.status for r in await self.tell()} == {200}
        return plan

    def id_of(self, email: str = "ann@example.com") -> str:
        return self.prints.person(f"number of {email}")

    def entry(self, email: str = "ann@example.com") -> dict[str, Any]:
        """A person's document as it stands."""
        return self.store.docs["people"][self.id_of(email)]

    def account(self, name: str = "a") -> dict[str, Any]:
        return self.store.docs[accounts.KIND][name]

    def spent(self, email: str = "ann@example.com") -> int:
        return sum(g["spent"] for g in self.entry(email)["grants"])

    def held(self, email: str = "ann@example.com") -> int:
        return sum(g["held"] for g in self.entry(email)["grants"])

    def calls(self) -> list[dict[str, Any]]:
        return sorted(self.store.docs.get("calls", {}).values(), key=lambda c: c["at"])

    def check(self) -> None:
        """What has to hold at any moment: the sums of the accounts and of the day are those of the calls."""
        for name, account in self.store.docs.get(accounts.KIND, {}).items():
            of = [c for c in self.calls() if c["account"] == name]
            for sums in (account["days"], account["months"]):
                assert sum(s["spent"] for s in sums.values()) == sum(c.get("cost", 0) for c in of)
                held = sum(c["most"] for c in of if c["state"] == "held")
                assert sum(s["held"] for s in sums.values()) == held


def used(fresh: int, output: int) -> Used:
    return Used(fresh=fresh, output=output)


def trial(test: Callable[[], Awaitable[None]]) -> Callable[[], None]:
    """An async test, run on a loop of its own and never longer than ten seconds."""

    async def limited() -> None:
        with anyio.fail_after(10):
            await test()

    def run() -> None:
        anyio.run(limited)

    run.__name__, run.__doc__ = getattr(test, "__name__", "run"), test.__doc__
    return run


class Lines(logging.Handler):
    """Every line any part of the program logs, the libraries' too, with its exception."""

    def __init__(self) -> None:
        super().__init__(logging.DEBUG)
        self.setFormatter(logging.Formatter("%(name)s %(message)s"))
        self.all: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.all.append(self.format(record))


def every_line() -> Iterator[Lines]:
    """For a fixture: listens to the root logger at its most talkative."""
    lines, root = Lines(), logging.getLogger()
    level = root.level
    root.addHandler(lines)
    root.setLevel(logging.DEBUG)
    yield lines
    root.setLevel(level)
    root.removeHandler(lines)
