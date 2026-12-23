"""How an answer ended is read, on every HTTP engine (ADR NEXT-p): cut, filtered, refused, broken by the
provider, or dropped is said, the words that came are kept, and a tool call cut short never runs."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from typing import Any

import httpx
import pytest

from athena.engine import DEFAULT_LOCAL_URL, EngineError, TextDelta, ToolCall
from athena.engine.claude_api import ClaudeApiEngine
from athena.engine.meta import LocalEngine, MuseEngine
from athena.engine.openai_api import OpenAiEngine

Handler = Callable[[httpx.Request], httpx.Response]
CALL = {"index": 0, "id": "c1", "function": {"name": "recall", "arguments": '{"query":"a"}'}}


def muse(handler: Handler) -> MuseEngine:
    return MuseEngine(
        "sk-test-1", model="muse-spark-1.3", base_url="https://x.test/v1", transport=mock(handler)
    )


def local(handler: Handler) -> LocalEngine:
    return LocalEngine(None, model="llama3.2", base_url=DEFAULT_LOCAL_URL, transport=mock(handler))


def openai(handler: Handler) -> OpenAiEngine:
    return OpenAiEngine("sk-test-1", model="gpt-6.2-sol", transport=mock(handler), wait=lambda _: None)


def claude(handler: Handler) -> ClaudeApiEngine:
    return ClaudeApiEngine(
        "sk-ant-1", model="claude-sonnet-5-5", transport=mock(handler), wait=lambda _: None
    )


def mock(handler: Handler) -> httpx.MockTransport:
    return httpx.MockTransport(handler)


def stream(*chunks: Any, done: bool = True) -> Handler:
    body = "".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + ("data: [DONE]\n\n" if done else "")
    return lambda _: httpx.Response(200, content=body.encode(), headers={"content-type": "text/event-stream"})


def chunk(finish: str | None = None, **delta: Any) -> dict[str, Any]:
    return {"choices": [{"delta": delta, "finish_reason": finish}]}


def read(engine: Any) -> tuple[list[Any], str | None]:
    """What the engine handed back, and the words it stopped with (None: it ended)."""
    got: list[Any] = []
    try:
        for item in engine.complete([{"role": "user", "content": "hi"}], []):
            got.append(item)
    except EngineError as e:
        return got, e.reason
    return got, None


def words(got: list[Any]) -> str:
    return "".join(i.text for i in got if isinstance(i, TextDelta))


def calls(got: list[Any]) -> list[ToolCall]:
    return [i for i in got if isinstance(i, ToolCall)]


CHAT = [(muse, "Meta"), (local, "The local model"), (openai, "OpenAI")]


@pytest.mark.parametrize(("make", "who"), CHAT)
def test_a_reply_cut_at_its_length_limit_says_so_and_runs_no_tool(make: Any, who: str) -> None:
    got, stopped = read(make(stream(chunk(content="Half"), chunk("length", tool_calls=[CALL]))))
    assert stopped is None and calls(got) == []
    assert words(got).startswith("Half") and "cut off" in words(got) and "was not run" in words(got)


@pytest.mark.parametrize(("make", "who"), CHAT)
def test_a_filtered_answer_is_said_and_keeps_its_words(make: Any, who: str) -> None:
    got, stopped = read(make(stream(chunk(content="Half"), chunk("content_filter"))))
    assert words(got) == "Half" and stopped is not None
    assert stopped.startswith(f"{who}'s content filter stopped the answer")


@pytest.mark.parametrize(("make", "who"), CHAT)
def test_a_refusal_is_said(make: Any, who: str) -> None:
    got, stopped = read(make(stream(chunk(refusal="No."), chunk("stop"))))
    assert stopped is not None and stopped.startswith(f"{who}'s model declined")
    assert calls(got) == []


@pytest.mark.parametrize(("make", "who"), CHAT)
def test_an_error_chunk_is_said_and_runs_no_tool(make: Any, who: str) -> None:
    error = {"error": {"code": "server_error", "message": "sk-test-1 broke"}}
    got, stopped = read(make(stream(chunk(content="Half", tool_calls=[CALL]), error)))
    assert words(got) == "Half" and calls(got) == []
    assert stopped == f"{who} stopped the answer with an error (server_error)"


@pytest.mark.parametrize(("make", "who"), CHAT)
def test_a_stream_with_neither_a_finish_reason_nor_done_was_cut_off(make: Any, who: str) -> None:
    got, stopped = read(make(stream(chunk(content="Half", tool_calls=[CALL]), done=False)))
    assert words(got) == "Half" and calls(got) == []
    assert stopped == f"{who}'s answer was cut off before it finished"


@pytest.mark.parametrize("make", [muse, local])
def test_done_without_a_finish_reason_is_a_finished_answer(make: Any) -> None:
    got, stopped = read(make(stream(chunk(content="Whole", tool_calls=[CALL]))))
    assert stopped is None and words(got) == "Whole"
    assert calls(got) == [ToolCall("c1", "recall", {"query": "a"})]


@pytest.mark.parametrize("make", [muse, local])
def test_half_a_tool_call_with_no_finish_reason_does_not_run(make: Any) -> None:
    half = {"index": 0, "id": "c1", "function": {"name": "remember", "arguments": '{"text":"te'}}
    got, stopped = read(make(stream(chunk(tool_calls=[half]))))
    assert stopped is None and calls(got) == [] and "was not run" in words(got)


@pytest.mark.parametrize(("make", "who"), CHAT)
def test_an_unstreamed_reply_cut_at_its_limit_runs_no_tool(make: Any, who: str) -> None:
    choice = {"message": {"content": "Half", "tool_calls": [CALL]}, "finish_reason": "length"}
    got, stopped = read(make(lambda _: httpx.Response(200, json={"choices": [choice]})))
    assert stopped is None and calls(got) == [] and "cut off" in words(got)


class Dropped(httpx.SyncByteStream):
    """A body that sends its first bytes and then loses the connection."""

    def __init__(self, first: bytes) -> None:
        self.first = first

    def __iter__(self) -> Iterator[bytes]:
        yield self.first
        raise httpx.ReadError("gone")


def dropped(first: str) -> Handler:
    headers = {"content-type": "text/event-stream"}
    return lambda _: httpx.Response(200, stream=Dropped(first.encode()), headers=headers)


CHAT_FIRST = f"data: {json.dumps(chunk(content='Half'))}\n\n"
CLAUDE_FIRST = "".join(
    f"data: {json.dumps(e)}\n\n"
    for e in (
        {"type": "message_start", "message": {"usage": {"input_tokens": 9}}},
        {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}},
        {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "Half"}},
    )
)


@pytest.mark.parametrize(
    ("make", "first", "who"),
    [(m, CHAT_FIRST, w) for m, w in CHAT] + [(claude, CLAUDE_FIRST, "Anthropic")],
)
def test_a_connection_lost_after_the_answer_began_is_a_cut_off(make: Any, first: str, who: str) -> None:
    got, stopped = read(make(dropped(first)))
    assert words(got) == "Half"
    assert stopped == f"{who}'s answer was cut off before it finished"


@pytest.mark.parametrize("make", [muse, local, openai, claude])
@pytest.mark.parametrize("body", ["<html>oops</html>", "[1,", "[1]"])
def test_a_body_that_is_not_the_json_it_claims_is_said(make: Any, body: str) -> None:
    headers = {"content-type": "application/json"}
    got, stopped = read(make(lambda _: httpx.Response(200, content=body.encode(), headers=headers)))
    assert got == [] and stopped is not None and "Athena could not read" in stopped


def error(status: int, body: dict[str, Any]) -> Handler:
    return lambda _: httpx.Response(status, json=body)


def test_anthropics_prompt_is_too_long_says_what_to_do() -> None:
    body = {"error": {"type": "invalid_request_error", "message": "prompt is too long: 210000 tokens"}}
    for handler in (error(400, body), error(413, {})):
        _, stopped = read(claude(handler))
        assert stopped is not None and stopped.startswith(
            "This conversation is too long for claude-sonnet-5-5"
        )
        assert "Start a new project" in stopped and "a model with more room" in stopped
    _, other = read(claude(error(400, {"error": {"type": "invalid_request_error", "message": "bad"}})))
    assert other == "Anthropic answered with an error (400)"


def test_openais_too_long_says_what_to_do() -> None:
    _, stopped = read(openai(error(400, {"error": {"code": "context_length_exceeded"}})))
    assert stopped is not None and "too long for gpt-6.2-sol" in stopped and "Start a new project" in stopped


@pytest.mark.parametrize(("make", "who"), [(muse, "Meta"), (local, "The local model")])
def test_a_400_shows_the_providers_own_short_words_as_theirs(make: Any, who: str) -> None:
    said = "maximum context length is 8192 tokens, key sk-test-1\x07 " + "x" * 500
    _, stopped = read(make(error(400, {"error": {"message": said}})))
    assert stopped is not None and stopped.startswith(f"{who} answered with an error (400). Its own words: ")
    assert "maximum context length is 8192" in stopped
    assert "\x07" not in stopped and len(stopped) < 320
    assert who != "Meta" or "sk-test-1" not in stopped  # the local model has no key to leave out
    _, plain = read(make(lambda _: httpx.Response(400, text="<html>no</html>")))
    assert plain == f"{who} answered with an error (400)"


@pytest.mark.parametrize(
    ("make", "model"),
    [(muse, "muse-spark-1.3"), (local, "llama3.2"), (openai, "gpt-6.2-sol"), (claude, "claude-sonnet-5-5")],
)
def test_a_404_names_the_model_and_where_to_change_it(make: Any, model: str) -> None:
    _, stopped = read(make(lambda _: httpx.Response(404, json={})))
    assert stopped is not None and model in stopped
    assert "in Settings" in stopped and "project's page" in stopped and "ATHENA" not in stopped
