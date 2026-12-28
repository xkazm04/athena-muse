"""How an answer from an HTTP engine ended, and the words for it (ADR NEXT-p): what the three engines
share so that none reads a cut, filtered, refused or dropped answer as finished.

Chat Completions (Muse, the local model, OpenAI) is read here whole, streamed or not. A tool call cut
short never runs: not at a length limit, not on a filter or a refusal, not when the stream broke, and not
when a server that names no finish reason sent half its arguments. A sentence the window shows carries
its code (`athena.codes`, `engines.*`)."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field, replace
from typing import Any

from athena.clock import mint
from athena.codes import phrase, said
from athena.contracts import Phrase, PhraseValue
from athena.engine import EngineError, TextDelta, ToolCall, Usage

LOCAL = "the local model"
#: How much of a provider's own message a reason quotes.
WORDS_MAX = 200


class Told(EngineError):
    """An EngineError whose words have a code, for the window to say in the person's language."""

    def __init__(self, code: str, /, **values: PhraseValue) -> None:
        words = said(code, **values)
        super().__init__(words.text)
        self.code: Phrase = words.code


def named(who: str) -> PhraseValue:
    """Who answers, as a value: a provider's name as it is, the local model in the reader's language."""
    return phrase("engines.who.local") if who == LOCAL else who


def cut_off(who: str) -> Told:
    return Told("engines.answer.cut_off", who=named(who))


def filtered(who: str) -> Told:
    return Told("engines.answer.filtered", who=named(who))


def refused(who: str) -> Told:
    return Told("engines.answer.refused", who=named(who))


def errored(who: str, kind: str) -> Told:
    return Told("engines.answer.errored", who=named(who), kind=kind or "unknown")


def unreadable(who: str) -> Told:
    return Told("engines.answer.unreadable", who=named(who))


def too_long(model: str) -> Told:
    return Told("engines.too_long", model=model)


def no_model(who: str, model: str) -> Told:
    return Told("engines.no_model", who=named(who), model=model)


def cut_note(why: str, began_a_call: bool) -> str:
    """The line a reply cut short ends with, so the person knows it did not finish."""
    step = "; the tool call it had begun was not run" if began_a_call else ""
    return f"\n\n(This reply was cut off: {why} before it finished{step}.)"


def read_json(raw: bytes, who: str) -> Any:
    """A body that says it is JSON, as JSON; an EngineError in words when it is not."""
    try:
        return json.loads(raw)
    except ValueError as e:
        raise unreadable(who) from e


def provider_message(body: str | bytes) -> str:
    """The message an error body names (`error.message`, `error` or `message`), "" for none."""
    try:
        data = json.loads(body)
    except (ValueError, TypeError):
        return ""
    if not isinstance(data, dict):
        return ""
    error = data.get("error")
    if isinstance(error, dict):
        error = error.get("message")
    found = error if isinstance(error, str) else data.get("message")
    return found if isinstance(found, str) else ""


def their_words(who: str, status: int, body: str, key: str | None) -> Told | None:
    """The refusal with the provider's own message beside it, bounded, on one line, printable and without
    the key; None when the body names no message."""
    words = provider_message(body)
    if key:
        words = words.replace(key, "***")
    words = " ".join("".join(c if c.isprintable() else " " for c in words).split())
    if not words:
        return None
    if len(words) > WORDS_MAX:
        words = words[: WORDS_MAX - 1].rstrip() + "…"
    return Told("engines.their_words", who=named(who), status=status, words=words)


def error_kind(error: Any) -> str:
    """The code (else the type) an error object names, "" when none; never its message."""
    if not isinstance(error, dict):
        return ""
    code = error.get("code") or error.get("type") or ""
    return code if isinstance(code, str) and code.isascii() and len(code) <= 64 else ""


# --- Chat Completions ----------------------------------------------------------------------------------


