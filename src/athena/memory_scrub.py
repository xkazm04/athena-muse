"""Words that go with a memory once it is gone for good (ADR NEXT-O): the copies cards, receipts and the
conversation's lines and recalled parts hold.

`Memory.sweep` calls `scrub` in its own transaction, with what it just removed: past the day in which a
deleted memory can be restored, or past the retention setting. The messages of a conversation are not
touched; they stay until their project is erased.
"""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Sequence
from typing import Any

from athena.codes import Said, said

#: How much of a memory is looked for in a line that quoted it, which may have cut it short.
QUOTED = 40
#: The cards that hold a memory's words.
_ACTIONS = ("remember", "forget")


def _one_line(text: str) -> str:
    return " ".join(text.split())


def _parts(db: sqlite3.Connection, ids: set[str], quoted: list[str]) -> None:
    """Recalled parts lose the items that are gone; her `remember` and `forget` lines that quoted one
    are worded without it."""
    gone = said("cards.memory.gone").text
    found = db.execute(
        "SELECT id, parts FROM turns WHERE parts LIKE '%recalled%' OR parts LIKE '%remember%' "
        "OR parts LIKE '%forget%'"
    ).fetchall()
    for row in found:
        parts: list[dict[str, Any]] = json.loads(row["parts"])
        kept: list[dict[str, Any]] = []
        changed = False
        for part in parts:
            if part.get("kind") == "recalled":
                items = [i for i in part["items"] if i["id"] not in ids]
                changed |= len(items) != len(part["items"])
                if items:
                    kept.append({**part, "items": items})
                continue
            memory = part.get("memory", {})
            if memory.get("was", {}).get("id") in ids:  # the fact stands, what it took the place of is gone
                memory = {k: v for k, v in memory.items() if k != "was"}
                part, changed = {**part, "memory": memory}, True
            if memory.get("id") in ids:
                part = {k: v for k, v in part.items() if k != "memory"}
                part["label"], changed = gone, True
            quotes = part.get("name") in _ACTIONS and any(q in part.get("label", "") for q in quoted)
            if part.get("kind") == "tool" and quotes:
                part, changed = {**part, "label": gone}, True
            kept.append(part)
        if changed:
            db.execute("UPDATE turns SET parts = ? WHERE id = ?", (json.dumps(kept), row["id"]))


def _rewrite(db: sqlite3.Connection, card_id: str, args: dict[str, Any], label: Said) -> None:
    db.execute(
        "UPDATE cards SET args = ?, label = ?, label_code = ? WHERE id = ?",
        (json.dumps(args), label.text, json.dumps(label.code), card_id),
    )
    db.execute("UPDATE receipts SET summary = ? WHERE card_id = ?", (label.text, card_id))


def _cards(db: sqlite3.Connection, rows: Sequence[sqlite3.Row]) -> None:
    ids = {r["id"] for r in rows}
    wrote = {r["card_id"] for r in rows if r["card_id"]}
    texts = {r["text"] for r in rows}
    found = db.execute(
        "SELECT id, args, state FROM cards WHERE action IN (?, ?) ORDER BY rowid", _ACTIONS
    ).fetchall()
    for card in found:
        args: dict[str, Any] = json.loads(card["args"])
        # A replacement card holds the replaced fact whole: it goes with that fact.
        stale = "old" in args and (args.get("replaces") in ids or args["old"] in texts)
        if stale:
            del args["old"]
        # The card that asked for these words: it kept them, or was decided without keeping them.
        own = card["id"] in wrote or args.get("id") in ids
        own = own or (card["state"] != "waiting" and args.get("text") in texts)
        if own:
            _rewrite(db, card["id"], {**args, "text": ""}, said("cards.memory.gone"))
        elif stale or args.get("replaces") in ids:  # its own words stay: only the old ones go
            new = _one_line(str(args.get("text", "")))[:200]
            _rewrite(db, card["id"], args, said("cards.replaced", new=new))


def scrub(db: sqlite3.Connection, rows: Sequence[sqlite3.Row]) -> None:
    """`rows`: the memories just removed for good, each with its `id`, `text` and `card_id`."""
    if not rows:
        return
    quoted = [q for r in rows if (q := _one_line(r["text"])[:QUOTED])]
    _parts(db, {r["id"] for r in rows}, quoted)
    _cards(db, rows)
