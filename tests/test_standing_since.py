"""LIFECYCLE.md, 5: `GET /spaces/{id}/since` answers new finds, routine runs and dates come due since
the person last looked; `POST /spaces/{id}/seen` is the looking."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.routines.store import new_run
from browser_kit import ORIGIN
from standing_kit import schedule, static_project

LONG_AGO = "2026-01-01T00:00:00Z"


def aged(daemon: Daemon, space: str) -> None:
    """As a project kept some days ago and not looked at since."""
    daemon.store.run("UPDATE spaces SET created = ? WHERE id = ?", (LONG_AGO, space))


def ago(**delta: float) -> str:
    return clock.iso(clock.now() - timedelta(**delta))


def ran(daemon: Daemon, space: str, routine: str, outcome: str = "ran", **extra: Any) -> None:
    run = new_run(routine)
    run["started"] = ago(minutes=5)
    run.update({"outcome": outcome, "ended": ago(minutes=4), **extra})  # type: ignore[typeddict-item]
    assert daemon.routines.write_run(run)


def test_finds_runs_and_dates_since_the_last_look_newest_first(client: TestClient, daemon: Daemon) -> None:
    space = static_project(daemon, ORIGIN)
    aged(daemon, space)
    made = client.post(f"/spaces/{space}/schedules", json=schedule(ORIGIN)).json()["routine"]
    daemon.records.set_kinds(space, {"kinds": ["note", "request", "commitment", "event"]})
    daemon.records.put(space, "note", {"title": "Flat by the park", "text": "two rooms"}, "routine")
    daemon.records.put(space, "note", {"title": "My own note", "text": "mine"}, "person")
    ran(daemon, space, made["id"], kept=1)
    ran(daemon, space, made["id"], kept=2)
    asked = {"asked_by": "Ann", "received_at": LONG_AGO, "status": "open"}
    daemon.records.put(space, "request", asked | {"what": "Send the plan", "due": ago(days=1)}, "person")
    promised = {
        "promised_by": "Me",
        "promised_to": "Bo",
        "made_at": LONG_AGO,
        "source": "a call",
        "status": "open",
    }
    daemon.records.put(space, "commitment", promised | {"what": "Later one", "due": "2999-01-01"}, "person")
    viewing = {"title": "Viewing", "starts_at": ago(hours=2), "status": "planned"}
    daemon.records.put(space, "event", viewing, "person")

    got = client.get(f"/spaces/{space}/since").json()
    assert "since" not in got and got["lines"] == 3
    kinds = [(c["kind"], c["title"]) for c in got["changes"]]
    assert sorted(kinds) == [
        ("due", "Send the plan"),
        ("due", "Viewing"),
        ("note", "Flat by the park"),
        ("run", "New listings"),
    ]
    assert [c["at"] for c in got["changes"]] == sorted((c["at"] for c in got["changes"]), reverse=True)
    [run] = [c for c in got["changes"] if c["kind"] == "run"]
    assert run["code"] == {"code": "standing.since.ran", "values": {"n": 2, "new": 3}}
    [due] = [c for c in got["changes"] if c["title"] == "Send the plan"]
    assert due["code"]["code"] == "standing.since.request"


def test_looking_moves_the_mark_and_then_there_is_nothing(client: TestClient, daemon: Daemon) -> None:
    space = static_project(daemon, ORIGIN)
    aged(daemon, space)
    daemon.records.set_kinds(space, {"kinds": ["note", "event"]})
    daemon.records.put(space, "note", {"title": "Found", "text": "x"}, "routine")
    daemon.records.put(
        space, "event", {"title": "Viewing", "starts_at": ago(hours=1), "status": "planned"}, "person"
    )
    daemon.store.run("UPDATE records SET created = ? WHERE space_id = ?", (ago(minutes=1), space))
    assert len(client.get(f"/spaces/{space}/since").json()["changes"]) == 2
    assert client.post(f"/spaces/{space}/seen", json={}).json() == {}
    after = client.get(f"/spaces/{space}/since").json()
    assert after["changes"] == [] and after["since"]
    assert client.post(f"/spaces/{space}/seen", json={}).json() == {"since": after["since"]}


def test_only_what_a_person_should_hear_of_a_run(client: TestClient, daemon: Daemon) -> None:
    space = static_project(daemon, ORIGIN)
    aged(daemon, space)
    ids = [
        client.post(f"/spaces/{space}/schedules", json=schedule(ORIGIN, name=name)).json()["routine"]["id"]
        for name in ("Signed out", "Held", "Broke")
    ]
    ran(daemon, space, ids[0], "skipped", reason="signed_out")
    ran(daemon, space, ids[1], "skipped", reason="paused")
    ran(daemon, space, ids[2], "failed")
    quiet = client.post(f"/spaces/{space}/schedules", json=schedule(ORIGIN, name="Nothing new"))
    ran(daemon, space, quiet.json()["routine"]["id"], kept=0)  # it looked, and nothing had changed
    got = {c["title"]: c["code"]["code"] for c in client.get(f"/spaces/{space}/since").json()["changes"]}
    assert got == {"Signed out": "standing.since.signed_out", "Broke": "standing.since.failed"}


def test_a_later_revision_is_no_new_find(client: TestClient, daemon: Daemon) -> None:
    space = static_project(daemon, ORIGIN)
    aged(daemon, space)
    daemon.records.set_kinds(space, {"kinds": ["note"]})
    daemon.records.put(space, "note", {"key": "k", "title": "Found", "text": "x"}, "routine")
    client.post(f"/spaces/{space}/seen", json={})
    daemon.records.put(space, "note", {"key": "k", "title": "Found", "text": "changed"}, "routine")
    daemon.store.run(
        "UPDATE records SET created = ? WHERE space_id = ? AND rev = 2", (ago(seconds=-5), space)
    )
    assert client.get(f"/spaces/{space}/since").json()["changes"] == []


def test_an_unknown_project_is_told_apart(client: TestClient) -> None:
    assert client.get("/spaces/spc_none/since").status_code == 404
    assert client.post("/spaces/spc_none/seen", json={}).status_code == 404
