"""`POST /v1/messages`: one call to Claude, on our account and the caller's balance.

The order is the design's: the pass and its signature; the list of what is allowed; one transaction that
sets aside the most the call can cost; Anthropic's answer, passed on byte by byte; one transaction that
turns what was set aside into the real cost.

From the moment the call goes out to Anthropic until it is settled, it counts as spent in full (`Bill`),
and only what is known makes it cheaper. So whatever breaks in between, a call is never free by accident:

- nothing, when Anthropic was not reached, answered with an error status, or a stream broke before its
  message began;
- what the final figures say, once they came; nothing for a refusal Anthropic does not bill;
- the input and an estimate of what had come, when the app went away, the time was over, or the stream
  itself said it broke; when Anthropic had not said yet what the input counts, the most it can count;
- all that was set aside, when the stream ended without its final figures, or none ever came.

The cost is settled before the last bytes go out, so that what the app reads next is the new balance."""

from __future__ import annotations

import json
import secrets as random
from collections.abc import MutableMapping
from dataclasses import dataclass, replace
from typing import Any, Literal

import anyio
import httpx
from starlette.requests import Request
from starlette.types import Receive, Scope, Send

from athena_trial import accounts, allowed, balance, passes, people
from athena_trial.allowed import Asked
from athena_trial.balance import Held, Uncounted
from athena_trial.gate import LOG, Gate, note, tell_owner
from athena_trial.meter import Meter
from athena_trial.money import Used, cost
from athena_trial.refusal import Refuse, answer
from athena_trial.secret import Secret, SecretMissing
from athena_trial.settings import Settings
from athena_trial.store import Tx

#: The version of Anthropic's API this service was written against, the same as the app's own way there.
API_VERSION = "2026-10-21"
#: What of Anthropic's answer is passed on beside its bytes. Its other headers tell of our account.
PASSED_ON = ("content-type", "request-id", "retry-after", "retry-after-ms", "x-should-retry")
#: Seconds to connect, and to wait for the next byte: a stream sends a `ping` long before.
CONNECT_S, SILENCE_S = 10.0, 120.0
#: Seconds for the user profile's own calls, which stand before the person's first word.
PROFILE_S = 8.0
#: Seconds to wait for a count; when it does not come the call is refused as without one.
COUNT_S = 10.0
#: The largest error, and the largest answer that is not streamed, that is read into memory.
ERROR_BYTES, WHOLE_BYTES = 256_000, 20_000_000
#: Waits between tries to settle; after the last one the hold runs out and is spent.
SETTLE_WAITS = (0.2, 1.0, 3.0)

NOTHING = Used()
How = Literal["answered", "refused", "cut", "failed", "unreached", "lost"]


@dataclass
class Bill:
    """What the call costs as far as is known: nothing until it is sent, then the whole hold."""

    cost: int
    used: Used = NOTHING
    how: How = "lost"
    settled: bool = False


