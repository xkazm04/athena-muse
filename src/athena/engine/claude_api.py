"""The Claude API: Anthropic's Messages API (`POST /v1/messages`), streamed, over httpx, on the person's
own Anthropic key (ADR 0033 as amended, ADR 0034). No SDK: the daemon's only HTTP client is httpx.

The turn speaks Chat Completions shapes (OpenAI-style messages and function tools, as Muse and the
local model take them); this module translates them both ways. A system message becomes the `system`
field; an assistant message's `tool_calls` become `tool_use` blocks; each `role: "tool"` message
becomes a `tool_result` block in a user message; a function tool's `parameters` become its
`input_schema`. Back the other way: text deltas, one ToolCall per `tool_use` block (its input from the
`input_json_delta` fragments), and the usage of the call.

The current Claude models think by default, and a thinking block must come back unchanged within the
tool loop that produced it. The turn hands back only text and tool calls, so the engine keeps each
reply's blocks, keyed by its tool calls' ids, and sends them back verbatim when the turn replays that
reply with its results. Earlier turns reach the engine as stored text and carry no thinking: blocks
may be left out from the front of a history, never from the middle.

A refusal (`stop_reason: "refusal"`) stops the turn in plain words. Athena does not ask the API to
re-run a refused request on another model (server-side fallbacks): that would switch the model behind
the person's back (ADR 0032) and price the call wrongly.

Failing closed (ADR 0059):
- usage the API did not report is unknown (no Usage), never zero, so the spend estimate stands;
- a call the API turned away before answering (429, 529, 5xx) is tried again at most RETRIES times,
  on the same model, after the wait the API asks for (`retry-after-ms`, `retry-after`) or a short
  backoff; never when it says `x-should-retry: false`, never once words have streamed, and never on
  another model;
- a reply cut at its length limit ends with a line that says so, and runs none of its tool calls;
- one HTTP client serves the engine, and the replies kept for their thinking are pruned to the live
  tool loop's and at most SAID_MAX others.
"""

from __future__ import annotations

import base64
import copy
import json
import math
import time
import weakref
from collections.abc import Callable, Iterable, Iterator
from dataclasses import replace
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from athena.clock import mint
from athena.contracts import EngineId, Probe
from athena.engine import EngineError, TextDelta, ToolCall, Usage, ending
from athena.engine.cli import pause as wait_for
from athena.engine.cli import report, under
from athena.engine.cli import watched as unstopped
from athena.engine.meta import _http_error, http_client, redirected

DEFAULT_BASE_URL = "https://api.anthropic.com"
DEFAULT_MODEL = "claude-sonnet-5-5"
API_VERSION = "2026-10-21"
#: Room for thinking as well as the reply: thinking counts toward `max_tokens` even when not shown.
MAX_TOKENS = 16000
#: A thinking model can be quiet for a while before its first words.
TIMEOUT = (10.0, 120.0, 120.0, 120.0)
#: Stop reasons that cut the reply short: a tool call in it may be cut too, so none is run.
CUT_SHORT = ("max_tokens", "model_context_window_exceeded")
#: How many more times a call the API turned away before answering is tried, on the same model.
RETRIES = 2
#: The wait before each retry when the API names none, in seconds.
BACKOFF = (1.0, 2.0)
#: The longest wait a turn is held for; when the API asks for longer, the turn stops and says so.
WAIT_MAX = 20.0
#: A refusal with no output is not billed in these categories, nor with none (Anthropic's refusals
#: pricing page, read 2026-12-23: `bio`, `frontier_llm` and `reasoning_extraction` are billed). A category
#: not named here is taken as billed, so a cap is never passed unseen.
FREE_BEFORE_OUTPUT = ("cyber", "cryptanalysis", "general_harms")
#: Characters a token, for the words that came before a stream broke (as `spend` estimates them).
CHARS_PER_TOKEN = 4
#: Replies kept for their thinking beyond the live tool loop's (a replay reuses an engine).
SAID_MAX = 32
WHO = "Anthropic"


