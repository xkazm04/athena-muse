"""Who acts in a project that is on several computers: what nobody asked for by hand is done by the one in
charge, and no goal is worked on two."""

from __future__ import annotations

from datetime import timedelta
from types import SimpleNamespace
from typing import Any

import pytest

from athena import clock, retention, taint
from athena.codes import said
from athena.contracts import AppEvent
from athena.errors import ApiError
from athena.memory import Source
from athena.openwork import done
from athena.openwork import store as openwork
from athena.people import members, roster
from athena.routines.host import Host
from athena.runs.store import RunTable
from athena.standing import night as night_work
from athena.standing import schedules
from athena.tidy import run as tidy
from athena.wake import missed_by
from both_parts_kit import Pair, join, pair, put_on, run_there
from routines_kit import host, kind, project, watch_of
from runs_kit import Kit, at, goal, kit, night, real_roadmap, road
from tidy_kit import Reader, Rest

__all__ = ["kit", "pair"]


def elsewhere(kit: Kit, *, charge: str = "bee", state: str = "in_step") -> None:
    """The kit's project is on another computer of the person too, called Bee."""
    join(kit.daemon, "ann", {"bee": "Bee"})
    put_on(kit.daemon, kit.space, charge, ["bee"], state)


def refused(code: str, act: Any, *args: Any, **more: Any) -> None:
    with pytest.raises(ApiError) as e:
        act(*args, **more)
    assert e.value.code is not None and e.value.code["code"] == code


# --- the night --------------------------------------------------------------------------------------


def test_the_night_begins_nothing_and_says_nothing_where_another_computer_is_in_charge(kit: Kit) -> None:
    elsewhere(kit)
    assert night(kit, 23) is None
    view = kit.daemon.runs.view(kit.space)
    assert "last_night" not in view and view["tonight"] == {"runs": [], "proposes": []}
    kit.daemon.store.run("UPDATE both_projects SET charge = 'ann'")
    assert kit.daemon.runs.view(kit.space)["tonight"]["runs"] == ["g1"]
    assert night(kit, 23) is not None


def test_a_run_begun_by_hand_works_on_either(kit: Kit) -> None:
    elsewhere(kit)
    assert kit.run("g1")["status"] == "review"


