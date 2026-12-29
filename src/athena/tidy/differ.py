"""Two facts that cannot both hold, and only the person can say which (ADR 0187): one kept for every project
("the dentist is on Tuesday"), and one out of the talk between the two of them ("Friday"). What was said there
is never let out by her, so she does not end the first by herself. She asks, once: as the last sentence of her
first answer in the next talk, with both. The answer ends one of them.

A row holds the ids of the two and no words. A fact is asked about once, whatever comes of it."""

from __future__ import annotations

import sqlite3
from collections.abc import Collection
from datetime import timedelta
from typing import TYPE_CHECKING

from athena import clock
from athena.clock import now_iso
from athena.errors import ApiError
from athena.memory_unread import held_in, words_of
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.contracts import MemoryRow
    from athena.memory import Source

#: So many of the person's messages after her question may be the answer to it.
ANSWERS_WITHIN = 3

ASK = """\
## The question this answer ends with
Two things you keep do not agree, and only the person can say which holds, not the newer day:
{two}
First answer what they say. Then, in a paragraph of its own at the very end and in their language, write one
sentence, a question that names both and asks which of the two holds. Nothing about it before or after.
This question goes before what is said above of just talking, of not checking in and of being brief: it comes
once, with this answer, whatever their message is about. Leave it out only when they are in distress."""
ASKED = """\
## What you asked
You asked which of these holds:
{two}
If their message answers it, call `remember` with the one that holds, in the words it is kept in, and
`replaces` the id of the other one. If it does not, do not ask again."""


def note(db: sqlite3.Connection, core_id: str, own_id: str) -> bool:
    """In the open transaction of the evening: these two do not agree. False when this fact was asked about
    already, or waits to be."""
    done = db.execute(
        "INSERT OR IGNORE INTO memory_differ(core_id, own_id, at) VALUES (?,?,?)",
        (core_id, own_id, now_iso()),
    )
    return done.rowcount > 0


def _both(daemon: Daemon, row: sqlite3.Row) -> list[MemoryRow] | None:
    """The two facts while both stand."""
    try:
        return [daemon.memory.get(row["core_id"]), daemon.memory.get(row["own_id"])]
    except ApiError:
        return None


def section(daemon: Daemon, hidden: Collection[str] = ()) -> tuple[str, str | None]:
    """(what her instructions say of it in a talk outside any project, the fact that is asked about when this
    turn is the one to ask). It is asked only where a talk begins: never in the middle of one."""
    for row in daemon.store.query("SELECT * FROM memory_differ ORDER BY asked IS NULL, at"):
        if (both := _both(daemon, row)) is None or {row["core_id"], row["own_id"]} & set(hidden):
            continue
        two = "\n".join(daemon.memory.whole(both))
        if row["asked"] is None:
            return (ASK.format(two=two), row["core_id"]) if _begins(daemon) else ("", None)
        since = daemon.store.query(
            "SELECT COUNT(*) AS n FROM turns WHERE space_id = '' AND role = 'person' AND created > ?",
            (row["asked"],),
        )[0]["n"]
        if since <= ANSWERS_WITHIN:
            return ASKED.format(two=two), None
    return "", None


def _begins(daemon: Daemon) -> bool:
    """Whether a talk begins with this message: nothing was said for as long as a talk is about one thing."""
    last = daemon.conversation.last_reply("")
    lasts = timedelta(minutes=Params(daemon.settings).number("partner_focus_minutes"))
    return last is None or last["created"] < clock.iso(clock.now() - lasts)


def asked(daemon: Daemon, core_id: str, reply: str) -> None:
    """Her answer that was to ask it is kept. Where she left the question out it waits for the next talk; one
    that names either of the two counts as asked, so that it never comes twice."""
    for row in daemon.store.query("SELECT * FROM memory_differ WHERE core_id = ?", (core_id,)):
        both = _both(daemon, row)
        if both is not None and _asks(reply, *daemon.memory.words(both)):
            daemon.store.run("UPDATE memory_differ SET asked = ? WHERE core_id = ?", (now_iso(), core_id))


def _asks(reply: str, one: str, other: str) -> bool:
    """Whether these words ask something, and name what only one of the two facts says."""
    ends = max(reply.rfind(mark) for mark in "?\u061f\uff1f")
    apart = [w for a, b in ((one, other), (other, one)) for w in words_of(a) if held_in([w], b) < 1]
    return ends >= 0 and (not apart or any(held_in([w], reply[: ends + 1]) > 0 for w in apart))


def settle(daemon: Daemon, goes_id: str, holds: str, source: Source) -> MemoryRow | None:
    """The person said which holds: the other one ends, and leads to the one that does. None when these two
    were not asked about, or `holds` is not the other of them: then it is an ordinary change."""
    with daemon.store.tx() as db:
        for row in db.execute(
            "SELECT * FROM memory_differ WHERE asked IS NOT NULL AND ? IN (core_id, own_id)", (goes_id,)
        ).fetchall():
            other = row["own_id"] if row["core_id"] == goes_id else row["core_id"]
            if _both(daemon, row) is None:
                continue
            stands = db.execute("SELECT text FROM memory WHERE id = ?", (other,)).fetchone()
            if " ".join(stands["text"].split()).casefold() != " ".join(holds.split()).casefold():
                continue
            daemon.memory.give_way(goes_id, other, source=source)
            return daemon.memory.get(other)
    return None
