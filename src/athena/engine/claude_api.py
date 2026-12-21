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
"""

from __future__ import annotations

import copy
import json
import time
from collections.abc import Iterator
from typing import Any

import httpx

from athena.clock import mint
from athena.contracts import EngineId, Probe
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.engine.meta import _http_error, http_client, redirected

DEFAULT_BASE_URL = "https://api.anthropic.com"
DEFAULT_MODEL = "claude-sonnet-5-5"
API_VERSION = "2026-10-21"
#: Room for thinking as well as the reply: thinking counts toward `max_tokens` even when not shown.
MAX_TOKENS = 16000
#: A thinking model can be quiet for a while before its first words.
TIMEOUT = httpx.Timeout(120.0, connect=10.0)
#: Stop reasons that cut the reply short: a tool call in it may be cut too, so none is run.
CUT_SHORT = ("max_tokens", "model_context_window_exceeded")
REFUSED = (
    "Claude declined to go on with this, so the turn stopped; "
    "Athena does not hand a refused turn to another model"
)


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
    """Every input token the call read, cached or not (priced at the input rate: an estimate)."""
    return sum(
        int(usage.get(k) or 0)
        for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")
    )


def _events(resp: httpx.Response) -> Iterator[tuple[str, dict[str, Any]]]:
    """The server-sent events of a stream, as (type, payload)."""
    event = ""
    for line in resp.iter_lines():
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
    ) -> None:
        self._key = key
        self.model = model
        self._base = base_url.rstrip("/")
        self._transport = transport
        #: Each reply that called tools, as the API sent it (thinking included), by its calls' ids.
        self._said: dict[tuple[str, ...], list[dict[str, Any]]] = {}

    def __repr__(self) -> str:
        return f"ClaudeApiEngine(model={self.model!r}, key=***)"

    def _client(self) -> httpx.Client:
        return http_client(self._base, timeout=TIMEOUT, transport=self._transport)

    def _headers(self) -> dict[str, str]:
        return {
            "content-type": "application/json",
            "x-api-key": self._key,
            "anthropic-version": API_VERSION,
        }

    def _error(self, status: int) -> EngineError:
        if status == 402:
            return EngineError("Anthropic says the account behind this key has no credit left")
        if status == 404:
            return EngineError(f"Anthropic has no model {self.model} for this key; check ATHENA_MODEL")
        if status == 413:
            return EngineError("This conversation is too long for the Claude API")
        if status == 529:
            return EngineError("Anthropic is overloaded; try again in a minute")
        return _http_error(status, "Anthropic")

    def _stream_error(self, error: Any) -> EngineError:
        kind = str(error.get("type") or "") if isinstance(error, dict) else ""
        if kind == "overloaded_error":
            return EngineError("Anthropic is overloaded; try again in a minute")
        if kind == "rate_limit_error":
            return EngineError("Anthropic is rate limiting; try again in a minute")
        return EngineError(f"Anthropic stopped the answer with an error ({kind or 'unknown'})")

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
                add("assistant", self._assistant(m))
            else:
                text = _text_of(m.get("content"))
                if text.strip():
                    add("user", [{"type": "text", "text": text}])
        while out and out[0]["role"] == "assistant":  # a history window that opens on Athena's line
            out.pop(0)
        return "\n\n".join(system), out

    def _assistant(self, m: dict[str, Any]) -> list[dict[str, Any]]:
        calls = [c for c in m.get("tool_calls") or [] if isinstance(c, dict)]
        if calls:
            kept = self._said.get(tuple(str(c.get("id") or "") for c in calls))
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
        body = self.request(messages, tools)
        body["stream"] = True
        url = f"{self._base}/v1/messages"
        try:
            with (
                self._client() as client,
                client.stream("POST", url, json=body, headers=self._headers()) as resp,
            ):
                if resp.status_code >= 400:
                    resp.read()
                    raise self._error(resp.status_code)
                if resp.is_redirect:
                    raise redirected(resp, "Anthropic")
                if "application/json" in resp.headers.get("content-type", ""):
                    yield from self._whole(json.loads(resp.read()))  # an answer that was not streamed
                else:
                    yield from self._stream(resp)
        except httpx.HTTPError as e:
            raise EngineError("Could not reach Anthropic") from e

    def _stream(self, resp: httpx.Response) -> Iterator[TextDelta | ToolCall | Usage]:
        blocks: dict[int, dict[str, Any]] = {}
        partial: dict[int, list[str]] = {}
        input_tokens = output_tokens = 0
        stop = ""
        finished = False
        for kind, data in _events(resp):
            if kind == "message_start":
                usage = (data.get("message") or {}).get("usage") or {}
                input_tokens = _input_tokens(usage)
                output_tokens = int(usage.get("output_tokens") or 0)
            elif kind == "content_block_start":
                blocks[int(data.get("index") or 0)] = dict(data.get("content_block") or {})
            elif kind == "content_block_delta":
                index = int(data.get("index") or 0)
                delta = data.get("delta") or {}
                if index not in blocks:
                    continue
                block = blocks[index]
                step = delta.get("type")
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
                usage = data.get("usage") or {}
                if usage.get("output_tokens") is not None:
                    output_tokens = int(usage["output_tokens"])
                if usage.get("input_tokens") is not None:
                    input_tokens = max(input_tokens, _input_tokens(usage))
            elif kind == "message_stop":
                finished = True
                break
            elif kind == "error":
                raise self._stream_error(data.get("error"))
        if not finished:
            raise EngineError("Anthropic's answer was cut off before it finished")
        yield from self._close([blocks[i] for i in sorted(blocks)], stop, Usage(input_tokens, output_tokens))

    def _whole(self, data: Any) -> Iterator[TextDelta | ToolCall | Usage]:
        if not isinstance(data, dict) or not isinstance(data.get("content"), list):
            raise EngineError("Anthropic sent a reply Athena could not read")
        blocks = [dict(b) for b in data["content"] if isinstance(b, dict)]
        for block in blocks:
            if block.get("type") == "text" and block.get("text"):
                yield TextDelta(str(block["text"]))
        usage: dict[str, Any] = data["usage"] if isinstance(data.get("usage"), dict) else {}
        yield from self._close(
            blocks,
            str(data.get("stop_reason") or ""),
            Usage(_input_tokens(usage), int(usage.get("output_tokens") or 0)),
        )

    def _close(
        self, blocks: list[dict[str, Any]], stop: str, usage: Usage
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        """After the text: the refusal, or the tool calls (kept with the reply for its replay), then usage."""
        if stop == "refusal":
            raise EngineError(REFUSED)
        kept = [b for b in blocks if not (b.get("type") == "text" and not b.get("text"))]
        calls = [b for b in kept if b.get("type") == "tool_use"]
        if calls and stop not in CUT_SHORT:
            for call in calls:
                call["input"] = _args(call.get("input"))
                call.setdefault("id", mint("toolu_"))
            self._said[tuple(str(c["id"]) for c in calls)] = copy.deepcopy(kept)
            for call in calls:
                yield ToolCall(str(call["id"]), str(call.get("name") or ""), dict(call["input"]))
        yield usage

    def probe(self) -> Probe:
        """Reads the model's card (`GET /v1/models/{model}`): the key and the model, checked without
        spending a token."""
        started = time.monotonic()
        try:
            with self._client() as client:
                resp = client.get(f"{self._base}/v1/models/{self.model}", headers=self._headers())
            if resp.status_code >= 400:
                raise self._error(resp.status_code)
            if resp.is_redirect:
                raise redirected(resp, "Anthropic")
        except httpx.HTTPError:
            return {"ok": False, "error": "Could not reach Anthropic"}
        except EngineError as e:
            return {"ok": False, "error": e.reason}
        return {"ok": True, "model": self.model, "latency_ms": int((time.monotonic() - started) * 1000)}
