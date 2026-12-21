"""A routine says when it last worked (`last_success`): the newest run that ran whole. A later partial,
skip or failure leaves it where it was, so a routine failing quietly shows how long ago it last worked;
pruning never drops it, and it travels on the wire with the routine."""

from __future__ import annotations

from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import RUNS_KEPT, Routine, RoutineRun
from athena.routines.context import RunContext, Skip
from athena.routines.store import new_run
from connectors_kit import conforms
from routines_kit import host, kind, project, watch_of


def _run(routine_id: str, outcome: str, at: str, **extra: Any) -> RoutineRun:
    run = new_run(routine_id)
    run.update({"outcome": outcome, "started": at, "ended": at, **extra})  # type: ignore[typeddict-item]
    return run


def test_last_success_is_the_newest_run_that_ran_whole(daemon: Daemon) -> None:
    routine_id = watch_of(daemon, project(daemon))
    assert "last_success" not in daemon.routines.get(routine_id)  # never ran
    daemon.routines.write_run(_run(routine_id, "partial", "2026-12-01T08:00:00Z"))
    assert "last_success" not in daemon.routines.get(routine_id)  # a partial run is not a success
    worked = _run(routine_id, "ran", "2026-12-02T08:00:00Z", found=3, kept=2)
    daemon.routines.write_run(worked)
    now = daemon.routines.get(routine_id)
    assert now["last_success"] == now["last_run"] == worked
    for outcome, day in (("failed", "03"), ("skipped", "04"), ("partial", "05")):
        daemon.routines.write_run(_run(routine_id, outcome, f"2026-12-{day}T08:00:00Z"))
    later = daemon.routines.get(routine_id)
    assert later["last_run"]["outcome"] == "partial" and later["last_success"] == worked
    conforms(later, Routine)


def test_pruning_keeps_the_newest_success_however_old(daemon: Daemon) -> None:
    routine_id = watch_of(daemon, project(daemon))
    worked = _run(routine_id, "ran", "2026-11-01T08:00:00Z")
    daemon.routines.write_run(worked)
    for n in range(RUNS_KEPT + 5):
        daemon.routines.write_run(_run(routine_id, "failed", f"2026-11-02T08:{n // 60:02d}:{n % 60:02d}Z"))
    assert daemon.routines.get(routine_id)["last_success"] == worked
    assert len(daemon.routines.runs(routine_id)) == RUNS_KEPT  # the history page stays its size
    kept = daemon.store.query("SELECT COUNT(*) AS n FROM routine_runs WHERE routine_id = ?", (routine_id,))
    assert kept[0]["n"] == RUNS_KEPT + 1  # the newest failures, and the one success
    newer = _run(routine_id, "ran", "2026-11-03T08:00:00Z")
    daemon.routines.write_run(newer)
    assert daemon.routines.get(routine_id)["last_success"] == newer
    kept = daemon.store.query("SELECT COUNT(*) AS n FROM routine_runs WHERE routine_id = ?", (routine_id,))
    assert kept[0]["n"] == RUNS_KEPT  # the older success is history now, pruned like any run


def test_a_hosted_run_sets_it_and_a_skip_does_not(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space = project(daemon)
    routine_id = watch_of(daemon, space)
    outcomes = iter(["ran", "skip"])

    def work(ctx: RunContext) -> None:
        if next(outcomes) == "skip":
            raise Skip("no_browser", "Her browser is not open.")
        ctx.found = 1

    kind(monkeypatch, work)
    first = host(daemon).run_now(routine_id)
    assert first["outcome"] == "ran"
    second = host(daemon).run_now(routine_id)
    assert second["outcome"] == "skipped"
    seen = daemon.routines.get(routine_id)
    assert seen["last_run"]["id"] == second["id"] and seen["last_success"]["id"] == first["id"]


def test_it_travels_on_the_wire_with_the_routine(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon)
    routine_id = watch_of(daemon, space)
    worked = _run(routine_id, "ran", "2026-12-02T08:00:00Z")
    daemon.routines.write_run(worked)
    daemon.routines.write_run(_run(routine_id, "failed", "2026-12-03T08:00:00Z", note="It stopped."))
    one = client.patch(f"/routines/{routine_id}", json={"state": "on"}).json()  # the change answers it
    listed = client.get(f"/spaces/{space}/routines").json()["routines"]
    for routine in (one, next(r for r in listed if r["id"] == routine_id)):
        conforms(routine, Routine)
        assert routine["last_success"] == worked and routine["last_run"]["outcome"] == "failed"
