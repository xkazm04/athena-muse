"""What an Athena that still had chores left in a data folder: a draft with its folder, a page her browser
read on a practice page, a card that waits to act there, and a chore the person kept. Nothing writes
any of it now."""

from __future__ import annotations

from pathlib import Path
from typing import Any, cast

from athena.app import Daemon
from athena.contracts import Card

WHEN = "2026-10-27T10:00:00Z"
LABEL = "Dispute 2 days on the October invoice"
CARD_ARGS = {"app": "club", "tool": "dispute", "params": {"days": 2}, "chore": "club-invoice"}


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