def _text_of(content: Any) -> str:
    """A message's text: a string, or the text parts of an OpenAI-style content list."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(
            str(part.get("text") or "")
            for part in content
            if isinstance(part, dict) and part.get("type") == "text"
        )
    return ""


def _args(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    try:
        value = json.loads(raw) if isinstance(raw, str) and raw.strip() else {}
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def tool_spec(spec: dict[str, Any]) -> dict[str, Any]:
    """A Chat Completions function tool as the Messages API declares it."""
    fn = spec.get("function") if spec.get("type") == "function" else spec
    fn = fn if isinstance(fn, dict) else {}
    out: dict[str, Any] = {
        "name": str(fn.get("name") or ""),
        "input_schema": fn.get("parameters") or {"type": "object", "properties": {}},
    }
    if fn.get("description"):
        out["description"] = str(fn["description"])
    return out


def _input_tokens(usage: dict[str, Any]) -> int:
    """Every input token the call read, cached or not (its cached parts: `_cached`)."""
    return sum(
        int(usage.get(k) or 0)
        for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")
    )


def _cached(usage: dict[str, Any]) -> tuple[int, int]:
    """The input tokens the prompt cache served and wrote, as the API counts them (0 when it does not
    say): priced at their own rates (ADR 0062)."""
    return int(usage.get("cache_read_input_tokens") or 0), int(usage.get("cache_creation_input_tokens") or 0)


def _too_long(body: bytes | str) -> bool:
    """A 400 for a prompt past the model's context window, as Anthropic's context-windows page words it."""
    try:
        data = json.loads(body)
    except (ValueError, TypeError):
        return False
    error = data.get("error") if isinstance(data, dict) else None
    return (
        isinstance(error, dict)
        and error.get("type") == "invalid_request_error"
        and "prompt is too long" in str(error.get("message") or "").lower()
    )


def _retriable(status: int) -> bool:
    """Turned away before any answer: rate limited, overloaded, or a server error."""
    return status in (429, 529) or 500 <= status < 600


def _retry_after(headers: httpx.Headers) -> float | None:
    """The wait the API asks for, in seconds: `retry-after-ms`, else `retry-after` (seconds or an HTTP
    date); None when it names none Athena can read."""
    try:
        if headers.get("retry-after-ms"):
            return max(0.0, float(headers["retry-after-ms"]) / 1000)
    except ValueError:
        pass
    raw = headers.get("retry-after", "").strip()
    if not raw:
        return None
    try:
        return max(0.0, float(raw))
    except ValueError:
        pass
    try:
        when = parsedate_to_datetime(raw)
    except (TypeError, ValueError):
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=UTC)
    return max(0.0, (when - datetime.now(UTC)).total_seconds())


def _known_usage(usage: Any) -> Usage | None:
    """The usage of an unstreamed reply, when it says both counts; None (unknown) otherwise."""
    if not isinstance(usage, dict) or usage.get("input_tokens") is None or usage.get("output_tokens") is None:
        return None
    read, wrote = _cached(usage)
    return Usage(
        _input_tokens(usage), int(usage["output_tokens"]), cache_read_tokens=read, cache_write_tokens=wrote
    )


def _category(said: Any) -> str:
    """The refusal's `stop_details.category`, "" when it names none."""
    details = said.get("stop_details") if isinstance(said, dict) else None
    return str(details.get("category") or "") if isinstance(details, dict) else ""


def _events(lines: Iterable[str]) -> Iterator[tuple[str, dict[str, Any]]]:
    """The server-sent events of a stream, as (type, payload)."""
    event = ""
    for line in lines:
        if line.startswith("event:"):
            event = line[6:].strip()
            continue
        if not line.startswith("data:"):
            continue
        try:
            payload = json.loads(line[5:].strip())
        except ValueError:
            continue
        if isinstance(payload, dict):
            yield str(payload.get("type") or event), payload


