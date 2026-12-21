"""Spend that survives (ADR 0062, amending ADR 0043): what a project spent in a month is read from the
ledger through an index on the project and the time, and the month is the calendar month in UTC, to
the second."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta, timezone

import pytest

from athena import clock
from athena.app import Daemon
from athena.spend import month_of


def studio(daemon: Daemon, **caps: float) -> str:
    space: str = daemon.spaces.create({"name": "Studio"})["id"]
    if caps:
        daemon.spend.set_caps(space, caps)
    return space


def spent_at(daemon: Daemon, space: str, ts: str, usd: float) -> None:
    """A priced metered row stamped at `ts`."""
    row = daemon.ledger.record(
        surface="turn",
        space_id=space,
        engine="muse",
        model="muse-spark-1.3",
        latency_ms=5,
        ok=True,
        input_tokens=1,
        output_tokens=1,
        cost_usd=usd,
        cost_estimated=True,
    )
    daemon.store.run("UPDATE ledger SET ts = ? WHERE id = ?", (ts, row["id"]))


def pin(monkeypatch: pytest.MonkeyPatch, when: datetime) -> None:
    monkeypatch.setattr(clock, "now", lambda: when)


# --- $3: the month through an index ------------------------------------------------------------------


def test_the_months_spend_is_read_through_the_ledgers_project_and_time_index(daemon: Daemon) -> None:
    space = studio(daemon)
    spent_at(daemon, space, "2026-12-03T10:00:00Z", 0.25)
    said: list[str] = []
    daemon.store.db.set_trace_callback(said.append)
    try:
        assert daemon.spend.spent(space, "2026-12") == pytest.approx(0.25)
    finally:
        daemon.store.db.set_trace_callback(None)
    [sql] = [s for s in said if "FROM ledger" in s]
    plan = " | ".join(str(r["detail"]) for r in daemon.store.query("EXPLAIN QUERY PLAN " + sql))
    assert "INDEX ledger_space" in plan and "SCAN ledger" not in plan, plan
    assert "substr" not in sql  # a range on the stamp, which the index can serve


def test_the_last_second_of_a_month_and_the_first_of_the_next_fall_in_their_own_months(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = studio(daemon, month_usd=100.0)
    spent_at(daemon, space, "2026-11-30T23:59:59Z", 0.01)  # November's last second
    spent_at(daemon, space, "2026-12-01T00:00:00Z", 0.02)  # December's first
    spent_at(daemon, space, "2026-12-31T23:59:59Z", 0.04)  # the year's last second
    spent_at(daemon, space, "2027-01-01T00:00:00Z", 0.08)  # the next year's first
    assert daemon.spend.spent(space, "2026-11") == pytest.approx(0.01)
    assert daemon.spend.spent(space, "2026-12") == pytest.approx(0.06)
    assert daemon.spend.spent(space, "2027-01") == pytest.approx(0.08)

    last = datetime(2026, 12, 31, 23, 59, 59, tzinfo=UTC)
    pin(monkeypatch, last)
    view = daemon.spend.view(space)
    assert (view["month"], view["spent_usd"]) == ("2026-12", pytest.approx(0.06))
    pin(monkeypatch, last + timedelta(seconds=1))
    view = daemon.spend.view(space)
    assert (view["month"], view["spent_usd"]) == ("2027-01", pytest.approx(0.08))


def test_the_month_is_the_utc_month_whatever_the_offset() -> None:
    plus_one = timezone(timedelta(hours=1))
    assert month_of(datetime(2027, 1, 1, 0, 30, tzinfo=plus_one)) == "2026-12"  # 23:30 UTC
    assert month_of(datetime(2026, 12, 31, 19, 0, tzinfo=timezone(timedelta(hours=-5)))) == "2027-01"
