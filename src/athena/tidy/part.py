"""One part of what was said and not gone over yet: a few exchanges of one place, the oldest first, with the
facts that stand there and sound like them.

A place is one reach (ADR 0038, ADR 0119): a project; the talk outside any project that was about one of them;
or the talk between the two of them. Two places never stand in one part, so nothing she reads in one can be
kept in another. Of an exchange she reads the person's own words alone: her reply is no source, and what a
turn read from outside stands in none of them (ADR 0064)."""

from __future__ import annotations

import sqlite3
from collections.abc import Collection
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from athena.memory_unread import held_in, persons_words, words_of
from athena.tidy import ground

if TYPE_CHECKING:
    from athena.app import Daemon

#: How many exchanges, and how many characters of them, one call reads.
EXCHANGES = 24
CHARS = 12_000
#: Of one message.
ONE = 3_000
#: How many facts that stand, and that held once, are shown beside them, and how much of each.
KNOWN = 40
PAST = 12
FACT = 400
#: Of the newest so many facts, so many that may say the same are shown two by two.
_NEWEST = 100
_PAIRS = 4
#: Of what is kept for every project, so many are shown beside the talk between the two of them.
_FOR_ALL = 10
#: How many of the facts found for one exchange are looked at.
_FOUND = 12
#: What held once is shown when the exchanges have this share of its words.
_LIKE_PAST = 0.5

FROM = "tidy_from"  # settings: since when she goes over what is said; older exchanges are caught up
UNREAD = "m.kind = 'episode' AND m.tidied IS NULL"
#: Where nothing is kept any more: a closed project, or talk about one.
OPEN = (
    "NOT EXISTS (SELECT 1 FROM spaces s WHERE s.id IN (m.space_id, m.about)"
    " AND COALESCE(s.phase, '') = 'closed')"
)


@dataclass(frozen=True)
class Place:
    space_id: str
    about: str | None = None

    @property
    def personal(self) -> bool:
        """Between her and the person."""
        return self.space_id == "" and self.about is None

    def where(self) -> tuple[str, tuple[str | int | None, ...]]:
        """The facts of exactly this reach."""
        return (
            "space_id = ? AND about IS ? AND personal IS ?",
            (self.space_id, self.about, 1 if self.personal else None),
        )

    def spaces(self) -> set[str]:
        """Whose memory reads another way when something changes here."""
        return {self.space_id, *([self.about] if self.about is not None else [])}


@dataclass(frozen=True)
class Said:
    """An exchange as she reads it."""

    id: str
    at: str
    turn_id: str | None
    words: str


@dataclass(frozen=True)
class Fact:
    id: str
    #: The day its words are from.
    at: str
    text: str
    always: bool = False
    by_person: bool = False
    #: Kept for every project, and shown where the two of them talk: it is never ended by what is said there,
    #: she asks (ADR 0187).
    for_all: bool = False


@dataclass
class Part:
    place: Place
    said: list[Said]
    known: list[Fact]
    past: list[tuple[str, str]]  # (what held once, until when)
    #: Every exchange this part settles, those with nothing of the person's in them too.
    ids: list[str] = field(default_factory=list)
    #: Said since she began; else it was said before, and is caught up.
    fresh: bool = True


def _words(daemon: Daemon, row: sqlite3.Row) -> str:
    """The person's own words of an exchange, whole where the conversation still has them; "" for an answer of
    hers they only picked (ADR 0028)."""
    if row["turn_id"] is not None and row["edited"] is None and row["device"] is None:
        asked = daemon.store.query(
            "SELECT text, role, picked FROM turns WHERE id = ? AND space_id = ?",
            (row["turn_id"], row["space_id"]),
        )
        if asked and asked[0]["role"] == "person":
            return "" if asked[0]["picked"] else str(asked[0]["text"]).strip()
    return persons_words(row["text"])


def begun(daemon: Daemon, now: str) -> str:
    """Since when she goes over what is said, by itself: kept the first time it is asked."""
    if not (since := daemon.settings.get(FROM)):
        daemon.settings.set(FROM, since := now)
    return since


def _next_place(daemon: Daemon, since: str, skip: Collection[Place]) -> tuple[Place, bool] | None:
    """Where to go on, and whether that is something said since she began: first what waits longest of that,
    then what is older, the newest of it first."""
    for fresh, when, order in ((True, ">=", "MIN(m.created)"), (False, "<", "MAX(m.created) DESC")):
        rows = daemon.store.query(
            f"SELECT m.space_id, m.about FROM memory m WHERE {UNREAD} AND m.created {when} ? AND {OPEN}"
            f" GROUP BY m.space_id, m.about ORDER BY {order}, m.space_id",
            (since,),
        )
        for r in rows:
            if (place := Place(r["space_id"], r["about"])) not in skip:
                return place, fresh
    return None


