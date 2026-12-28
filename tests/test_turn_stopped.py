"""A turn the person stopped is kept (ADR NEXT-p): their question and the words that had come, marked with
the line the window says, with what it cost, and `turn_done` as for any ended turn. Her next turn's history
holds the words she had said, marked as cut (ADR NEXT-v)."""

from __future__ import annotations

import threading
import time
from collections.abc import Callable, Iterator
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.codes import sentence
from athena.driven import Driven
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.engine.cli import STOPPED, stopped

LINE = "You stopped it here."  # the window's `ask.stopped`, so a reload reads as it did live


def hold() -> None:
    until = time.monotonic() + 60
    while not stopped():
        assert time.monotonic() < until, "no Stop reached this call"
        time.sleep(0.01)


class Held:
    """Says `before`, then holds until Stop is pressed, as a silent engine does; `then` is what comes
    after: an engine's raise (None), or more words from one that had not looked yet."""

    id = "muse"
    model = "muse-spark-1.3"
    simulated = False
    cost_estimated = False

    def __init__(self, before: list[Any], then: str | None = None) -> None:
        self.before = before
        self.then = then
        self.waiting = threading.Event()
        self.seen: list[list[dict[str, Any]]] = []

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.seen.append([dict(m) for m in messages])
        yield from self.before
        self.waiting.set()
        hold()
        if self.then is None:
            raise EngineError(STOPPED)
        yield TextDelta(self.then)

    def probe(self) -> dict[str, Any]:
        return {"ok": True}


def drive(daemon: Daemon, engine: Any, space: str = "", **kwargs: Any) -> Driven:
    events = turn.run_turn(daemon, engine, "What waits?", space, **kwargs)
    return daemon.turns.drive(next(events), events)


def stop(daemon: Daemon, driven: Driven) -> None:
    assert daemon.turns.stop(driven.turn_id)
    assert driven.ended.wait(60)