class Messages:
    """The route, as an ASGI app of its own: it has to hear when the caller goes away."""

    def __init__(self, gate: Gate) -> None:
        self.gate = gate

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        request = Request(scope, receive)
        if request.method != "POST":
            raise Refuse("not_found")
        gate = self.gate
        known = await gate.look(gate.known)
        call, held_pass, body = await gate.app(request, known.body_bytes)
        asked = allowed.read(body, known)
        name, ref = random.token_hex(16), random.token_hex(16)

        def begin(tx: Tx) -> tuple[Settings, Held]:
            now = gate.now()
            person = passes.admit(tx, call, held_pass["public_key"], now)
            current = gate.known(tx)
            if asked.model not in current.models:
                raise Refuse("not_allowed")
            return current, balance.reserve(
                tx,
                current,
                person,
                name,
                asked.model,
                asked.cost_most,
                asked.tool_ids,
                asked.in_work,
                ref,
                now,
            )

        try:
            current, held = await gate.run(begin)
        except Uncounted as e:
            counted = await self._counted(asked, body, e, known)
            if counted is None:
                raise
            asked = counted
            current, held = await gate.run(begin)
        await Talk(gate, current, asked, held, body).run(receive, send)

    async def _counted(self, asked: Asked, body: bytes, short: Uncounted, known: Settings) -> Asked | None:
        """The call with its input as Anthropic counts it, when that may make it fit: asked only now, near the
        end of a package, because it is one more wait. Free of charge; the count is an estimate that "might
        differ by a small amount" (token counting page, read 30 December 2026), so a little is added."""
        gate = self.gate
        if replace(asked, input_most=1).cost_most > short.room:
            return None  # the answer alone is too long for what is left
        said = json.loads(body)
        said.pop("stream", None)
        del said["max_tokens"]
        try:
            response = await gate.http.post(
                f"{gate.base_url}/v1/messages/count_tokens",
                content=json.dumps(said, ensure_ascii=False).encode(),
                headers=headers_for(await gate.secrets.get(short.secret), short.profile),
                timeout=COUNT_S,
                follow_redirects=False,
            )
            tokens = response.json()["input_tokens"] if response.status_code == 200 else None
        except (httpx.HTTPError, SecretMissing, ValueError, KeyError, TypeError):
            return None
        if type(tokens) is not int or tokens < 0:
            return None
        more = max(known.count_extra_least, -(-tokens * known.count_extra_percent // 100))
        return replace(asked, input_most=min(asked.input_most, tokens + more))


def headers_for(key: Secret, profile: str) -> dict[str, str]:
    """All that goes to Anthropic beside the body. Nothing of the caller's own headers does."""
    headers = {
        "x-api-key": key.open(),
        "anthropic-version": API_VERSION,
        "content-type": "application/json",
        "accept-encoding": "identity",
    }
    if profile:
        headers["anthropic-user-profile-id"] = profile
    return headers


class Talk:
    def __init__(self, gate: Gate, known: Settings, asked: Asked, held: Held, body: bytes) -> None:
        self.gate = gate
        self.settings = known
        self.asked = asked
        self.held = held
        self.body = body
        self.meter = Meter(gate.tick)
        self.bill = Bill(0, NOTHING, "unreached")
        self.sent = 0.0
        self.started = False  # the answer's head is out
        self.said_no: Refuse | None = None

    async def run(self, receive: Receive, send: Send) -> None:
        try:
            async with anyio.create_task_group() as tasks:

                async def watch() -> None:
                    while (await receive())["type"] != "http.disconnect":
                        pass
                    self._cut()
                    tasks.cancel_scope.cancel()

                tasks.start_soon(watch)
                with anyio.move_on_after(self.settings.call_s) as limit:
                    await self._talk(send)
                if limit.cancelled_caught:
                    self._cut()
                await self._settle()
                await self._finish(send)
                tasks.cancel_scope.cancel()
        except BaseException:
            self._cut()  # the server goes down, or a fault of ours: nobody listens to Anthropic any more
            raise
        finally:
            with anyio.CancelScope(shield=True):
                await self._settle()

    async def _finish(self, send: Send) -> None:
        if self.started:
            await send({"type": "http.response.body", "body": b"", "more_body": False})
            return
        refuse = self.said_no or Refuse("busy", "Anthropic did not answer in time. Please try again.")
        response = answer(refuse)
        await send(
            {"type": "http.response.start", "status": response.status_code, "headers": response.raw_headers}
        )
        await send({"type": "http.response.body", "body": bytes(response.body)})

    # -- the bill -------------------------------------------------------------------------------------

    def _cut(self) -> None:
        """The answer ends here, by the app or by the clock: what had come is counted."""
        if self.bill.settled or self.bill.how != "lost" or self._final():
            return
        s, asked = self.settings, self.asked
        if self.meter.begun:
            used = self.meter.cut(s.cut_bytes_per_token, s.hidden_tokens_s, asked.max_tokens)
        else:
            unseen = int((self.gate.tick() - self.sent) * s.hidden_tokens_s)
            fresh, write = (0, asked.input_most) if asked.writes else (asked.input_most, 0)
            used = Used(fresh=fresh, write=write, output=min(asked.max_tokens, unseen))
        self.bill = Bill(min(self.held.most, cost(asked.model, used)), used, "cut")

    def _final(self) -> bool:
        """Takes the final figures, when they are there."""
        if self.bill.settled:
            return True
        used = self.meter.final
        if used is None:
            return False
        if self.meter.free:
            self.bill = Bill(0, used, "refused")
        else:
            self.bill = Bill(cost(self.asked.model, used), used, "answered")
        return True

    async def _settle(self) -> None:
        if self.bill.settled:
            return
        bill, held = self.bill, self.held
        with anyio.CancelScope(shield=True):
            for wait in (*SETTLE_WAITS, None):
                try:
                    booked = await self.gate.run(
                        lambda tx: balance.settle(
                            tx, held, bill.cost, bill.used, bill.how, self.meter.tool_ids, self.gate.now()
                        )
                    )
                    break
                except Exception as e:
                    if wait is None:
                        bill.settled = True
                        tell_owner(
                            "a call could not be settled; its hold will count as spent",
                            call=held.call,
                            account=held.account,
                            kind=type(e).__name__,
                        )
                        return
                    await anyio.sleep(wait)
        bill.settled = True
        note(
            "call",
            call=held.call,
            account=held.account,
            model=self.asked.model,
            most=held.most,
            cost=bill.cost,
            how=bill.how,
            booked=booked,
        )
        if bill.cost > held.most:
            tell_owner(
                "a call cost more than was set aside for it: the bound of its input is wrong",
                call=held.call,
                most=held.most,
                cost=bill.cost,
            )

    def _nothing(self, how: How) -> None:
        self.bill = Bill(0, NOTHING, how)

    # -- Anthropic ------------------------------------------------------------------------------------

    async def _talk(self, send: Send) -> None:
        gate, held = self.gate, self.held
        try:
            key = await gate.secrets.get(held.secret)
        except SecretMissing:
            tell_owner("the key of an account cannot be read", account=held.account)
            self._nothing("unreached")
            self.said_no = Refuse("paused")
            return
        profile = held.profile or await self._make_profile(key)
        request = gate.http.build_request(
            "POST",
            f"{gate.base_url}/v1/messages",
            content=self.body,
            headers=headers_for(key, profile),
            timeout=httpx.Timeout(SILENCE_S, connect=CONNECT_S)
            if self.asked.stream
            else httpx.Timeout(float(self.settings.call_s), connect=CONNECT_S),
        )
        self.bill, self.sent = Bill(held.most), gate.tick()
        try:
            response = await gate.http.send(request, stream=True, follow_redirects=False)
        except (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout):
            self._nothing("unreached")
            self.said_no = Refuse("busy", "Anthropic cannot be reached just now. Please try again.")
            return
        except httpx.HTTPError as e:  # it was sent and nothing came back: it may have been billed
            LOG.warning(json.dumps({"severity": "WARNING", "message": "no answer", "kind": type(e).__name__}))
            self.said_no = Refuse("busy", "Anthropic did not answer. Please try again.")
            return
        try:
            if response.status_code == 200:
                await self._pass_on(response, send)
            else:
                self._nothing("failed")
                await self._turned_away(response, key, profile, send)
        except httpx.HTTPError as e:  # it broke on the way
            LOG.warning(json.dumps({"severity": "WARNING", "message": "cut off", "kind": type(e).__name__}))
            self._final()
        finally:
            with anyio.CancelScope(shield=True), anyio.move_on_after(5):
                await response.aclose()

    async def _head(self, response: httpx.Response, send: Send) -> None:
        headers = [
            (name.encode(), response.headers[name].encode("latin-1", "replace"))
            for name in PASSED_ON
            if name in response.headers
        ]
        headers += [(b"cache-control", b"no-store"), (b"x-accel-buffering", b"no")]
        self.started = True
        start: MutableMapping[str, Any] = {"type": "http.response.start", "status": response.status_code}
        await send({**start, "headers": headers})

    async def _pass_on(self, response: httpx.Response, send: Send) -> None:
        if not response.headers.get("content-type", "").startswith("text/event-stream"):
            body = await _limited(response, WHOLE_BYTES)
            self.meter.whole(body)
            self._final()
            await self._settle()
            await self._head(response, send)
            await send({"type": "http.response.body", "body": body, "more_body": True})
            return
        await self._head(response, send)
        async for chunk in response.aiter_bytes():
            self.meter.feed(chunk)
            if self.meter.ended:
                self._final()
                await self._settle()
            await send({"type": "http.response.body", "body": chunk, "more_body": True})
        if self._final():
            return
        if self.meter.failed and self.meter.begun:
            self._cut()
        elif self.meter.failed:  # an error in place of a message
            self._nothing("failed")

    # -- an error instead of an answer ----------------------------------------------------------------

    async def _turned_away(self, response: httpx.Response, key: Secret, profile: str, send: Send) -> None:
        """Nothing was answered and nothing is charged. What tells of our account stays here; the rest is
        the app's to read, as Anthropic wrote it."""
        gate, name, status = self.gate, self.held.account, response.status_code
        body = await _limited(response, ERROR_BYTES)
        if status in (401, 403):
            await self._refused_us(status, key, profile)
            self.said_no = self.said_no or Refuse("paused")
        elif out_of_credit(status, body):
            if await gate.run(lambda tx: accounts.dry(tx, name, gate.now())):
                tell_owner("an account has used its credit", account=name)
            self.said_no = Refuse("paused", "The trial moves to another account. Please try again.")
        elif status < 400:
            self.said_no = Refuse("busy", "Anthropic answered in a way the trial does not know.")
        else:
            await self._head(response, send)
            await send({"type": "http.response.body", "body": body, "more_body": True})

    async def _refused_us(self, status: int, key: Secret, profile: str) -> None:
        gate, held = self.gate, self.held
        if status == 401:
            try:
                if await gate.secrets.get(held.secret, fresh=True) != key:
                    return  # the key was replaced a moment ago: the next call has the new one
            except SecretMissing:
                pass
        if status == 403 and profile and await self._profile_restricted(key, profile):
            # Anthropic restricts this person and not our account: that is what the profile is for
            await gate.run(lambda tx: people.stop(tx, held.person))
            tell_owner("Anthropic restricts one person; they are stopped", account=held.account)
            await gate.tell_owed(person=held.person)
            self.said_no = Refuse("stopped")
            return
        if await gate.run(lambda tx: accounts.stop(tx, held.account, f"Anthropic: {status}", gate.now())):
            tell_owner(
                "Anthropic refuses an account; its people are paused", account=held.account, status=status
            )
            await gate.tell_owed(account=held.account)

    # -- the person's profile -------------------------------------------------------------------------

    async def _make_profile(self, key: Secret) -> str:
        """The person's profile in this account, made at their first call there. When that fails the call
        goes on without one. It is not tried twice: each try can leave a profile behind."""
        if not self.held.new_profile:
            return ""
        try:
            response = await self.gate.http.post(
                f"{self.gate.base_url}/v1/user_profiles",
                json={"external_user_details": {"reference_id": self.held.new_profile}},
                headers=headers_for(key, ""),
                timeout=PROFILE_S,
            )
            response.raise_for_status()
            profile = response.json()["id"]
            if not isinstance(profile, str) or not profile.isascii() or not profile.isprintable():
                raise ValueError
            held = self.held
            await self.gate.run(lambda tx: balance.keep_profile(tx, held, profile))
            return profile
        except Exception as e:
            tell_owner("a user profile could not be made", account=self.held.account, kind=type(e).__name__)
            return ""

    async def _profile_restricted(self, key: Secret, profile: str) -> bool:
        try:
            response = await self.gate.http.get(
                f"{self.gate.base_url}/v1/user_profiles/{profile}",
                headers=headers_for(key, ""),
                timeout=PROFILE_S,
            )
            response.raise_for_status()
            return bool(response.json()["enforcement_status"] != "unrestricted")
        except Exception:
            return False


async def _limited(response: httpx.Response, at_most: int) -> bytes:
    body = bytearray()
    async for chunk in response.aiter_bytes():
        body += chunk
        if len(body) > at_most:
            raise httpx.ReadError("too long")
    return bytes(body)


def out_of_credit(status: int, body: bytes) -> bool:
    """Whether Anthropic turned a call away because the account's credit or its own limit is used up. Two
    of the four say so in words alone."""
    if status == 402:
        return True
    try:
        error = json.loads(body)["error"]
        said = str(error.get("message", "")).lower()
        details = error.get("details")
        code = details.get("error_code") if isinstance(details, dict) else error.get("error_code")
    except (ValueError, KeyError, TypeError, AttributeError, RecursionError):
        return False
    if status == 429:
        return bool(code == "enforced_spend_limit_reached")
    return status == 400 and (
        "credit balance is too low" in said or "you have reached your specified" in said
    )