def test_what_a_sleep_cost_is_said_by_the_computer_in_charge_alone(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    told: list[str] = []
    monkeypatch.setattr(openwork, "note_gap", lambda daemon, space, *rest: told.append(space))
    monkeypatch.setattr(kit.daemon.runs, "_could_start", lambda space, folder: True)
    elsewhere(kit)
    kit.daemon.runs.woke(at(23), at(23) + timedelta(hours=2), "stopped")
    assert told == []
    kit.daemon.store.run("UPDATE both_projects SET charge = 'ann'")
    kit.daemon.both._settled.clear()  # at the start, before the other computer was looked at
    kit.daemon.runs.woke(at(23), at(23) + timedelta(hours=2), "stopped")
    assert told == [kit.space]


def test_no_computer_stays_awake_for_a_night_another_one_works(kit: Kit) -> None:
    assert night_work.projects(kit.daemon) == 1
    elsewhere(kit)
    assert night_work.projects(kit.daemon) == 0
    kit.road["goals"][0]["status"] = "running"
    assert night_work.projects(kit.daemon) == 1  # a run that ends when she closes
    run_there(kit.daemon, kit.space, "g1", "running")
    assert night_work.projects(kit.daemon) == 0


def test_what_the_next_night_takes_is_not_told_where_another_computer_takes_it(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    real_roadmap(kit, monkeypatch)
    assert [work.space_id for work in night_work.coming(kit.daemon, at(20))] == [kit.space]
    elsewhere(kit)
    assert night_work.coming(kit.daemon, at(20)) == []
    kit.daemon.store.run("UPDATE both_projects SET charge = 'ann'")
    run_there(kit.daemon, kit.space, "g1", "review")  # of one the other computer holds nothing is taken
    assert night_work.coming(kit.daemon, at(20)) == []


# --- a goal another computer's run holds ------------------------------------------------------------


@pytest.mark.parametrize("status", ["running", "review"])
def test_a_goal_held_there_is_begun_by_nobody_here(kit: Kit, status: str) -> None:
    elsewhere(kit, charge="ann")
    kit.work.roads[kit.space] = road(goals=[goal("g1", "One"), goal("g2", "Two")])
    run_there(kit.daemon, kit.space, "g1", status)
    refused("both.goal_elsewhere", kit.daemon.runs.begin, kit.space, "g1")
    assert kit.daemon.runs.view(kit.space)["tonight"]["runs"] == ["g2"]
    started = night(kit, 23)
    assert started is not None and started["goal"] == "g2"


def test_a_goal_worked_there_is_not_picked_again_behind_the_persons_back(kit: Kit) -> None:
    elsewhere(kit, charge="ann")
    kit.work.roads[kit.space] = road(goals=[goal("g1", "One", status="proposed")], autonomy="picks")
    run_there(kit.daemon, kit.space, "g1", "stopped")
    assert night(kit, 23) is None
    broke = said("runs.no_start", agent="Claude Code").code
    run_there(kit.daemon, kit.space, "g1", "failed", reason_code=broke)
    assert night(kit, 23) is not None  # that one said nothing of the goal


def test_a_computer_that_left_holds_nothing_and_its_runs_stay_to_read(kit: Kit) -> None:
    elsewhere(kit, charge="ann")
    run_there(kit.daemon, kit.space, "g1", "running")
    kit.road["goals"][0]["status"] = "running"
    kit.daemon.runs._mend_goals()
    assert kit.work.status(kit.space) == "running"
    kit.daemon.store.run("UPDATE both_devices SET state = 'ended'")
    kit.daemon.events.publish({"type": "both_changed", "space_id": kit.space})
    assert kit.work.status(kit.space) == "proposed"
    assert len(kit.daemon.runs.view(kit.space)["elsewhere"]) == 1
    assert kit.run("g1")["status"] == "review"


def test_a_goal_whose_run_is_on_its_way_here_is_left_alone_at_a_start(pair: Pair) -> None:
    pair.plan(pair.ann, "Orders")
    pair.take()
    pair.run(pair.ann, "Orders", "running")
    pair.settle()
    pair.bee.daemon.store.run("DELETE FROM both_runs")
    pair.bee.daemon.runs._reconcile()
    assert pair.goal(pair.bee, "Orders")["status"] == "running"


def test_the_roadmap_treats_a_goal_held_there_like_one_that_waits_for_a_signature(pair: Pair) -> None:
    pair.plan(pair.ann, "Orders", "Stock")
    pair.take()
    pair.run(pair.ann, "Orders", "review")
    pair.settle()
    refused("both.goal_elsewhere", pair.change, pair.bee, "Orders", status="queued")
    others = [g for g in pair.road(pair.bee)["goals"] if g["title"] != "Orders"]
    refused("both.goal_elsewhere", openwork.change, pair.bee.daemon, pair.space, {"goals": others})
    pair.change(pair.bee, "Orders", title="All orders")
    pair.settle()
    assert pair.goal(pair.ann, "All orders")["status"] == "review"


def test_she_marks_no_goal_done_that_is_worked_there(pair: Pair) -> None:
    pair.plan(pair.ann, "Orders")
    pair.take()
    run_there(pair.bee.daemon, pair.space, pair.goal(pair.bee, "Orders")["id"], "running", "ann")
    with taint.turn() as held:
        held.serves("turn_1")
        answer = done.act(pair.bee.daemon, pair.space, {"goal": "Orders"}, Source(turn_id="turn_1"))
    assert answer.refused and pair.goal(pair.bee, "Orders")["status"] == "proposed"


def test_no_swarm_is_planned_for_a_goal_held_there(pair: Pair) -> None:
    pair.plan(pair.ann, "Orders")
    pair.take()
    held = pair.goal(pair.bee, "Orders")["id"]
    run_there(pair.bee.daemon, pair.space, held, "review", "ann")
    refused("both.goal_elsewhere", pair.bee.daemon.swarms._goal_of, pair.space, held)


def test_a_goal_changed_there_while_its_run_ends_here_stands_as_the_run_does(pair: Pair) -> None:
    pair.plan(pair.ann, "Orders")
    pair.take()
    run = pair.run(pair.ann, "Orders", "running")
    pair.settle()
    with pair.ann.daemon.store.tx():
        run.status = "review"
        RunTable(pair.ann.daemon.store).save(run)
        openwork.move_goal(pair.ann.daemon, pair.space, run.body["goal"], "review")
    pair.ann.versions.scan(pair.space)
    pair.change(pair.bee, "Orders", title="All orders")  # still running, as this one knows it; and later
    pair.settle()
    assert pair.goal(pair.ann, "All orders")["status"] == "review"
    assert pair.goal(pair.bee, "All orders")["status"] == "review"


def test_a_goal_queued_there_while_its_run_waits_here_is_not_worked_again(pair: Pair) -> None:
    pair.plan(pair.ann, "Orders")
    pair.take()
    pair.run(pair.ann, "Orders", "review")
    pair.ann.versions.scan(pair.space)
    pair.change(pair.bee, "Orders", status="queued")  # before it heard of the run; and later
    pair.settle()
    assert [pair.goal(one, "Orders")["status"] for one in (pair.ann, pair.bee)] == ["review", "review"]


def test_a_goal_done_there_starts_nothing_here(pair: Pair) -> None:
    pair.plan(pair.ann, "Orders", "Stock")
    pair.take()
    heard: list[AppEvent] = []
    pair.bee.daemon.events.listen(heard.append)
    openwork.set_goal_status(pair.ann.daemon, pair.space, pair.goal(pair.ann, "Orders")["id"], "done")
    pair.settle()
    assert pair.goal(pair.bee, "Orders")["status"] == "done"
    assert pair.bee.daemon.store.query("SELECT 1 FROM agent_runs") == []
    assert {e["type"] for e in heard} == {"space_changed"}
    path = openwork.readable_path(pair.bee.daemon.data_dir, pair.space)
    assert path is not None and "- [x] Orders" in path.read_text(encoding="utf-8")


# --- routines ---------------------------------------------------------------------------------------


def two(daemon: Any, space: str, charge: str) -> None:
    join(daemon, "ann", {"bee": "Bee"})
    put_on(daemon, space, charge, ["bee"])


def test_a_due_routine_runs_where_the_project_is_in_charge_and_run_now_on_either(
    pair: Pair, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon = pair.ann.daemon
    space = project(daemon)
    ran: list[str] = []
    kind(monkeypatch, lambda ctx: ran.append(ctx.space_id))
    routine = watch_of(daemon, space)
    two(daemon, space, "bee")
    made: Host = host(daemon)
    made._first = [routine]  # as after waking
    assert made.tick() == [] and ran == []
    assert daemon.routines.last(routine) is None
    made.run_now(routine)
    assert ran == [space]


def test_a_routine_missed_nothing_while_another_computer_was_in_charge(pair: Pair) -> None:
    daemon = pair.ann.daemon
    space = project(daemon)
    routine = watch_of(daemon, space)
    daemon.store.run("UPDATE routines SET created = '2026-01-01T00:00:00Z'")
    two(daemon, space, "bee")
    now = clock.now()
    span = host(daemon).woke(now - timedelta(days=30), now, "stopped")
    assert missed_by(daemon.store, span["id"]) == {}
    daemon.store.run("UPDATE both_projects SET charge = 'ann' WHERE space_id = ?", (space,))
    span = host(daemon).woke(now - timedelta(days=30), now, "stopped")
    assert routine in missed_by(daemon.store, span["id"])


def test_a_schedule_of_a_project_another_computer_runs_does_not_wake_this_one(pair: Pair) -> None:
    daemon, space = pair.ann.daemon, pair.space
    daemon.store.run(
        "INSERT INTO routines(id, space_id, kind, name, cadence_s, ceiling_usd, state, url, created)"
        " VALUES ('rtn_1', ?, 'fetch', 'Prices', 3600, 0.1, 'on', ?, '2026-01-01T00:00:00Z')",
        (space, "https://example.com/a"),
    )
    daemon.sites.add(space, "https://example.com", "E", "https://example.com/a", "Prices")
    before = len(schedules.active(daemon))
    daemon.store.run("UPDATE both_projects SET charge = 'bee'")
    assert (before, schedules.active(daemon)) == (1, [])


# --- her memory -------------------------------------------------------------------------------------


def test_she_goes_over_what_was_said_on_the_computer_in_charge_alone(
    pair: Pair, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon = pair.ann.daemon
    monkeypatch.setattr(tidy, "_held", lambda daemon, space: False)
    hands = Rest()
    monkeypatch.setattr("athena.clock.awake_s", hands)
    daemon.quiet.stir()
    hands.quiet()
    for space in (pair.space, ""):
        daemon.memory.append_episode(space, "Person: we close on Sundays\nAthena: noted")
    daemon.store.run("UPDATE both_projects SET charge = 'bee'")
    reader = Reader()
    went = tidy.go(daemon, lambda space: reader)
    assert len(reader.asked) == 1 and not went.waits  # the talk outside any project is this computer's own
    left = daemon.store.query("SELECT space_id FROM memory WHERE tidied IS NULL")
    assert [r["space_id"] for r in left] == [pair.space]


# --- people, closing, erasing -----------------------------------------------------------------------


def test_a_project_on_two_computers_is_not_shared_with_people(pair: Pair) -> None:
    daemon = pair.ann.daemon
    refused("both.no_people", members.share, daemon.store, roster.keys_for(daemon), pair.space, "Olga")
    assert daemon.store.query("SELECT 1 FROM people_projects") == []


def test_closing_a_project_here_takes_this_copy_out(pair: Pair) -> None:
    daemon = pair.ann.daemon
    run_there(daemon, pair.space, "goal_1", "done")
    called: list[tuple[str, Any]] = []
    daemon.both._call = lambda device, method, path, body=None: (  # type: ignore[method-assign,assignment]
        called.append((device, body)) or SimpleNamespace(status=200, body={})
    )
    retention.close(daemon, pair.space)
    assert not daemon.both.is_on(pair.space)
    assert called == [("bee", {"space_id": pair.space, "answer": "ended"})]
    assert len(daemon.runs.view(pair.space)["elsewhere"]) == 1


def test_erasing_a_project_leaves_nothing_of_its_copies(pair: Pair) -> None:
    pair.ann.daemon.records.forget_source(pair.space, {"kind": "site", "ref": "https://gone.example"})
    run_there(pair.ann.daemon, pair.space, "goal_1", "done")
    pair.ann.versions.scan(pair.space)
    pair.ann.daemon.spaces.erase(pair.space)
    for table in ("both_projects", "both_devices", "both_items", "both_runs", "both_forgotten"):
        assert pair.ann.daemon.store.query(f"SELECT 1 FROM {table}") == [], table
