"""The last step of a turn (ADR NEXT-p): when the sixth model call still asked for tools, their results
are read once more in one closing call, and she never says she has nothing to add after working."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

from athena import turn
from athena.app import Daemon
from athena.contracts import TOOL_ROUNDS_MAX
from athena.engine import TextDelta, ToolCall, Usage


class Steps:
    """Asks for `recall` every round; on the closing call it answers `closing` (and asks again)."""

    id = "muse"
    model = "muse-spark-1.3"
    simulated = False
    cost_estimated = True

    def __init__(self, closing: str) -> None:
        self.closing = closing
        self.seen: list[tuple[list[dict[str, Any]], list[dict[str, Any]]]] = []

    def probe(self) -> dict[str, Any]:
        return {"ok": True}

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.seen.append(([dict(m) for m in messages], tools))
        n = len(self.seen)
        if n > TOOL_ROUNDS_MAX and self.closing:
            yield TextDelta(self.closing)
        yield ToolCall(f"c{n}", "recall", {"query": f"step {n}"})
        yield Usage(100, 10)


def run(daemon: Daemon, engine: Steps) -> list[dict[str, Any]]:
    return list(turn.run_turn(daemon, engine, "look it all up", ""))  # type: ignore[arg-type]


def said(events: list[dict[str, Any]]) -> str:
    return "".join(e["delta"] for e in events if e["type"] == "text")


def test_one_closing_call_answers_from_what_was_read(daemon: Daemon) -> None:
    engine = Steps("Here is what I found.")
    events = run(daemon, engine)
    assert len(engine.seen) == TOOL_ROUNDS_MAX + 1
    messages, tools = engine.seen[-1]
    assert tools == engine.seen[0][1]  # still declared: the conversation holds tool calls
    assert messages[-1]["role"] == "tool" and turn.NO_STEPS_LEFT in messages[-1]["content"]
    assert not any(turn.NO_STEPS_LEFT in str(m.get("content")) for m in engine.seen[-2][0])
    assert said(events) == "Here is what I found."
    # the tool she still asked for was not run
    assert len([e for e in events if e["type"] == "tool"]) == TOOL_ROUNDS_MAX
    assert events[-1]["type"] == "done"
    assert daemon.ledger.page(20)["totals"]["calls"] == TOOL_ROUNDS_MAX + 1


def test_a_closing_call_with_no_words_says_she_ran_out_and_what_she_began(daemon: Daemon) -> None:
    events = run(daemon, Steps(""))
    words = said(events)
    assert words.startswith("I ran out of steps before I could answer.")
    assert "Looked through memory" in words and "nothing to add" not in words
    assert daemon.conversation.said("", 10)[-1]["text"] == words


def test_an_engine_error_carries_its_code(daemon: Daemon) -> None:
    class Broken(Steps):
        def complete(self, messages: Any, tools: Any) -> Iterator[TextDelta | ToolCall | Usage]:
            from athena.engine import ending

            raise ending.cut_off("Meta")
            yield  # pragma: no cover

    error = next(e for e in run(daemon, Broken("")) if e["type"] == "error")
    assert error["reason_code"] == {"code": "engines.answer.cut_off", "values": {"who": "Meta"}}
