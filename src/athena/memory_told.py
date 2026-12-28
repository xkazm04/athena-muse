"""What she wrote out of memories, the pages of her journal and her readings of the projects, and how
forgetting reaches it (ADR NEXT-sp).

**What each keeps**: in `given`, the ids of what she was given words of. A fact by its own; an exchange by its
question's turn, which is also the `turn_id` of the memory of that exchange and of every fact kept from it.

**What that does.** While one of them lies in the trash, or led to a fact that does, neither the page nor
her half of the reading is shown (`HIDDEN_PAGES`, `HIDDEN_READINGS`): that is asked at each read, so putting
it back brings them back. Once it is gone for good, or was put in other words, the page goes and her half of
the reading is emptied (`gone`); `lost` says so, until she has read the project again. The person's half
stays.

**What was said** stays in its conversation when a memory of it goes. No page and no reading is made of it any
more: `untold` is set on both turns. A reply also repeats facts of earlier days: it was given words of a fact
her instructions held then when it says at least half of them (`says`). One it tells in other words cannot be
known.

**What is not forgetting.** Exchanges that end by the retention setting, or are cleared all together when a
project is delivered (`CLEARED`), are not forgotten one by one: only her recall of them ends, the conversation
stays readable, and so do the pages and the reading made of it. A fact, or one exchange, that the person lets
go of in the review of a delivery is forgotten as anywhere else."""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Collection, Iterator, Sequence

from athena import memory_past, recall_terms
from athena.store import Store

#: How many ids one statement binds.
_BATCH = 400
#: `memory_trash.did` of an exchange that went with all the others of its project.
CLEARED = "cleared"
#: The ids that are lost now: what lies in the trash and what led to it, and the questions they came from. A
#: fact that is kept in the same words under another id is not lost (`Memory.supersede`), nor is what was
#: cleared.
LOST = (
    "WITH RECURSIVE lost(id, turn_id) AS (SELECT t.id, t.turn_id FROM memory_trash t"
    f" WHERE t.did IS NOT '{CLEARED}' AND NOT EXISTS"
    " (SELECT 1 FROM memory m WHERE m.id = t.now_id AND m.text = t.text)"
    " UNION SELECT w.id, w.turn_id FROM memory_was w JOIN lost l ON w.now_id = l.id)"
    " SELECT id FROM lost UNION SELECT turn_id FROM lost WHERE turn_id IS NOT NULL"
)


def _hidden(key: str, table: str) -> str:
    return (
        f"SELECT x.{key} FROM {table} x, json_each(x.given) g"
        f" WHERE EXISTS (SELECT 1 FROM memory_trash) AND g.value IN ({LOST})"
    )


#: The days whose page is not shown, and the projects whose reading is not.
HIDDEN_PAGES = _hidden("day", "journal")
HIDDEN_READINGS = _hidden("space_id", "project_readings")


def says(words: str, fact: str) -> bool:
    """Whether `words` hold at least half of the words of `fact`, in any of their forms."""
    terms = recall_terms.terms(fact)
    return (
        2 * recall_terms.score(words, terms) >= len(terms) if terms else fact.casefold() in words.casefold()
    )


# --- before she writes ------------------------------------------------------------------------------


def lost(store: Store) -> frozenset[str]:
    return frozenset(r["id"] for r in store.query(LOST))


def exchanges(rows: Sequence[sqlite3.Row], out: Collection[str]) -> dict[str, frozenset[str]]:
    """What telling each of these turns gives her words of, by the turn's id. One she may not tell any more is
    not in it, nor one that says anything in `out`. A row has `id`, `answers`, `text`, `parts`, `untold`."""
    held = {str(r["answers"] or r["id"]): _held(r["parts"]) for r in rows if r["parts"]}
    told: dict[str, frozenset[str]] = {}
    for r in rows:
        key = str(r["answers"] or r["id"])
        given = {key, *(i for i, line in held.get(key, ()) if says(r["text"], line))}
        if not r["untold"] and given.isdisjoint(out):
            told[r["id"]] = frozenset(given)
    return told


def _held(parts: str) -> list[tuple[str, str]]:
    """The memories her instructions held for a reply: each one's id and its line."""
    found = [p for p in json.loads(parts) if p.get("kind") == "recalled"]
    return [(str(i["id"]), str(i.get("line", ""))) for p in found for i in p["items"]]


def worded(store: Store) -> frozenset[tuple[str, str]]:
    """Every memory put in other words, with when. Taken before she is given any, for `moved`."""
    rows = store.query("SELECT id, edited FROM memory WHERE edited IS NOT NULL")
    return frozenset((r["id"], r["edited"]) for r in rows)


