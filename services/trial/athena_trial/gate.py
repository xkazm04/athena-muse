"""What every route of the gateway shares: the store, the secrets, the clock and the way to Anthropic."""

from __future__ import annotations

import json
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from typing import Any

import anyio
import httpx
from starlette.requests import ClientDisconnect, Request

from athena_trial import passes, plans, settings
from athena_trial.google import SignIn
from athena_trial.payments import Payments
from athena_trial.refusal import Refuse
from athena_trial.secret import Secrets
from athena_trial.settings import Settings
from athena_trial.store import Contended, Doc, Store, Tx

LOG = logging.getLogger("athena_trial")
ANTHROPIC = "https://api.anthropic.com"
#: The largest body of a call that is not the model's: a code, a note, a key.
SMALL_BYTES = 8_192


def note(what: str, **facts: str | int | bool) -> None:
    """One line of the log: numbers and names of our own, never what somebody sent or was told."""
    LOG.info(json.dumps({"severity": "INFO", "message": what, **facts}))


def tell_owner(what: str, **facts: str | int | bool) -> None:
    """Something the owner has to see. In the cloud an alert on `owner` mails these (README)."""
    LOG.error(json.dumps({"severity": "ERROR", "message": what, "owner": True, **facts}))


@dataclass
class Gate:
    store: Store
    secrets: Secrets
    sign_in: SignIn
    http: httpx.AsyncClient
    #: The NAME of the secret our fingerprints are made with.
    fingerprint_secret: str
    base_url: str = ANTHROPIC
    #: The payment service. Without one there is no monthly plan, whatever the settings say.
    payments: Payments | None = None
    #: How many servers of Google's stand before this one and write down who called them: 1 on Cloud Run.
    proxies: int = 0
    now: Callable[[], float] = time.time
    tick: Callable[[], float] = time.monotonic
    _prints: passes.Fingerprints | None = field(default=None, repr=False)

    async def run[T](self, work: Callable[[Tx], T]) -> T:
        """One transaction. It is finished also when whoever asked is gone."""
        try:
            return await anyio.to_thread.run_sync(self.store.run, work)
        except Contended:
            raise Refuse("busy", retry_after=1) from None

    async def look[T](self, work: Callable[[Tx], T]) -> T:
        """The same for one that only reads."""
        return await anyio.to_thread.run_sync(self.store.look, work)

    def known(self, tx: Tx) -> Settings:
        """The settings, as far as this gateway can keep them."""
        found = settings.read(tx)
        return found if self.payments else replace(found, plan_open=False)

    async def tell_owed(self, *, account: str = "", person: str = "") -> None:
        """Somebody was just stopped. A paid month they cannot use any more must not be lost in silence."""
        for what, facts in await self.look(
            lambda tx: plans.owed_notes(tx, self.now(), account=account, person=person)
        ):
            tell_owner(what, **facts)

    async def prints(self) -> passes.Fingerprints:
        if self._prints is None:
            self._prints = passes.Fingerprints(await self.secrets.get(self.fingerprint_secret))
        return self._prints

    # -- who calls ------------------------------------------------------------------------------------

    async def google(self, request: Request) -> tuple[str, Any]:
        """The Google account a call of the website is from: its fingerprint, and who it is."""
        kind, _, token = request.headers.get("authorization", "").partition(" ")
        if kind.lower() != "bearer" or not token:
            raise Refuse("sign_in")
        who = await self.sign_in.person(token)
        return (await self.prints()).person(who.number), who

    async def app(self, request: Request, at_most: int = SMALL_BYTES) -> tuple[passes.Shown, Doc, bytes]:
        """A call of the app whose pass and signature hold, and its body. That it is new is seen in the
        transaction it is for (`passes.admit`)."""
        call = passes.shown(request.headers, await self.prints(), self.now())
        held = await self.look(lambda tx: passes.holder(tx, call))
        body = await read_body(request, at_most)
        passes.prove(held, call, request.method, request.url.path, body)
        return call, held, body

    def address(self, request: Request) -> str:
        """Who knocks. The last entry of `x-forwarded-for` is Google's own; what stands before it anybody
        can write."""
        said = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
        if self.proxies and len(said) >= self.proxies:
            return said[-self.proxies]
        return request.client.host if request.client else ""


async def read_body(request: Request, at_most: int) -> bytes:
    if request.headers.get("content-encoding", "identity") != "identity":
        raise Refuse("not_allowed", "The trial does not allow this call: it is packed.")
    said = request.headers.get("content-length", "")
    body = bytearray()
    try:
        if said.isascii() and said.isdigit() and int(said[:20]) > at_most:
            raise Refuse("not_allowed", "The trial does not allow this call: it is too large.")
        async for chunk in request.stream():
            body += chunk
            if len(body) > at_most:
                raise Refuse("not_allowed", "The trial does not allow this call: it is too large.")
    except ClientDisconnect:
        raise Refuse("not_allowed") from None
    return bytes(body)


async def read_json(request: Request, needs: tuple[str, ...], may: tuple[str, ...] = ()) -> dict[str, str]:
    """A small body: an object of texts with these names."""
    return texts(await read_body(request, SMALL_BYTES), needs, may)


def texts(body: bytes, needs: tuple[str, ...], may: tuple[str, ...] = ()) -> dict[str, str]:
    try:
        said = json.loads(body) if body else {}
    except (ValueError, RecursionError):
        raise Refuse("not_allowed", "This is not JSON.") from None
    if not isinstance(said, dict) or not all(isinstance(said.get(n), str) for n in needs):
        raise Refuse("not_allowed", f"This needs {', '.join(needs) or 'an object'}.")
    if not all(isinstance(said[n], str) for n in may if n in said):
        raise Refuse("not_allowed", f"{', '.join(may)} are texts.")
    return {n: said[n] for n in (*needs, *may) if n in said}
