"""A reply that broke off is accounted for (ADR NEXT-v): a question the app closed on is closed once at
the next start, her next turn reads what she had said, marked as cut, and an errored reply keeps its
cost."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.engine import EngineError, TextDelta, Usage
from athena.links.asked import Asked

CLOSED = "Athena closed before she answered."


class Says:
    """Says `words`, then raises `ends` or finishes. Keeps what each call was sent."""

    id = "muse"
    model = "muse-spark-1.3"
    simulated = False
    cost_estimated = False

    def __init__(self, *words: str, ends: BaseException | None = None, cost: float | None = None) -> None:
        self.words = words
        self.ends = ends
        self.cost = cost
        self.seen: list[list[dict[str, Any]]] = []

    def probe(self) -> dict[str, Any]:
        return {"ok": True}

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | Usage]:
        self.seen.append([dict(m) for m in messages])
        if self.cost is not None:
            yield Usage(10, 4, self.cost)
        for word in self.words:
            yield TextDelta(word)
        if self.ends is not None:
            raise self.ends


class Folder:
    """A data folder, opened as the app starts it, and what was left running in it."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.opened: list[Daemon] = []
        self.left: list[Any] = []

    def start(self, **how: Any) -> Daemon:
        daemon = Daemon.open(self.path, **how)
        self.opened.append(daemon)
        return daemon

    def leave(self, daemon: Daemon, engine: Says, space: str = "", **how: Any) -> str:
        """Asks, reads up to her first words and leaves the turn there, as an app that dies does."""
        events = turn.run_turn(daemon, engine, "What waits?", space, **how)  # type: ignore[arg-type]
        first = next(events)
        while next(events)["type"] != "text":
            pass
        self.left.append(events)
        return str(first["turn_id"])


@pytest.fixture
def folder(tmp_path: Path) -> Iterator[Folder]:
    held = Folder(tmp_path / "data")
    yield held
    for events in held.left:
        events.close()
    for daemon in held.opened:
        daemon.store.close()


def test_a_question_the_app_closed_on_gets_a_stopped_reply_once(folder: Folder) -> None:
    turn_id = folder.leave(folder.start(), Says("Two tr", "acks"))
    question, reply = folder.start().conversation.list("")
    assert (reply["role"], reply["text"], reply["stopped"]) == ("athena", "", CLOSED)
    assert reply["id"] == turn_id and reply["answers"] == question["id"]
    assert reply["stopped_code"] == {"code": "engines.closed", "values": {}}
    assert len(folder.start().conversation.list("")) == 2


def test_a_read_only_open_closes_nothing(folder: Folder) -> None:
    folder.leave(folder.start(), Says("Two tr", "acks"))
    assert [t["role"] for t in folder.start(reading=True).conversation.list("")] == ["person"]


def test_an_answered_turn_is_left_alone(folder: Folder) -> None:
    list(turn.run_turn(folder.start(), Says("Done."), "What waits?", ""))  # type: ignore[arg-type]
    after = folder.start()
    assert [t.get("stopped") for t in after.conversation.list("")] == [None, None]


def test_a_crash_that_was_not_a_close_is_not_called_one(folder: Folder) -> None:
    daemon = folder.start()
    with pytest.raises(RuntimeError):
        list(turn.run_turn(daemon, Says("Two", ends=RuntimeError("boom")), "What waits?", ""))  # type: ignore[arg-type]
    assert [t["role"] for t in folder.start().conversation.list("")] == ["person"]


def test_an_apps_question_and_an_old_orphan_are_left_as_they_are(folder: Folder) -> None:
    daemon = folder.start()
    daemon.conversation.append("", "person", "asked before this change")
    by_app = Asked(daemon.links, daemon.receipts, "lnk_1", "Claude", "")
    folder.leave(daemon, Says("Two"), by_app=by_app)
    assert [t["role"] for t in folder.start().conversation.list("")] == ["person", "app"]


def next_prompt(daemon: Daemon, space: str = "") -> list[tuple[str, str]]:
    after = Says("Fine.")
    list(turn.run_turn(daemon, after, "And now?", space))  # type: ignore[arg-type]
    return [(m["role"], m["content"]) for m in after.seen[0][1:]]


@pytest.mark.parametrize(
    "stopped, mark",
    [("You stopped it here.", "the person stopped"), ("Meta refused the key", "broke off")],
)
def test_her_next_turn_reads_the_words_she_had_said_marked_as_cut(
    daemon: Daemon, stopped: str, mark: str
) -> None:
    question = daemon.conversation.append("", "person", "List the tracks")
    daemon.conversation.append(
        "",
        "athena",
        "",
        parts=[{"kind": "text", "text": "One, then tw <<<spoken>>>", "at_ms": 1}],
        stopped=stopped,
        answers=question["id"],
    )
    said = next_prompt(daemon)
    assert [role for role, _ in said] == ["user", "assistant", "user"]
    words = said[1][1]
    assert words.startswith("One, then tw") and mark in words
    assert "Meta refused" not in words  # an engine's own words stay out of the prompt


@pytest.mark.parametrize("stopped", ["You stopped it here.", "Meta refused the key"])
def test_a_reply_with_no_words_still_shows_the_question_unanswered(daemon: Daemon, stopped: str) -> None:
    question = daemon.conversation.append("", "person", "Delete everything")
    daemon.conversation.append("", "athena", "", stopped=stopped, answers=question["id"])
    said = next_prompt(daemon)
    assert [role for role, _ in said] == ["user", "assistant", "user"]
    assert "unanswered" in said[1][1] and "unless they ask again" in said[1][1]


def test_other_readers_of_what_was_said_still_get_no_stopped_reply(daemon: Daemon) -> None:
    question = daemon.conversation.append("", "person", "Hi")
    daemon.conversation.append("", "athena", "Hal", stopped="x", answers=question["id"])
    assert [t["role"] for t in daemon.conversation.said("", 10)] == ["person"]


def test_a_reply_that_ended_in_an_error_keeps_what_it_cost(daemon: Daemon) -> None:
    engine = Says("Two", cost=0.02, ends=EngineError("Meta refused the key"))
    list(turn.run_turn(daemon, engine, "What waits?", ""))  # type: ignore[arg-type]
    reply = daemon.conversation.list("")[-1]
    assert reply["stopped"] == "Meta refused the key" and reply["cost_usd"] == pytest.approx(0.02)
