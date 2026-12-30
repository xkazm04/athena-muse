"""The free trial's engine (docs/features/trial.md): Claude in Anthropic's own format, called at our service
with an invited person's pass in place of a key. It is `ClaudeApiEngine` with another way in and other
refusals: what is sent, how the answer is read and what a cut answer means are the same code.

- Every request is signed as it leaves (`trial/custody.py`), so a repeated one is signed anew.
- Our service's own refusals come as coded words. All but `busy` and `paused` are final, never repeated.
- It runs on the three models our service takes, each for its own work, whatever the shell names: a page on
  the larger one, small reading on the smaller one (`calls.py`)."""

from __future__ import annotations

import time
import weakref
from collections.abc import Callable
from typing import Any

import httpx

from athena.contracts import EngineId, Probe
from athena.engine import EngineError, ending
from athena.engine.claude_api import (
    API_VERSION,
    BACKOFF,
    RETRIES,
    TIMEOUT,
    WAIT_MAX,
    ClaudeApiEngine,
    _retry_after,
)
from athena.engine.meta import http_client
from athena.trial import wire
from athena.trial.custody import Held

#: What it talks with, makes a page with, and reads small things with.
TALK, PAGES, SMALL = "claude-sonnet-5-6", "claude-opus-5-6", "claude-haiku-5-5"
MODELS = (TALK, PAGES, SMALL)
WHO = "Our service"


class AthenaTrialEngine(ClaudeApiEngine):
    """Claude on our key, for an invited person; what a call costs is priced from prices.py, an estimate."""

    id: EngineId = "athena_trial"

    def __init__(
        self,
        held: Held,
        *,
        model: str = TALK,
        base_url: str,
        transport: httpx.BaseTransport | None = None,
        wait: Callable[[float], None] | None = None,
    ) -> None:
        super().__init__("", model=model, base_url=base_url, transport=transport, wait=wait)
        self._held = held

    def __repr__(self) -> str:
        return f"AthenaTrialEngine(model={self.model!r}, pass=***)"

    def _client(self) -> httpx.Client:
        if self._http is None:
            self._http = http_client(
                self._base, timeout=TIMEOUT, transport=self._transport, on_request=self._sign
            )
            weakref.finalize(self, self._http.close)
        return self._http

    def _sign(self, request: httpx.Request) -> None:
        """The last step before a request leaves, over the very bytes that do."""
        request.headers.update(self._held.headers(request.method, request.url.path, request.read()))

    def _headers(self) -> dict[str, str]:
        return {"content-type": "application/json", "anthropic-version": API_VERSION}

    # --- why it was turned away ---------------------------------------------------------------------------

    def _unreachable(self) -> EngineError:
        return ending.Told("trial.unreachable")

    def _error(self, status: int, body: bytes | str = "") -> EngineError:
        word = wire.refusal_of(body)
        if word is not None:
            return ending.Told(f"trial.refused.{word}")
        if status in (401, 402, 403):  # our key's trouble with Anthropic, never the person's
            return ending.Told("trial.upstream", status=status)
        return super()._error(status, body)

    def _pause(self, resp: httpx.Response, attempt: int) -> float:
        word = wire.refusal_of(resp.content)
        if word is None:
            return super()._pause(resp, attempt)
        told = self._error(resp.status_code, resp.content)
        final = resp.headers.get("x-should-retry", "").strip().lower() == "false"
        if final or word not in wire.PASSING or attempt >= RETRIES:
            raise told
        asked = _retry_after(resp.headers)
        if asked is not None and asked > WAIT_MAX:
            raise told
        return asked if asked is not None else BACKOFF[min(attempt, len(BACKOFF) - 1)]

    def _stream_error(self, error: Any) -> EngineError:
        """An answer that was stopped on its way: by our service, or by Anthropic."""
        word = wire.error_of({"error": error}).get("code")
        if word in wire.REFUSALS:
            return ending.Told(f"trial.refused.{word}")
        return super()._stream_error(error)

    def probe(self) -> Probe:
        """Asks our service what the pass has: that it is there and the pass holds, for no cost."""
        started = time.monotonic()
        try:
            resp = self._client().get(self._base + wire.PATHS["pass"], headers=self._headers())
            if resp.status_code >= 400:
                raise self._error(resp.status_code, resp.content)
        except httpx.HTTPError:
            return {"ok": False, "error": self._unreachable().reason}
        except EngineError as e:
            return {"ok": False, "error": e.reason}
        return {"ok": True, "model": self.model, "latency_ms": int((time.monotonic() - started) * 1000)}
