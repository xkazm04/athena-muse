"""What a provider reported is booked however the call ended, and an answer's time limit is the person's
setting (ADR NEXT-p)."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import httpx
import pytest

from athena import turn
from athena.app import Daemon
from athena.engine import EngineError, McpAccess, TextDelta, Usage, prices
from athena.engine.claude_api import ClaudeApiEngine
from athena.engine.claude_code import ClaudeCodeEngine
from athena.engine.cli import CliCall, CliResult, current_limits
from athena.engine.openai_api import OpenAiEngine
from athena.usage.params import Params

MODEL = "claude-sonnet-5-5"
HI = [{"role": "user", "content": "hi"}]
START = {"type": "message_start", "message": {"usage": {"input_tokens": 1000}}}


def text_events(text: str) -> list[dict[str, Any]]:
    return [
        {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}},
        {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": text}},
    ]


def refusal(category: str | None, output: int) -> list[dict[str, Any]]:
    delta: dict[str, Any] = {"stop_reason": "refusal", "stop_details": {"category": category}}
    return [
        {"type": "message_delta", "delta": delta, "usage": {"output_tokens": output}},
        {"type": "message_stop"},
    ]


def claude(*events: dict[str, Any]) -> ClaudeApiEngine:
    body = "".join(f"data: {json.dumps(e)}\n\n" for e in events).encode()
    headers = {"content-type": "text/event-stream"}
    transport = httpx.MockTransport(lambda _: httpx.Response(200, content=body, headers=headers))
    return ClaudeApiEngine("sk-1", model=MODEL, transport=transport)


def booked(daemon: Daemon, engine: Any, *, leave: bool = False) -> Any:
    """One call through the spend hold, as every door makes it; the ledger's row for it."""
    try:
        with daemon.spend.held(engine, "", HI, [], surface="turn") as hold:
            answer = hold.watch(engine.complete(HI, []))
            for item in answer:
                if leave and isinstance(item, TextDelta):
                    raise GeneratorExit
    except (EngineError, GeneratorExit):
        pass
    return daemon.ledger.page(1)["rows"][0]


def cost(tokens_in: int, tokens_out: int) -> float:
    found = prices.estimate(MODEL, tokens_in, tokens_out)
    assert found is not None
    return found


WORDS = "x" * 400  # 100 tokens by the four-characters estimate


@pytest.mark.parametrize("leave", [False, True], ids=["broke", "left"])
def test_a_broken_stream_books_the_reported_input_and_the_words_that_came(
    daemon: Daemon, leave: bool
) -> None:
    row = booked(daemon, claude(START, *text_events(WORDS)), leave=leave)
    assert (row["input_tokens"], row["output_tokens"]) == (1000, 100)
    assert row["cost_usd"] == pytest.approx(cost(1000, 100)) and row["cost_estimated"] and not row["ok"]


@pytest.mark.parametrize(
    ("category", "billed"),
    [
        ("bio", True),
        ("frontier_llm", True),
        ("reasoning_extraction", True),
        ("something_new", True),
        ("cyber", False),
        ("cryptanalysis", False),
        ("general_harms", False),
        (None, False),
    ],
)
def test_a_refusal_before_any_output_is_booked_as_anthropic_bills_it(
    daemon: Daemon, category: str | None, billed: bool
) -> None:
    row = booked(daemon, claude(START, *refusal(category, 1)))
    assert row["input_tokens"] == 1000 and not row["ok"]
    assert row["cost_usd"] == pytest.approx(cost(1000, 1) if billed else 0.0)


def test_a_refusal_partway_through_is_billed_whatever_its_category(daemon: Daemon) -> None:
    row = booked(daemon, claude(START, *text_events("Half"), *refusal("cyber", 7)))
    assert row["cost_usd"] == pytest.approx(cost(1000, 7))


def test_openais_refusal_books_the_usage_it_reported(daemon: Daemon) -> None:
    chunks = [
        {"choices": [{"delta": {"refusal": "No."}, "finish_reason": "stop"}]},
        {"choices": [], "usage": {"prompt_tokens": 50, "completion_tokens": 4}},
    ]
    body = "".join(f"data: {json.dumps(c)}\n\n" for c in chunks).encode()
    transport = httpx.MockTransport(lambda _: httpx.Response(200, content=body))
    row = booked(daemon, OpenAiEngine("sk-1", transport=transport))
    assert (row["input_tokens"], row["output_tokens"], row["ok"]) == (50, 4, False)


FAILED = json.dumps(
    {
        "type": "result",
        "is_error": True,
        "result": "max turns",
        "total_cost_usd": 0.02,
        "usage": {"input_tokens": 30, "output_tokens": 5},
    }
)


def test_claude_codes_error_result_books_its_tokens_and_cost(daemon: Daemon) -> None:
    engine = ClaudeCodeEngine("claude", model="sonnet", runner=lambda _: CliResult([FAILED], "", 1))
    row = booked(daemon, engine)
    assert (row["input_tokens"], row["output_tokens"], row["cost_usd"]) == (30, 5, 0.02)
    assert "max turns" in row["error"]


def test_claude_codes_failed_agent_run_hands_its_usage_before_the_error() -> None:
    def lines(_: CliCall) -> Iterator[str]:
        yield FAILED

    engine = ClaudeCodeEngine("claude", model="sonnet", streamer=lines)
    got: list[Any] = []
    with pytest.raises(EngineError, match="max turns"):
        for item in engine.agent(HI, McpAccess("http://127.0.0.1:1/mcp", "t", [])):
            got.append(item)
    assert got == [Usage(30, 5, 0.02)]


class Watches:
    """Records the limits its call ran under."""

    id = "muse"
    model = "muse-spark-1.3"
    simulated = False
    cost_estimated = True

    def __init__(self) -> None:
        self.seen: list[Any] = []

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.seen.append(current_limits())
        yield TextDelta("ok")

    def probe(self) -> dict[str, Any]:
        return {"ok": True}


def test_the_turn_runs_each_call_under_the_persons_time_limit(daemon: Daemon) -> None:
    engine = Watches()
    list(turn.run_turn(daemon, engine, "hi", ""))  # type: ignore[arg-type]
    Params(daemon.settings).set("answer_max_s", 90)
    list(turn.run_turn(daemon, engine, "hi", ""))  # type: ignore[arg-type]
    assert [(s.timeout_s, s.named) for s in engine.seen] == [(600, True), (90, True)]
    assert all(s.deadline is not None for s in engine.seen)
    assert current_limits().named is False  # nothing of it stays on the thread