def moved(db: sqlite3.Connection, given: Collection[str], before: frozenset[tuple[str, str]]) -> bool:
    """Whether anything in `given` was forgotten or put in other words while she wrote."""
    if any(r["id"] in given for r in db.execute(LOST)):
        return True
    return any(
        (r["id"], r["edited"]) not in before and (r["id"] in given or r["turn_id"] in given)
        for r in db.execute("SELECT id, turn_id, edited FROM memory WHERE edited IS NOT NULL")
    )


# --- when a memory goes -----------------------------------------------------------------------------


def tell(store: Store, db: sqlite3.Connection, row: sqlite3.Row) -> None:
    """What was made of this memory is shown no more, or again: the windows hear it once that is written."""
    keys = [row["id"], *([row["turn_id"]] if row["turn_id"] else [])]
    keys += [r["id"] for r in memory_past.of(db, [row["id"]])]
    named = " OR ".join("instr(given, ?)" for _ in keys)
    if db.execute(f"SELECT 1 FROM journal WHERE {named} LIMIT 1", keys).fetchone():
        store.tell(("journal", ""))
    for (space_id,) in db.execute(f"SELECT space_id FROM project_readings WHERE {named}", keys).fetchall():
        store.tell(("reading", space_id))
    said_in = db.execute("SELECT space_id FROM turns WHERE id = ?", (row["turn_id"],)).fetchone()
    for space_id in {row["space_id"], said_in["space_id"] if said_in else ""} - {""}:
        store.tell(("words", space_id))


def gone(db: sqlite3.Connection, rows: Sequence[sqlite3.Row], at: str) -> None:
    """In the open transaction in which these memories, or the words they had, go for good; before the lines
    of the conversation lose them (`memory_scrub`)."""
    if not rows:
        return
    ids = {r["id"] for r in rows}
    turns = {r["turn_id"] for r in rows if r["turn_id"]}
    drop(db, ids | turns, at)
    for part in _parts(turns | _said(db, ids)):
        marks = ",".join("?" * len(part))
        db.execute(f"UPDATE turns SET untold = 1 WHERE id IN ({marks}) OR answers IN ({marks})", part * 2)


def drop(db: sqlite3.Connection, keys: Collection[str], at: str) -> bool:
    """The pages that were given any of these go, and her half of each such reading. True when a page went."""
    pages = 0
    for part in _parts(keys):
        given = f"EXISTS (SELECT 1 FROM json_each(given) WHERE value IN ({','.join('?' * len(part))}))"
        pages += db.execute(f"DELETE FROM journal WHERE {given}", part).rowcount
        db.execute(
            f"UPDATE project_readings SET body = '{{}}', at = '', given = '[]', lost = ? WHERE {given}",
            (at, *part),
        )
    return pages > 0


def unread(store: Store, db: sqlite3.Connection, space_id: str, at: str) -> None:
    """Something else of this project was taken away for good, a record or an answer of its build-up: her half
    of its reading goes, whatever it says."""
    store.tell(("words", space_id))
    if db.execute(
        "UPDATE project_readings SET body = '{}', at = '', given = '[]', lost = ?"
        " WHERE space_id = ? AND at != ''",
        (at, space_id),
    ).rowcount:
        store.tell(("reading", space_id))


def renamed(db: sqlite3.Connection, old: str, new: str) -> None:
    """The same words are kept under another id from now on."""
    for table in ("journal", "project_readings"):
        db.execute(f"UPDATE {table} SET given = replace(given, ?, ?) WHERE instr(given, ?)", (old, new, old))


def _parts(keys: Collection[str]) -> Iterator[list[str]]:
    every = sorted(keys)
    for n in range(0, len(every), _BATCH):
        yield every[n : n + _BATCH]


def _said(db: sqlite3.Connection, ids: Collection[str]) -> set[str]:
    """The questions of the exchanges that say one of these memories, held in her instructions then."""
    few = len(ids) <= 20
    where = " OR ".join("instr(a.parts, ?)" for _ in ids) if few else "a.parts LIKE '%recalled%'"
    found = db.execute(
        "SELECT a.id, a.answers, a.text, a.parts, q.text AS asked FROM turns a"
        f" LEFT JOIN turns q ON q.id = a.answers WHERE a.parts IS NOT NULL AND ({where})",
        [*ids] if few else [],
    )
    return {
        r["answers"] or r["id"]
        for r in found.fetchall()
        if any(
            i in ids and (says(r["text"], line) or says(r["asked"] or "", line))
            for i, line in _held(r["parts"])
        )
    }
