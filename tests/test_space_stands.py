"""How a project stands is read from what is in it, never from its phase (ADR 0106): `empty` while there is
nothing in it to use, `goals` for one worked on without an end. The list and the one project say the same."""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import SpaceSummary

AT = "2026-12-26T00:00:00Z"


def _space(daemon: Daemon, *, built: bool = False, **row: Any) -> str:
    space_id = daemon.spaces.create({"name": "Trial"})["id"]
    for column, value in row.items():
        daemon.store.run(f"UPDATE spaces SET {column} = ? WHERE id = ?", (value, space_id))
    if built:
        daemon.store.run(
            "INSERT INTO workspaces(space_id, buildup_id, spec, signed) VALUES (?,?,?,?)",
            (space_id, "bld_1", "{}", AT),
        )
    return space_id


def _goals(daemon: Daemon, space_id: str, *states: str) -> None:
    body = json.dumps({"goals": [{"id": f"g{i}", "status": s} for i, s in enumerate(states)]})
    daemon.store.run(
        "INSERT INTO open_projects(space_id, folder, body, created, updated) VALUES (?,?,?,?,?)",
        (space_id, "", body, AT, AT),
    )


def _seen(daemon: Daemon, space_id: str) -> SpaceSummary:
    alone = daemon.spaces.get(space_id)
    (listed,) = [s for s in daemon.spaces.list() if s["id"] == space_id]
    assert listed == alone
    return alone


def _record(daemon: Daemon, s: str) -> None:
    daemon.records.on_change = None  # no report is composed in the background
    daemon.records.set_kinds(s, {"kinds": ["request"]})
    body = {"asked_by": "Ada", "what": "a quote", "received_at": AT, "status": "open"}
    daemon.records.put(s, "request", body, "person")


def _row(table: str, **values: Any) -> Callable[[Daemon, str], None]:
    """Puts one row for the project into a table, its other columns that must be there left blank."""

    def put(daemon: Daemon, s: str) -> None:
        needed = [
            c["name"] for c in daemon.store.query(f"PRAGMA table_info({table})") if c["notnull"] or c["pk"]
        ]
        row = {**dict.fromkeys(needed, ""), "space_id": s, **values}
        marks = ",".join("?" * len(row))
        daemon.store.run(f"INSERT INTO {table}({','.join(row)}) VALUES ({marks})", tuple(row.values()))

    return put


@pytest.mark.parametrize(
    "put",
    [
        _record,
        _row("files", id="f_1"),
        _row("sites", origin="https://a.test"),
        _row("apps", app_id="a_1"),
        _row("twins", id="tw_1"),
    ],
    ids=["record", "file", "site", "app", "twin"],
)
def test_a_project_with_panels_is_empty_until_something_is_in_it(
    daemon: Daemon, put: Callable[[Daemon, str], None]
) -> None:
    space_id, other = _space(daemon, built=True), _space(daemon, built=True)
    assert _seen(daemon, space_id)["empty"] is True
    daemon.memory.add(space_id, "It is for writers")  # said and kept, and still nothing on its page
    assert _seen(daemon, space_id)["empty"] is True
    put(daemon, space_id)
    assert "empty" not in _seen(daemon, space_id)
    assert _seen(daemon, other)["empty"] is True


def test_a_page_address_among_its_apps_counts_too(daemon: Daemon) -> None:
    space_id = _space(daemon, built=True, apps=json.dumps(["https://example.org"]))
    assert "empty" not in _seen(daemon, space_id)


def test_a_project_nobody_built_up_is_in_use_from_the_first_word(daemon: Daemon) -> None:
    space_id = _space(daemon)
    assert _seen(daemon, space_id)["empty"] is True
    daemon.memory.add(space_id, "It is for writers")
    assert "empty" not in _seen(daemon, space_id)


@pytest.mark.parametrize("row", [{"kept_turn": ""}, {"life": "open"}], ids=["kept from a need", "open-ended"])
def test_what_stands_otherwise_is_never_called_empty(daemon: Daemon, row: dict[str, str]) -> None:
    assert "empty" not in _seen(daemon, _space(daemon, **row))


def test_a_design_in_think_lab_is_never_called_empty(daemon: Daemon) -> None:
    space_id = _space(daemon)
    _row("labs", rev=1, body="{}")(daemon, space_id)
    assert "empty" not in _seen(daemon, space_id)


def test_an_open_ended_project_counts_its_goals_that_are_done(daemon: Daemon) -> None:
    space_id, bare, static = _space(daemon, life="open"), _space(daemon, life="open"), _space(daemon)
    _goals(daemon, space_id, "done", "done", "review", "queued", "failed", "dropped")
    _goals(daemon, bare, "dropped")
    _goals(daemon, static, "done")  # pointed at a folder, and nothing signed yet
    assert _seen(daemon, space_id)["goals"] == {"done": 2, "of": 5}
    assert "goals" not in _seen(daemon, bare)
    assert "goals" not in _seen(daemon, static)
