"""OpenAI's API on the person's own OpenAI key (ADR 0095): Chat Completions (`POST /v1/chat/completions`),
streamed, over httpx. No SDK: the daemon's only HTTP client is httpx.

The turn already speaks Chat Completions (Muse's API and the local model take it as it is), so its
messages and function tools go as they are, with three changes OpenAI's current models need (its API
reference, read 2026-12-21):

- a system message goes as `developer`: "On current reasoning models, `developer` messages replace
  `system` messages";
- the reply's bound is `max_completion_tokens`, which counts the model's reasoning too: `max_tokens` is
  deprecated, and the reasoning models refuse it;
- usage is asked for on the stream (`stream_options.include_usage`), with the prompt cache's reads and
  writes (`prompt_tokens_details.cached_tokens`, `.cache_write_tokens`), priced at their own rates
  (ADR 0062). `prompt_tokens` counts every input token, cached ones too, as Athena's `Usage` does.

Failing closed (ADR 0059), as the Claude API does:
- usage OpenAI did not report is unknown (no Usage), never zero, so the spend estimate stands;
- a call turned away before answering (429, 5xx) is tried again at most RETRIES times, on the same model,
  after the wait OpenAI asks for or a short backoff; never when it says `x-should-retry: false`, never
  for an account with no credit left (`insufficient_quota`), never once words have streamed, and never
  on another model;
- an answer that ends with neither a finish reason nor `[DONE]` was cut off, and says so;
- a reply cut at its length limit ends with a line that says so, and runs none of its tool calls;
- a refusal, or OpenAI's content filter, stops the turn in plain words: nothing is handed to another
  model (ADR 0032).

OpenAI's own error messages are never quoted: one for a wrong key repeats part of it. Only the error's
code is named.
"""

from __future__ import annotations

import json
import time
import weakref
from collections.abc import Callable, Iterator
from typing import Any

import httpx

from athena.clock import mint
from athena.contracts import EngineId, Probe
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.engine.claude_api import BACKOFF, RETRIES, WAIT_MAX, _retriable, _retry_after
from athena.engine.meta import _args, _http_error, http_client, redirected

DEFAULT_BASE_URL = "https://api.openai.com/v1"
#: OpenAI's go-to model for everyday work (its price list, read 2026-12-21; Codex's own default too).
DEFAULT_MODEL = "gpt-6.2-sol"
#: Room for reasoning as well as the reply: reasoning counts toward `max_completion_tokens`.
MAX_TOKENS = 16000
#: A reasoning model can be quiet for a while before its first words.
TIMEOUT = httpx.Timeout(120.0, connect=10.0)
WHO = "OpenAI"
REFUSED = (
    "OpenAI's model declined to go on with this, so the turn stopped; "
    "Athena does not hand a refused turn to another model"
)
FILTERED = (
    "OpenAI's content filter stopped the answer, so the turn stopped; "
    "Athena does not hand it to another model"
)
CUT_OFF = "OpenAI's answer was cut off before it finished"
NO_CREDIT = "OpenAI says the account behind this key has no credit left"
#: The error codes that say an account has no credit: no retry helps them.
NO_CREDIT_CODES = ("insufficient_quota", "billing_hard_limit_reached")


