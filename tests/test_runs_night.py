"""What the night host says it will do is what it does, and the morning says what came of the night."""

from __future__ import annotations

from datetime import datetime
from typing import Any

import pytest
from tests.runs_kit import Kit, goal, kit, real_roadmap

from athena import clock
from athena.contracts import AgentRun, AgentRuns, Goal, NightReport
from athena.openwork import store as openwork
from athena.runs import night as nights

__all__ = ["kit"]


def at(hour: int, day: int = 3) -> datetime:
    return datetime(2030, 1, day, hour, 30).astimezone()  # local time, as the night host reads it


@pytest.fixture
def now(monkeypatch: pytest.MonkeyPatch) -> list[datetime]:
    """The clock as the view reads it; `now[0] = ...` moves it."""
    held = [at(12)]
    monkeypatch.setattr(clock, "now", lambda: held[0])
    return held


def night(kit: Kit, hour: int = 23, day: int = 3) -> AgentRun | None:
    started = kit.daemon.runs.tick(at(hour, day))
    return None if started is None else kit.ended(started["id"])


def view(kit: Kit, space: str | None = None) -> AgentRuns:
    return kit.daemon.runs.view(space or kit.space)


def all_night(kit: Kit) -> list[str]:
    """Every goal the host starts in one night, in order."""
    started: list[str] = []
    while (run := night(kit)) is not None:
        started.append(run["goal"])
        assert len(started) <= 20
    return started


def told(kit: Kit, space: str | None = None) -> NightReport:
    return view(kit, space)["last_night"]


def why(kit: Kit, space: str | None = None) -> str:
    return told(kit, space)["problem_code"]["code"]


def g(ident: str, priority: str = "p1", status: str = "queued") -> Goal:
    said: Any = status
    return goal(ident, f"Goal {ident}", priority=priority, status=said)


SHAPES: dict[str, tuple[str, list[Goal]]] = {
    "more queued than a night takes": ("written", [g(f"g{n}") for n in range(5)]),
    "priorities before listing": ("written", [g("late", "p2"), g("first"), g("off", "p1", "proposed")]),
    "picks past the queue, first priority only": (
        "picks",
        [g("q", "p2"), g("a", "p1", "proposed"), g("b", "p2", "proposed"), g("c", "p1", "proposed")],
    ),
    "picks with nothing of the first priority": ("picks", [g("b", "p2", "proposed")]),
    "approves waits": ("approves", [g("a", "p1", "proposed"), g("b", "p2", "proposed")]),
    "nothing to take": ("picks", [g("d", "p1", "done"), g("f", "p1", "failed"), g("x", "p1", "dropped")]),
}


@pytest.mark.parametrize("shape", SHAPES)
def test_what_tonight_says_is_what_starts(kit: Kit, now: list[datetime], shape: str) -> None:
    autonomy: Any = SHAPES[shape][0]
    kit.road["autonomy"] = autonomy
    kit.road["goals"] = SHAPES[shape][1]
    said = view(kit)["tonight"]["runs"]
    assert all_night(kit) == said


def test_a_goal_a_run_has_worked_is_not_said_again(kit: Kit, now: list[datetime]) -> None:
    kit.road["autonomy"] = "picks"
    kit.road["goals"] = [g("a", "p1", "proposed"), g("b", "p1", "proposed")]
    run = night(kit)
    assert run is not None
    kit.daemon.gate.resolve(run["card"], "decline")
    now[0] = at(12, 4)
    assert view(kit)["tonight"]["runs"] == ["b"]
    assert night(kit, 23, 4)["goal"] == "b"  # type: ignore[index]


def test_what_she_proposes_is_what_approving_it_starts(kit: Kit, now: list[datetime]) -> None:
    kit.road["autonomy"] = "approves"
    kit.road["goals"] = [
        g("low", "p2", "proposed"),
        g("q", "p2"),
        g("a", "p1", "proposed"),
        g("b", "p1", "proposed"),
    ]
    said = view(kit)["tonight"]
    assert said == {"runs": ["q"], "proposes": ["a", "b"]}
    for goal_ in kit.road["goals"]:
        if goal_["id"] in said["proposes"]:
            goal_["status"] = "queued"
    assert view(kit)["tonight"] == {"runs": ["a", "b", "q"], "proposes": []}
    assert all_night(kit) == ["a", "b", "q"]


def test_tonight_follows_the_number_set_and_is_left_out_without_a_roadmap(
    kit: Kit, now: list[datetime]
) -> None:
    kit.road["goals"] = [g("a"), g("b")]
    kit.daemon.usage.params.set("night_max_runs", 1)
    assert view(kit)["tonight"]["runs"] == ["a"]
    kit.road["priorities"] = []
    assert "tonight" not in view(kit)
    other = kit.daemon.spaces.create({"name": "No folder"})["id"]
    assert view(kit, other) == {"runs": []}


