"""`GET /spend/projects`: every project's month and limits in one read (ADR 0043)."""

from __future__ import annotations

from starlette.testclient import TestClient

from athena.app import Daemon
from athena.clock import now_iso
from athena.contracts import ProjectsSpend
from shape_kit import conforms


def _call(daemon: Daemon, space: str, engine: str, usd: float, ts: str) -> None:
    daemon.store.run(
        "INSERT INTO ledger(ts, surface, space_id, engine, model, cost_usd, cost_estimated, latency_ms, ok)"
        " VALUES (?, 'turn', ?, ?, 'm', ?, 1, 1, 1)",
        (ts, space, engine, usd),
    )


def test_each_project_says_what_was_billed_what_a_plan_did_and_its_limits(
    client: TestClient, daemon: Daemon
) -> None:
    garden, book, idle = (daemon.spaces.create({"name": n})["id"] for n in ("Garden", "Book", "Idle"))
    daemon.spend.set_caps(garden, {"month_usd": 5.0, "turn_usd": 0.5})
    # a project with an engine of its own beside the ledger's column of that name
    daemon.spaces.set_engine(book, "scripted")
    _call(daemon, garden, "claude_api", 1.25, now_iso())
    _call(daemon, garden, "muse", 0.25, now_iso())
    _call(daemon, garden, "claude_api", 9.0, "2020-01-31T23:59:59Z")  # another month
    _call(daemon, book, "claude_code", 0.75, now_iso())
    _call(daemon, "", "claude_api", 3.0, now_iso())  # the core is no project

    view = client.get("/spend/projects").json()
    conforms(view, ProjectsSpend)
    by = {i["space_id"]: i for i in view["items"]}
    assert set(by) == {garden, book, idle}
    assert (by[garden]["spent_usd"], by[garden]["plan_calls"]) == (1.5, 0)
    assert by[garden]["caps"] == {"month_usd": 5.0, "turn_usd": 0.5}
    assert (by[book]["spent_usd"], by[book]["plan_calls"], by[book]["plan_usd"]) == (0, 1, 0.75)
    assert by[idle] == {
        "space_id": idle,
        "spent_usd": 0,
        "held_usd": 0,
        "caps": {},
        "plan_calls": 0,
        "plan_usd": 0,
    }
    for one in by.values():  # the same as each project says by itself
        alone = client.get(f"/spaces/{one['space_id']}/spend").json()
        assert (alone["spent_usd"], alone["caps"]) == (one["spent_usd"], one["caps"])
