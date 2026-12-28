"""What an Athena that still had chores left in a data folder: a draft with its folder, a page her browser
read on a practice page, a card that waits to act there, and a chore the person kept. Nothing writes
any of it now. And the whole database of an Athena from before the data was counted (ADR NEXT-up)."""

from __future__ import annotations

import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Any, cast

from athena.app import Daemon
from athena.contracts import Card

WHEN = "2026-10-27T10:00:00Z"
LABEL = "Dispute 2 days on the October invoice"
CARD_ARGS = {"app": "club", "tool": "dispute", "params": {"days": 2}, "chore": "club-invoice"}


OLD_SQL = Path(__file__).parent / "fixtures" / "data_de0b5e6f.sql"


def old_database(data: Path) -> Path:
    """The data folder de0b5e6f's own daemon left, made again from its rows."""
    data.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(data / "athena.db")) as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript(OLD_SQL.read_text(encoding="utf-8"))
    return data


def rows(file: Path) -> dict[str, list[dict[str, Any]]]:
    """Every row of every table, by column, without what SQLite and the recall index keep for themselves."""
    with closing(sqlite3.connect(file)) as db:
        db.row_factory = sqlite3.Row
        names = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")]
        return {
            n: [dict(r) for r in db.execute(f"SELECT * FROM {n}")]
            for n in names
            if not n.startswith(("sqlite_", "memory_fts"))
        }


def old_draft(daemon: Daemon, space: str) -> str:
    """A draft's row as it was written."""
    draft = "drf_0123456789ab"
    daemon.store.run(
        "INSERT INTO drafts(id, space_id, step, need, sketch, coverage, created, updated)"
        " VALUES (?,?,?,?,?,?,?,?)",
        (draft, space, "shape", "Check the club's invoice", '{"nodes": [], "edges": []}', "{}", WHEN, WHEN),
    )
    return draft


def old_card(daemon: Daemon, space: str) -> Card:
    return daemon.gate.file(space, cast("Any", "portal_act"), CARD_ARGS, LABEL)


def old_folder(data: Path) -> tuple[str, str, Card]:
    """A data folder with all of it, closed again: (the project, its draft, its waiting card)."""
    daemon = Daemon.open(data)
    try:
        space = daemon.spaces.create({"name": "The club"})["id"]
        draft = old_draft(daemon, space)
        daemon.store.run(
            "INSERT INTO page_reads(space_id, created, app, tool, args, answer) VALUES (?,?,?,?,?,?)",
            (space, WHEN, "club", "list_bills", "{}", "One bill is open."),
        )
        card = old_card(daemon, space)
    finally:
        daemon.store.close()
    for path in (
        data / "drafts" / draft / "failed-1.txt",
        data / "chores" / "club-invoice" / "playbook.json",
    ):
        path.parent.mkdir(parents=True)
        path.write_text("{}", encoding="utf-8")
    return space, draft, card
