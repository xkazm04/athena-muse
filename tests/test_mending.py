"""What a second reader holds against waiting pieces is mended by a goal she queues herself, three times at
most, and what it does not call serious becomes goals (`athena.runs.mending`, ADR 0239)."""

from __future__ import annotations

import json
from typing import Any

import pytest

from athena.contracts import AgentRun, Goal
from athena.runs import mending, reading
from puts_in_kit import Side, here, quiet
from puts_in_whole_kit import HELD, SETTLED, pile, reads, statuses
from runs_kit import kit

__all__ = ["here", "kit", "quiet"]

AGAIN = {"verdict": "again", "remarks": "b.txt loses a line.", "held": {"1": "settled"}}


def agreed(side: Side, **road: Any) -> None:
    side.kit.road.update({"mends": True, **road})  # type: ignore[typeddict-item]
    side.give()


def mends(side: Side) -> list[Goal]:
    return [goal for goal in side.kit.road["goals"] if "mends" in goal]


def work(side: Side, goal: Goal, files: dict[str, str] | None = None) -> AgentRun:
    """The run she begins for a goal of hers."""
    side.kit.fakes.set(
        "codex", fixture="runs_codex.jsonl", files=files or {f"{goal['id']}.txt": "mended\n"}, runs=True
    )
    return side.kit.run(goal["id"])


def test_without_the_persons_yes_nothing_is_queued(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    pile(here, "a", "b")
    reader = reads(monkeypatch, AGAIN)
    here.give()
    here.look()
    assert not mends(here) and '"later"' not in reader.seen[0][0]["content"]


def test_without_the_word_that_work_goes_in_nothing_is_queued(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    pile(here, "a", "b")
    here.kit.road["mends"] = True
    reads(monkeypatch, AGAIN)
    here.look()
    assert not mends(here)


def test_what_is_held_is_mended_and_then_all_goes_in(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    runs = pile(here, "a", "b")
    here.kit.road["goals"].append(
        {"id": "g-other", "priority": "p1", "title": "Else", "done_when": "", "status": "queued"}
    )
    reads(monkeypatch, AGAIN)
    agreed(here)
    here.look()
    here.look()  # once is enough
    [goal] = mends(here)
    assert goal["mends"] == runs[1]["id"] and goal["status"] == "queued" and goal["by_her"]
    assert here.kit.road["goals"][0] is goal and goal["title"].endswith("Make b")
    reader = reads(monkeypatch, {"verdict": "accept", "held": {"1": "settled", "2": "settled"}})
    runs.append(work(here, goal))
    assert "b.txt loses a line." in str(here.kit.fakes.seen("codex"))
    assert "b.txt loses a line." in reader.seen[0][1]["content"]  # who reads the mend knows what it was for
    here.look()
    assert statuses(here, runs) == ["done"] * 3


def test_a_piece_held_by_itself_is_mended_too(here: Side) -> None:
    run = here.build("a")
    here.alter(run, objections=[HELD], reading="open")
    agreed(here)
    here.look()
    [goal] = mends(here)
    assert goal["mends"] == run["id"] and here.row(run).place["to_mend"] == HELD


def test_three_rounds_and_then_it_is_the_persons(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    runs = pile(here, "a", "b")
    still = {"verdict": "again", "remarks": "Still wrong.", "held": {}}
    reads(monkeypatch, AGAIN)
    agreed(here)
    here.look()
    for n in range(1, mending.ROUNDS + 1):
        goal = next(one for one in mends(here) if one["status"] == "queued")
        assert goal["title"].endswith("Make b") and (n == 1 or f"round {n}" in goal["title"])
        # the piece itself is read first, and holds
        reads(monkeypatch, {"verdict": "accept", "remarks": ""}, still)
        runs.append(work(here, goal))
        here.look()
    assert len(mends(here)) == mending.ROUNDS and {one["status"] for one in mends(here)} == {"review"}
    here.look()
    assert here.waits(runs[-1]) == "runs.waits_rounds"
    assert here.run(runs[-1])["held_together"] == "Still wrong."


def test_a_try_that_failed_is_made_again_and_counts(here: Side, monkeypatch: pytest.MonkeyPatch) -> None:
    pile(here, "a", "b")
    reads(monkeypatch, AGAIN)
    agreed(here)
    here.look()
    for n in range(mending.ROUNDS):
        [goal] = mends(here)
        assert goal["status"] == "queued", n
        # the check of this kit refuses both files together
        failed = work(here, goal, {"rules-a-out.txt": "x\n"})
        assert failed["status"] == "failed"
        here.look()
    [goal] = mends(here)
    assert goal["status"] == "failed"


@pytest.mark.parametrize("gone", [True, False])
def test_the_persons_no_to_it_stands(here: Side, monkeypatch: pytest.MonkeyPatch, gone: bool) -> None:
    pile(here, "a", "b")
    reads(monkeypatch, AGAIN)
    agreed(here)
    here.look()
    [goal] = mends(here)
    if gone:
        here.kit.road["goals"].remove(goal)
    else:
        goal["status"] = "dropped"
    here.look()
    assert [one["status"] for one in mends(here)] == ([] if gone else ["dropped"])


def test_what_was_queued_for_a_piece_that_was_left_out_is_taken_back(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs = pile(here, "a", "b")
    reads(monkeypatch, AGAIN)
    agreed(here)
    here.look()
    [goal] = mends(here)
    here.daemon.gate.resolve(runs[1]["card"], "decline")
    here.look()
    assert goal["status"] == "dropped"
    [now] = [one for one in mends(here) if one["status"] == "queued"]  # what is held against the one left
    assert now["mends"] == runs[0]["id"]


def test_what_only_the_person_can_settle_is_not_mended_around(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs = pile(here, "a", "b")
    here.alter(runs[1], objections=["b.txt is wrong."], reading="open")
    here.alter(runs[0], tests_gone=["test_a.py"])
    reads(monkeypatch, AGAIN)
    agreed(here)
    here.look()
    assert not mends(here)


LATER = {"title": "Say what b.txt is for", "done_when": "A test finds the line."}


def test_what_is_not_serious_becomes_a_goal_and_holds_nothing_up(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs = pile(here, "a", "b")
    reader = reads(monkeypatch, {**SETTLED, "later": [LATER, {"title": "No end"}, "nothing", LATER]})
    agreed(here)
    here.look()
    assert statuses(here, runs) == ["done"] * 2 and '"later"' in reader.seen[0][0]["content"]
    [goal] = [one for one in here.kit.road["goals"] if one.get("by_her")]
    assert (goal["title"], goal["status"], "mends" in goal) == (LATER["title"], "proposed", False)


def test_an_earlier_remark_that_is_open_holds_them_up_all_the_same(
    here: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs = pile(here, "a", "b")
    reads(monkeypatch, {"verdict": "accept", "held": {"1": "open"}, "later": [LATER]})
    agreed(here)
    here.look()
    assert statuses(here, runs) == ["review"] * 2
    assert [one["title"] for one in here.kit.road["goals"] if one.get("by_her")] == [mends(here)[0]["title"]]


@pytest.mark.parametrize(
    "later", [None, "x", {}, [1, None, {"title": 3}], [{"title": " ", "done_when": "x"}]]
)
def test_a_list_that_is_none_is_passed_over(later: Any) -> None:
    ask = lambda messages, tag: json.dumps({**SETTLED, "later": later})  # noqa: E731
    found = reading.of_several(ask, ["one"], [HELD], "diff --git a/a b/a\n+x\n", serious=True)
    assert found == reading.Whole("accept")
