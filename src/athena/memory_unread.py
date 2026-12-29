"""The exchanges she has not gone over yet for what they leave to keep (ADR 0180), and what the person took
out of her memory, which she never keeps by herself again.

What a person forgets is known by its words only while they are in the trash, a day. So the moment a fact goes
there, or its words are corrected, every exchange not gone over yet that says it counts as gone over, and a
digest of the words is kept: no later reading brings it back, and no word stays behind."""

from __future__ import annotations

import hashlib
import re
import sqlite3

from athena import recall_terms

#: An exchange says a fact from this share of the fact's words on.
SAYS = 0.7
#: How an exchange is kept (`turn._episode`): the person's words, then hers.
_PERSON, _HERS = "Person: ", "\nAthena: "
#: More words than any one fact is compared by.
_ALL = 400


def persons_words(text: str) -> str:
    """What the person said of an exchange as memory keeps it, and nothing of hers: up to the first line that
    could be hers. Words of another shape are the person's own (they changed the exchange)."""
    if not text.startswith(_PERSON):
        return text.partition(_HERS)[0].strip()
    return text.removeprefix(_PERSON).partition(_HERS)[0].strip()


def words_of(text: str) -> list[recall_terms.Term]:
    """Every word of a text that says something, however many, without its marks (`held_in`)."""
    return recall_terms.terms(recall_terms.plain(text), _ALL)


def held_in(words: list[recall_terms.Term], text: str) -> float:
    """The share of these words that the text has; 0 for none."""
    return recall_terms.score(recall_terms.bare(text), words) / len(words) if words else 0.0


def digest(text: str) -> str:
    """The same for the same words, however they are spaced, marked and capitalised."""
    said = " ".join(recall_terms.bare(w) for w in re.findall(r"\w+", text))
    return hashlib.sha256(said.encode("utf-8")).hexdigest()


def never(db: sqlite3.Connection, fact: sqlite3.Row, at: str) -> None:
    """In the open transaction that takes this fact's words out: she never keeps them by herself again."""
    db.execute(
        "INSERT OR IGNORE INTO tidy_never(space_id, about, sha256, at) VALUES (?,?,?,?)",
        (fact["space_id"], fact["about"] or "", digest(fact["text"]), at),
    )
    open_ones = "kind = 'episode' AND tidied IS NULL"
    if fact["turn_id"] is not None:
        db.execute(f"UPDATE memory SET tidied = 1 WHERE {open_ones} AND turn_id = ?", (fact["turn_id"],))
    words = words_of(fact["text"])
    if not words:
        return
    where, bound = f"space_id = ? AND about IS ? AND {open_ones}", [fact["space_id"], fact["about"]]
    if db.execute("SELECT 1 FROM sqlite_master WHERE name = 'memory_fts'").fetchone() is not None:
        where += " AND rowid IN (SELECT rowid FROM memory_fts WHERE memory_fts MATCH ?)"
        bound.append(recall_terms.match(words))
    said = [
        (r["id"],)
        for r in db.execute(f"SELECT id, text FROM memory WHERE {where}", bound).fetchall()
        if held_in(words, persons_words(r["text"])) >= SAYS
    ]
    db.executemany("UPDATE memory SET tidied = 1 WHERE id = ?", said)


def wanted(db: sqlite3.Connection, fact: sqlite3.Row) -> None:
    """The person wants these words again."""
    db.execute(
        "DELETE FROM tidy_never WHERE space_id = ? AND about = ? AND sha256 = ?",
        (fact["space_id"], fact["about"] or "", digest(fact["text"])),
    )


def refused(db: sqlite3.Connection, space_id: str, about: str | None, text: str) -> bool:
    """Whether the person forgot or took back these very words here."""
    return (
        db.execute(
            "SELECT 1 FROM tidy_never WHERE space_id = ? AND about = ? AND sha256 = ?",
            (space_id, about or "", digest(text)),
        ).fetchone()
        is not None
    )
