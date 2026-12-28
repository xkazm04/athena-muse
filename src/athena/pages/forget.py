"""Forgetting a source on a project's own page: the words that came from it go out of the changes that keep
what stood before them, and a version whose code holds one of them goes."""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Iterator
from typing import Any

from athena.contracts import RecordOrigin

#: Fewer letters than this say nothing of where they came from ("yes", "kg"), and would take a page with them.
WORDS_MIN = 4


def _texts(value: Any) -> Iterator[str]:
    if isinstance(value, str):
        yield value.strip()
    elif isinstance(value, dict):
        for inner in value.values():
            yield from _texts(inner)
    elif isinstance(value, list):
        for inner in value:
            yield from _texts(inner)


def _telling(text: str) -> bool:
    return sum(c.isalpha() for c in text) >= WORDS_MIN


def _holds(text: str, words: frozenset[str]) -> bool:
    folded = text.casefold()
    return any(w.casefold() in folded for w in words)


def _said(rows: list[Any]) -> set[str]:
    return {t for r in rows for t in _texts(json.loads(r[0]).get("fields")) if _telling(t)}


def words_of(db: sqlite3.Connection, space_id: str, origin: RecordOrigin) -> frozenset[str]:
    """What only this source said on the page: the words of its own rows that no other row says too and that
    are no word of the project's own kinds (a choice like "not asked yet" is hers, not the source's)."""
    mine = "space_id = ? AND kind = 'own'"
    came = "origin_kind IS ? AND origin_ref IS ?"  # IS: a row older than origins is never the source's
    params = (space_id, origin["kind"], origin["ref"])
    said = _said(db.execute(f"SELECT body FROM records WHERE {mine} AND {came}", params).fetchall())
    others = f"SELECT body FROM records WHERE {mine} AND NOT ({came})"
    said -= _said(db.execute(others, params).fetchall())
    specs = db.execute(
        "SELECT spec FROM own_kinds WHERE space_id = :id UNION ALL "
        "SELECT spec FROM own_values WHERE space_id = :id",
        {"id": space_id},
    ).fetchall()
    return frozenset(said - {t for r in specs for t in _texts(json.loads(r[0]))})


def reach(db: sqlite3.Connection, space_id: str, words: frozenset[str]) -> None:
    """Takes them out, in the caller's transaction. A line that held one stays in the list without its words
    and can no longer be taken back; a version that held one is gone, the one in use too."""
    if not words:
        return
    for r in db.execute(
        "SELECT n, words, before FROM page_changes WHERE space_id = ?", (space_id,)
    ).fetchall():
        kept = [r[1], *_texts(json.loads(r[2]) if r[2] else None)]
        if any(_holds(text, words) for text in kept):
            db.execute(
                "UPDATE page_changes SET words = '', before = NULL WHERE space_id = ? AND n = ?",
                (space_id, r[0]),
            )
    for r in db.execute("SELECT n, html FROM pages WHERE space_id = ?", (space_id,)).fetchall():
        if _holds(r[1], words):
            db.execute("DELETE FROM pages WHERE space_id = ? AND n = ?", (space_id, r[0]))
