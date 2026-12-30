"""What a call may ask of Anthropic: a list of what is allowed, and nothing beside it.

Whatever is not named here is refused, also a field that is new at Anthropic: it may cost something this
service does not count. Allowed is what `athena.engine.claude_api` sends, and the few things beside it
that cost tokens and nothing else. The call is read here and passed on as the very bytes that came; one
that two readers could read differently (a name twice in one object, a number that is none) is refused.

**The most the input can be** is counted here too, before anybody counted it. A token of text stands for
at least one byte of it, so a call has no more tokens than bytes. Four things could break that, and are
added: a picture, whose tokens come from its size and not from its bytes (its data is left out, and the
most a picture can be is put in); letters that grow when a text is brought into its plain form (NFKC);
tools and their inputs, which Anthropic writes out again and may write longer; and what it adds by itself.
The size of a thinking block's signature stands for its hidden thinking: about five bytes a token (est.),
the one part that rests on what was seen and not on a rule."""

from __future__ import annotations

import json
import unicodedata
from dataclasses import dataclass
from typing import Any, NoReturn

from athena_trial.money import most
from athena_trial.refusal import Refuse
from athena_trial.settings import Settings

#: The most visual tokens of one picture: the high-resolution tier, which all three models have
#: (https://platform.claude.com/docs/en/build-with-claude/vision, read 30 December 2026).
IMAGE_TOKENS = 4_784
#: What Anthropic adds: 286 tokens for the use of tools (its tool use page, read the same day), and room.
ADDED_TOKENS = 1_000
IMAGE_TYPES = ("image/jpeg", "image/png", "image/gif", "image/webp")
EFFORTS = ("low", "medium", "high", "xhigh", "max")
TOP = {"model", "max_tokens", "stream", "system", "messages", "tools", "tool_choice", "thinking"} | {
    "output_config",
    "cache_control",
}


@dataclass(frozen=True)
class Asked:
    model: str
    max_tokens: int
    stream: bool
    input_most: int  # tokens the input can have at most
    writes: bool  # something is marked to be cached, and a cache write costs more
    in_work: bool  # the messages end with tool results
    tool_ids: tuple[str, ...]  # of those results

    @property
    def cost_most(self) -> int:
        return most(self.model, self.input_most, self.max_tokens, writes=self.writes)


def _no(what: str) -> NoReturn:
    raise Refuse("not_allowed", f"The trial does not allow this call: {what}.")


def _has(value: bool, what: str) -> None:
    if not value:
        _no(what)


