"""The Claude API engine fails closed (ADR 0059): usage it was not told is unknown, never zero; an
overloaded, rate-limited or failing API is tried again at most twice on the same model, as long as it
asks; a reply cut at its length limit says so; one HTTP client serves the engine; and the replies it
keeps for their thinking are pruned. Every call goes to a mock transport."""

from __future__ import annotations

import gc
import json
from collections.abc import Callable, Iterator
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena import clock, routes_turn
from athena.app import Daemon
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.engine.claude_api import MAX_TOKENS, RETRIES, SAID_MAX, ClaudeApiEngine
from athena.spend import month_of

KEY = "sk-ant-test-0789"
HI = [{"role": "user", "content": "hi"}]


@pytest.fixture(autouse=True)
def _clean(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.delenv("META_API_KEY", raising=False)
    routes_turn.TRANSPORT = None
    yield
    routes_turn.TRANSPORT = None


def sse(*events: dict[str, Any]) -> httpx.Response:
    body = "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events)
    return httpx.Response(200, content=body.encode(), headers={"content-type": "text/event-stream"})


def answer(
    text: str = "Hello",
    *,
    stop: str = "end_turn",
    start_usage: dict[str, Any] | None = None,
    end_usage: dict[str, Any] | None = None,
    calls: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    message: dict[str, Any] = {"id": "msg_1"}
    if start_usage is not None:
        message["usage"] = start_usage
    events: list[dict[str, Any]] = [
        {"type": "message_start", "message": message},
        {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}},
        {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": text}},
        {"type": "content_block_stop", "index": 0},
    ]
    for i, call in enumerate(calls or [], start=1):
        events += [
            {
                "type": "content_block_start",
                "index": i,
                "content_block": {"type": "tool_use", **call, "input": {}},
            },
            {
                "type": "content_block_delta",
                "index": i,
                "delta": {"type": "input_json_delta", "partial_json": "{}"},
            },
            {"type": "content_block_stop", "index": i},
        ]
    tail: dict[str, Any] = {"type": "message_delta", "delta": {"stop_reason": stop}}
    if end_usage is not None:
        tail["usage"] = end_usage
    return [*events, tail, {"type": "message_stop"}]


class Waits:
    def __init__(self) -> None:
        self.seconds: list[float] = []

    def __call__(self, seconds: float) -> None:
        self.seconds.append(seconds)


def engine(handler: Callable[[httpx.Request], httpx.Response], waits: Waits | None = None) -> ClaudeApiEngine:
    return ClaudeApiEngine(
        KEY, model="claude-sonnet-5-5", transport=httpx.MockTransport(handler), wait=waits or Waits()
    )


# --- usage ------------------------------------------------------------------------------------------


def test_a_stream_without_usage_reports_none_rather_than_zero() -> None:
    chunks = list(engine(lambda _r: sse(*answer())).complete(HI, []))
    assert chunks == [TextDelta("Hello")]  # no Usage(0, 0): unknown, so the spend estimate stands


def test_a_stream_without_its_final_output_count_reports_none() -> None:
    events = answer(start_usage={"input_tokens": 12, "output_tokens": 1})  # the start's placeholder only
    assert not [c for c in engine(lambda _r: sse(*events)).complete(HI, []) if isinstance(c, Usage)]


def test_an_unstreamed_reply_without_usage_reports_none() -> None:
    whole = {"content": [{"type": "text", "text": "Hi"}], "stop_reason": "end_turn"}
    chunks = list(engine(lambda _r: httpx.Response(200, json=whole)).complete(HI, []))
    assert chunks == [TextDelta("Hi")]


def test_reported_usage_is_still_counted() -> None:
    events = answer(start_usage={"input_tokens": 9, "output_tokens": 1}, end_usage={"output_tokens": 4})
    assert list(engine(lambda _r: sse(*events)).complete(HI, []))[-1] == Usage(9, 4)


def test_a_turn_without_usage_keeps_the_spend_estimate(client: TestClient, daemon: Daemon) -> None:
    routes_turn.TRANSPORT = httpx.MockTransport(lambda _r: sse(*answer("Claude here")))
    client.post("/engine/key", json={"key": KEY, "provider": "anthropic"})
    assert client.post("/settings/engine", json={"engine": "claude_api"}).status_code == 200
    out = [json.loads(x) for x in client.post("/run", json={"text": "hi", "space_id": ""}).text.splitlines()]
    assert any(e.get("delta") == "Claude here" for e in out)
    row = next(r for r in daemon.ledger.page(5)["rows"] if r["surface"] == "turn")
    assert row["ok"] is True and "input_tokens" not in row  # unknown, not $0
    # ADR 0062: the estimate it held is its row's cost, labelled est., and the month counts it
    assert row["cost_usd"] > 0 and row["cost_estimated"] is True
    assert daemon.spend.spent("", month_of(clock.now())) == pytest.approx(row["cost_usd"])


# --- retries ------------------------------------------------------------------------------------------


def failing(statuses: list[int], headers: dict[str, str] | None = None) -> tuple[Any, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        if len(seen) <= len(statuses):
            return httpx.Response(statuses[len(seen) - 1], headers=headers or {}, json={"type": "error"})
        return sse(*answer("Back", end_usage={"output_tokens": 2}))

    return handler, seen


@pytest.mark.parametrize("status", [429, 500, 502, 503, 529])
def test_an_overloaded_or_failing_api_is_tried_again_on_the_same_model(status: int) -> None:
    handler, seen = failing([status, status])
    waits = Waits()
    chunks = list(engine(handler, waits).complete(HI, []))
    assert TextDelta("Back") in chunks
    assert len(seen) == 3 and len(waits.seconds) == 2
    assert {json.loads(r.content)["model"] for r in seen} == {"claude-sonnet-5-5"}  # never another model


def test_at_most_two_retries_then_the_reason() -> None:
    handler, seen = failing([529, 529, 529, 529])
    with pytest.raises(EngineError) as e:
        list(engine(handler).complete(HI, []))
    assert len(seen) == 1 + RETRIES == 3
    assert "overloaded" in e.value.reason and "3 times" in e.value.reason
    assert "another model" in e.value.reason


def test_retry_after_is_honoured() -> None:
    handler, _ = failing([429], {"retry-after": "3"})
    waits = Waits()
    list(engine(handler, waits).complete(HI, []))
    assert waits.seconds == [3.0]
    handler, _ = failing([429], {"retry-after-ms": "1500", "retry-after": "9"})
    waits = Waits()
    list(engine(handler, waits).complete(HI, []))
    assert waits.seconds == [1.5]


def test_a_wait_longer_than_athena_holds_a_turn_stops_with_it() -> None:
    handler, seen = failing([429], {"retry-after": "600"})
    waits = Waits()
    with pytest.raises(EngineError) as e:
        list(engine(handler, waits).complete(HI, []))
    assert len(seen) == 1 and waits.seconds == [] and "600 seconds" in e.value.reason


def test_the_api_saying_not_to_retry_is_obeyed() -> None:
    handler, seen = failing([429], {"x-should-retry": "false"})
    with pytest.raises(EngineError):
        list(engine(handler).complete(HI, []))
    assert len(seen) == 1


@pytest.mark.parametrize("status", [400, 401, 402, 404, 413])
def test_a_request_error_is_never_retried(status: int) -> None:
    handler, seen = failing([status])
    with pytest.raises(EngineError):
        list(engine(handler).complete(HI, []))
    assert len(seen) == 1


def test_an_error_after_the_answer_began_is_never_retried() -> None:
    seen: list[httpx.Request] = []
    events = [*answer("Part")[:4], {"type": "error", "error": {"type": "overloaded_error"}}]

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        return sse(*events)

    with pytest.raises(EngineError):
        list(engine(handler).complete(HI, []))
    assert len(seen) == 1  # words were already shown: a second call would say them twice


# --- a reply cut at its length limit ------------------------------------------------------------------


def test_a_reply_cut_at_max_tokens_says_so() -> None:
    events = answer("The plan is", stop="max_tokens", end_usage={"output_tokens": MAX_TOKENS})
    chunks = list(engine(lambda _r: sse(*events)).complete(HI, []))
    texts = [c.text for c in chunks if isinstance(c, TextDelta)]
    assert texts[0] == "The plan is" and "cut off" in texts[-1] and str(MAX_TOKENS) in texts[-1]


def test_a_reply_cut_with_a_tool_call_runs_none_and_says_so() -> None:
    events = answer("Looking", stop="max_tokens", calls=[{"id": "toolu_9", "name": "recall"}])
    chunks = list(engine(lambda _r: sse(*events)).complete(HI, []))
    assert not [c for c in chunks if isinstance(c, ToolCall)]
    note = [c.text for c in chunks if isinstance(c, TextDelta)][-1]
    assert "cut off" in note and "not run" in note


# --- one client, a bounded memory ---------------------------------------------------------------------


def test_one_http_client_serves_every_call_of_an_engine(monkeypatch: pytest.MonkeyPatch) -> None:
    built: list[httpx.Client] = []
    original = httpx.Client.__init__

    def counting(self: httpx.Client, *args: Any, **kwargs: Any) -> None:
        built.append(self)
        original(self, *args, **kwargs)

    monkeypatch.setattr(httpx.Client, "__init__", counting)
    e = engine(lambda _r: sse(*answer()))
    for _ in range(3):
        list(e.complete(HI, []))
    e.probe()
    assert len(built) == 1


def test_the_replies_kept_for_their_thinking_are_pruned() -> None:
    n = 0

    def handler(_r: httpx.Request) -> httpx.Response:
        nonlocal n
        n += 1
        return sse(*answer("Step", stop="tool_use", calls=[{"id": f"toolu_{n}", "name": "recall"}]))

    e = engine(handler)
    for _ in range(SAID_MAX * 3):  # many conversations, one engine (a bench, a replay)
        list(e.complete(HI, []))
    assert len(e._said) <= SAID_MAX
    gc.collect()


def test_a_live_tool_loops_replies_are_kept_while_it_runs() -> None:
    n = 0
    sent: list[dict[str, Any]] = []

    def handler(req: httpx.Request) -> httpx.Response:
        nonlocal n
        n += 1
        sent.append(json.loads(req.content))
        thinking = {
            "type": "content_block_start",
            "index": 5,
            "content_block": {"type": "thinking", "thinking": "t"},
        }
        events = answer("", stop="tool_use", calls=[{"id": f"toolu_{n}", "name": "recall"}])
        return sse(events[0], thinking, {"type": "content_block_stop", "index": 5}, *events[1:])

    e = engine(handler)
    messages: list[dict[str, Any]] = list(HI)
    for _ in range(SAID_MAX + 2):  # a loop longer than the bound: its own replies are never dropped
        calls = [c for c in e.complete(messages, []) if isinstance(c, ToolCall)]
        messages.append(
            {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {"id": c.id, "type": "function", "function": {"name": c.name, "arguments": "{}"}}
                    for c in calls
                ],
            }
        )
        messages.append({"role": "tool", "tool_call_id": calls[0].id, "content": "ok"})
    last = sent[-1]["messages"]
    replayed = [m for m in last if m["role"] == "assistant"]
    assert replayed and all(any(b["type"] == "thinking" for b in m["content"]) for m in replayed)
