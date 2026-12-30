"""Something new in a large design (docs/features/think-lab.md): it is offered, she goes through all of it for
what it touches, and what she finds is taken or left part by part."""

from __future__ import annotations

import json
import time
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import Lab
from athena.engine import EngineError
from athena.lab import offers, prompts, reading, session, think
from lab_kit import Model, area, design, model, point, see, setting, text

__all__ = ["model"]

NEW = {"changes": [point("p_van", "A van")], "wide": True}
FOUND = {
    "says": "The van needs a driver who bakes at that hour.",
    "ask": "Who drives?",
    "hits": [
        {"id": "p_n1", "by": "p_van", "how": "clash", "why": "The baker cannot be in the van at five."},
        {"id": "p_n2", "by": "p_van", "how": "changes", "why": "Loaves need boxes."},
        {"id": "p_n3", "by": "p_need", "how": "helps", "why": "Boxes keep it warm."},
    ],
    "new": [
        {"id": "p_need", "under": "p_van", "name": "Boxes", "text": "Warm ones."},
        {"id": "p_deep", "under": "p_need", "name": "Who washes them", "text": "Nobody yet.", "open": True},
    ],
}


def large(daemon: Daemon, points: int = 44) -> str:
    setting(daemon, "lab_asks_ready", 0)
    space = session.start(daemon, "A bakery that bakes at night.")["space_id"]
    rows = [point(f"p_n{n}", f"Matter {n}") for n in range(points)]
    session.hand(daemon, space, [area("a_oven", "The oven"), *rows[:30]])
    if rows[30:]:
        session.hand(daemon, space, rows[30:])
    return space


def brought(daemon: Daemon, model: Model, found: Any = FOUND) -> Lab:
    space = large(daemon)
    model.next["onto"], model.next["reach"] = [NEW], [found]
    think.say(daemon, space, "We buy a van.", [], None)
    return see(daemon, space)


@pytest.mark.parametrize("kind", ["words", "onto"])
def test_both_ways_she_takes_words_in_bring_it_as_an_offer(daemon: Daemon, model: Model, kind: str) -> None:
    space = large(daemon)
    setting(daemon, "lab_asks_ready", 0 if kind == "onto" else 1)
    model.next[kind], model.next["reach"] = [{"said": "A van moves the hour.", **NEW}], [FOUND]
    think.say(daemon, space, "We buy a van.", [], None)
    offer = see(daemon, space)["offer"]
    assert offer["says"] == FOUND["says"] and len(offer["parts"]) == 6
    assert "p_van" not in design(daemon, space)["points"]
    setting(daemon, "lab_asks_ready", 1)
    model.next["words"] = [{"said": "A driver, then.", "changes": [point("p_van", "With a driver")]}]
    think.say(daemon, space, "Hire one.", [], None)
    assert len(model.told("reach")) == 2 and "p_van" not in design(daemon, space)["points"]


def by_hit(lab: Lab) -> dict[str, dict[str, Any]]:
    return {h["id"]: dict(p) for p in lab["offer"]["parts"] for h in p.get("hits", [])}


def test_something_new_is_offered_with_all_it_touches(daemon: Daemon, model: Model) -> None:
    lab = brought(daemon, model)
    offer = lab["offer"]
    assert "p_van" not in {p["id"] for p in lab["points"]} and not lab["clashes"] and not lab["links"]
    assert (offer["says"], offer["ask"], offer["said"]) == (FOUND["says"], "Who drives?", "We buy a van.")
    hits = by_hit(lab)
    assert {k: p["hits"][0]["how"] for k, p in hits.items()} == {
        "p_n1": "clash", "p_n2": "changes", "p_n3": "helps",
    }  # fmt: skip
    brings = {c["id"]: p["id"] for p in offer["parts"] for c in p["changes"] if c["do"] == "point_add"}
    assert set(brings) == {"p_van", "p_need", "p_deep"}
    assert hits["p_n1"]["needs"] == [brings["p_van"]] and hits["p_n3"]["needs"] == [brings["p_need"]]
    told = model.told("reach")[0]
    assert "We buy a van." in told and "p_van A van" in told and "p_n43 " in told


def test_taken_without_some_only_the_rest_stands_and_undo_brings_all_back(
    daemon: Daemon, model: Model
) -> None:
    lab = brought(daemon, model)
    space, before = lab["space_id"], text(daemon, lab["space_id"])
    left = by_hit(lab)["p_n2"]["id"]
    every = [p["id"] for p in lab["offer"]["parts"]]
    session.settle(daemon, space, [k for k in every if k != left], [left])
    now = see(daemon, space)
    assert {"p_van", "p_need", "p_deep"} <= {p["id"] for p in now["points"]} and "offer" not in now
    assert [(c["a"], c["b"]) for c in now["clashes"]] == [("p_van", "p_n1")]
    assert [(x["point"], x["on"]) for x in now["links"]] == [("p_n3", "p_need")]
    session.undo(daemon, space)
    assert text(daemon, space) == before
    assert len(see(daemon, space)["offer"]["parts"]) == len(every) and see(daemon, space)["offer"]["says"]