class _Reader:
    def __init__(self) -> None:
        self.grows = 0
        self.images = 0
        self.image_bytes = 0
        self.writes = False

    # -- the bytes ------------------------------------------------------------------------------------

    def parse(self, body: bytes) -> dict[str, Any]:
        def once(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
            made = dict(pairs)
            _has(len(made) == len(pairs), "a name comes twice in one object")
            return made

        def number(text: str) -> float:
            self.grows += max(0, len(repr(float(text))) - len(text))
            return float(text)

        def none(_text: str) -> NoReturn:
            _no("a number is not one")

        try:
            read = json.loads(
                body.decode("utf-8"), object_pairs_hook=once, parse_float=number, parse_constant=none
            )
        except (ValueError, RecursionError):
            _no("it is not JSON in UTF-8")
        _has(isinstance(read, dict), "it is not an object")
        return dict(read)

    # -- small parts ----------------------------------------------------------------------------------

    def fields(self, value: Any, allowed: str, what: str) -> dict[str, Any]:
        _has(isinstance(value, dict), f"{what} is not an object")
        _has(set(value) <= set(allowed.split()), f"{what} has a field that is not on the list")
        return dict(value)

    def text(self, value: Any, what: str) -> str:
        _has(isinstance(value, str), f"{what} is not text")
        try:
            size = len(value.encode("utf-8"))
        except UnicodeEncodeError:
            _no(f"{what} has half a letter in it")
        self.grows += max(0, len(unicodedata.normalize("NFKC", value).encode("utf-8")) - size)
        return str(value)

    def written_again(self, value: Any, what: str) -> None:
        """A tool's schema or input: counted as long as JSON can make it."""
        _has(isinstance(value, dict), f"{what} is not an object")
        try:
            short = len(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        except UnicodeEncodeError:
            _no(f"{what} has half a letter in it")
        self.grows += len(json.dumps(value, ensure_ascii=True)) - short
        self.strings(value)

    def strings(self, value: Any) -> None:
        if isinstance(value, str):
            self.text(value, "a tool")
        elif isinstance(value, dict):
            for name, item in value.items():
                self.text(name, "a tool")
                self.strings(item)
        elif isinstance(value, list):
            for item in value:
                self.strings(item)

    def flag(self, holder: dict[str, Any], name: str) -> None:
        _has(isinstance(holder.get(name, False), bool), f"{name} is not true or false")

    def cache(self, holder: dict[str, Any]) -> None:
        if holder.get("cache_control") is not None:
            mark = self.fields(holder["cache_control"], "type ttl", "cache_control")
            _has(mark.get("type") == "ephemeral", "cache_control is of an unknown type")
            _has(mark.get("ttl", "5m") in ("5m", "1h"), "cache_control has an unknown ttl")
            self.writes = True

    # -- blocks ---------------------------------------------------------------------------------------

    def block(self, value: Any, allowed: tuple[str, ...]) -> dict[str, Any]:
        kind = value.get("type") if isinstance(value, dict) else None
        if not isinstance(kind, str) or kind not in allowed:
            _no("a part of a message is of a kind that is not on the list")
        if kind == "text":
            block = self.fields(value, "type text cache_control citations", "a text")
            _has(not block.get("citations"), "a text has citations")
            self.text(block.get("text"), "a text")
        elif kind == "image":
            block = self.fields(value, "type source cache_control", "a picture")
            source = self.fields(block.get("source"), "type media_type data", "a picture's source")
            _has(source.get("type") == "base64", "a picture is not sent along")
            _has(source.get("media_type") in IMAGE_TYPES, "a picture is of an unknown type")
            data = source.get("data")
            if not isinstance(data, str) or not data.isascii():
                _no("a picture has no data")
            self.images += 1
            self.image_bytes += len(data)
        elif kind == "tool_use":
            # `caller` comes with Anthropic's own answer, which goes back to it as it was
            block = self.fields(value, "type id name input cache_control caller", "a tool's call")
            _has(block.get("caller") in (None, {"type": "direct"}), "a tool's call has another caller")
            self.text(block.get("id"), "a tool's call")
            self.text(block.get("name"), "a tool's call")
            self.written_again(block.get("input"), "a tool's input")
        elif kind == "tool_result":
            block = self.fields(value, "type tool_use_id content is_error cache_control", "a tool's result")
            self.text(block.get("tool_use_id"), "a tool's result")
            self.flag(block, "is_error")
            self.content(block.get("content", ""), ("text", "image"))
        elif kind == "thinking":
            block = self.fields(value, "type thinking signature", "a thinking block")
            self.text(block.get("thinking", ""), "a thinking block")
            self.text(block.get("signature", ""), "a thinking block")
        else:
            block = self.fields(value, "type data", "a thinking block")
            self.text(block.get("data", ""), "a thinking block")
        self.cache(block)
        return block

    def content(self, value: Any, allowed: tuple[str, ...]) -> list[dict[str, Any]]:
        if isinstance(value, str):
            self.text(value, "a message")
            return []
        _has(isinstance(value, list), "a message has no content")
        return [self.block(v, allowed) for v in value]

    def tool(self, value: Any) -> None:
        allowed = "type name description input_schema strict eager_input_streaming cache_control"
        tool = self.fields(value, allowed, "a tool")
        _has(tool.get("type", "custom") == "custom", "a tool that runs at Anthropic")
        self.text(tool.get("name"), "a tool's name")
        self.text(tool.get("description", ""), "a tool's description")
        self.written_again(tool.get("input_schema"), "a tool's schema")
        self.flag(tool, "strict")
        self.flag(tool, "eager_input_streaming")
        self.cache(tool)


BLOCKS = {
    "user": ("text", "image", "tool_result"),
    "assistant": ("text", "tool_use", "thinking", "redacted_thinking"),
}


def read(body: bytes, settings: Settings) -> Asked:
    if len(body) > settings.body_bytes:
        _no("it is too large")
    try:
        return _read(body, settings)
    except RecursionError:
        _no("it is nested too deeply")


def _read(body: bytes, settings: Settings) -> Asked:
    reader = _Reader()
    asked = reader.parse(body)
    _has(set(asked) <= TOP, "it has a field that is not on the list")

    model = asked.get("model")
    if not isinstance(model, str) or model not in settings.models:
        _no(f"the model is not one of {', '.join(settings.models)}")
    max_tokens = asked.get("max_tokens")
    if type(max_tokens) is not int or not 1 <= max_tokens <= settings.max_tokens:
        _no(f"max_tokens is not from 1 to {settings.max_tokens}")
    reader.flag(asked, "stream")
    reader.cache(asked)

    reader.content(asked.get("system", ""), ("text",))
    messages = asked.get("messages")
    if not isinstance(messages, list) or not messages:
        _no("it has no messages")
    last: list[dict[str, Any]] = []
    for value in messages:
        message = reader.fields(value, "role content", "a message")
        role = message.get("role")
        if not isinstance(role, str) or role not in BLOCKS:
            _no("a message is from nobody on the list")
        last = reader.content(message.get("content"), BLOCKS[role])

    tools = asked.get("tools", [])
    _has(isinstance(tools, list), "tools is not a list")
    for tool in tools:
        reader.tool(tool)
    if "tool_choice" in asked:
        choice = reader.fields(asked["tool_choice"], "type disable_parallel_tool_use", "tool_choice")
        _has(choice.get("type") in ("auto", "none"), "tool_choice is not auto or none")
        reader.flag(choice, "disable_parallel_tool_use")
    if "thinking" in asked:
        thinking = reader.fields(asked["thinking"], "type display", "thinking")
        _has(thinking.get("type") == "adaptive", "thinking is not adaptive")
        _has(thinking.get("display", "omitted") in ("omitted", "summarized"), "thinking is shown otherwise")
    if "output_config" in asked:
        config = reader.fields(asked["output_config"], "effort", "output_config")
        _has(config.get("effort", "low") in EFFORTS, "effort is not on the list")

    results = [str(b["tool_use_id"]) for b in last if b["type"] == "tool_result"]
    text_bytes = len(body) - reader.image_bytes + reader.grows
    return Asked(
        model=model,
        max_tokens=max_tokens,
        stream=bool(asked.get("stream", False)),
        input_most=text_bytes + reader.images * IMAGE_TOKENS + ADDED_TOKENS,
        writes=reader.writes,
        in_work=bool(results),
        tool_ids=tuple(results),
    )
