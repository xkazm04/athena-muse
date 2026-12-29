"""Which facts the words of a question find, the best first (ADR 0187).

A fact is found by its own words and by the few kept beside it (`memory_words`), which weigh less. A word
counts the more the fewer facts of this view have it: "sister" says little in a project about a sister. The
same words kept twice take one place.

Beside a fact stand the words she gave it (`tidy/words.py`; `hers` once she did) and those of the fact it took
the place of: "from today they come at 13:15" is found by "carrier", which only the old line said."""

from __future__ import annotations

import math
import sqlite3
from collections import defaultdict
from collections.abc import Iterator

from athena import recall_terms
from athena.store import Store

#: What a word of the question counts where the fact has it whole, in another form, or only beside it.
WHOLE, FORM, BESIDE = 1.0, 0.8, 0.6
#: What a fact counts that she found nobody would ask for.
IDLE = 0.5
#: How many facts are read at once until enough different ones are found.
_BATCH = 200


def beside(db: sqlite3.Connection, mem_id: str, words: str, *, hers: bool) -> None:
    """These words stand beside the fact from now on, and no others."""
    db.execute("DELETE FROM memory_words WHERE id = ?", (mem_id,))
    db.execute(
        "INSERT INTO memory_words(id, words, hers) SELECT id, ?, ? FROM memory WHERE id = ?",
        (words, 1 if hers else None, mem_id),
    )


def of(db: sqlite3.Connection, mem_id: str) -> str:
    """What stands beside the fact; "" for nothing."""
    row = db.execute("SELECT words FROM memory_words WHERE id = ?", (mem_id,)).fetchone()
    return "" if row is None else str(row["words"])


def _hits(terms: list[recall_terms.Term]) -> tuple[str, list[str]]:
    """(the row, the number of the word, its weight) for each place a word is found in, and what is bound."""
    parts, bound = [], []
    for n, term in enumerate(terms):
        starts = " OR ".join(f'"{s}"*' for s in term.starts)
        word = f'"{term.word}"'
        own = "SELECT rowid AS at, {n} AS term, {w} AS weight FROM memory_fts WHERE memory_fts MATCH ?"
        parts.append(own.format(n=n, w=WHOLE))
        bound.append(word)
        if starts:
            parts.append(own.format(n=n, w=FORM))
            bound.append(starts)
        parts.append(
            f"SELECT m.rowid, {n}, {BESIDE} FROM memory_fts_words f"
            " CROSS JOIN memory_words w ON w.n = f.rowid CROSS JOIN memory m ON m.id = w.id"
            " WHERE memory_fts_words MATCH ?"
        )
        bound.append(f"{word} OR {starts}" if starts else word)
    return " UNION ALL ".join(parts), bound


def facts(
    store: Store,
    terms: list[recall_terms.Term],
    within: str,
    bound: tuple[str, ...],
    limit: int,
    *,
    each: bool = False,
) -> list[sqlite3.Row]:
    """The facts inside `within` (the SQL of a view, over `m`) that have one of these words at least, `limit`
    different ones at most. `each`: the same words in two projects are two, not one."""
    hits, words = _hits(terms)
    found = store.query(
        f"WITH hit(at, term, weight) AS MATERIALIZED ({hits})"
        " SELECT m.rowid AS at, hit.term AS term, MAX(hit.weight) AS weight, w.words AS words,"
        " LENGTH(m.text) AS size"
        " FROM hit CROSS JOIN memory m ON m.rowid = hit.at LEFT JOIN memory_words w ON w.id = m.id"
        f" WHERE {within} AND m.kind = 'fact'"
        " GROUP BY m.rowid, hit.term",
        (*words, *bound),
    )
    if not found:
        return []
    (of,) = store.query(f"SELECT COUNT(*) FROM memory m WHERE {within} AND m.kind = 'fact'", bound)[0]
    having: dict[int, int] = defaultdict(int)
    for r in found:
        having[r["term"]] += 1
    score: dict[int, float] = defaultdict(float)
    size = {r["at"]: r["size"] for r in found}
    for r in found:
        weight = r["weight"] * (IDLE if r["words"] == "" else 1)
        score[r["at"]] += weight * math.log(1 + of / having[r["term"]])
    out: dict[tuple[str, str], sqlite3.Row] = {}
    for row in _rows(store, sorted(score, key=lambda at: (-round(score[at], 6), size[at], -at))):
        out.setdefault((row["text"], row["space_id"] if each else ""), row)
        if len(out) == limit:
            break
    return list(out.values())


def _rows(store: Store, order: list[int]) -> Iterator[sqlite3.Row]:
    for n in range(0, len(order), _BATCH):
        some = order[n : n + _BATCH]
        marks = ",".join("?" * len(some))
        rows = {
            r["at"]: r
            for r in store.query(
                f"SELECT m.*, m.rowid AS at FROM memory m WHERE rowid IN ({marks})", tuple(some)
            )
        }
        yield from (rows[at] for at in some if at in rows)
