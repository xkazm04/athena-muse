"""A fact is found long after it was said, in other words than it was said in (ADR 0187): the words she keeps
beside it, what it took the place of, and that both go with the fact and are never told as something said."""

from __future__ import annotations

import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.engine import ToolCall
from athena.memory import Source
from athena.tidy import run, words
from memory_kit import holders
from partner_kit import Script, project, say
from taint_kit import live
from tidy_kit import Reader, Rest, night, rest

__all__ = ["rest"]

#: Longer than a line of `crowd`, so that it does not slip into the last gap.
VET = "Dr. Osei in Long Lane looks after the cat, and only she may touch it"


@pytest.fixture(autouse=True)
def _rested(rest: Rest) -> None:
    """The person was away for some minutes."""


def crowd(daemon: Daemon, space: str, n: int = 200) -> None:
    with daemon.store.tx():
        for i in range(n):
            daemon.memory.write_fact(space, f"Parcel {i:03d} went to the harbour office on a Friday")


def given(daemon: Daemon, **by_part: str) -> Reader:
    """An evening in which she names these facts, and nothing for the others."""
    reader = Reader(given=by_part)
    night(daemon, reader)
    return reader


def told(daemon: Daemon, text: str, space: str = "") -> str:
    engine = Script()
    say(daemon, engine, text, space)
    return engine.system()


def look(daemon: Daemon, space: str, query: str) -> str:
    with live() as source:
        return str(
            turn.dispatch(daemon, space, ToolCall("c", "recall", {"query": query}), source=source).result
        )


def beside(daemon: Daemon) -> dict[str, str]:
    rows = daemon.store.query("SELECT m.text, w.words FROM memory_words w LEFT JOIN memory m ON m.id = w.id")
    return {r["text"]: r["words"] for r in rows}


def test_an_old_fact_is_before_her_when_it_is_asked_for_in_other_words(daemon: Daemon) -> None:
    space = project(daemon, "Home")
    daemon.memory.write_fact(space, VET)
    crowd(daemon, space)
    assert VET not in told(daemon, "Which vet do I ring?", space)
    given(daemon, Osei="vet doctor animal")
    system = told(daemon, "Which vet do I ring?", space)
    assert VET in system
    assert "animal" not in system  # what finds it is never told as something that was said
    assert VET in look(daemon, space, "vet") and "animal" not in look(daemon, space, "vet")


def test_a_fact_nobody_would_ask_for_gives_way_and_the_newest_stay(daemon: Daemon) -> None:
    space = project(daemon, "Home")
    daemon.memory.write_fact(space, VET)
    crowd(daemon, space)
    given(daemon, Osei="vet doctor animal")
    system = told(daemon, "Good morning", space)
    assert VET in system and "Parcel 199" in system and "Parcel 170" in system
    assert ", without those nobody would ask for; `recall` finds the others)" in system
    assert "Parcel 007" in told(daemon, "Where is parcel 007?", space)


def test_the_words_go_with_the_fact(daemon: Daemon) -> None:
    space = project(daemon, "Home")
    fact, other = daemon.memory.write_fact(space, VET), daemon.memory.write_fact(space, "Ana has a key")
    crowd(daemon, space)
    given(daemon, Osei="vet", Ana="neighbour")
    assert beside(daemon)[VET] == "vet"
    daemon.memory.delete(space, fact["id"])
    daemon.memory.edit(space, other["id"], "Ana has no key any more")
    assert "vet" not in beside(daemon).values() and "neighbour" not in beside(daemon).values()
    index = daemon.store.query("SELECT rowid FROM memory_fts_words WHERE memory_fts_words MATCH 'vet'")
    assert not index
    daemon.memory.restore(space, fact["id"])  # and is given new ones on another evening
    assert VET not in beside(daemon)


def test_a_forgotten_facts_words_are_in_no_file(disk: Daemon, tmp_path: Path) -> None:
    disk.quiet._last = -1e9
    space, secret = project(disk, "Home"), "zqwortabcdefgh"
    fact = disk.memory.write_fact(space, VET)
    crowd(disk, space)
    given(disk, Osei=secret)
    assert holders(tmp_path, secret)
    disk.memory.delete(space, fact["id"])
    disk.memory._now = lambda: datetime(2099, 1, 1, tzinfo=UTC)
    disk.memory.sweep()
    assert not holders(tmp_path, secret)


def test_what_a_changed_fact_was_says_what_it_is_about(daemon: Daemon) -> None:
    """People say only what is new, and the subject was gone with the old line."""
    space = project(daemon, "Shop")
    old = daemon.memory.write_fact(space, "The carrier picks up at 14:30, every day, and does not wait")
    new = daemon.memory.supersede(space, old["id"], "From today they come at 13:15", source=Source()).row
    entry = r"From today they come at 13:15\n  \(before, until [\d-]+: The carrier picks up at 14:30"
    system = told(daemon, "Write the list for tomorrow", space)
    assert re.search(entry, system) and "does not hold any more: never give" in system
    crowd(daemon, space)
    assert re.search(entry, told(daemon, "When does the carrier come?", space))
    assert re.search(entry, look(daemon, space, "carrier"))
    daemon.memory.delete(space, new["id"])
    assert "carrier picks up" not in told(daemon, "When does the carrier come?", space)


