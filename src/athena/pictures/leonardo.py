"""Pictures by Leonardo on the person's own key (ADR 0229): one picture an order, at one fixed host.

**Read on 2026-12-31**, all under https://docs.leonardo.ai, and never tried on a real key:
- "Create a Generation of Images" (`POST /api/rest/v2/generations`): the model, the size in steps of 8, the
  words (at most 2,000 characters), `mode` FAST or ULTRA, `prompt_enhance` OFF so that the words go as they
  are, `public` false. The answer names the generation and its `cost`: an amount as text, in DOLLARS or, on
  older plans, CREDITS. A refusal may come with status 200, as a list of errors.
- "Get a Single Generation" (`GET /api/rest/v1/generations/{id}`): PENDING, COMPLETE or FAILED, and the
  pictures' addresses once there are any.
- "Get user information" (`GET /api/rest/v1/me`), which tries a key for nothing (`keydesk/check.py`).
- The pictures' own host stands in a sample answer of the webhook guide only: `cdn.leonardo.ai`.

**The money.** Leonardo publishes no price for a picture, so none is said beforehand and nothing can be held
for it: a project with a spending limit, or a limit over all of them, draws nothing with it. What the answer
says it cost is booked as it stands, not estimated; credits have no price here and are counted as unpriced.
A generation that failed is paid back, as their pages say, and booked with nothing.
`pictures_leonardo_month_max` stops the next picture once the month has reached it.

**What goes where.** The words and the key to `cloud.leonardo.ai`. The picture is fetched from
`cdn.leonardo.ai` without the key, and from no other address an answer may name. No redirect is followed. It
stays in the person's own library at Leonardo. Their error messages are never quoted."""

from __future__ import annotations

import json
import re
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

import httpx

from athena.contracts import EngineId
from athena.engine import DEFAULT_MODELS, CannotRun, Usage, ending
from athena.engine.cli import pause, report, under
from athena.engine.codex import NEVER, Shape
from athena.engine.manifest import is_loopback
from athena.engine.meta import http_client, redirected
from athena.spend import Guess

WHO = "Leonardo"
BASE = "https://cloud.leonardo.ai"
PICTURE_HOST = "cdn.leonardo.ai"
MODEL = DEFAULT_MODELS["leonardo"]
MODE = "FAST"
SIZES: dict[Shape, tuple[int, int]] = {"wide": (1536, 1024), "tall": (1024, 1536)}
WORDS_MAX = 2_000
#: Seconds to connect, to read, to send, to get a connection.
TIMES = (10.0, 60.0, 30.0, 10.0)
POLL_S = 2.0
#: So long a picture is waited for. Leonardo says nothing about how long one takes.
WAIT_MAX_S = 240.0
BUSY_RETRIES = 2
_ID = re.compile(r"[0-9A-Za-z-]{8,64}\Z")
_BROKE = re.compile(r"insufficient|not enough|balance|credit|payment", re.I)
_BLOCKED = re.compile(r"moderation", re.I)
_PLAIN = re.compile(r"[A-Za-z][A-Za-z_-]{0,63}\Z")


class Stands(ending.Told, CannotRun):
    """A reason that holds until somebody changes something, in words that have a code."""


@dataclass(frozen=True)
class Cost:
    """What Leonardo says one picture took: dollars, or the credits of an older plan."""

    usd: float | None = None
    credits: float | None = None


def guess() -> Guess:
    """Metered, and at a price nobody publishes: refused where a limit has to be held against one."""
    return Guess(MODEL, 0, 0, None, metered=True)


def read_cost(raw: Any) -> Cost:
    """The answer's own figure; an empty Cost when it says none that can be read."""
    if not isinstance(raw, dict):
        return Cost()
    try:
        amount = float(raw["amount"])
    except (KeyError, TypeError, ValueError):
        return Cost()
    if not 0 <= amount < 1e6:  # no number, or none a picture costs
        return Cost()
    unit = raw.get("unit")
    return Cost(usd=amount) if unit == "DOLLARS" else Cost(credits=amount) if unit == "CREDITS" else Cost()


