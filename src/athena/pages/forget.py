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


def _name(origin: RecordOrigin) -> str:
    """The origin as `OwnSource` has it."""
    return f"{origin['kind']}:{origin['ref']}" if origin["ref"] else origin["kind"]


def _own_rows(db: sqlite3.Connection, space_id: str) -> list[tuple[str, str, str, dict[str, Any]]]:
    """(id, key, where the revision came from, body) of every own row, in the order written."""
    found = db.execute(
        "SELECT id, key, COALESCE(origin_kind, ''), COALESCE(origin_ref, ''), body FROM records"
        " WHERE space_id = ? AND kind = 'own' ORDER BY rowid",
        (space_id,),
    ).fetchall()
    return [(r[0], r[1], f"{r[2]}:{r[3]}" if r[3] else r[2], json.loads(r[4])) for r in found]


def _from(body: dict[str, Any], came: str, field: str) -> str:
    """Where one field of a revision came from: a later revision carries what an earlier one brought."""
    source = (body.get("sources") or {}).get(field)
    return str(source["origin"]) if source else came


def words_of(db: sqlite3.Connection, space_id: str, origin: RecordOrigin) -> frozenset[str]:
    """What only this source said on the page: the words of its own fields that no other field says too and
    that are no word of the project's own kinds (a choice like "not asked yet" is hers, not the source's)."""
    name = _name(origin)
    said: set[str] = set()
    others: set[str] = set()
    for _, _, came, body in _own_rows(db, space_id):
        for field, value in (body.get("fields") or {}).items():
            into = said if _from(body, came, field) == name else others
            into.update(t for t in _texts(value) if _telling(t))
    said -= others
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
    for r in db.execute("SELECT n, html, lines FROM pages WHERE space_id = ?", (space_id,)).fetchall():
        if _holds(r[1], words):
            db.execute("DELETE FROM pages WHERE space_id = ? AND n = ?", (space_id, r[0]))
            continue
        lines = json.loads(r[2] or "[]")  # her words, and what stood in the records when she wrote them
        left = [x for x in lines if not any(_holds(text, words) for text in _texts(x))]
        if len(left) < len(lines):
            db.execute(
                "UPDATE pages SET lines = ? WHERE space_id = ? AND n = ?",
                (json.dumps(left, ensure_ascii=False), space_id, r[0]),
            )


def fields(db: sqlite3.Connection, space_id: str, origin: RecordOrigin) -> None:
    """Takes what the source brought out of the revisions others wrote after it: a press on a record that came
    from a file repeats its words. What stood in a field before the source changed it stands there again; a
    revision that is left with nothing goes. In the caller's transaction, before the source's own rows go."""
    name = _name(origin)
    before: dict[str, dict[str, tuple[Any, Any]]] = {}
    for row, key, came, body in _own_rows(db, space_id):
        if came == name:
            continue
        held, sources = dict(body.get("fields") or {}), dict(body.get("sources") or {})
        clean = before.setdefault(key, {})
        theirs = [f for f in held if _from(body, came, f) == name]
        for f in theirs:
            del held[f]
            sources.pop(f, None)
            if f in clean:
                held[f], source = clean[f]
                if source:
                    sources[f] = source
        before[key] = {f: (v, sources.get(f)) for f, v in held.items()}
        if not theirs:
            continue
        if not held:
            db.execute("DELETE FROM records WHERE id = ?", (row,))
            continue
        changed = {**body, "fields": held, "sources": sources}
        db.execute("UPDATE records SET body = ? WHERE id = ?", (json.dumps(changed, ensure_ascii=False), row))


def fills(db: sqlite3.Connection, space_id: str, origin: RecordOrigin) -> None:
    """What a file said and only the person may settle waits beside the page; it goes with the file."""
    row = db.execute("SELECT body FROM fills WHERE space_id = ?", (space_id,)).fetchone()
    body = json.loads(row[0]) if row else {}
    left = [s for s in body.get("sure", []) if s["origin"] != _name(origin)]
    if len(left) < len(body.get("sure", [])):
        text = json.dumps({**body, "sure": left}, ensure_ascii=False)
        db.execute("UPDATE fills SET body = ? WHERE space_id = ?", (text, space_id))