class ClaudeApiEngine:
    """Claude over Anthropic's Messages API, on the person's key; priced from prices.py, an estimate."""

    id: EngineId = "claude_api"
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
        wait: Callable[[float], None] | None = None,
    ) -> None:
        """`wait` sleeps before a retry (tests pass one that records instead)."""
        self._key = key
        self.model = model
        self._base = base_url.rstrip("/")
        self._transport = transport
        self._wait = wait
        self._http: httpx.Client | None = None
        #: Each reply that called tools, as the API sent it (thinking included), by its calls' ids,
        #: oldest first.
        self._said: dict[tuple[str, ...], list[dict[str, Any]]] = {}
        #: The kept replies the latest request sent back: its tool loop's, never pruned.
        self._live: set[tuple[str, ...]] = set()

    def __repr__(self) -> str:
        return f"ClaudeApiEngine(model={self.model!r}, key=***)"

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
        return {
            "content-type": "application/json",
            "x-api-key": self._key,
            "anthropic-version": API_VERSION,
        }

    def _unreachable(self) -> EngineError:
        return EngineError("Could not reach Anthropic")

    def _error(self, status: int, body: bytes | str = "") -> EngineError:
        if status == 413 or (status == 400 and _too_long(body)):
            return ending.too_long(self.model)
        if status == 402:
            return EngineError("Anthropic says the account behind this key has no credit left")
        if status == 404:
            return ending.no_model(WHO, self.model)
        if status == 529:
            return EngineError("Anthropic is overloaded; try again in a minute")
        return _http_error(status, "Anthropic")

    def _pause(self, resp: httpx.Response, attempt: int) -> float:
        """How long to wait before trying a call the API turned away again, on the same model; or
        raises the reason it is not tried again: a status no retry helps, the API saying not to, the
        retries spent, or a wait longer than a turn is held for (ADR 0059)."""
        status = resp.status_code
        error = self._error(status, resp.content)
        if not _retriable(status) or resp.headers.get("x-should-retry", "").strip().lower() == "false":
            raise error
        if attempt >= RETRIES:
            raise EngineError(
                f"{error.reason} (tried {attempt + 1} times on {self.model}; Athena does not hand the "
                "turn to another model)"
            )
        asked = _retry_after(resp.headers)
        if asked is not None and asked > WAIT_MAX:
            raise EngineError(
                f"Anthropic turned the call away ({status}) and asks Athena to wait {asked:g} seconds, "
                "longer than she holds a turn; try again then. Athena does not hand the turn to another "
                "model"
            )
        return asked if asked is not None else BACKOFF[min(attempt, len(BACKOFF) - 1)]

    def _cut_note(self, stop: str, began_a_call: bool) -> str:
        """The line a reply cut short ends with, so the person knows it did not finish."""
        why = (
            f"Claude reached this reply's length limit ({self.max_tokens} tokens)"
            if stop == "max_tokens"
            else "the conversation filled the model's context window"
        )
        return ending.cut_note(why, began_a_call)

    def _stream_error(self, error: Any) -> EngineError:
        kind = str(error.get("type") or "") if isinstance(error, dict) else ""
        if kind == "overloaded_error":
            return EngineError("Anthropic is overloaded; try again in a minute")
        if kind == "rate_limit_error":
            return EngineError("Anthropic is rate limiting; try again in a minute")
        return ending.errored(WHO, kind)

    # -- the request ------------------------------------------------------------------------------

    def request(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> dict[str, Any]:
        """The Messages API body for these Chat Completions messages and tools."""
        system, turns = self._translate(messages)
        body: dict[str, Any] = {"model": self.model, "max_tokens": self.max_tokens, "messages": turns}
        if system:
            body["system"] = system
        if tools:
            body["tools"] = [tool_spec(t) for t in tools]
        return body

    def _translate(self, messages: list[dict[str, Any]]) -> tuple[str, list[dict[str, Any]]]:
        system: list[str] = []
        out: list[dict[str, Any]] = []
        live: set[tuple[str, ...]] = set()

        def add(role: str, blocks: list[dict[str, Any]]) -> None:
            if not blocks:
                return
            if out and out[-1]["role"] == role:  # two in a row of one role are one turn
                out[-1]["content"].extend(blocks)
            else:
                out.append({"role": role, "content": blocks})

        for m in messages:
            role = m.get("role")
            if role == "system":
                text = _text_of(m.get("content"))
                if text.strip():
                    system.append(text)
            elif role == "tool":
                call_id = str(m.get("tool_call_id") or "")
                result: dict[str, Any] = {"type": "tool_result", "tool_use_id": call_id}
                text = _text_of(m.get("content"))
                if text:
                    result["content"] = text
                add("user", [result])
            elif role == "assistant":
                add("assistant", self._assistant(m, live))
            else:
                text = _text_of(m.get("content"))
                if text.strip():
                    add("user", [{"type": "text", "text": text}])
        while out and out[0]["role"] == "assistant":  # a history window that opens on Athena's line
            out.pop(0)
        self._live = {key for key in live if key in self._said}
        return "\n\n".join(system), out

    def _assistant(self, m: dict[str, Any], live: set[tuple[str, ...]]) -> list[dict[str, Any]]:
        calls = [c for c in m.get("tool_calls") or [] if isinstance(c, dict)]
        if calls:
            key = tuple(str(c.get("id") or "") for c in calls)
            live.add(key)
            kept = self._said.get(key)
            if kept is not None:  # the reply as the API sent it, thinking and all
                return copy.deepcopy(kept)
        blocks: list[dict[str, Any]] = []
        text = _text_of(m.get("content"))
        if text.strip():
            blocks.append({"type": "text", "text": text})
        for c in calls:
            fn = c.get("function") or {}
            blocks.append(
                {
                    "type": "tool_use",
                    "id": str(c.get("id") or mint("toolu_")),
                    "name": str(fn.get("name") or ""),
                    "input": _args(fn.get("arguments")),
                }
            )
        return blocks

    # -- the answer -------------------------------------------------------------------------------

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        return under(self._complete(messages, tools))

    def see(self, picture: bytes, mime: str, system: str, words: str) -> Iterator[TextDelta | Usage]:
        """One call with a picture before the words, and no tools (ADR 0139). Untried on the real API."""
        body = self.request([{"role": "system", "content": system}, {"role": "user", "content": words}], [])
        source = {"type": "base64", "media_type": mime, "data": base64.b64encode(picture).decode("ascii")}
        body["messages"][0]["content"].insert(0, {"type": "image", "source": source})
        return under(p for p in self._sent(body) if not isinstance(p, ToolCall))

    def _complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        return self._sent(self.request(messages, tools))

    def _sent(self, body: dict[str, Any]) -> Iterator[TextDelta | ToolCall | Usage]:
        body["stream"] = True
        url = f"{self._base}/v1/messages"
        client = self._client()
        began = False  # the answer started: a loss from here on is a cut, not an unreachable server
        try:
            for attempt in range(RETRIES + 1):
                with client.stream("POST", url, json=body, headers=self._headers()) as resp:
                    if resp.status_code >= 400:  # turned away before a word: nothing has been shown
                        resp.read()
                        seconds = self._pause(resp, attempt)
                    else:
                        if resp.is_redirect:
                            raise redirected(resp, "Anthropic")
                        began = True
                        if "application/json" in resp.headers.get("content-type", ""):  # not streamed
                            yield from self._whole(ending.read_json(resp.read(), WHO))
                        else:
                            yield from self._stream(resp)
                        return
                wait_for(seconds, self._wait)  # the same body, the same model
        except httpx.HTTPError as e:
            raise (ending.cut_off(WHO) if began else self._unreachable()) from e

    def _stream(self, resp: httpx.Response) -> Iterator[TextDelta | ToolCall | Usage]:
        blocks: dict[int, dict[str, Any]] = {}
        partial: dict[int, list[str]] = {}
        # Unknown until the API says (ADR 0059); the start's output count is a placeholder, the final
        # one comes with `message_delta`.
        input_tokens: int | None = None
        output_tokens: int | None = None
        read = wrote = 0  # of the input, what the prompt cache served and wrote (counts are cumulative)
        stop = category = answered = ""
        finished = False
        came = 0  # characters of output so far, thinking and tool input included

        def so_far() -> None:
            """What is known now, so a stream that breaks or is stopped books it."""
            if input_tokens is not None:
                words = math.ceil(came / CHARS_PER_TOKEN)
                report(
                    Usage(
                        input_tokens,
                        max(words, output_tokens or 0),
                        cache_read_tokens=read,
                        cache_write_tokens=wrote,
                    )
                )

        for kind, data in _events(unstopped(resp.iter_lines())):
            if kind == "message_start":
                message = data.get("message") or {}
                answered = str(message.get("model") or "")
                usage = message.get("usage") or {}
                if usage.get("input_tokens") is not None:
                    input_tokens = _input_tokens(usage)
                    read, wrote = _cached(usage)
                    so_far()
            elif kind == "content_block_start":
                blocks[int(data.get("index") or 0)] = dict(data.get("content_block") or {})
            elif kind == "content_block_delta":
                index = int(data.get("index") or 0)
                delta = data.get("delta") or {}
                if index not in blocks:
                    continue
                block = blocks[index]
                step = delta.get("type")
                came += sum(len(str(delta.get(k) or "")) for k in ("text", "partial_json", "thinking"))
                so_far()
                if step == "text_delta":
                    text = str(delta.get("text") or "")
                    block["text"] = str(block.get("text") or "") + text
                    if text:
                        yield TextDelta(text)
                elif step == "input_json_delta":
                    partial.setdefault(index, []).append(str(delta.get("partial_json") or ""))
                elif step == "thinking_delta":
                    block["thinking"] = str(block.get("thinking") or "") + str(delta.get("thinking") or "")
                elif step == "signature_delta":
                    block["signature"] = str(block.get("signature") or "") + str(delta.get("signature") or "")
            elif kind == "content_block_stop":
                index = int(data.get("index") or 0)
                if index in partial and index in blocks:
                    blocks[index]["input"] = _args("".join(partial.pop(index)))
            elif kind == "message_delta":
                stop = str((data.get("delta") or {}).get("stop_reason") or stop)
                category = _category(data.get("delta")) or category
                usage = data.get("usage") or {}
                if usage.get("output_tokens") is not None:
                    output_tokens = int(usage["output_tokens"])
                if usage.get("input_tokens") is not None:
                    input_tokens = max(input_tokens or 0, _input_tokens(usage))
                    cached = _cached(usage)
                    read, wrote = max(read, cached[0]), max(wrote, cached[1])
            elif kind == "message_stop":
                finished = True
                break
            elif kind == "error":
                raise self._stream_error(data.get("error"))
        if not finished:
            raise ending.cut_off(WHO)
        known = (
            None
            if input_tokens is None or output_tokens is None
            else Usage(
                input_tokens,
                output_tokens,
                cache_read_tokens=read,
                cache_write_tokens=wrote,
                model=answered or None,
            )
        )
        yield from self._close([blocks[i] for i in sorted(blocks)], stop, known, category, came > 0)

    def _whole(self, data: Any) -> Iterator[TextDelta | ToolCall | Usage]:
        if not isinstance(data, dict) or not isinstance(data.get("content"), list):
            raise ending.unreadable(WHO)
        blocks = [dict(b) for b in data["content"] if isinstance(b, dict)]
        for block in blocks:
            if block.get("type") == "text" and block.get("text"):
                yield TextDelta(str(block["text"]))
        came = any(b.get("text") or b.get("thinking") or b.get("type") == "tool_use" for b in blocks)
        stop = str(data.get("stop_reason") or "")
        known = _known_usage(data.get("usage"))
        if known is not None:
            known = replace(known, model=str(data.get("model") or "") or None)
        yield from self._close(blocks, stop, known, _category(data), came)

    def _close(
        self, blocks: list[dict[str, Any]], stop: str, usage: Usage | None, category: str, came: bool
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        """After the text: the refusal; the tool calls (kept with the reply for its replay), or the line
        that says the reply was cut short; then the usage, when the API said it."""
        if stop == "refusal":
            # a refusal reports its usage whether or not it is billed: booked as the pricing page bills it
            if not came and (not category or category in FREE_BEFORE_OUTPUT):
                yield replace(usage or Usage(0, 0), cost_usd=0.0)
            elif usage is not None:
                yield usage
            raise ending.Told("engines.answer.refused.claude")
        kept = [b for b in blocks if not (b.get("type") == "text" and not b.get("text"))]
        calls = [b for b in kept if b.get("type") == "tool_use"]
        if stop in CUT_SHORT:
            yield TextDelta(self._cut_note(stop, bool(calls)))
        elif calls:
            for call in calls:
                call["input"] = _args(call.get("input"))
                call.setdefault("id", mint("toolu_"))
            key = tuple(str(c["id"]) for c in calls)
            self._said[key] = copy.deepcopy(kept)
            self._live.add(key)  # the loop's newest reply: the next request sends it back
            self._prune()
            for call in calls:
                yield ToolCall(str(call["id"]), str(call.get("name") or ""), dict(call["input"]))
        if usage is not None:
            yield usage

    def _prune(self) -> None:
        """Drops the oldest kept replies past SAID_MAX, never one the latest request sent back."""
        for key in list(self._said):
            if len(self._said) <= SAID_MAX:
                return
            if key not in self._live:
                del self._said[key]

    def probe(self) -> Probe:
        """Reads the model's card (`GET /v1/models/{model}`): the key and the model, checked without
        spending a token."""
        started = time.monotonic()
        try:
            resp = self._client().get(f"{self._base}/v1/models/{self.model}", headers=self._headers())
            if resp.status_code >= 400:
                raise self._error(resp.status_code)
            if resp.is_redirect:
                raise redirected(resp, "Anthropic")
        except httpx.HTTPError:
            return {"ok": False, "error": "Could not reach Anthropic"}
        except EngineError as e:
            return {"ok": False, "error": e.reason}
        return {"ok": True, "model": self.model, "latency_ms": int((time.monotonic() - started) * 1000)}
