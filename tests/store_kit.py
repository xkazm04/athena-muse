"""Shared by the tests of the store: the statements its connection runs, and a row in any table."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from athena.app import Daemon


@contextmanager
def selects(db: sqlite3.Connection) -> Iterator[list[str]]:
    """Every SELECT the connection runs inside the block (a statement a trigger runs is not one)."""
    seen: list[str] = []

    def trace(sql: str) -> None:
        head = sql.lstrip().split(None, 1)[0].upper() if sql.strip() else ""
        if head in ("SELECT", "WITH"):
            seen.append(sql)

    db.set_trace_callback(trace)
    try:
        yield seen
    finally:
        db.set_trace_callback(None)


def columns(db: sqlite3.Connection, table: str) -> list[sqlite3.Row]:
    return db.execute(f"PRAGMA table_info({table})").fetchall()


def fill(db: sqlite3.Connection, table: str, space_id: str) -> None:
    """One row in `table` filed in `space_id`, every required column given a value of its type."""
    names: list[str] = []
    values: list[Any] = []
    for c in columns(db, table):
        if c["name"] == "space_id":
            names.append("space_id")
            values.append(space_id)
            continue
        kind = str(c["type"]).upper()
        if (c["notnull"] and c["dflt_value"] is None) or (c["pk"] and "INT" not in kind):
            names.append(c["name"])
            values.append(0 if "INT" in kind else 0.0 if "REAL" in kind else f"{c['name']}-{space_id}")
    marks = ",".join("?" * len(values))
    db.execute(f"INSERT INTO {table}({','.join(names)}) VALUES ({marks})", values)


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
