"""Goals she wrote on a project that is on two computers of one person (ADR 0206, ADR 0216): the goal goes
over with whose it is, the yes and the pauses do not."""

from __future__ import annotations

from pathlib import Path

import pytest

from athena.openwork import refill
from athena.openwork import store as openwork
from both_parts_kit import Computer, Pair


@pytest.fixture
def pair(tmp_path: Path) -> Pair:
    made = Pair(tmp_path)
    made.plan(made.ann, "Orders")
    openwork.point_at(made.ann.daemon, made.space, tmp_path)
    openwork.change(made.ann.daemon, made.space, {"autonomy": "picks", "refills": True})
    made.take()
    return made


def _write(pair: Pair, title: str) -> None:
    first = pair.road(pair.ann)["priorities"][0]["id"]
    goal = openwork.new_goal(first, title, "a test shows it")
    openwork.add_goals(pair.ann.daemon, pair.space, [{**goal, "by_her": True}])
    openwork.keep_refill(pair.ann.daemon, pair.space, {"tries": 3})
    pair.settle()


def _hers(pair: Pair, one: Computer) -> list[str]:
    return [g["title"] for g in pair.road(one)["goals"] if g.get("by_her")]


def test_a_goal_of_hers_is_hers_on_both_until_the_person_words_it(pair: Pair) -> None:
    _write(pair, "Refunds")
    assert _hers(pair, pair.bee) == ["Refunds"]
    pair.change(pair.bee, "Refunds", status="dropped")
    pair.settle()
    assert _hers(pair, pair.ann) == ["Refunds"] and pair.goal(pair.ann, "Refunds")["status"] == "dropped"
    pair.change(pair.bee, "Refunds", title="Refunds by card")
    pair.settle()
    assert _hers(pair, pair.ann) == _hers(pair, pair.bee) == []


def test_the_yes_and_the_pause_stay_on_the_computer_they_are_of(pair: Pair) -> None:
    _write(pair, "Refunds")
    assert "refills" not in pair.road(pair.bee) and pair.road(pair.ann)["refills"] is True
    assert openwork.refill_kept(pair.bee.daemon, pair.space) == {}
    openwork.agree_way(pair.bee.daemon, pair.space, openwork.way(pair.ann.daemon, pair.space))
    assert pair.road(pair.bee)["autonomy"] == "picks" and "refills" not in pair.road(pair.bee)
    assert "refills" not in openwork.way(pair.ann.daemon, pair.space)


def test_the_computer_that_is_not_in_charge_writes_none(pair: Pair) -> None:
    assert refill._agreed(pair.ann.daemon, pair.space) is not None
    openwork.point_at(pair.bee.daemon, pair.space, Path("somewhere"))
    openwork.change(pair.bee.daemon, pair.space, {"autonomy": "picks", "refills": True})
    assert refill._agreed(pair.bee.daemon, pair.space) is None


def test_a_goal_taken_off_the_list_there_is_not_written_again_here(pair: Pair) -> None:
    _write(pair, "Refunds")
    others = [g for g in pair.road(pair.bee)["goals"] if g["title"] != "Refunds"]
    openwork.change(pair.bee.daemon, pair.space, {"goals": others})
    pair.settle()
    assert openwork.gone(pair.ann.daemon, pair.space) == [{"title": "Refunds", "status": "dropped"}]


def test_a_goal_that_made_room_goes_there_too_and_its_run_keeps_its_name(pair: Pair) -> None:
    _write(pair, "Refunds")
    pair.run(pair.ann, "Refunds", "done")
    pair.settle()
    assert "title" not in pair.runs(pair.bee)[0]
    gone = pair.goal(pair.ann, "Refunds")["id"]
    openwork.add_goals(pair.ann.daemon, pair.space, [], off=[gone])
    pair.settle()
    assert pair.titles(pair.bee) == pair.titles(pair.ann) == ["Orders"]
    assert pair.runs(pair.bee)[0]["title"] == "Refunds"
    # it may be the one that writes next, though nobody agreed to that here yet
    assert openwork.gone(pair.bee.daemon, pair.space) == [{"title": "Refunds", "status": "done"}]
