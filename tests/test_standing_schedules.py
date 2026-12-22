"""LIFECYCLE.md, 5: `POST /spaces/{id}/schedules` makes a `fetch` routine, under one set of rules, and
`DELETE /routines/{id}` takes a schedule away and leaves what it found."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.routines.store import next_daily
from athena.standing import schedules
from browser_kit import ORIGIN
from standing_kit import as_once, schedule, static_project


def post(client: TestClient, space: str, body: dict[str, Any]) -> Any:
    return client.post(f"/spaces/{space}/schedules", json=body)


def test_a_schedule_is_a_fetch_routine_that_is_due_at_once(client: TestClient, daemon: Daemon) -> None:
    space = static_project(daemon, ORIGIN)
    daemon.records.set_kinds(space, {"kinds": []})
    made = post(client, space, schedule(ORIGIN, every_minutes=15))
    assert made.status_code == 200
    routine = made.json()["routine"]
    assert (routine["kind"], routine["name"], routine["state"]) == ("fetch", "New listings", "on")
    assert (routine["cadence_s"], routine["ask"], routine["url"]) == (
        900,
        "two-room flats",
        f"{ORIGIN}/listings",
    )
    assert "at" not in routine and routine["next_at"]
    assert "note" in daemon.records.kinds(space)  # where its finds go
    listed = client.get(f"/spaces/{space}/routines").json()["routines"]
    assert [r["id"] for r in listed if r["kind"] == "fetch"] == [routine["id"]]


def test_one_set_for_a_time_of_day_is_next_due_at_that_time(client: TestClient, daemon: Daemon) -> None:
    space = static_project(daemon, ORIGIN)
    routine = post(client, space, schedule(ORIGIN, at="07:30")).json()["routine"]
    assert (routine["at"], routine["cadence_s"]) == ("07:30", 86400)
    due = datetime.fromisoformat(routine["next_at"].replace("Z", "+00:00"))
    local = due.astimezone()
    assert (local.hour, local.minute) == (7, 30) and timedelta(0) <= due - datetime.now(UTC) <= timedelta(
        days=1
    )
    # an interval given later replaces the time of day
    changed = client.patch(f"/routines/{routine['id']}", json={"cadence_s": 3600}).json()
    assert changed["cadence_s"] == 3600 and "at" not in changed


def test_the_next_daily_time_is_strictly_after() -> None:
    base = datetime(2026, 3, 10, 9, 0).astimezone()
    assert next_daily(base, "09:00").astimezone().day == 11
    assert next_daily(base - timedelta(minutes=1), "09:00").astimezone().day == 10


@pytest.mark.parametrize(
    ("change", "word"),
    [
        ({"name": " "}, "name"),
        ({"url": "file:///c:/x"}, "http"),
        ({"url": "https://elsewhere.example/listings"}, "elsewhere.example is not one of this project's"),
        ({"ask": ""}, "what to keep"),
        ({"every_minutes": 14}, "every 15 minutes"),
        ({"every_minutes": "60"}, "every 15 minutes"),
        ({"every_minutes": 10**12}, "every 15 minutes"),
        ({"at": "25:00", "every_minutes": None}, "HH:MM"),
        ({"at": "09:00"}, "Choose one"),
        ({"every_minutes": None}, "Choose one"),
    ],
)
def test_a_schedule_that_does_not_fit_is_refused_in_words(
    client: TestClient, daemon: Daemon, change: dict[str, Any], word: str
) -> None:
    space = static_project(daemon, ORIGIN)
    refused = post(client, space, schedule(ORIGIN) | change)
    assert refused.status_code == 400 and word in refused.json()["reason"]
    assert refused.json()["reason_code"]["code"].startswith("standing.")
    assert schedules.of_space(daemon, space) == []


def test_nothing_runs_for_a_need_answered_once_or_a_closed_project(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    once = static_project(daemon, ORIGIN, "A price")
    as_once(monkeypatch, daemon, once)
    assert "once" in post(client, once, schedule(ORIGIN)).json()["reason"]
    closed = static_project(daemon, ORIGIN, "Old")
    daemon.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (closed,))
    assert post(client, closed, schedule(ORIGIN)).status_code == 409
    assert post(client, "spc_none", schedule(ORIGIN)).status_code == 404


def test_the_most_a_project_holds_is_a_setting(client: TestClient, daemon: Daemon) -> None:
    space = static_project(daemon, ORIGIN)
    daemon.usage.params.set("schedules_max", 1)
    assert post(client, space, schedule(ORIGIN)).status_code == 200
    full = post(client, space, schedule(ORIGIN, name="Another"))
    assert full.status_code == 400 and "already has 1 schedule" in full.json()["reason"]


def test_removing_a_schedule_keeps_what_it_found_and_removes_nothing_else(
    client: TestClient, daemon: Daemon
) -> None:
    space = static_project(daemon, ORIGIN)
    routine = post(client, space, schedule(ORIGIN)).json()["routine"]
    daemon.records.put(space, "note", {"title": "A flat", "text": "two rooms"}, "athena")
    assert client.delete(f"/routines/{routine['id']}").json() == {"ok": True}
    assert schedules.of_space(daemon, space) == []
    assert len(daemon.records.every(space)) == 1
    assert client.delete(f"/routines/{routine['id']}").status_code == 404
    daemon.records.set_kinds(space, {"kinds": ["creator", "track"]})
    watch = daemon.routines.ensure_defaults(space)[0]
    refused = client.delete(f"/routines/{watch['id']}")
    assert refused.status_code == 400 and "Only a schedule" in refused.json()["reason"]


def test_a_paused_or_closed_schedule_keeps_nothing_running(client: TestClient, daemon: Daemon) -> None:
    space = static_project(daemon, ORIGIN)
    routine = post(client, space, schedule(ORIGIN)).json()["routine"]
    assert client.get("/standing").json()["active"] == 1
    client.patch(f"/routines/{routine['id']}", json={"state": "paused"})
    assert client.get("/standing").json() == {
        "active": 0,
        "backstop": {"available": False, "registered": False},
    }
    client.patch(f"/routines/{routine['id']}", json={"state": "on"})
    daemon.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (space,))
    assert client.get("/standing").json()["active"] == 0


def test_a_schedules_page_stays_on_a_trusted_site(client: TestClient, daemon: Daemon) -> None:
    space = static_project(daemon, ORIGIN)
    routine = post(client, space, schedule(ORIGIN)).json()["routine"]
    refused = client.patch(f"/routines/{routine['id']}", json={"url": "https://elsewhere.example/x"})
    assert refused.status_code == 400 and "trusts" in refused.json()["reason"]
    moved = client.patch(f"/routines/{routine['id']}", json={"url": f"{ORIGIN}/other"})
    assert moved.json()["url"] == f"{ORIGIN}/other"


def test_a_project_erased_takes_its_schedules_and_what_they_remembered(
    client: TestClient, daemon: Daemon
) -> None:
    space = static_project(daemon, ORIGIN)
    post(client, space, schedule(ORIGIN))
    daemon.store.run("INSERT INTO standing_found VALUES (?,?,?)", (space, "d", "2026-01-01T00:00:00Z"))
    daemon.spaces.erase(space)
    assert schedules.held(daemon) == 0
    assert daemon.store.query("SELECT * FROM standing_found") == []