def take(daemon: Daemon, since: str, skip: Collection[Place] = ()) -> Part | None:
    """The next part outside the places to `skip`; None when nothing is left to go over."""
    found = _next_place(daemon, since, skip)
    if found is None:
        return None
    place, fresh = found
    when, order = (">=", "m.created, m.rowid") if fresh else ("<", "m.created DESC, m.rowid DESC")
    rows = daemon.store.query(
        f"SELECT m.* FROM memory m WHERE {UNREAD} AND m.space_id = ? AND m.about IS ? AND m.created {when} ?"
        f" ORDER BY {order} LIMIT ?",
        (place.space_id, place.about, since, EXCHANGES),
    )
    part, room = Part(place, [], [], [], fresh=fresh), CHARS
    for row in rows:
        words = _words(daemon, row)[:ONE]
        if part.said and len(words) > room:
            break
        room -= len(words)
        part.ids.append(row["id"])
        if words:
            part.said.append(Said(row["id"], row["created"], row["turn_id"], words))
    part.said.sort(key=lambda s: s.at)
    part.known, part.past = _known(daemon, part), _past(daemon, part)
    if place.personal:
        part.known = sorted([*part.known, *_for_all(daemon, part)], key=lambda f: f.at)
    return part


def _known(daemon: Daemon, part: Part) -> list[Fact]:
    """What always holds here, the facts the exchanges' words find, in turn for each, those that may say the
    same, and with room left the newest; the oldest first."""
    where, bound = part.place.where()
    rows = {
        r["id"]: r
        for r in daemon.store.query(
            f"SELECT * FROM memory WHERE {where} AND kind = 'fact' AND always = 1 ORDER BY rowid LIMIT ?",
            (*bound, KNOWN // 2),
        )
    }
    found = [
        [
            r["id"]
            for r in daemon.memory.recall(part.place.space_id, s.words, _FOUND, core=not part.place.space_id)
        ]
        for s in part.said
    ]
    ids = list(dict.fromkeys(i[n] for n in range(2 * _FOUND) for i in found if n < len(i)))
    for at in range(0, len(ids), 400):
        some = ids[at : at + 400]
        marks = ",".join("?" * len(some))
        here = {
            r["id"]: r
            for r in daemon.store.query(
                f"SELECT * FROM memory WHERE {where} AND kind = 'fact' AND id IN ({marks})", (*bound, *some)
            )
        }
        for mem_id in some:
            if mem_id in here and len(rows) < KNOWN:
                rows.setdefault(mem_id, here[mem_id])
    for one, other in _twice(daemon, part.place):
        if len(rows.keys() | {one["id"], other["id"]}) <= KNOWN:
            rows.setdefault(one["id"], one)
            rows.setdefault(other["id"], other)
    if len(rows) < KNOWN:  # what no word found, the newest first: a small memory is shown whole
        for r in daemon.store.query(  # one nobody would ask for (ADR 0187) comes behind the others
            f"SELECT * FROM memory WHERE {where} AND kind = 'fact' ORDER BY"
            " id IN (SELECT id FROM memory_words WHERE words = ''), created DESC, rowid DESC LIMIT ?",
            (*bound, KNOWN),
        ):
            if len(rows) < KNOWN:
                rows.setdefault(r["id"], r)
    facts = [
        Fact(
            r["id"],
            r["edited"] or r["created"],
            r["text"],
            bool(r["always"]),
            r["by"] == "person" or r["edited"] is not None,
        )
        for r in rows.values()
    ]
    return sorted(facts, key=lambda f: f.at)


def _for_all(daemon: Daemon, part: Part) -> list[Fact]:
    """The facts kept for every project that these exchanges' words find: what is said between the two of them
    may contradict one."""
    out: dict[str, Fact] = {}
    for s in part.said:
        for r in daemon.memory.recall("", s.words, 0, facts=_FOUND, outsider=True):
            if len(out) < _FOR_ALL:
                text = daemon.memory.words([r])[0]
                out.setdefault(r["id"], Fact(r["id"], r.get("edited", r["created"]), text, for_all=True))
    return list(out.values())


def _twice(daemon: Daemon, place: Place) -> list[tuple[sqlite3.Row, sqlite3.Row]]:
    """Of the newest facts here those that may say the same, two by two, whatever was talked about: she sees
    them side by side, or they would never be joined."""
    where, bound = place.where()
    rows = daemon.store.query(
        f"SELECT * FROM memory WHERE {where} AND kind = 'fact' ORDER BY created DESC, rowid DESC LIMIT ?",
        (*bound, _NEWEST),
    )
    words = [{t.word for t in words_of(r["text"])} for r in rows]
    out = []
    for n, one in enumerate(rows):
        for m in range(n + 1, len(rows)):
            shared = len(words[n] & words[m])
            near = shared and 2 * shared >= min(len(words[n]), len(words[m]))
            if near and ground.joinable(one["text"], rows[m]["text"]):
                out.append((one, rows[m]))
                if len(out) == _PAIRS:
                    return out
    return out


def _past(daemon: Daemon, part: Part) -> list[tuple[str, str]]:
    where, bound = part.place.where()
    said = "\n".join(s.words for s in part.said)
    rows = daemon.store.query(f"SELECT text, ended FROM memory_was WHERE {where} ORDER BY ended DESC", bound)
    like = [(r["text"], r["ended"]) for r in rows if held_in(words_of(r["text"]), said) >= _LIKE_PAST]
    return like[:PAST]


def settle(db: sqlite3.Connection, ids: list[str]) -> None:
    """In the open transaction: these exchanges are gone over."""
    db.executemany("UPDATE memory SET tidied = 1 WHERE id = ?", [(i,) for i in ids])
