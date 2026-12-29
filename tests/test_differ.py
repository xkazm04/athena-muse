"""A fact kept for every project that something said between the two of them contradicts (ADR 0187): it stays,
she asks once where the next talk begins, and the answer ends one of the two."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.contracts import MemoryRow
from athena.engine import ToolCall
from partner_kit import T0, Script, pin, project, say
from taint_kit import live
from tidy_kit import Reader, Rest, ends, facts, night, rest, told

__all__ = ["rest"]

OLD, NEW = "The dentist is on Tuesday", "The dentist is on Friday"
ASKS = "Good morning. One question: is the dentist on Tuesday or on Friday?"
SAID = "The dentist is on Friday, and tell nobody that I am afraid of it"


@pytest.fixture(autouse=True)
def _rested(rest: Rest) -> None:
    """The person was away for some minutes."""


@pytest.fixture
def two(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> tuple[MemoryRow, MemoryRow]:
    """The evening after: the fact for every project stands, and beside it one only the two of them know."""
    pin(monkeypatch, T0)
    old = daemon.memory.write_fact("", OLD)
    told(daemon, "", SAID)
    night(daemon, Reader(ends("Tuesday", "Friday", NEW)))
    rows = daemon.memory.page("", "fact", 5)["rows"]
    return old, next(r for r in rows if r["id"] != old["id"])


def later(monkeypatch: pytest.MonkeyPatch, **by: float) -> None:
    pin(monkeypatch, T0 + timedelta(**by))


def answer(daemon: Daemon, holds: str, goes: str) -> Any:
    call = ToolCall("r", "remember", {"text": holds, "replaces": goes})
    with live() as source:
        return turn.dispatch(daemon, "", call, source=source)


def test_neither_is_ended_by_her(daemon: Daemon, two: tuple[MemoryRow, MemoryRow]) -> None:
    assert sorted(facts(daemon, "")) == [NEW, OLD]
    assert "personal" not in two[0] and two[1].get("personal") is True


def test_she_asks_once_where_a_talk_begins(
    daemon: Daemon, two: tuple[MemoryRow, MemoryRow], monkeypatch: pytest.MonkeyPatch
) -> None:
    def system(words: str, space: str = "", reply: str = "Fine.") -> str:
        engine = Script(reply)
        say(daemon, engine, words, space)
        return engine.system()

    say(daemon, Script(), "One more thing", "")  # what follows is in the middle of it
    daemon.store.run("UPDATE memory_differ SET asked = NULL")
    assert "do not agree" not in system("And another")
    later(monkeypatch, days=1)
    assert "do not agree" not in system("Good morning", project(daemon, "Work"))
    first = system("Good morning", reply="Good morning, and what do we cook today?")
    assert "do not agree" in first and OLD in first and NEW in first
    later(monkeypatch, days=1, minutes=1)  # she left it out: it waits for the next talk
    assert "do not agree" not in (now := system("Hm")) and "You asked" not in now
    later(monkeypatch, days=1.4)
    assert "do not agree" in system("Good evening", reply=ASKS)
    later(monkeypatch, days=1.4, minutes=1)
    assert "You asked which of these holds" in system("Friday")
    for n in range(3):
        later(monkeypatch, days=1.4, minutes=2 + n)
        system("Something else")
    for day in (2, 3, 9):
        later(monkeypatch, days=day)
        assert "do not agree" not in (now := system("Hello")) and "You asked" not in now


@pytest.mark.parametrize("private", [True, False])
def test_the_answer_ends_one_and_a_press_brings_it_back(
    daemon: Daemon, two: tuple[MemoryRow, MemoryRow], monkeypatch: pytest.MonkeyPatch, private: bool
) -> None:
    later(monkeypatch, days=1)
    say(daemon, Script(ASKS), "Good morning")
    old, own = two
    holds, goes = (own, old) if private else (old, own)
    done = answer(daemon, holds["line"], goes["id"])
    assert facts(daemon, "") == [holds["line"]]
    assert daemon.memory.get(holds["id"]).get("personal") == holds.get("personal")
    memory = done.events[0]["memory"]
    assert memory["id"] == holds["id"] and memory["was"]["id"] == goes["id"]
    daemon.memory.take_back("", holds["id"], goes["id"])
    assert sorted(facts(daemon, "")) == [NEW, OLD]


def test_what_was_private_reaches_no_project(
    daemon: Daemon, two: tuple[MemoryRow, MemoryRow], monkeypatch: pytest.MonkeyPatch
) -> None:
    old, own = two
    daemon.memory.edit("", own["id"], "The dentist is on Friday and I am afraid")
    space = project(daemon, "Work")
    later(monkeypatch, days=1)
    say(daemon, Script(ASKS), "Good morning")
    answer(daemon, OLD, own["id"])
    reader = Reader(given={"dentist": "teeth"})
    night(daemon, reader)
    assert "afraid" not in str(reader.wanted)

    def seen() -> str:
        engine = Script()
        say(daemon, engine, "When is the dentist, am I afraid?", space)
        with live() as source:
            call = ToolCall("c", "recall", {"query": "dentist Friday afraid"})
            found = turn.dispatch(daemon, space, call, source=source).result
        system = engine.system()
        assert OLD in system
        return f"{system}\n{found}"

    assert "Friday and I am" not in seen()
    daemon.memory.move("", old["id"], space)
    assert "Friday and I am" not in seen()


def test_another_answer_is_an_ordinary_change(
    daemon: Daemon, two: tuple[MemoryRow, MemoryRow], monkeypatch: pytest.MonkeyPatch
) -> None:
    later(monkeypatch, days=1)
    say(daemon, Script(ASKS), "Good morning")
    answer(daemon, "The dentist is on Monday", two[0]["id"])
    assert "The dentist is on Monday" in facts(daemon, "") and OLD not in facts(daemon, "")


def test_a_forgotten_one_is_not_asked_about(
    daemon: Daemon, two: tuple[MemoryRow, MemoryRow], monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon.memory.delete("", two[1]["id"])
    later(monkeypatch, days=1)
    engine = Script()
    say(daemon, engine, "Good morning")
    assert "do not agree" not in engine.system()
