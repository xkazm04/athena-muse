"""Spend that survives (ADR 0062, amending ADR 0043): every call that reached the provider is on the
ledger, failed and abandoned ones too, at its reported usage or else its estimate (est.); what a
project spent in a month is read from the ledger alone, through an index on the project and the time,
and the month is the calendar month in UTC, to the second."""

from __future__ import annotations

import json
from collections.abc import Iterator
from contextlib import ExitStack
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import pytest

from athena import clock
from athena.app import Daemon
from athena.contracts import LedgerRow
from athena.drafts.author import call_model
from athena.engine import EngineError, TextDelta, Usage
from athena.engine.claude_code import ClaudeCodeEngine
from athena.routines.context import RunContext
from athena.routines.context import call as routine_call
from athena.spend import CUT_OFF, LEFT, UNANSWERED, Spend, SpendRefused, guess, month_of
from athena.store import ERASED_SPACE, Store
from athena.turn import run_turn
from routines_kit import project as routine_project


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


# --- $1: every call that reached the provider is on the ledger -----------------------------------------

#: A reply bound that makes the estimate about $0.43 at muse-spark-1.3's rate ($4.25 per 1M out).
BOUND = 100_000


class Streams:
    """A Muse API stand-in, paid per token: yields `chunks`, then fails with `fail` when given, else
    reports `usage` when given."""

    id = "muse"
    simulated = False
    cost_estimated = True
    model = "muse-spark-1.3"
    max_tokens = BOUND

    def __init__(
        self, chunks: list[Any] | None = None, *, usage: Usage | None = None, fail: str | None = None
    ) -> None:
        self.chunks = (
            [TextDelta("Here "), TextDelta("is "), TextDelta("the plan.")] if chunks is None else chunks
        )
        self.usage = usage
        self.fail = fail
        self.calls = 0

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.calls += 1
        yield from self.chunks
        if self.fail is not None:
            raise EngineError(self.fail)
        if self.usage is not None:
            yield self.usage

    def probe(self) -> dict[str, Any]:
        return {"ok": True}


def rows(daemon: Daemon, space: str) -> list[LedgerRow]:
    return daemon.ledger.page(50, space)["rows"]


def test_a_reply_left_mid_stream_leaves_one_estimated_row_and_the_next_call_is_refused(
    daemon: Daemon,
) -> None:
    space = studio(daemon, month_usd=0.6)  # room for one estimate (~$0.43), not two
    engine = Streams(usage=Usage(10, 10))
    stream = iter(run_turn(daemon, engine, "Plan the week", space))  # type: ignore[arg-type]
    while next(stream)["type"] != "text":
        pass
    stream.close()  # the window went away with the reply half said

    [row] = rows(daemon, space)
    assert row["ok"] is False and row["cost_estimated"] is True
    assert "input_tokens" not in row and "left before it finished" in row.get("error", "")
    assert row["cost_usd"] == pytest.approx(guess(engine, [], []).cost_usd, abs=0.01)  # type: ignore[arg-type]
    view = daemon.spend.view(space)
    assert view["held_usd"] == 0 and view["spent_usd"] == pytest.approx(row["cost_usd"], abs=1e-6)

    again = list(run_turn(daemon, engine, "And next week?", space))  # type: ignore[arg-type]
    assert any("monthly limit" in e.get("reason", "") for e in again) and engine.calls == 1


def test_a_call_that_failed_after_its_first_words_counts_at_its_estimate(daemon: Daemon) -> None:
    space = studio(daemon, month_usd=5.0)
    engine = Streams(fail="Meta's answer was cut off before it finished")
    events = list(run_turn(daemon, engine, "Plan the week", space))  # type: ignore[arg-type]
    assert [e["reason"] for e in events if e["type"] == "error"] == [engine.fail]
    [row] = rows(daemon, space)
    assert row["ok"] is False and row["error"] == engine.fail and row["cost_estimated"] is True
    assert row["cost_usd"] == pytest.approx(0.43, abs=0.01)
    assert daemon.spend.view(space)["spent_usd"] == pytest.approx(row["cost_usd"], abs=1e-6)


def test_a_call_that_never_reached_the_provider_counts_nothing(daemon: Daemon) -> None:
    space = studio(daemon, month_usd=5.0)
    engine = Streams([], fail="Could not reach Meta")
    list(run_turn(daemon, engine, "Plan the week", space))  # type: ignore[arg-type]
    [row] = rows(daemon, space)
    assert row["ok"] is False and "cost_usd" not in row
    assert daemon.spend.view(space)["spent_usd"] == 0


