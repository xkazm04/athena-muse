"""Whether a finished piece that waits needs the person (ADR 0240): the one rule, and that each who tells of
it says the same."""

from __future__ import annotations

import json
from typing import Any

import pytest

from athena.codes import said
from athena.codes.runs import CODES
from athena.contracts import Roadmap
from athena.links import projects
from athena.openwork import store as roadmaps
from athena.runs.store import Run
from athena.runs.yours import needs_you
from front_kit import Bakery, bakery

__all__ = ["bakery"]


def plan(**over: Any) -> Roadmap:
    road: dict[str, Any] = {
        **roadmaps.empty(),
        "priorities": [{"id": "pri_a", "title": "Bake"}],
        "mends": True,
    }
    return {**road, **over}  # type: ignore[return-value, typeddict-item]


def piece(code: str = "", status: str = "review", place: dict[str, str] | None = None, **body: Any) -> Run:
    told = {"waits": "x", "waits_code": {"code": code, "values": {}}} if code else {}
    return Run("agrun_1", "s", status, "", None, {"goal": "g", **told, **body}, place or {})  # type: ignore[arg-type]


def test_without_the_word_each_waits_for_a_signature() -> None:
    assert needs_you(piece(), plan(), given=False)
    assert needs_you(piece("runs.merge_order"), plan(), given=False)
    for status in ("running", "done", "failed", "stopped"):
        assert not needs_you(piece(status=status), plan(), given=False), status
    assert not needs_you(piece(merging=True), plan(), given=False), "it is being tried now"
    assert not needs_you(piece(place={"sent": "{}"}), plan(), given=False), "it is on its way"


@pytest.mark.parametrize(
    "code", ["", "runs.merge_order", "runs.word_day", "runs.waits_away", "runs.waits_sent"]
)
def test_with_the_word_she_goes_on_with_what_is_hers(code: str) -> None:
    assert not needs_you(piece(code), plan(), given=True)


def test_everything_else_is_the_persons_also_what_nobody_sorted() -> None:
    hers = {"runs.waits_away", "runs.waits_moving", "runs.waits_sent", "runs.waits_unsure"}
    held = {"runs.waits_objections", "runs.waits_whole"}
    every = {code for code in CODES if code.startswith("runs.waits_")} - hers - held
    assert {"runs.waits_rounds", "runs.waits_tests_gone", "runs.waits_sign_in"} <= every
    for code in (*every, "runs.merge_in_way", "runs.a_new_one"):
        assert needs_you(piece(code), plan(), given=True), code


@pytest.mark.parametrize("code", ["runs.waits_objections", "runs.waits_whole"])
def test_what_the_reader_holds_is_hers_only_where_she_mends(code: str) -> None:
    assert not needs_you(piece(code), plan(), given=True)
    assert needs_you(piece(code), plan(mends=False), given=True)
    assert needs_you(piece(code), plan(priorities=[]), given=True), "there is nowhere to write the goal"
    queued = piece(code, place={"to_mend": "x"})
    goal = {"id": "goal_m", "priority": "pri_a", "title": "Mend", "done_when": "x", "mends": "agrun_1"}
    for status in ("queued", "running", "review", "failed", "done"):
        assert not needs_you(queued, plan(goals=[{**goal, "status": status}]), given=True), status
    assert needs_you(queued, plan(goals=[{**goal, "status": "dropped"}]), given=True), "the person said no"
    assert needs_you(queued, plan(goals=[]), given=True), "or took it off"


def test_what_is_tried_again_is_the_persons_once_she_gives_up() -> None:
    for put, theirs in (({}, False), ({"next": "2027-01-01T10:00:00Z"}, False), ({"held": True}, True)):
        run = piece("runs.merged_setup", place={"put": json.dumps(put)})
        assert needs_you(run, plan(), given=True) is theirs


def test_the_window_the_page_and_an_app_say_the_same(bakery: Bakery) -> None:
    daemon, space = bakery.daemon, bakery.space
    body = {**roadmaps.roadmap(daemon, space), "mends": True}
    plan = roadmaps.change(
        daemon, space, {"priorities": [{"id": "", "title": "Bake"}], "mends": body["mends"]}
    )
    for n, (name, code) in enumerate(
        (
            ("rounds", "runs.waits_rounds"),
            ("held", "runs.waits_objections"),
            ("under", "runs.merge_order"),
            ("new", ""),
        )
    ):
        slots = {"runs.waits_rounds": {"n": 3}, "runs.merge_order": {"goal": "x"}}.get(code, {})
        why = said(code, **slots) if code else None  # type: ignore[arg-type]
        told = {"waits": why.text, "waits_code": why.code} if why else {}
        bakery.waits(name, {f"{name}.txt": "x"}, started=f"2027-01-01T0{n}:00:00Z", **told)
    bakery.waits(
        "broke",
        {"b.txt": "x"},
        status="failed",
        reason="It broke.",
        reason_code={"code": "runs.broke", "values": {}},
    )
    goal = {
        "id": "",
        "priority": plan["priorities"][0]["id"],
        "title": "Mend it",
        "done_when": "x",
        "status": "queued",
    }
    made = roadmaps.change(daemon, space, {"goals": [goal]})["goals"][0]
    roadmaps.set_goal_status(daemon, space, made["id"], "dropped")
    roadmaps.add_goals(daemon, space, [{**made, "id": "goal_hers", "by_her": True, "mends": "agrun_held"}])
    bakery.put()

    def says() -> dict[str, bool]:
        wire = {r["id"]: r.get("needs_you", False) for r in daemon.runs.view(space)["runs"]}
        page = {r["id"]: r["needs_you"] for r in bakery.shown()[1]["runs"]}
        app = {r["id"]: r.get("needs_you", False) for r in projects.shown(daemon, space)["runs"]}
        assert wire == page == app
        return {k.removeprefix("agrun_"): v for k, v in wire.items()}

    assert says() == {"rounds": True, "held": True, "under": True, "new": True, "broke": False}, (
        "no word is given"
    )
    roadmaps.keep_word(daemon, space, {"branch": "main", "push": False, "since": "2027-01-01T00:00:00Z"})
    assert says() == {"rounds": True, "held": False, "under": False, "new": False, "broke": False}
    runs = {r["id"]: r for r in bakery.shown()[1]["runs"]}
    assert (
        runs["agrun_rounds"]["waits_code"] == "runs.waits_rounds" and runs["agrun_new"]["waits_code"] is None
    )
    assert (runs["agrun_broke"]["waits"], runs["agrun_broke"]["waits_code"]) == ("It broke.", "runs.broke")
    goals = bakery.shown()[1]["goals"]
    assert [(g["id"], g.get("mends"), g.get("by_her")) for g in goals] == [("goal_hers", "agrun_held", True)]