def test_nights_outside_the_window() -> None:
    assert nights.latest_night(at(23), 22, 7) == "2030-01-03"
    assert nights.latest_night(at(3), 22, 7) == "2030-01-02"
    assert nights.latest_night(at(12), 22, 7) == "2030-01-02"
    assert nights.latest_night(at(0), 1, 5) == "2030-01-02"
    assert nights.latest_night(at(12), 1, 5) == "2030-01-03"
    assert nights.latest_night(at(12), 4, 4) is None


def test_last_night_says_what_started_and_survives_a_restart(kit: Kit, now: list[datetime]) -> None:
    kit.road["goals"] = [g("a"), g("b")]
    assert "last_night" not in view(kit)
    started = [night(kit), night(kit, 2, 4)]
    now[0] = at(8, 4)
    ids = [run["id"] for run in started if run is not None]
    assert told(kit) == {"night": "2030-01-03", "runs": ids}
    assert [run["night"] for run in view(kit)["runs"]] == ["2030-01-03", "2030-01-03"]
    kit.reopen()
    assert told(kit) == {"night": "2030-01-03", "runs": ids}
    now[0] = at(23, 4)  # the next night has begun
    assert "last_night" not in view(kit)


def test_a_run_started_by_day_has_no_night(kit: Kit) -> None:
    assert "night" not in kit.run()


def test_why_nothing_started_is_one_entry_however_often_it_tried(kit: Kit, now: list[datetime]) -> None:
    kit.road["unsandboxed_agreed"] = False
    for hour in (22, 23, 23):
        assert night(kit, hour) is None
    now[0] = at(8, 4)
    assert told(kit) == {
        "night": "2030-01-03",
        "runs": [],
        "problem": "An agent would run without a sandbox, and you have not agreed to that.",
        "problem_code": {"code": "runs.not_agreed", "values": {}},
    }


def test_the_reason_told_is_the_one_that_lasted(kit: Kit, now: list[datetime]) -> None:
    kit.road["unsandboxed_agreed"] = False
    night(kit, 22)
    kit.road["unsandboxed_agreed"] = True
    kit.plans.claude = 85.0
    night(kit, 23)
    assert why(kit) == "runs.limit"


def test_a_run_that_starts_after_all_leaves_no_reason(kit: Kit, now: list[datetime]) -> None:
    kit.road["unsandboxed_agreed"] = False
    night(kit, 22)
    kit.road["unsandboxed_agreed"] = True
    run = night(kit, 23)
    assert run is not None
    assert told(kit) == {"night": "2030-01-03", "runs": [run["id"]]}


def test_local_only_is_told(kit: Kit, now: list[datetime], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(kit.daemon.settings, "local_only", lambda: True)
    assert night(kit) is None
    assert why(kit) == "runs.local_only"


def test_a_project_the_night_had_no_room_for_says_so(kit: Kit, now: list[datetime]) -> None:
    kit.daemon.usage.params.set("night_max_runs", 1)
    other = kit.project(goals=[g("o")])
    empty = kit.project("Nothing queued", goals=[g("z", "p1", "proposed")])
    started = kit.daemon.runs.tick(at(23))  # whichever project it takes
    assert started is not None
    kit.daemon.runs.wait(started["id"], 60)
    assert night(kit) is None
    took = [s for s in (kit.space, other) if view(kit, s)["runs"]]
    [left] = [s for s in (kit.space, other) if s not in took]
    assert why(kit, left) == "runs.night_used"
    assert "problem" not in told(kit, took[0])
    assert "last_night" not in view(kit, empty)


def test_a_project_with_nothing_for_the_night_says_nothing(kit: Kit, now: list[datetime]) -> None:
    kit.road["goals"] = [g("a", "p1", "proposed")]
    kit.road["unsandboxed_agreed"] = False
    night(kit)
    assert "last_night" not in view(kit)


def test_erasing_the_project_takes_the_report(kit: Kit, now: list[datetime]) -> None:
    kit.road["unsandboxed_agreed"] = False
    night(kit)
    assert kit.daemon.store.query("SELECT * FROM open_projects WHERE space_id = ?", (kit.space,))
    kit.daemon.spaces.erase(kit.space)
    assert kit.daemon.store.query("SELECT * FROM open_projects WHERE space_id = ?", (kit.space,)) == []


def test_a_change_to_the_roadmap_keeps_the_report(
    kit: Kit, now: list[datetime], monkeypatch: pytest.MonkeyPatch
) -> None:
    kit.road["unsandboxed_agreed"] = False
    real_roadmap(kit, monkeypatch)
    night(kit)
    openwork.change(kit.daemon, kit.space, {"autonomy": "picks"})
    assert why(kit) == "runs.not_agreed"
    assert "last_night" not in openwork.roadmap(kit.daemon, kit.space)
