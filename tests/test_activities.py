"""Who does what (ADR 0226): every call has an activity, and what it took is told by the model that did it."""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path
from typing import Any, get_args

import pytest
from starlette.testclient import TestClient

from athena import activities, clock
from athena.app import Daemon
from athena.clock import iso
from athena.contracts import Activity, Surface
from test_scale_reads import plan, said


def _call(daemon: Daemon, surface: Any = "turn", tag: str | None = None, **of: Any) -> None:
    row: dict[str, Any] = {
        "space_id": "",
        "engine": "claude_code",
        "model": "opus",
        "latency_ms": 100,
        "ok": True,
    }
    daemon.ledger.record(surface=surface, tag=tag, **{**row, **of})


def _rows(client: TestClient, ask: str = "") -> dict[tuple[str, str], dict[str, Any]]:
    return {(r["activity"], r["model"]): r for r in client.get(f"/ledger/activities{ask}").json()["rows"]}


def test_every_surface_has_an_activity_and_every_activity_a_call() -> None:
    assert set(activities.OF_SURFACE) == set(get_args(Surface))
    told = {
        *activities.OF_SURFACE.values(),
        *activities.OF_TAG.values(),
        activities.activity_of("turn", "picture"),
    }
    assert told == set(get_args(Activity))


def test_a_tag_that_says_what_a_call_was_for_is_one_the_program_writes() -> None:
    source = "\n".join(
        p.read_text(encoding="utf-8")
        for p in Path(activities.__file__).parent.rglob("*.py")
        if p.name != "activities.py"
    )
    for tag in activities.OF_TAG:
        assert f'"{tag}"' in source, tag


@pytest.mark.parametrize(
    ("surface", "tag", "activity"),
    [
        ("design", None, "plans"),
        ("design", "lab-talk", "plans"),
        ("design", "adopt:read", "reading"),
        ("design", "swarm:plan", "code"),
        ("design", "picture", "pictures"),
        ("turn", "picture", "pictures"),
        ("reading_file", "picture", "reading"),
        ("turn", "search", "search"),
        ("report", "layout:asked:abc", "reports"),
        ("probe", "meeting", "talk"),
    ],
)
def test_the_tag_tells_apart_what_one_surface_holds(surface: str, tag: str | None, activity: str) -> None:
    assert activities.activity_of(surface, tag) == activity


def test_an_activity_is_told_by_the_model_that_did_it(client: TestClient, daemon: Daemon) -> None:
    for ms in (100, 900, 200):
        _call(daemon, "page", latency_ms=ms, input_tokens=10, output_tokens=1, cost_usd=0.5)
    _call(daemon, "page_mend", latency_ms=5000, ok=False, error="no")
    _call(daemon, "page_read", model="sonnet", engine="claude_api", input_tokens=7, cost_usd=0.25)
    rows = _rows(client)
    assert set(rows) == {("pages", "opus"), ("pages", "sonnet")}
    one = rows["pages", "opus"]
    assert (one["took"]["calls"], one["took"]["plan_calls"], one["took"]["plan_usd"]) == (4, 4, 1.5)
    assert one["took"]["cost_usd"] == 0  # a plan is never money billed
    assert (one["input_tokens"], one["output_tokens"], one["untold"], one["failed"]) == (30, 3, 1, 1)
    assert one["ms"] == 200  # the middle of those that were answered
    assert rows["pages", "sonnet"]["took"]["cost_usd"] == 0.25


def test_a_model_that_never_answered_took_no_time_anybody_knows(client: TestClient, daemon: Daemon) -> None:
    _call(daemon, ok=False, error="no")
    assert "ms" not in _rows(client)["talk", "opus"]


def test_the_last_days_or_a_month_and_every_project_or_one(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "One"})["id"]
    here = clock.now()
    _call(daemon, space_id=space)
    _call(daemon, "twin", at=iso(here - timedelta(days=activities.DAYS + 1)))
    _call(daemon, "report", at="2024-05-31T23:59:59Z")
    _call(daemon, "routine", at="2024-06-01T00:00:00Z")
    assert set(_rows(client)) == {("talk", "opus")}
    assert set(_rows(client, "?month=2024-05")) == {("reports", "opus")}
    assert set(_rows(client, f"?space={space}")) == {("talk", "opus")}
    assert _rows(client, "?space=core") == {}
    page = client.get("/ledger/activities?month=2024-06").json()
    assert page["month"] == "2024-06"
    assert page["months"][-2:] == ["2024-06", "2024-05"]


def test_no_call_of_a_month_is_left_out_and_no_other_is_looked_at(client: TestClient, daemon: Daemon) -> None:
    for n, surface in enumerate(get_args(Surface)):
        _call(daemon, surface, space_id=f"spc_{n % 3}")
    with said(daemon) as seen:
        rows = _rows(client).values()
    month = client.get("/ledger?limit=1").json()["totals"]
    assert sum(r["took"]["calls"] for r in rows) == month["calls"] == len(get_args(Surface))
    asked = next(s for s in seen if "json_group_array" in s)
    assert "SCAN l" not in plan(daemon, asked)


@pytest.mark.parametrize("month", ["2024", "2024-13", "last", "2024-1"])
def test_a_month_is_written_as_one(client: TestClient, month: str) -> None:
    assert client.get(f"/ledger/activities?month={month}").status_code == 400