def translate(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The turn's messages as OpenAI takes them: each as it is, a system message as `developer`."""
    out: list[dict[str, Any]] = []
    for m in messages:
        copied = dict(m)
        if copied.get("role") == "system":
            copied["role"] = "developer"
        out.append(copied)
    return out


def read_usage(raw: Any) -> Usage | None:
    """The call's usage when OpenAI reports both counts, else None: unknown stays unknown (ADR 0059)."""
    if not isinstance(raw, dict) or raw.get("prompt_tokens") is None or raw.get("completion_tokens") is None:
        return None
    details = raw.get("prompt_tokens_details")
    details = details if isinstance(details, dict) else {}
    return Usage(
        int(raw["prompt_tokens"]),
        int(raw["completion_tokens"]),
        cache_read_tokens=int(details.get("cached_tokens") or 0),
        cache_write_tokens=int(details.get("cache_write_tokens") or 0),
    )


def error_code(body: bytes | str) -> str:
    """The code (else the type) of an OpenAI error body; "" when it names none. Never its message."""
    try:
        data = json.loads(body)
    except (ValueError, TypeError):
        return ""
    error = data.get("error") if isinstance(data, dict) else None
    if not isinstance(error, dict):
        return ""
    code = error.get("code") or error.get("type") or ""
    return code if isinstance(code, str) and code.isascii() and len(code) <= 64 else ""


class OpenAiEngine:
    """OpenAI's Chat Completions on the person's key; priced from prices.py, an estimate."""

    id: EngineId = "openai_api"
    simulated = False
    cost_estimated = True
    #: The most one reply may run to, sent with every call: what a spend estimate reserves (ADR 0043).
    max_tokens = MAX_TOKENS

    def __init__(
        self,
        key: str,
        *,
        model: str = DEFAULT_MODEL,
        base_url: str = DEFAULT_BASE_URL,
        transport: httpx.BaseTransport | None = None,
        wait: Callable[[float], None] = time.sleep,
    ) -> None:
        """`wait` sleeps before a retry (tests pass one that records instead)."""
        self._key = key
        self.model = model
        self._base = base_url.rstrip("/")
        self._transport = transport
        self._wait = wait
        self._http: httpx.Client | None = None

    def __repr__(self) -> str:
        return f"OpenAiEngine(model={self.model!r}, key=***)"

    def _client(self) -> httpx.Client:
        """The engine's one client, made on first use and closed with the engine (or `close`)."""
        if self._http is None:
            self._http = http_client(self._base, timeout=TIMEOUT, transport=self._transport)
            weakref.finalize(self, self._http.close)
        return self._http

    def close(self) -> None:
        if self._http is not None:
            self._http.close()
            self._http = None

    def _headers(self) -> dict[str, str]:
        return {"Content-Type": "application/json", "Authorization": f"Bearer {self._key}"}

    def _error(self, status: int, code: str = "") -> EngineError:
        if code in NO_CREDIT_CODES:
            return EngineError(NO_CREDIT)
        if status == 404 or code == "model_not_found":
            return EngineError(f"OpenAI has no model {self.model} for this key; choose another model")
        if code == "context_length_exceeded" or status == 413:
            return EngineError(f"This conversation is too long for {self.model}")
        if status in (401, 403, 429) or status >= 500:
            return _http_error(status, WHO)
        return EngineError(f"OpenAI turned the request away ({status}{', ' + code if code else ''})")

    def _pause(self, resp: httpx.Response, attempt: int) -> float:
        """How long to wait before the same call is tried again, on the same model; or raises why it is
        not: a status no retry helps, no credit, OpenAI saying not to, the retries spent, or a wait
        longer than a turn is held for (ADR 0059)."""
        status = resp.status_code
        code = error_code(resp.content)
        error = self._error(status, code)
        if (
            not _retriable(status)
            or code in NO_CREDIT_CODES
            or resp.headers.get("x-should-retry", "").strip().lower() == "false"
        ):
            raise error
        if attempt >= RETRIES:
            raise EngineError(
                f"{error.reason} (tried {attempt + 1} times on {self.model}; Athena does not hand the "
                "turn to another model)"
            )
        asked = _retry_after(resp.headers)
        if asked is not None and asked > WAIT_MAX:
            raise EngineError(
                f"OpenAI turned the call away ({status}) and asks Athena to wait {asked:g} seconds, "
                "longer than she holds a turn; try again then. Athena does not hand the turn to another "
                "model"
            )
        return asked if asked is not None else BACKOFF[min(attempt, len(BACKOFF) - 1)]

    # -- the request ------------------------------------------------------------------------------

    def request(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> dict[str, Any]:
        """The Chat Completions body for these messages and tools, streamed with its usage."""
        body: dict[str, Any] = {
            "model": self.model,
            "messages": translate(messages),
            "max_completion_tokens": self.max_tokens,
            "stream": True,
            "stream_options": {"include_usage": True},
        }
        if tools:
            body["tools"] = tools
        return body

    # -- the answer -------------------------------------------------------------------------------

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        body = self.request(messages, tools)
        url = f"{self._base}/chat/completions"
        client = self._client()
        try:
            for attempt in range(RETRIES + 1):
                with client.stream("POST", url, json=body, headers=self._headers()) as resp:
                    if resp.status_code >= 400:  # turned away before a word: nothing has been shown
                        resp.read()
                        pause = self._pause(resp, attempt)
                    else:
                        if resp.is_redirect:
                            raise redirected(resp, WHO)
                        if "application/json" in resp.headers.get("content-type", ""):
                            yield from self._whole(json.loads(resp.read()))  # an answer not streamed
                        else:
                            yield from self._stream(resp)
                        return
                self._wait(pause)  # the same body, the same model
        except httpx.HTTPError as e:
            raise EngineError("Could not reach OpenAI") from e

    def _stream(self, resp: httpx.Response) -> Iterator[TextDelta | ToolCall | Usage]:
        calls: dict[int, dict[str, str]] = {}
        refusal: list[str] = []
        usage: Usage | None = None
        finish: str | None = None
        done = False
        for line in resp.iter_lines():
            if not line.startswith("data:"):
                continue
            payload = line[5:].strip()
            if payload == "[DONE]":
                done = True
                break
            try:
                chunk = json.loads(payload)
            except ValueError:
                continue
            if not isinstance(chunk, dict):
                continue
            if isinstance(chunk.get("error"), dict):
                code = error_code(json.dumps(chunk))
                raise EngineError(f"OpenAI stopped the answer with an error ({code or 'unknown'})")
            usage = read_usage(chunk.get("usage")) or usage  # a chunk without counts keeps the earlier
            for choice in chunk.get("choices") or []:
                if not isinstance(choice, dict):
                    continue
                finish = str(choice.get("finish_reason") or "") or finish
                step = choice.get("delta") or {}
                if step.get("content"):
                    yield TextDelta(str(step["content"]))
                if step.get("refusal"):
                    refusal.append(str(step["refusal"]))
                for tc in step.get("tool_calls") or []:
                    slot = calls.setdefault(int(tc.get("index") or 0), {"id": "", "name": "", "args": ""})
                    slot["id"] = str(tc.get("id") or slot["id"])
                    fn = tc.get("function") or {}
                    slot["name"] += str(fn.get("name") or "")
                    slot["args"] += str(fn.get("arguments") or "")
        if not done and finish is None:
            raise EngineError(CUT_OFF)
        found = [
            ToolCall(slot["id"] or mint("call_"), slot["name"], _args(slot["args"]))
            for _, slot in sorted(calls.items())
        ]
        yield from self._close(found, finish or "", bool(refusal), usage)

    def _whole(self, data: Any) -> Iterator[TextDelta | ToolCall | Usage]:
        try:
            choice = data["choices"][0]
            message = choice["message"]
        except (KeyError, IndexError, TypeError) as e:
            raise EngineError("OpenAI sent a reply Athena could not read") from e
        if message.get("content"):
            yield TextDelta(str(message["content"]))
        found = []
        for tc in message.get("tool_calls") or []:
            fn = tc.get("function") or {}
            found.append(
                ToolCall(
                    str(tc.get("id") or mint("call_")),
                    str(fn.get("name") or ""),
                    _args(str(fn.get("arguments") or "")),
                )
            )
        finish = str(choice.get("finish_reason") or "")
        yield from self._close(found, finish, bool(message.get("refusal")), read_usage(data.get("usage")))

    def _close(
        self, calls: list[ToolCall], finish: str, refused: bool, usage: Usage | None
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        """After the text: the refusal or the filter; the tool calls, or the line that says the reply
        was cut short; then the usage, when OpenAI said it."""
        if refused:
            raise EngineError(REFUSED)
        if finish == "content_filter":
            raise EngineError(FILTERED)
        if finish == "length":
            step = "; the tool call it had begun was not run" if calls else ""
            yield TextDelta(
                f"\n\n(This reply was cut off: {self.model} reached this reply's length limit "
                f"({self.max_tokens} tokens) before it finished{step}.)"
            )
        else:
            yield from calls
        if usage is not None:
            yield usage

    def probe(self) -> Probe:
        """Reads the model's card (`GET /v1/models/{model}`): the key and the model, checked without
        spending a token."""
        started = time.monotonic()
        try:
            resp = self._client().get(f"{self._base}/models/{self.model}", headers=self._headers())
            if resp.status_code >= 400:
                raise self._error(resp.status_code, error_code(resp.content))
            if resp.is_redirect:
                raise redirected(resp, WHO)
        except httpx.HTTPError:
            return {"ok": False, "error": "Could not reach OpenAI"}
        except EngineError as e:
            return {"ok": False, "error": e.reason}
        return {"ok": True, "model": self.model, "latency_ms": int((time.monotonic() - started) * 1000)}