@pytest.mark.parametrize(
    ("old", "new"),
    [
        ("The dentist is on Tuesday at nine", "The dentist is on Friday at eleven"),
        ("Milk costs 1.20", "Milk costs 1.40 now"),
    ],
)
def test_an_old_value_alone_is_not_shown(daemon: Daemon, old: str, new: str) -> None:
    space = project(daemon, "Home")
    was = daemon.memory.write_fact(space, old)
    daemon.memory.supersede(space, was["id"], new, source=Source())
    assert old not in told(daemon, "What about it?", space)


def test_the_exchange_an_ended_fact_was_said_in_does_not_bring_it_back(daemon: Daemon) -> None:
    space = project(daemon, "Shop")
    text = "The carrier picks up at 14:30"
    daemon.memory.append_episode(space, f"Person: {text}\nAthena: Good.")
    was = daemon.memory.write_fact(space, text)
    daemon.memory.supersede(space, was["id"], "The carrier picks up at 13:15", source=Source())
    assert "14:30" not in told(daemon, "When does the carrier come?", space)
    assert "14:30" in look(daemon, space, "carrier")


def test_the_same_words_kept_twice_stand_once(daemon: Daemon) -> None:
    space = project(daemon, "Home")
    for _ in range(3):
        daemon.memory.write_fact(space, VET)
    assert told(daemon, "the cat", space).count(VET) == 1
    assert [r["kind"] for r in daemon.memory.recall(space, "cat")] == ["fact", "episode"]


def test_a_word_that_most_facts_have_says_little(daemon: Daemon) -> None:
    space = project(daemon, "Sister")
    wanted = daemon.memory.write_fact(space, "The diploma is in Cebu")
    for i in range(30):
        daemon.memory.write_fact(space, f"My sister said {i}")
    found = daemon.memory.recall(space, "what do I ask my sister about the diploma")
    assert found[0]["id"] == wanted["id"]


def test_of_two_that_have_the_same_word_the_one_that_says_little_else_comes_first(daemon: Daemon) -> None:
    """ "We talked, only 4 songs" has to find "5 songs" among all that is said of the songs."""
    space = project(daemon, "Record")
    wanted = daemon.memory.write_fact(space, "5 songs")
    for n in range(25):
        daemon.memory.write_fact(
            space, f"Ask Ines before anything about the songs is changed, {chr(97 + n) * 3}"
        )
    assert daemon.memory.recall(space, "we talked, only 4 songs")[0]["id"] == wanted["id"]


def test_an_evening_names_only_what_needs_it(daemon: Daemon) -> None:
    small, large = project(daemon, "Small"), project(daemon, "Large")
    daemon.memory.write_fact(small, VET)
    crowd(daemon, large, 200)
    daemon.memory.write_fact("", "I am allergic to nuts")  # a project reads core's only by what finds them
    daemon.memory.write_fact("", "I sleep badly", personal=True)
    reader = given(daemon, Parcel="delivery", allergic="food", sleep="night")
    asked = [sorted(a["facts"].values())[0] for a in reader.wanted]
    assert VET not in asked and len(asked) == 2  # one place is asked about once in an evening
    both = [set(a["facts"].values()) for a in reader.wanted]
    assert not any({"I am allergic to nuts", "I sleep badly"} <= one for one in both)
    crowd(daemon, large, 5)
    # the talk between the two of them is asked about by itself; five more of the parcels wait for company
    assert [a["facts"] for a in given(daemon, sleep="night").wanted] == [{"f1": "I sleep badly"}]


def test_an_answer_that_names_nothing_is_no_answer(daemon: Daemon) -> None:
    space = project(daemon, "Large")
    crowd(daemon, space, 200)
    reader = Reader(given={})
    assert night(daemon, reader).worded == 0 and beside(daemon) == {}


def test_her_words_are_words_and_not_the_facts_own() -> None:
    said = '{"words": {"f1": "cat vet 24/7 the CATS Doctor doctor x", "f3": 7}}'
    assert words.read(said, [VET, "Ana has a key"]) == ["vet doctor", ""]
    assert words.read("I cannot do that", [VET]) is None


def test_the_day_counts_the_calls_for_words(daemon: Daemon) -> None:
    for name in ("One", "Two", "Three"):
        crowd(daemon, project(daemon, name), 200)
    went = night(daemon, Reader(given={"Parcel": "delivery"}), calls=2)
    assert went.calls == 2 and went.why == "the day's calls are used"
    assert run.go(daemon, lambda _s: Reader(given={"Parcel": "delivery"})).worded  # type: ignore[arg-type, return-value]


def test_recall_answers_with_many_facts(daemon: Daemon) -> None:
    space = project(daemon, "Home")
    crowd(daemon, space, 60)
    found: list[Any] = re.findall(r"Parcel \d+", look(daemon, space, "harbour"))
    assert len(found) == turn.RECALL_FACTS
