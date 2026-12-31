"""Results land in place (ADR 0050): every event of a turn names its turn and its place, every result that
changes a project's region carries the project's revision, so a window can refuse a late one."""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any

from starlette.testclient import TestClient

from athena import regions
from athena.app import Daemon
from athena.busy import Busy
from athena.contracts import AppEvent, ReportView
from athena.engine import ToolCall
from athena.engine.scripted import ScriptedEngine
from athena.report import compose
from athena.spaces import Spaces
from athena.store import Store
from athena.turn import dispatch, run_turn
from connectors_kit import conforms
from records_kit import creator, project, stat, told

__all__ = ["told"]


# --- a turn's stream is numbered -------------------------------------------------------------------


def _run(client: TestClient, text: str, space_id: str = "") -> list[dict[str, Any]]:
    r = client.post("/run", json={"text": text, "space_id": space_id})
    assert r.status_code == 200, r.text
    return [json.loads(line) for line in r.text.splitlines() if line]


def test_every_event_of_a_turn_names_the_turn_and_its_place(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Tea"})["id"]
    events = _run(client, "remember that I like oolong", space)
    assert events[0]["type"] == "start" and events[-1]["type"] == "done"
    assert {e["turn_id"] for e in events} == {events[0]["turn_id"]}
    assert [e["seq"] for e in events] == list(range(1, len(events) + 1))
    again = _run(client, "hello again", space)
    assert again[0]["turn_id"] != events[0]["turn_id"] and again[0]["seq"] == 1


def test_a_stream_left_early_lets_go_of_its_project(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Tea"})["id"]
    events = run_turn(daemon, ScriptedEngine(), "hello", space)
    first = next(events)
    assert first["seq"] == 1 and daemon.busy.live(space)
    events.close()  # type: ignore[attr-defined]  # the window went away
    assert not daemon.busy.live(space)


def test_stamp_numbers_what_it_is_given_and_keeps_the_turn_of_its_start() -> None:
    inner = iter([{"type": "start", "turn_id": "turn_x"}, {"type": "text", "delta": "a"}, {"type": "done"}])
    out = list(regions.stamp(inner))
    assert [(e["turn_id"], e["seq"]) for e in out] == [("turn_x", 1), ("turn_x", 2), ("turn_x", 3)]
    assert out[1] == {"type": "text", "delta": "a", "turn_id": "turn_x", "seq": 2}


# --- a project's regions carry its revision --------------------------------------------------------


def test_the_revision_only_grows_across_records_and_the_report(
    daemon: Daemon, client: TestClient, told: list[dict[str, Any]]
) -> None:
    space = project(daemon)
    assert regions.rev_of(daemon.store, space) == 0
    daemon.records.put(space, "creator", creator(), "athena")
    daemon.records.put(space, "creator", creator(), "athena")  # nothing appended: nothing moves
    daemon.records.put(space, "stat", stat(10), "athena")
    view = compose.view(daemon, space)
    block = view["spec"]["blocks"][0]["id"]
    compose.set_pins(daemon, space, {"pinned": [block]})
    region = [(e["type"], e.get("region"), e.get("region_rev")) for e in told if "region" in e]
    assert region == [
        ("records_changed", "records", 1),
        ("records_changed", "records", 2),
        ("report", "report", 3),
    ]
    for event in told:
        if "region" in event:
            conforms(event, AppEvent)
    assert regions.rev_of(daemon.store, space) == 3

    listed = client.get(f"/spaces/{space}/records").json()
    assert listed["region_rev"] == 3 and len(listed["records"]) == 2
    report = client.get(f"/spaces/{space}/report").json()
    conforms(report, ReportView)
    assert report["region_rev"] == 3
    history = client.get(f"/records/{listed['records'][0]['id']}/history").json()
    assert "region_rev" not in history  # a record's history is ordered by its own revisions


def test_each_project_counts_its_own_revision(daemon: Daemon) -> None:
    a, b = project(daemon), project(daemon)
    daemon.records.put(a, "stat", stat(1), "athena")
    daemon.records.put(a, "stat", stat(2), "athena")
    daemon.records.put(b, "stat", stat(1), "athena")
    assert (regions.rev_of(daemon.store, a), regions.rev_of(daemon.store, b)) == (2, 1)
    assert regions.rev_of(daemon.store, "") == 0 and regions.bump(daemon.store, "") == 0  # core keeps none
    assert regions.bump(daemon.store, "spc_gone00000000") == 0


def test_parts_in_a_reply_carry_the_revision_their_figures_were_counted_at(daemon: Daemon) -> None:
    space = project(daemon)
    daemon.records.put(space, "stat", stat(10), "athena")
    part = {"kind": "stat", "title": "Views", "binding": {"kind": "stat", "agg": "count"}}
    done = dispatch(daemon, space, ToolCall("c1", "show_blocks", {"blocks": [part]}))
    (event,) = done.events
    assert event["type"] == "blocks" and event["shown"]["blocks"]
    assert (event["region"], event["region_rev"]) == ("records", 1)


def test_the_revision_survives_a_restart(tmp_path: Path) -> None:
    first = Daemon.open(tmp_path)
    space = project(first)
    first.records.put(space, "stat", stat(1), "athena")
    first.store.close()
    again = Daemon.open(tmp_path)
    assert regions.rev_of(again.store, space) == 1
    assert regions.bump(again.store, space) == 2
    again.store.close()


def test_a_project_stored_before_revisions_starts_at_zero(tmp_path: Path) -> None:
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript(
        "CREATE TABLE spaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, brief TEXT NOT NULL, "
        "apps TEXT NOT NULL, hue INTEGER NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL);"
        "INSERT INTO spaces VALUES ('spc_0000000000cc', 'Old', '', '[]', 3, "
        "'2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z');"
    )
    old.close()
    store = Store(path)
    assert Spaces(store, Busy()).get("spc_0000000000cc")["name"] == "Old"
    assert regions.rev_of(store, "spc_0000000000cc") == 0
    assert regions.bump(store, "spc_0000000000cc") == 1
    store.close()


# --- a draft an older version kept -----------------------------------------------------------------


def test_a_draft_an_older_version_kept_leaves_with_the_export_and_with_its_project(
    client: TestClient, daemon: Daemon
) -> None:
    space = daemon.spaces.create({"name": "Tea"})["id"]
    daemon.store.run("INSERT INTO composer_drafts VALUES (?, 'about oolong', '[]', '2026-12-21')", (space,))
    kept = client.get("/export").json()["data"]["composer_drafts"]
    assert [(row["space_id"], row["text"]) for row in kept] == [(space, "about oolong")]
    daemon.spaces.erase(space)
    assert daemon.store.query("SELECT 1 FROM composer_drafts") == []
