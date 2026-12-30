"""Reads what an answer costs while its bytes go by. It keeps numbers and the ids of tool calls, and
nothing that was said.

The shapes are those `athena.engine.claude_api` reads: `message_start` brings the input's count,
`message_delta` the final ones, which are cumulative; `error` can come in the middle of a stream."""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

from athena_trial.money import Used

#: A refusal before any output is not billed in these categories, nor in none (Anthropic's page on what
#: refusals cost, read 30 December 2026). Any other, also one that is new, counts as billed. The same list
#: as `athena.engine.claude_api.FREE_BEFORE_OUTPUT`; a test holds the two together.
FREE_BEFORE_OUTPUT = ("cyber", "cryptanalysis", "general_harms")
#: The longest line of a stream that is read; Anthropic's have some hundred characters. A longer one is
#: passed on and not understood, so its call has no figures.
LINE_BYTES = 8_000_000


def _count(usage: Any, name: str) -> int | None:
    value = usage.get(name) if isinstance(usage, dict) else None
    return value if type(value) is int and value >= 0 else None


class Meter:
    def __init__(self, now: Callable[[], float]) -> None:
        self._now = now
        self._line = bytearray()
        self._fresh: int | None = None
        self._read = self._write = 0
        self._output: int | None = None  # the final count, from `message_delta`
        self._begun = 0  # the placeholder in `message_start`
        self._free = False
        self._came = False
        self._bytes = 0  # of the answer so far
        self._hidden_s = 0.0  # time spent in thinking blocks that showed nothing
        self._thinking: dict[int, float] = {}  # those open now, by when they began
        self.failed = False  # the stream itself said that it broke
        self.ended = False  # its last event came
        self.tool_ids: tuple[str, ...] = ()

    # -- what came ------------------------------------------------------------------------------------

    @property
    def begun(self) -> bool:
        """Anthropic began to answer and said what the input counts."""
        return self._fresh is not None

    @property
    def final(self) -> Used | None:
        """The figures of the whole answer, once they came."""
        if self._fresh is None or self._output is None:
            return None
        return Used(self._fresh, self._output, self._read, self._write)

    @property
    def free(self) -> bool:
        """Refused before a word, in a way Anthropic does not bill."""
        return self._free and not self._came

    def cut(self, bytes_per_token: int, hidden_tokens_s: int, at_most: int) -> Used:
        """What an answer counts that was cut short: its input as told, its output from what came. Counted
        high rather than low, or leaving a moment before the end would be the cheap way to read."""
        hidden = self._hidden_s + sum(self._now() - began for began in self._thinking.values())
        tokens = -(-self._bytes // bytes_per_token) + int(hidden * hidden_tokens_s)
        output = min(at_most, max(self._begun, self._output or 0, tokens))
        return Used(self._fresh or 0, output, self._read, self._write)

    # -- reading --------------------------------------------------------------------------------------

    def feed(self, chunk: bytes) -> None:
        """A piece of a stream, cut anywhere."""
        self._line += chunk
        while (end := self._line.find(b"\n")) >= 0:
            line = bytes(self._line[:end]).strip()
            del self._line[: end + 1]
            if line.startswith(b"data:"):
                self._event(line[5:])
        if len(self._line) > LINE_BYTES:
            self._line.clear()

    def whole(self, body: bytes) -> None:
        """An answer that was not streamed."""
        try:
            message = json.loads(body)
        except (ValueError, RecursionError):
            return
        if not isinstance(message, dict) or not isinstance(message.get("content"), list):
            return
        blocks = [b for b in message["content"] if isinstance(b, dict)]
        self._came = any(b.get("text") or b.get("thinking") or b.get("type") == "tool_use" for b in blocks)
        self._tools(blocks)
        self._input(message.get("usage"))
        self._output = _count(message.get("usage"), "output_tokens")
        self._stopped(message)
        self.ended = True

    def _event(self, data: bytes) -> None:
        try:
            event = json.loads(data)
        except (ValueError, RecursionError):
            return
        if not isinstance(event, dict):
            return
        kind = event.get("type")
        if kind == "message_start":
            message = event.get("message")
            usage = message.get("usage") if isinstance(message, dict) else None
            self._input(usage)
            self._begun = _count(usage, "output_tokens") or 0
        elif kind == "content_block_start":
            block = event.get("content_block")
            if isinstance(block, dict):
                self._tools([block])
                if block.get("type") == "thinking":
                    self._thinking[_count(event, "index") or 0] = self._now()
        elif kind == "content_block_delta":
            self._delta(event)
        elif kind == "content_block_stop":
            if (began := self._thinking.pop(_count(event, "index") or 0, None)) is not None:
                self._hidden_s += self._now() - began
        elif kind == "message_delta":
            self._input(event.get("usage"))
            output = _count(event.get("usage"), "output_tokens")
            if output is not None:
                self._output = max(self._output or 0, output)
            self._stopped(event.get("delta"))
        elif kind == "message_stop":
            self.ended = True
        elif kind == "error":
            self.failed = True

    def _delta(self, event: dict[str, Any]) -> None:
        delta = event.get("delta")
        if not isinstance(delta, dict):
            return
        for name in ("text", "partial_json", "thinking", "signature"):
            if isinstance(said := delta.get(name), str) and said:
                self._bytes += len(said.encode("utf-8", "replace"))
                if name == "signature":  # it stands for the whole of the thinking, so its time no longer does
                    self._thinking.pop(_count(event, "index") or 0, None)
                else:
                    self._came = True

    def _input(self, usage: Any) -> None:
        fresh = _count(usage, "input_tokens")
        if fresh is not None:
            self._fresh = max(self._fresh or 0, fresh)
            self._read = max(self._read, _count(usage, "cache_read_input_tokens") or 0)
            self._write = max(self._write, _count(usage, "cache_creation_input_tokens") or 0)

    def _tools(self, blocks: list[dict[str, Any]]) -> None:
        found = tuple(str(b["id"]) for b in blocks if b.get("type") == "tool_use" and b.get("id"))
        self.tool_ids = (self.tool_ids + found)[-64:]

    def _stopped(self, said: Any) -> None:
        if isinstance(said, dict) and said.get("stop_reason") == "refusal":
            details = said.get("stop_details")
            category = details.get("category") if isinstance(details, dict) else None
            self._free = not category or category in FREE_BEFORE_OUTPUT