def published(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    seen: list[dict[str, Any]] = []
    real = daemon.events.publish

    def publish(event: dict[str, Any]) -> None:
        seen.append(event)
        real(event)

    monkeypatch.setattr(daemon.events, "publish", publish)
    return seen


def kept(daemon: Daemon, space: str = "") -> tuple[list[str], dict[str, Any]]:
    turns = daemon.conversation.list(space)
    return [t["role"] for t in turns], dict(turns[-1])


@pytest.mark.parametrize("then", [None, " and more"], ids=["the engine raises", "words still come"])
def test_stop_mid_words_keeps_the_words_the_line_and_the_cost(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch, then: str | None
) -> None:
    told = published(daemon, monkeypatch)
    engine = Held([Usage(10, 4, 0.02), TextDelta("Two tracks")], then)
    driven = drive(daemon, engine)
    assert engine.waiting.wait(60)
    stop(daemon, driven)
    roles, reply = kept(daemon)
    assert roles == ["person", "athena"]
    assert reply["text"] == "Two tracks" and reply["stopped"] == LINE and reply["id"] == driven.turn_id
    assert reply["stopped_code"] == {"code": "engines.stopped", "values": {}}
    assert [p["text"] for p in reply["parts"] if p["kind"] == "text"] == ["Two tracks"]
    assert reply["cost_usd"] == pytest.approx(0.02)
    assert sentence(LINE) == {"code": "engines.stopped", "values": {}}
    done = [e for e in told if e["type"] == "turn_done"]
    assert done == [{"type": "turn_done", "space_id": "", "turn_id": driven.turn_id}]


def test_stop_before_the_first_word_keeps_the_question_and_the_line(daemon: Daemon) -> None:
    engine = Held([])
    driven = drive(daemon, engine)
    assert engine.waiting.wait(60)
    stop(daemon, driven)
    roles, reply = kept(daemon)
    assert roles == ["person", "athena"] and reply["text"] == "" and reply["stopped"] == LINE


def test_stop_during_a_tool_keeps_its_line_and_runs_nothing_more(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    entered, release = threading.Event(), threading.Event()
    ran: list[str] = []
    real: Callable[..., Any] = turn.dispatch

    def slow(*args: Any, **kwargs: Any) -> Any:
        ran.append(args[2].id)
        entered.set()
        assert release.wait(60)
        return real(*args, **kwargs)

    monkeypatch.setattr(turn, "dispatch", slow)
    calls = [ToolCall("c1", "recall", {"query": "a"}), ToolCall("c2", "recall", {"query": "b"})]

    class Calls(Held):
        def complete(self, messages: Any, tools: Any) -> Iterator[Any]:
            self.seen.append(messages)
            yield TextDelta("Looking. ")
            yield from calls

    engine = Calls([])
    driven = drive(daemon, engine)
    assert entered.wait(5)
    assert daemon.turns.stop(driven.turn_id)
    release.set()
    assert driven.ended.wait(60)
    assert ran == ["c1"] and len(engine.seen) == 1
    _, reply = kept(daemon)
    assert [p["kind"] for p in reply["parts"]] == ["text", "tool"] and reply["stopped"] == LINE


def test_stop_after_the_turn_ended_changes_nothing(daemon: Daemon) -> None:
    class Quick(Held):
        def complete(self, messages: Any, tools: Any) -> Iterator[Any]:
            yield TextDelta("All of it.")

    driven = drive(daemon, Quick([]))
    assert driven.ended.wait(60)
    assert daemon.turns.stop(driven.turn_id) is False
    roles, reply = kept(daemon)
    assert roles == ["person", "athena"] and reply["text"] == "All of it." and "stopped" not in reply


def test_stop_after_the_reply_was_kept_keeps_it_once(daemon: Daemon) -> None:
    """The stream is closed after the reply is stored (its `done` not yet read): nothing is added."""

    class Quick(Held):
        def complete(self, messages: Any, tools: Any) -> Iterator[Any]:
            yield TextDelta("All of it.")

    events = turn.run_turn(daemon, Quick([]), "What waits?", "")  # type: ignore[arg-type]
    pressed = threading.Event()
    from athena.engine.cli import CallLimits, call_limits

    next(events)
    with call_limits(CallLimits(cancel=pressed)):
        while next(events)["type"] != "done":
            pass
        pressed.set()
        events.close()  # type: ignore[attr-defined]
    assert [t["role"] for t in daemon.conversation.list("")] == ["person", "athena"]


def test_her_next_turn_reads_the_words_that_had_come_marked_as_cut(daemon: Daemon) -> None:
    engine = Held([TextDelta("Two tracks")])
    driven = drive(daemon, engine)
    assert engine.waiting.wait(60)
    stop(daemon, driven)

    class Next(Held):
        def complete(self, messages: Any, tools: Any) -> Iterator[Any]:
            self.seen.append(messages)
            yield TextDelta("Fine.")

    after = Next([])
    list(turn.run_turn(daemon, after, "And now?", ""))  # type: ignore[arg-type]
    said = [(m["role"], m["content"]) for m in after.seen[0][1:]]
    cut = "Two tracks\n\n(Cut off here: the person stopped this reply.)"
    assert said == [("user", "What waits?"), ("assistant", cut), ("user", "And now?")]


def test_a_stopped_design_turn_keeps_no_reply(daemon: Daemon) -> None:
    from athena.sketching.design import Design

    class Frame(Design):
        surface = "stage"  # type: ignore[assignment]
        one_line = False

        def __init__(self) -> None:
            pass

        def tools(self) -> list[dict[str, Any]]:
            return []

        def frame(self) -> str:
            return "Design."

    engine = Held([TextDelta("A sketch")])
    driven = drive(daemon, engine, design=Frame())
    assert engine.waiting.wait(60)
    stop(daemon, driven)
    assert [t["role"] for t in daemon.conversation.list("")] == ["person"]


def test_a_stopped_turn_in_a_need_is_kept_and_the_next_answer_is_newest(daemon: Daemon) -> None:
    from athena.needs import lifecycle

    need = lifecycle.start(daemon, "Plan a week in Japan")["id"]

    class Threads(Held):
        """A reply in threads: the page's plan says nothing, her words say two and hold."""

        def complete(self, messages: Any, tools: Any) -> Iterator[Any]:
            if not tools:
                hold()
                raise EngineError(STOPPED)
            yield TextDelta("Two weeks")
            self.waiting.set()
            hold()
            raise EngineError(STOPPED)

    engine = Threads([])
    driven = drive(daemon, engine, need)
    shown = driven.events()  # in threads her words pass through a queue: stop once they reached the window
    while next(shown).get("delta") != "Two weeks":
        pass
    stop(daemon, driven)
    _, reply = kept(daemon, need)
    assert reply["text"] == "Two weeks" and reply["stopped"] == LINE

    class Next(Held):
        def complete(self, messages: Any, tools: Any) -> Iterator[Any]:
            yield TextDelta("Here it is.")

    list(turn.run_turn(daemon, Next([]), "And now?", need))  # type: ignore[arg-type]
    last = daemon.conversation.list(need)[-1]
    assert last["text"] == "Here it is." and "stopped" not in last