def test_a_call_with_no_usage_is_on_the_ledger_at_its_estimate_so_a_new_spend_reads_the_same(
    daemon: Daemon,
) -> None:
    space = studio(daemon, month_usd=5.0)
    list(run_turn(daemon, Streams(), "Plan the week", space))  # type: ignore[arg-type]
    [row] = rows(daemon, space)
    assert row["ok"] is True and row["cost_estimated"] is True and "input_tokens" not in row
    assert row["cost_usd"] == pytest.approx(0.43, abs=0.01)  # the estimate, labelled est.
    month = daemon.spend.view(space)["month"]
    assert daemon.spend.spent(space, month) == pytest.approx(row["cost_usd"])
    again = Spend(daemon.store)  # a restart: nothing of the figure lived in the old object
    assert again.spent(space, month) == pytest.approx(row["cost_usd"])
    assert again.view(space) == daemon.spend.view(space)


def test_a_draft_step_and_a_routine_read_cut_off_mid_reply_count_at_their_estimate(daemon: Daemon) -> None:
    space = studio(daemon, month_usd=5.0)
    with pytest.raises(EngineError, match="cut off"):
        call_model(daemon, Streams(fail="cut off"), space, [{"role": "user", "content": "write it"}])  # type: ignore[arg-type]
    with pytest.raises(EngineError, match="cut off"):
        routine_call(daemon, Streams(fail="cut off"), space, [{"role": "user", "content": "read it"}])  # type: ignore[arg-type]
    design, routine = sorted(rows(daemon, space), key=lambda r: r["surface"])
    assert (design["surface"], routine["surface"]) == ("design", "routine")
    for row in (design, routine):
        assert row["ok"] is False and row["cost_usd"] == pytest.approx(0.43, abs=0.01)
    assert daemon.spend.view(space)["spent_usd"] == pytest.approx(
        design["cost_usd"] + routine["cost_usd"], abs=1e-6
    )


def test_a_routine_run_is_charged_with_a_failed_call_that_cost_money(daemon: Daemon) -> None:
    space = routine_project(daemon, None)
    routine = next(r for r in daemon.routines.ensure_defaults(space) if r["kind"] == "watch")
    ctx = RunContext(daemon, space, routine)
    mark = ctx.ledger_mark()
    base = {"space_id": space, "engine": "muse", "model": "muse-spark-1.3", "latency_ms": 5, "ok": False}
    daemon.ledger.record(surface="twin", cost_usd=0.2, cost_estimated=True, error="cut off", **base)  # type: ignore[arg-type]
    daemon.ledger.record(surface="twin", error="Could not reach Meta", **base)  # type: ignore[arg-type]
    ctx.charge_since(mark)
    assert ctx.spent_usd == pytest.approx(0.2) and ctx.unpriced == 0  # a call that never reached is free


def test_an_agent_run_left_mid_reply_is_on_the_ledger(daemon: Daemon) -> None:
    """An engine that calls tools itself (ADR 0015) on the person's plan: no money, but still one row."""
    daemon.mcp_url = "http://127.0.0.1:9/mcp"
    space = studio(daemon)
    said = json.dumps({"type": "assistant", "message": {"content": [{"type": "text", "text": "Working."}]}})
    done = json.dumps({"type": "result", "subtype": "success", "is_error": False, "total_cost_usd": 0.01})
    engine = ClaudeCodeEngine("claude", model="sonnet", streamer=lambda _call: iter([said, done]))
    stream = iter(run_turn(daemon, engine, "Look into it", space))
    while next(stream)["type"] != "text":
        pass
    stream.close()
    [row] = rows(daemon, space)
    assert (row["engine"], row["ok"], row.get("error")) == ("claude_code", False, LEFT)


# --- $2: durable holds ---------------------------------------------------------------------------------