def test_the_new_thing_left_nothing_of_it_stands(daemon: Daemon, model: Model) -> None:
    lab = brought(daemon, model)
    van = next(p["id"] for p in lab["offer"]["parts"] if p["changes"][0].get("id") == "p_van")
    session.settle(daemon, lab["space_id"], [], [van])
    assert "offer" not in see(daemon, lab["space_id"])
    assert "p_van" not in design(daemon, lab["space_id"])["points"]


def test_a_small_design_and_a_detail_are_not_gone_through(daemon: Daemon, model: Model) -> None:
    small = large(daemon, 5)
    model.next["onto"] = [{"changes": [point("p_van", "A van")]}]
    think.say(daemon, small, "We buy a van.", [], None)
    assert '"wide":true' not in model.told("onto")[-1]
    space = large(daemon)
    model.next["onto"] = [{"changes": [point("p_salt", "Salted")]}]
    think.say(daemon, space, "With salt.", [], None)
    assert '"wide":true' in model.told("onto")[-1] and not model.told("reach")
    assert "p_salt" in design(daemon, space)["points"]


def test_what_they_answer_her_is_gone_through_again(daemon: Daemon, model: Model) -> None:
    lab = brought(daemon, model)
    model.next["onto"] = [{"changes": [point("p_van", "A van with a driver")]}]
    think.say(daemon, lab["space_id"], "A driver we hire.", [], None)
    assert len(model.told("reach")) == 2
    offer = see(daemon, lab["space_id"])["offer"]
    assert (
        offer["said"] == "A driver we hire."
        and offer["parts"][0]["changes"][0]["name"] == "A van with a driver"
    )


@pytest.mark.parametrize("answer", ["no json", EngineError("It broke.")])
def test_when_she_cannot_say_it_the_offer_waits_all_the_same(
    daemon: Daemon, model: Model, answer: Any
) -> None:
    space = large(daemon)
    model.next["onto"], model.next["reach"] = [NEW], [answer, answer]
    think.say(daemon, space, "We buy a van.", [], None)
    lab, asked = see(daemon, space), len(model.told("reach"))
    assert lab["trouble"]["what"] == "reach" and "says" not in lab["offer"] and lab["offer"]["parts"]
    think.after(daemon, space)
    assert len(model.told("reach")) == asked


def test_an_answer_while_she_looks_wins(daemon: Daemon, model: Model) -> None:
    space = large(daemon)

    def leaves() -> None:
        session.settle(daemon, space, [], [p["id"] for p in see(daemon, space)["offer"]["parts"]])

    model.next["onto"], model.next["reach"], model.during["reach"] = [NEW], [FOUND], leaves
    think.say(daemon, space, "We buy a van.", [], None)
    assert "offer" not in see(daemon, space) and "trouble" not in see(daemon, space)


def test_after_a_stop_she_does_not_begin_it_again(daemon: Daemon, model: Model) -> None:
    space = large(daemon)
    model.next["onto"], model.during["reach"] = [NEW], lambda: think.stop(daemon, space)
    think.say(daemon, space, "We buy a van.", [], None)
    think.after(daemon, space)
    assert len(model.told("reach")) == 1 and see(daemon, space)["offer"]["parts"]


def test_what_is_tied_already_is_told_by_the_part_that_ties_it(daemon: Daemon, model: Model) -> None:
    space = large(daemon)
    tie = {"do": "link", "point": "p_van", "on": "p_n2", "why": "It drives the loaves."}
    model.next["onto"], model.next["reach"] = [{**NEW, "changes": [*NEW["changes"], tie]}], [FOUND]
    think.say(daemon, space, "We buy a van.", [], None)
    part = by_hit(see(daemon, space))["p_n2"]
    assert part["changes"][0]["id"] == "p_van" and part["hits"][0]["how"] == "changes"


def test_only_points_that_are_there_are_hit(daemon: Daemon) -> None:
    now = design(daemon, large(daemon))
    hits = [
        {"id": "p_gone", "how": "clash", "why": "x"},
        {"id": "p_n1", "how": "odd", "why": "x"},
        {"id": "p_n2", "how": "again", "why": "The hour may not hold."},
        {"id": "p_n2", "how": "helps", "why": "Twice."},
    ]
    new = [{"id": "p_a", "under": "p_nowhere", "name": "A", "text": "B"}]
    raw = json.dumps({"says": "It costs.", "hits": hits, "new": new})
    got = reading.reach(raw, now, ["p_van"])
    assert got.usable and [h["id"] for h in got.reach["hits"]] == ["p_n2"] and got.reach["new"] == []
    assert len(got.problems) == 3
    assert not reading.reach('{"hits":[]}', now, []).usable


def test_as_many_as_there_may_be_are_weighed_in_time(daemon: Daemon) -> None:
    space = large(daemon, 60)
    now = design(daemon, space)
    parts, _ = offers.made(now, [point("p_van", "A van")], "words", 9, 9)
    hits = [{"id": f"p_n{n}", "by": "p_van", "how": "changes", "why": f"It bends {n}."} for n in range(40)]
    began = time.perf_counter()
    whole = offers.reached(now, {"parts": parts}, {"says": "x", "ask": "", "hits": hits, "new": []}, 9, 9)
    stands, gone = offers.weighed(now, whole["parts"], 9)
    assert len(stands) == 41 and not gone and time.perf_counter() - began < 5
    assert prompts.large(now)