def _refusal(resp: httpx.Response) -> tuple[int, str, str] | None:
    """What an answer that is no order says: its status, a name for the fault, and all its words, which are
    read here and never repeated. None when it is an order."""
    try:
        body = json.loads(resp.content)
    except ValueError:
        body = None
    errors = body if isinstance(body, list) else body.get("errors") if isinstance(body, dict) else None
    first = errors[0] if isinstance(errors, list) and errors and isinstance(errors[0], dict) else None
    if resp.is_success and first is None:
        return None
    status, code = resp.status_code, ""
    if first is not None:
        ext = first.get("extensions")
        details = ext if isinstance(ext, dict) else {}
        said = details.get("statusCode")
        status = said if isinstance(said, int) and not isinstance(said, bool) else status
        code = str(details.get("code") or "")
    elif isinstance(body, dict):
        code = str(body.get("code") or "")
    return status, code, resp.text


def _why(resp: httpx.Response, refusal: tuple[int, str, str]) -> ending.Told:
    status, code, words = refusal
    if resp.is_success and status < 400:
        status = 400
    if status == 401:
        return Stands("pictures.leonardo.key_refused")
    if _BLOCKED.search(words):
        return ending.Told("pictures.leonardo.turned_down")
    if status == 402 or _BROKE.search(words):
        return Stands("pictures.leonardo.no_credit")
    if status == 403:
        return Stands("pictures.leonardo.not_allowed")
    if status == 429 or status >= 500:
        return ending.Told("pictures.leonardo.busy")
    return ending.Told("pictures.leonardo.not_taken", kind=code if _PLAIN.match(code) else str(status))


