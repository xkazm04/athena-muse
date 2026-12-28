"""Shared by the tests of what a read costs: the statements a store's connection runs."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager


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