@dataclass
class Chat:
    """What one Chat Completions reply held beside its words, filled as it is read."""

    calls: list[tuple[str, str, str]] = field(default_factory=list)  # id, name, arguments as sent
    usage: Usage | None = None
    finish: str = ""
    refused: bool = False
    model: str | None = None  # who answered, as the provider names it


Count = Callable[[Any], Usage | None]


def chat_stream(lines: Iterator[str], who: str, count: Count, got: Chat) -> Iterator[TextDelta]:
    """The words of a streamed reply, `got` filled with the rest. Raises on an error chunk, and when the
    stream ends with neither a finish reason nor `[DONE]`."""
    slots: dict[int, dict[str, str]] = {}
    done = False
    for line in lines:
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
        if chunk.get("error"):
            raise errored(who, error_kind(chunk["error"]))
        got.model = str(chunk.get("model") or "") or got.model
        got.usage = count(chunk.get("usage")) or got.usage  # a chunk without counts keeps the earlier
        for choice in chunk.get("choices") or []:
            if not isinstance(choice, dict):
                continue
            got.finish = str(choice.get("finish_reason") or "") or got.finish
            step = choice.get("delta") or {}
            if step.get("content"):
                yield TextDelta(str(step["content"]))
            if step.get("refusal"):
                got.refused = True
            for tc in step.get("tool_calls") or []:
                slot = slots.setdefault(int(tc.get("index") or 0), {"id": "", "name": "", "args": ""})
                slot["id"] = str(tc.get("id") or slot["id"])
                fn = tc.get("function") or {}
                slot["name"] += str(fn.get("name") or "")
                slot["args"] += str(fn.get("arguments") or "")
    if not done and not got.finish:
        raise cut_off(who)
    got.calls = [(s["id"], s["name"], s["args"]) for _, s in sorted(slots.items())]


def chat_whole(data: Any, who: str, count: Count, got: Chat) -> Iterator[TextDelta]:
    """The same for a reply that came in one piece."""
    try:
        choice = data["choices"][0]
        message = dict(choice["message"])
    except (KeyError, IndexError, TypeError, ValueError) as e:
        raise unreadable(who) from e
    if message.get("content"):
        yield TextDelta(str(message["content"]))
    for tc in message.get("tool_calls") or []:
        fn = tc.get("function") or {}
        got.calls.append((str(tc.get("id") or ""), str(fn.get("name") or ""), str(fn.get("arguments") or "")))
    got.finish = str(choice.get("finish_reason") or "")
    got.refused = bool(message.get("refusal"))
    got.usage = count(data.get("usage"))
    got.model = str(data.get("model") or "") or None


def _arguments(raw: str) -> dict[str, Any] | None:
    """A call's arguments as sent; None when they are not one whole JSON object."""
    if not raw.strip():
        return {}
    try:
        value = json.loads(raw)
    except ValueError:
        return None
    return value if isinstance(value, dict) else None


def chat_end(got: Chat, who: str, model: str, max_tokens: int) -> Iterator[TextDelta | ToolCall | Usage]:
    """After the words: a refusal or the filter stops the turn; else the tool calls, or the line that says
    the reply was cut short; then the usage, when the provider said it."""
    stop = refused(who) if got.refused else filtered(who) if got.finish == "content_filter" else None
    if stop is not None:
        if got.usage is not None:
            yield replace(got.usage, model=got.model)  # booked before the turn stops
        raise stop
    read = [(call_id, name, _arguments(raw)) for call_id, name, raw in got.calls]
    if got.finish == "length":
        yield TextDelta(
            cut_note(f"{model} reached this reply's length limit ({max_tokens} tokens)", bool(read))
        )
    elif not got.finish and any(args is None for _, _, args in read):  # half a call, and no word why
        yield TextDelta("\n\n(This reply was cut off: a tool call came incomplete, so it was not run.)")
    else:
        for call_id, name, args in read:
            yield ToolCall(call_id or mint("call_"), name, args or {})
    if got.usage is not None:
        yield replace(got.usage, model=got.model)
