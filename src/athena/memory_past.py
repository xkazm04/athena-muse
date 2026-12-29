"""What held once and does not any more (ADR 0137): the facts another one took the place of.

A row of `memory_was` is the fact as it stood, every column of it, with when it ended, who ended it and from
which turn, and `now_id`, the fact that took its place. It is a table of its own, as the trash is: a query
that forgets it hides the past, where a query that forgot a column would tell an old value as current. A past
goes where its fact goes: into the trash with it (unseen, since what it leads to is not kept), back with it,
and away for good.

A fact that ended with nothing in its place has `now_id` "" (`ALONE`): it leads to no fact, and stays until it
is taken back or its space is erased.

`did` says what the same call did to the fact that stands now, which is what taking it back undoes: `made` (it
wrote it), `pinned` (it stood already and holds always since), `asked` (both stood, and the person said which
holds: ADR 0187), NULL (it stood already).

After `asked` a past may be private where the fact it leads to is for every project. It never goes along to
where that one is read (`private`).
"""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Collection, Iterable
from typing import Any

#: A memory row's columns, shared by `memory`, `memory_trash` and `memory_was`: a row keeps all of them.
COLUMNS = (
    "id, kind, text, space_id, created, by, turn_id, card_id, device, edited, read, personal, about, always,"
    " tidied"
)
#: How many ids one query binds.
_BATCH = 400

#: `now_id` of a fact that ended and nothing took its place.
ALONE = ""
#: `did` where the person was asked which of two holds.
ASKED = "asked"

#: Every past that leads to a fact still kept, and every one that ended alone: what may be shown and taken
#: along.
KEPT = (
    "WITH RECURSIVE past(id) AS (SELECT w.id FROM memory_was w JOIN memory m ON m.id = w.now_id"
    " UNION SELECT id FROM memory_was WHERE now_id = ''"
    " UNION SELECT w.id FROM memory_was w JOIN past p ON w.now_id = p.id) SELECT id FROM past"
)


def end(
    db: sqlite3.Connection,
    mem_id: str,
    now_id: str,
    *,
    at: str,
    by: str,
    turn_id: str | None,
    did: str | None,
) -> None:
    """The fact held until now: out of `memory`, and its index with it."""
    db.execute(
        f"INSERT INTO memory_was({COLUMNS}, at, now_id, ended, ended_by, ended_turn, did) "
        f"SELECT {COLUMNS}, rowid, ?, ?, ?, ?, ? FROM memory WHERE id = ?",
        (now_id, at, by, turn_id, did, mem_id),
    )
    db.execute("DELETE FROM memory WHERE id = ?", (mem_id,))


def back(db: sqlite3.Connection, table: str, mem_id: str) -> None:
    """A row of the trash or the past into `memory` as it was, at its old place in the order when that is
    free."""
    (at,) = db.execute(f"SELECT at FROM {table} WHERE id = ?", (mem_id,)).fetchone()
    free = db.execute("SELECT 1 FROM memory WHERE rowid = ?", (at,)).fetchone() is None
    into, picked = (f"rowid, {COLUMNS}", f"at, {COLUMNS}") if free else (COLUMNS, COLUMNS)
    db.execute(f"INSERT INTO memory({into}) SELECT {picked} FROM {table} WHERE id = ?", (mem_id,))
    db.execute(f"DELETE FROM {table} WHERE id = ?", (mem_id,))


def private(row: sqlite3.Row) -> bool:
    """A past between her and the person alone, whose fact reaches further."""
    return row["did"] == ASKED and bool(row["personal"])


def of(db: sqlite3.Connection, ids: Iterable[str]) -> list[sqlite3.Row]:
    """Everything that held before these facts, however far back."""
    out: list[sqlite3.Row] = []
    seen, ahead = set[str](), list(ids)
    while ahead:
        part, ahead = ahead[:_BATCH], ahead[_BATCH:]
        marks = ",".join("?" * len(part))
        for row in db.execute(f"SELECT * FROM memory_was WHERE now_id IN ({marks})", part).fetchall():
            if row["id"] not in seen:
                seen.add(row["id"])
                out.append(row)
                ahead.append(row["id"])
    return out


def drop(db: sqlite3.Connection, ids: Iterable[str]) -> list[sqlite3.Row]:
    """The past of these facts goes for good; answers the rows that went, for the copies of their words."""
    rows = of(db, ids)
    db.executemany("DELETE FROM memory_was WHERE id = ?", [(r["id"],) for r in rows])
    return rows


def follow(db: sqlite3.Connection, mem_id: str) -> None:
    """The fact was moved: what held before it stands behind the same wall as the fact. What was private stays
    where it is, with all that led to it."""
    stays: set[str] = set()
    for row in of(db, [mem_id]):  # the last first, so what leads to one that stays is known by then
        if private(row) or row["now_id"] in stays:
            stays.add(row["id"])
            continue
        db.execute(
            "UPDATE memory_was SET (space_id, personal, about) ="
            " (SELECT space_id, personal, about FROM memory WHERE id = ?) WHERE id = ?",
            (mem_id, row["id"]),
        )


def last(db: sqlite3.Connection, ids: Collection[str]) -> dict[str, sqlite3.Row]:
    """What held right before each of these facts, by the fact's id."""
    out: dict[str, sqlite3.Row] = {}
    wanted = list(ids)
    for at in range(0, len(wanted), _BATCH):
        part = wanted[at : at + _BATCH]
        marks = ",".join("?" * len(part))
        found = db.execute(f"SELECT * FROM memory_was WHERE now_id IN ({marks}) ORDER BY ended, at", part)
        out.update({r["now_id"]: r for r in found.fetchall()})
    return out


def now(db: sqlite3.Connection, row: sqlite3.Row) -> sqlite3.Row | None:
    """The fact that holds today where this one held, however often it changed since; None when it is not
    kept."""
    seen = {row["id"]}
    at = row["now_id"]
    while at not in seen:
        seen.add(at)
        kept: sqlite3.Row | None = db.execute("SELECT * FROM memory WHERE id = ?", (at,)).fetchone()
        if kept is not None:
            return kept
        then = db.execute("SELECT now_id FROM memory_was WHERE id = ?", (at,)).fetchone()
        if then is None:
            return None
        at = then["now_id"]
    return None


def say_undone(db: sqlite3.Connection, turn_id: str | None, mem_id: str, was: str | None) -> None:
    """Her line under the reply to `turn_id` that kept this fact says from now on that it was taken back."""
    asked = db.execute("SELECT space_id FROM turns WHERE id = ?", (turn_id,)).fetchone()
    if asked is None:
        return
    found = db.execute(
        "SELECT id, parts FROM turns WHERE space_id = ? AND answers = ? AND parts IS NOT NULL",
        (asked["space_id"], turn_id),
    ).fetchall()
    for row in found:
        parts: list[dict[str, Any]] = json.loads(row["parts"])
        lines = [p["memory"] for p in parts if p.get("memory", {}).get("id") == mem_id]
        lines = [m for m in lines if was is None or m.get("was", {}).get("id") == was]
        for line in lines:
            line["undone"] = True
        if lines:
            db.execute("UPDATE turns SET parts = ? WHERE id = ?", (json.dumps(parts), row["id"]))