class Leonardo:
    """Draws one picture an order. As far as the ledger asks it is an engine; it answers nothing."""

    id: EngineId = "leonardo"
    model: str = MODEL
    simulated = False
    cost_estimated = False  # what the answer says it cost

    def __init__(
        self,
        key: str,
        *,
        most_bytes: int,
        transport: httpx.BaseTransport | None = None,
        wait: Callable[[float], None] | None = None,
    ) -> None:
        self._key, self._most, self._wait = key, most_bytes, wait
        self._client = http_client(BASE, timeout=TIMES, transport=transport)
        self.cost = Cost()

    def __repr__(self) -> str:
        return "Leonardo(key=***)"

    def close(self) -> None:
        self._client.close()

    def complete(self, messages: Any, tools: Any) -> Iterator[Any]:
        raise CannotRun("Leonardo draws pictures and answers nothing")

    def probe(self) -> Any:
        raise CannotRun("Leonardo draws pictures and answers nothing")

    def draw(
        self, words: str, *, shape: Shape = "wide", sent: Callable[[bool], None] = lambda _: None
    ) -> Iterator[bytes | Usage]:
        """One picture of `words`, then what it cost when Leonardo says so in dollars. `sent(True)` just
        before the order goes out, from when it may cost something; `sent(False)` once it was turned away. A
        Stop (`cli.call_limits`) ends the wait; what was ordered is paid for all the same."""
        return under(self._draw(words, shape, sent))

    def _draw(self, words: str, shape: Shape, sent: Callable[[bool], None]) -> Iterator[bytes | Usage]:
        order = self._order(words, shape, sent)
        usage = Usage(0, 0, self.cost.usd)
        report(usage)  # booked however the wait ends
        picture = self._fetch(self._address(order))
        yield picture
        yield usage

    def _headers(self) -> dict[str, str]:
        return {"accept": "application/json", "authorization": f"Bearer {self._key}"}

    def _order(self, words: str, shape: Shape, sent: Callable[[bool], None]) -> str:
        """Asks for the picture: the generation's id."""
        width, height = SIZES[shape]
        room = WORDS_MAX - len(NEVER) - 2
        parameters = {
            "prompt": f"{words[:room]}\n\n{NEVER}",
            "width": width,
            "height": height,
            "quantity": 1,
            "mode": MODE,
            "prompt_enhance": "OFF",
        }
        body = {"model": self.model, "public": False, "parameters": parameters}
        for attempt in range(BUSY_RETRIES + 1):
            sent(True)
            try:
                resp = self._client.post(
                    f"{BASE}/api/rest/v2/generations", headers=self._headers(), json=body
                )
            except (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout, httpx.ProxyError) as e:
                sent(False)  # it never got there
                raise ending.Told("pictures.leonardo.unreachable") from e
            except httpx.HTTPError as e:
                raise ending.Told("pictures.leonardo.broke") from e
            if resp.is_redirect:
                sent(False)
                raise redirected(resp, WHO)
            refusal = _refusal(resp)
            if refusal is None:
                return self._ordered(resp)
            if resp.status_code < 500:
                sent(False)
            if refusal[0] != 429 or attempt == BUSY_RETRIES:
                raise _why(resp, refusal)
            pause(POLL_S * (attempt + 1), self._wait)
        raise ending.Told("pictures.leonardo.busy")

    def _ordered(self, resp: httpx.Response) -> str:
        answer = ending.read_json(resp.content, WHO)
        made = answer.get("generate") if isinstance(answer, dict) else None
        made = made if isinstance(made, dict) else {}
        self.cost = read_cost(made.get("cost"))
        found = made.get("generationId")
        if not isinstance(found, str) or not _ID.match(found):
            raise ending.Told("pictures.leonardo.nothing")
        return found

    def _address(self, order: str) -> str:
        """Waits until the picture is there: its address."""
        until = time.monotonic() + WAIT_MAX_S
        while time.monotonic() < until:
            pause(POLL_S, self._wait)
            try:
                resp = self._client.get(f"{BASE}/api/rest/v1/generations/{order}", headers=self._headers())
            except httpx.TransportError:
                continue  # the order stands; only the question was lost
            if resp.is_redirect:
                raise redirected(resp, WHO)
            refusal = _refusal(resp)
            if refusal is not None:
                if refusal[0] == 429 or refusal[0] >= 500:
                    continue
                raise _why(resp, refusal)
            answer = ending.read_json(resp.content, WHO)
            made = answer.get("generations_by_pk") if isinstance(answer, dict) else None
            made = made if isinstance(made, dict) else {}
            if made.get("status") == "FAILED":
                self.cost = Cost()
                report(Usage(0, 0, 0.0))  # paid back
                raise ending.Told("pictures.leonardo.failed")
            if made.get("status") == "COMPLETE":
                drawn = made.get("generated_images")
                first = drawn[0] if isinstance(drawn, list) and drawn else None
                url = first.get("url") if isinstance(first, dict) else None
                if not isinstance(url, str) or not url:
                    raise ending.Told("pictures.leonardo.nothing")
                return url
        raise ending.Told("pictures.leonardo.slow")

    def _fetch(self, url: str) -> bytes:
        """The picture itself, asked for without the key."""
        if not _may_fetch(url):
            raise ending.Told("pictures.leonardo.elsewhere")
        data = bytearray()
        try:
            with self._client.stream("GET", url) as resp:
                if resp.status_code != 200:
                    raise ending.Told("pictures.leonardo.nothing")
                for part in resp.iter_bytes():
                    data += part
                    if len(data) > self._most:  # the caller says that it was too large
                        break
        except httpx.HTTPError as e:
            raise ending.Told("pictures.leonardo.broke") from e
        return bytes(data)


def _may_fetch(url: str) -> bool:
    """Only the host its pictures lie on, over https; beside a stand-in on this computer, this computer."""
    try:
        parts = urlsplit(url)
        host, port = parts.hostname or "", parts.port
    except ValueError:
        return False
    if parts.username is not None or parts.password is not None:
        return False
    if is_loopback(urlsplit(BASE).hostname or ""):
        return is_loopback(host)
    return parts.scheme == "https" and host == PICTURE_HOST and port in (None, 443)