def test_a_hold_is_seen_from_another_connection_to_the_same_file(tmp_path: Path) -> None:
    """A new `Spend`, even on its own connection, reports what a running call holds, and the check
    and the hold are one transaction: the second call cannot take the last of the limit."""
    first = Daemon.open(tmp_path / "data")
    other = Store(tmp_path / "data" / "athena.db")
    try:
        space = studio(first, month_usd=0.6)
        engine = Streams()
        messages = [{"role": "user", "content": "hi"}]
        with first.spend.held(engine, space, messages, [], surface="turn") as hold:  # type: ignore[arg-type]
            seen = Spend(other).view(space)
            assert hold.held_usd > 0 and seen["held_usd"] == pytest.approx(hold.held_usd, abs=1e-6)
            assert seen == first.spend.view(space)
            with (
                pytest.raises(SpendRefused, match="monthly limit"),
                Spend(other).held(engine, space, messages, [], surface="turn"),  # type: ignore[arg-type]
            ):
                pass
        assert Spend(other).view(space)["held_usd"] == 0
    finally:
        other.close()
        first.store.close()


def test_a_restart_mid_reply_counts_the_call_once_at_its_estimate(tmp_path: Path) -> None:
    before = Daemon.open(tmp_path / "data")
    space = studio(before, month_usd=0.6)
    engine = Streams(usage=Usage(10, 10))
    stream = iter(run_turn(before, engine, "Plan the week", space))  # type: ignore[arg-type]
    while next(stream)["type"] != "text":
        pass  # the app stops here: the call reached the provider, and its reply never ended

    after = Daemon.open(tmp_path / "data")  # the next start
    try:
        [row] = rows(after, space)
        assert row["ok"] is False and row["error"] == CUT_OFF and row["cost_estimated"] is True
        assert row["cost_usd"] == pytest.approx(0.43, abs=0.01) and "input_tokens" not in row
        view = after.spend.view(space)
        assert view["held_usd"] == 0 and view["spent_usd"] == pytest.approx(row["cost_usd"], abs=1e-6)
        again = list(run_turn(after, Streams(), "And next week?", space))  # type: ignore[arg-type]
        assert any("monthly limit" in e.get("reason", "") for e in again)

        stream.close()  # the old run's own end, should it come: never a second row
        assert len(rows(after, space)) == 1 and after.spend.view(space) == view
    finally:
        after.store.close()
        before.store.close()


def test_a_restart_before_the_first_chunk_releases_the_hold_and_counts_nothing(tmp_path: Path) -> None:
    before = Daemon.open(tmp_path / "data")
    space = studio(before, month_usd=5.0)
    with ExitStack() as stack:
        stack.enter_context(before.spend.held(Streams(), space, [], [], surface="design", tag="t"))  # type: ignore[arg-type]
        assert before.spend.view(space)["held_usd"] > 0
        after = Daemon.open(tmp_path / "data")
        try:
            [row] = rows(after, space)
            assert (row["ok"], row.get("error"), row["surface"]) == (False, UNANSWERED, "design")
            assert "cost_usd" not in row and after.spend.view(space)["held_usd"] == 0
        finally:
            after.store.close()
            stack.close()
            before.store.close()


def test_a_call_cut_off_by_a_restart_counts_in_the_month_it_ran(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    before = Daemon.open(tmp_path / "data")
    space = studio(before)
    pin(monkeypatch, datetime(2026, 12, 31, 23, 59, 30, tzinfo=UTC))
    with ExitStack() as stack:
        hold = stack.enter_context(before.spend.held(Streams(), space, [], [], surface="turn"))  # type: ignore[arg-type]
        pin(monkeypatch, datetime(2026, 12, 31, 23, 59, 50, tzinfo=UTC))
        hold.see(TextDelta("Hel"))  # its first words, ten seconds before the new year
        pin(monkeypatch, datetime(2027, 1, 2, 9, 0, tzinfo=UTC))  # the app opens again days later
        after = Daemon.open(tmp_path / "data")
        try:
            [row] = rows(after, space)
            assert row["ts"] == "2026-12-31T23:59:50Z" and row["latency_ms"] == 20_000
            assert after.spend.spent(space, "2026-12") == pytest.approx(hold.held_usd)
            assert after.spend.spent(space, "2027-01") == 0
        finally:
            after.store.close()
            stack.close()
            before.store.close()


def test_erasing_a_project_mid_call_files_the_calls_row_under_no_project(daemon: Daemon) -> None:
    space = studio(daemon)
    with daemon.spend.held(Streams(), space, [], [], surface="twin") as hold:  # type: ignore[arg-type]
        hold.see(TextDelta("Dear"))
        daemon.spaces.erase(space)
        assert daemon.store.query("SELECT COUNT(*) AS n FROM spend_holds")[0]["n"] == 0
    [row] = daemon.ledger.page(5)["rows"]
    assert row["space_id"] == ERASED_SPACE and row["cost_usd"] == pytest.approx(hold.held_usd)
