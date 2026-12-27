"""What grows with use is read by what is asked, not by all there ever was (ADR 0115): each read here is
counted, or looked at in SQLite's own plan, so a store with years in it costs what a new one does."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from athena.app import Daemon
from athena.clock import mint, now_iso
from athena.contracts import RecordKind
from athena.standing import since
from athena.store import Store

WATCH: list[RecordKind] = ["creator", "track"]


@contextmanager
def said(daemon: Daemon) -> Iterator[list[str]]:
    """Every statement the store runs inside the block, its parameters written out."""
    seen: list[str] = []
    daemon.store.db.set_trace_callback(seen.append)
    try:
        yield seen
    finally:
        daemon.store.db.set_trace_callback(None)


def plan(daemon: Daemon, sql: str) -> str:
    return " | ".join(str(r["detail"]) for r in daemon.store.query("EXPLAIN QUERY PLAN " + sql))


# --- the project list -------------------------------------------------------------------------------


def test_the_list_reads_what_is_over_through_no_table(daemon: Daemon) -> None:
    daemon.spaces.create({"name": "One"})
    with said(daemon) as seen:
        since.new_finds(daemon)
        daemon.records.open_everywhere(("request",), "2027-01-01")
        daemon.spaces.stamp_used(daemon.spaces.list())
    plans = [plan(daemon, sql) for sql in seen]
    for index in ("routine_runs_news", "records_open", "turns_last", "lab_rounds_worked"):
        assert any(index in p for p in plans), (index, plans)


def test_a_body_that_is_no_json_stops_neither_a_write_nor_the_opening(tmp_path: Path) -> None:
    path = tmp_path / "athena.db"
    store = Store(path)
    row = (mint("rec_"), "spc_a", "request", "k", 1, "not json", "person", now_iso())
    store.run(
        "INSERT INTO records(id, space_id, kind, key, rev, body, by, created) VALUES (?,?,?,?,?,?,?,?)", row
    )
    for index in ("records_open", "routine_runs_news"):
        store.run(f"DROP INDEX {index}")
    store.close()
    again = Store(path)  # the indexes are made again over the row
    assert again.query("SELECT body FROM records")[0]["body"] == "not json"
    again.close()
