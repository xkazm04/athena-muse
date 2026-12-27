"""The records behind a figure (ADR 0093): `POST /spaces/{id}/report/evidence` answers what a binding reads
now, matched exactly as the report matches it, each record with the figure it gives in the named field
and that figure's own unit; the newest reading first, a capped list with the whole count, and a binding
the report's door would refuse refused in the same plain words."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.contracts import EVIDENCE_MAX, Binding, Block
from athena.report import compute
from records_kit import CREATOR, creator, project, stat, track, utc_days

__all__ = ["utc_days"]


pytestmark = pytest.mark.usefixtures(utc_days.__name__)

NOBODY = "spc_000000000000"


def _ask(client: TestClient, space: str, binding: object) -> dict[str, object]:
    r = client.post(f"/spaces/{space}/report/evidence", json={"binding": binding})
    assert r.status_code == 200, r.text
    out: dict[str, object] = r.json()
    return out


def test_a_count_lists_the_records_it_counts(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon)
    daemon.records.put(space, "creator", creator(), "athena")
    daemon.records.put(
        space, "creator", {**creator("Paper", "https://youtube.example/@paper"), "followed": False}, "athena"
    )
    binding: Binding = {"kind": "creator", "filter": {"followed": True}, "agg": "count"}
    got = _ask(client, space, binding)
    items = got["items"]
    assert isinstance(items, list) and [i["record"]["key"] for i in items] == [CREATOR]
    assert got["total"] == 1 and isinstance(got["region_rev"], int)
    assert "figure" not in items[0]  # a count names no field: no record gives it a figure
    # the same records the report's figure counts
    part: Block = {
        "id": "x",
        "kind": "stat",
        "title": "Followed",
        "span": 4,
        "binding": binding,
        "config": {},
    }
    value = compute.value(daemon.records, space, part, [])
    assert value["count"] == got["total"]


def test_readings_come_newest_first_with_their_figures_and_units(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon)
    for value, day in ((120, 3), (95, 1), (101, 2)):
        daemon.records.put(
            space, "stat", {**stat(value, f"2026-11-0{day}T12:00:00Z"), "unit": "count"}, "routine"
        )
    daemon.records.put(space, "stat", stat(7, metric="likes"), "routine")  # another metric is not read
    got = _ask(
        client, space, {"kind": "stat", "filter": {"metric": "views"}, "field": "value", "agg": "series"}
    )
    items = got["items"]
    assert isinstance(items, list)
    assert [i["figure"] for i in items] == [120, 101, 95]  # by when each was measured
    assert {i["unit"] for i in items} == {"count"}


def test_money_carries_its_currency_and_a_record_without_a_figure_carries_none(
    client: TestClient, daemon: Daemon
) -> None:
    space = project(daemon)
    paid_body = {
        "creator_key": CREATOR,
        "state": "agreed",
        "thread_key": "offer",
        "fee": {"amount": 250, "currency": "EUR"},
    }
    daemon.records.put(space, "agreement", paid_body, "person")
    other = {"creator_key": "https://youtube.example/@paper", "state": "proposed", "thread_key": "bio"}
    daemon.records.put(space, "agreement", other, "person")
    got = _ask(client, space, {"kind": "agreement", "field": "fee", "agg": "sum"})
    items = got["items"]
    assert isinstance(items, list) and got["total"] == 2
    paid = next(i for i in items if i["record"]["body"]["state"] == "agreed")
    assert paid["figure"] == 250 and paid["unit"] == "EUR"
    unpaid = next(i for i in items if i["record"]["body"]["state"] == "proposed")
    assert "figure" not in unpaid and "unit" not in unpaid


def test_an_overdue_request_carries_its_computed_days(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(clock, "now", lambda: datetime(2026, 11, 10, 12, tzinfo=UTC))
    space = project(daemon)
    body = {
        "asked_by": "Mara",
        "what": "A date",
        "received_at": "2026-11-01T09:00:00Z",
        "status": "open",
        "due": "2026-11-05",
    }
    daemon.records.put(space, "request", body, "person")
    done = {**body, "what": "Done already", "status": "done", "received_at": "2026-11-02T09:00:00Z"}
    daemon.records.put(space, "request", done, "person")
    got = _ask(
        client, space, {"kind": "request", "filter": {"overdue": True}, "field": "days_overdue", "agg": "sum"}
    )
    items = got["items"]
    assert isinstance(items, list) and len(items) == 1
    assert items[0]["figure"] == 5 and items[0]["unit"] == "days"
    assert items[0]["computed"] == {"overdue": True, "days_overdue": 5}


def test_the_list_is_capped_and_the_total_counts_every_record(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon)
    for n in range(EVIDENCE_MAX + 3):
        daemon.records.put(space, "track", track(f"https://youtube.example/watch?v={n}"), "athena")
    got = _ask(client, space, {"kind": "track"})
    assert isinstance(got["items"], list) and len(got["items"]) == EVIDENCE_MAX
    assert got["total"] == EVIDENCE_MAX + 3


def test_a_binding_the_door_refuses_is_refused_in_plain_words(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon, kinds=["track", "stat"])
    url = f"/spaces/{space}/report/evidence"
    cases = [
        ({"binding": {"kind": "creator"}}, "this project keeps no creator entries"),
        ({"binding": {"kind": "track", "filter": {"mood": "calm"}}}, "track entries have no mood"),
        ({"binding": {"kind": "stat", "field": "value"}}, "it reads stats without naming one metric"),
        ({"binding": {"kind": "track", "field": "title"}}, "title is not a figure track entries keep"),
        ({}, "send the binding of the figure to read its records"),
    ]
    for body, words in cases:
        r = client.post(url, json=body)
        assert r.status_code == 400 and r.json()["error"] == "bad_request", body
        assert words in r.json()["reason"], (body, r.json())
    assert (
        client.post(f"/spaces/{NOBODY}/report/evidence", json={"binding": {"kind": "track"}}).json()["error"]
        == "unknown_ref"
    )
    none = project(daemon, kinds=[])
    assert (
        client.post(f"/spaces/{none}/report/evidence", json={"binding": {"kind": "track"}}).status_code == 400
    )
