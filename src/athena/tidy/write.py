"""What she tidied, written and taken back.

A part is written in one transaction: the facts, the line for each on the page, and that its exchanges are
gone over. So a crash loses nothing (the part is asked again) and doubles nothing. A line keeps ids and no
words: the words stand in the memories alone, and go with them (ADR 0058)."""

from __future__ import annotations

import logging
import sqlite3
from collections.abc import Iterator
from typing import TYPE_CHECKING, cast

from athena.clock import mint, now_iso
from athena.codes import said
from athena.contracts import TidiedDay, TidiedLine, TidiedUndone, TidiedWhat, Tidying
from athena.errors import ApiError
from athena.memory import Source, line
from athena.memory_unread import persons_words, refused
from athena.tidy import differ, ground, wish
from athena.tidy.ask import Answer
from athena.tidy.part import FACT, FROM, UNREAD, Fact, Part, Said, settle
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: Two facts, or a fact and what the person says later, are about the same thing from here on when nothing
#: takes the old one's place.
_ENDS_ALONE = 0.5
#: The facts of core that every project may read.
FOR_ALL = "space_id = '' AND about IS NULL AND personal IS NULL"


class Writing:
    """One part being written. Every check is made again here, on memory as it stands now: the person may have
    changed it while the engine was asked."""

    def __init__(self, daemon: Daemon, db: sqlite3.Connection, part: Part, day: str) -> None:
        self.daemon, self.db, self.part, self.day = daemon, db, part, day
        self.place = part.place
        open_ones = {
            r["id"]
            for s in part.said
            for r in db.execute(
                "SELECT id FROM memory WHERE id = ? AND tidied IS NULL AND space_id = ? AND about IS ?",
                (s.id, part.place.space_id, part.place.about),
            )
        }
        self.said = {s.id: s for s in part.said if s.id in open_ones}
        self.known = {f.id: f for f in part.known if self._stands(f)}
        self.lines: list[TidiedWhat] = []
        self.dropped: list[str] = []
        self.moved: set[str] = set()  # facts this part has ended or joined

    def _stands(self, fact: Fact) -> bool:
        where, bound = self.place.where() if not fact.for_all else (FOR_ALL, ())
        row = self.db.execute(
            f"SELECT text FROM memory WHERE id = ? AND kind = 'fact' AND {where}", (fact.id, *bound)
        ).fetchone()
        return row is not None and row["text"] == fact.text

    def _line(
        self, what: TidiedWhat, *, fact: str | None = None, was: str | None = None, of: str | None
    ) -> None:
        self.db.execute(
            "INSERT INTO tidy_lines(id, space_id, about, day, at, what, fact_id, was_id, from_id)"
            " VALUES (?,?,?,?,?,?,?,?,?)",
            (
                mint("tidy_"),
                self.place.space_id,
                self.place.about,
                self.day,
                now_iso(),
                what,
                fact,
                was,
                of,
            ),
        )
        self.lines.append(what)

    def _not_wanted(self, fact: str) -> bool:
        """The person forgot or took back these words, or ones like them that can still be restored."""
        if refused(self.db, self.place.space_id, self.place.about, fact):
            return True
        where, bound = self.place.where()
        gone = self.db.execute(f"SELECT text FROM memory_trash WHERE kind = 'fact' AND {where}", bound)
        return any(ground.same(r["text"], fact) for r in gone.fetchall())

    def _why_not(self, fact: str, source: Said, old: str = "") -> str | None:
        if (why := ground.why_not(fact, source.words, old)) is not None:
            return why
        return "taken back" if self._not_wanted(fact) else None

    def _undone_before(self, *ids: str, said_at: str = "") -> bool:
        """The person took back what she did to one of these: it stands because they want it to, until they
        say something else later than that."""
        marks = ",".join("?" * len(ids))
        found = self.db.execute(
            f"SELECT 1 FROM tidy_lines WHERE undone IS NOT NULL AND was_id IN ({marks}) AND undone >= ?",
            (*ids, said_at),
        ).fetchone()
        return found is not None

    def _stands_for(self, old: Fact, source: Said) -> str | None:
        """What was kept of these words already, while they were talking, and is about the same thing: it took
        the old one's place, whoever says that nothing did."""
        for f in reversed(self.known.values()):
            stood = f.id not in {old.id, *self.moved} and f.at >= old.at and not f.for_all
            if stood and ground.stands_whole(f.text, source.words) and ground.about_it(old.text, f.text):
                return f.text
        return None

    def end(self, old_id: str, source_id: str, now: str | None) -> None:
        old, source = self.known.get(old_id), self.said.get(source_id)
        if old is None or source is None or old_id in self.moved:
            return self.dropped.append("end: not here")
        if old.at > source.at:
            return self.dropped.append("end: said before it")
        if self._undone_before(old_id, said_at=source.at):
            return self.dropped.append("end: taken back")
        if old.for_all:
            return self._ask_which(old, source, now)
        origin = Source(turn_id=source.turn_id)
        now = now if now is not None else self._stands_for(old, source)
        if now is None:
            if not ground.about_it(old.text, source.words, _ENDS_ALONE):
                return self.dropped.append("end: about something else")
            self.daemon.memory.end(self.place.space_id, old_id, source=origin, said_at=source.at)
            self.moved.add(old_id)
            return self._line("ended", was=old_id, of=source_id)
        if (why := self._why_not(now, source, old.text)) is not None:
            self.dropped.append(f"end: {why}")
            # something changed, and she could not say it in their words: then theirs are kept, beside the old
            plain = why != "taken back" and len(source.words) <= FACT and "?" not in source.words
            if plain and ground.about_it(old.text, source.words):
                self.keep(source_id, source.words, always=False)
            return
        # said and kept already in nearly these words: that one takes its place
        now = next(
            (
                f.text
                for f in self.known.values()
                if f.id != old_id and not f.for_all and ground.same(f.text, now)
            ),
            now,
        )
        if ground.same(old.text, now) or not (
            ground.about_it(old.text, now) or ground.about_it(old.text, source.words)
        ):
            self.dropped.append("end: about something else")
            return self.keep(source_id, now, always=False)
        done = self.daemon.memory.supersede(
            self.place.space_id, old_id, now, source=origin, said_at=source.at
        )
        self.moved.add(old_id)
        self._line("changed", fact=done.row["id"], was=old_id, of=source_id)

    def _ask_which(self, old: Fact, source: Said, now: str | None) -> None:
        """What is kept for every project does not hold any more by what was said between the two of them. It
        stays as it is, what was said is kept beside it, and she asks the person (`differ`)."""
        if now is None or not ground.about_it(old.text, now) or ground.same(old.text, now):
            return self.dropped.append("end: for every project")
        self.keep(source.id, now, always=False)
        own = next((f for f in self.known.values() if not f.for_all and ground.same(f.text, now)), None)
        if own is not None:
            differ.note(self.db, old.id, own.id)

    def keep(self, source_id: str, fact: str, *, always: bool) -> None:
        source = self.said.get(source_id)
        if source is None:
            return self.dropped.append("keep: not here")
        if (why := self._why_not(fact, source)) is not None:
            return self.dropped.append(f"keep: {why}")
        where, bound = self.place.where()
        rows = self.db.execute(f"SELECT text FROM memory WHERE kind = 'fact' AND {where}", bound).fetchall()
        if any(r["text"] == fact for r in rows) or any(
            ground.same(f.text, fact) for f in self.known.values()
        ):
            return self.dropped.append("keep: known")
        past = self.db.execute(f"SELECT text, ended FROM memory_was WHERE {where}", bound).fetchall()
        if any(r["ended"] >= source.at and ground.same(r["text"], fact) for r in past):
            return self.dropped.append("keep: held once")
        always = always and wish.may_be(fact, source.words)  # else it is a fact like any other
        row = self.daemon.memory.write_fact(
            self.place.space_id,
            fact,
            source=Source(turn_id=source.turn_id),
            personal=self.place.personal,
            about=self.place.about,
            always=always,
            created=source.at,
        )
        self.known[row["id"]] = Fact(row["id"], source.at, fact, always)
        self._line("kept", fact=row["id"], of=source_id)

    def join(self, stays_id: str, goes_id: str) -> None:
        stays, goes = self.known.get(stays_id), self.known.get(goes_id)
        if stays is None or goes is None or {stays_id, goes_id} & self.moved or stays.for_all or goes.for_all:
            return self.dropped.append("join: not here")
        if not ground.joinable(stays.text, goes.text):
            return self.dropped.append("join: not the same")
        if self._undone_before(stays_id, goes_id):
            return self.dropped.append("join: taken back")
        if goes.by_person and not stays.by_person:  # their own words stay
            stays, goes = goes, stays
        self.daemon.memory.supersede(self.place.space_id, goes.id, stays.text, source=Source())
        self.moved |= {stays.id, goes.id}
        self._line("joined", fact=stays.id, was=goes.id, of=None)


def apply(daemon: Daemon, part: Part, answer: Answer, day: str) -> Writing:
    """Writes what passes of her answer and settles the part."""
    with daemon.store.tx() as db:
        work = Writing(daemon, db, part, day)
        if part.place.space_id == "" or daemon.spaces.exists(part.place.space_id):  # not erased meanwhile
            for old, source, now in answer.end:
                work.end(old, source, now)
            for source, fact, always in answer.keep:
                work.keep(source, fact, always=always)
            for stays, goes in answer.join:
                work.join(stays, goes)
        settle(db, part.ids)
    if work.dropped:  # what was dropped and never its words
        log.info(
            "tidying: %d kept, %d dropped (%s)", len(work.lines), len(work.dropped), "; ".join(work.dropped)
        )
    return work


# --- the page, and taking back ----------------------------------------------------------------------------


def _words(db: sqlite3.Connection, mem_id: str | None) -> sqlite3.Row | None:
    """A memory of a line, wherever it stands now."""
    if mem_id is None:
        return None
    for table in ("memory", "memory_was", "memory_trash"):
        row: sqlite3.Row | None = db.execute(
            f"SELECT text, created, always, '{table}' AS place FROM {table} WHERE id = ?", (mem_id,)
        ).fetchone()
        if row is not None:
            return row
    return None


def _shown(db: sqlite3.Connection, row: sqlite3.Row) -> TidiedLine | None:
    """A line as the page shows it; None once its words are gone, or the person forgot them."""
    fact, was = _words(db, row["fact_id"]), _words(db, row["was_id"])
    if (row["fact_id"] is not None and fact is None) or (row["was_id"] is not None and was is None):
        return None
    now = fact if fact is not None else was
    if now is None or (row["undone"] is None and now["place"] == "memory_trash"):
        return None
    out: TidiedLine = {
        "id": row["id"],
        "space_id": row["space_id"],
        "what": cast("TidiedWhat", row["what"]),
        "line": line(now["text"]),
    }
    if fact is not None and was is not None:
        out["was"] = line(was["text"])
    if fact is not None and fact["always"]:
        out["always"] = True
    if row["undone"] is not None:
        out["undone"] = True
    if row["from_id"] is not None:
        source = db.execute(
            "SELECT id, text, created FROM memory WHERE id = ? AND kind = 'episode'", (row["from_id"],)
        ).fetchone()
        if source is not None:
            words = line(persons_words(source["text"]))
            out["said"] = {"id": source["id"], "line": words, "created": source["created"]}
    return out


def day_of(daemon: Daemon, day: str) -> TidiedDay:
    """What she tidied on a day, in every place."""
    with daemon.store.tx() as db:
        return {"day": day, "lines": list(_lines(db, day))}


def _lines(db: sqlite3.Connection, day: str) -> Iterator[TidiedLine]:
    rows = db.execute("SELECT * FROM tidy_lines WHERE day = ? ORDER BY space_id, rowid", (day,)).fetchall()
    return (shown for r in rows if (shown := _shown(db, r)) is not None)


def tidying(daemon: Daemon) -> Tidying:
    """Whether she does it, the last day with something of it left, and how far she is with what was said
    before she began."""
    out: Tidying = {"on": Params(daemon.settings).on("memory_tidy")}
    with daemon.store.tx() as db:
        for (day,) in db.execute("SELECT DISTINCT day FROM tidy_lines ORDER BY day DESC"):
            if any(_lines(db, day)):
                out["last"] = day
                break
        if since := daemon.settings.get(FROM):
            waits = f"FROM memory m WHERE {UNREAD} AND m.created < ?"
            (left,) = db.execute(f"SELECT COUNT(*) {waits}", (since,)).fetchone()
            if left:
                (of,) = db.execute(
                    "SELECT COUNT(*) FROM memory WHERE kind = 'episode' AND created < ?"
                    f" AND space_id IN (SELECT m.space_id {waits})",
                    (since, since),
                ).fetchone()
                out["older"] = {"read": of - left, "of": of}
    return out


def undo(daemon: Daemon, space_id: str, line_id: str) -> TidiedUndone:
    """The person takes one line back. ApiError when a memory of it was changed, moved or replaced since, and
    then nothing is."""
    with daemon.store.tx() as db:
        row = db.execute(
            "SELECT * FROM tidy_lines WHERE id = ? AND space_id = ?", (line_id, space_id)
        ).fetchone()
        if row is None:
            raise ApiError("unknown_ref", "no such line here")
        if row["undone"] is not None:
            return {"undone": 0, "stayed": 0}
        memory = daemon.memory
        if row["what"] == "ended":
            done = memory.begin_again(space_id, row["was_id"])
        else:
            done = memory.take_back(space_id, row["fact_id"], row["was_id"])
        if not done["undone"] and row["what"] == "kept":  # forgotten since: there is nothing of hers left
            raise ApiError("bad_request", said("memory.undo.changed"), status=409)
        db.execute("UPDATE tidy_lines SET undone = ? WHERE id = ?", (now_iso(), line_id))
        return {"undone": 1, "stayed": 0}


def undo_day(daemon: Daemon, space_id: str, day: str) -> TidiedUndone:
    """Takes a whole day back, the last line first. A line that changed since stays, and is counted."""
    rows = daemon.store.query(
        "SELECT id FROM tidy_lines WHERE space_id = ? AND day = ? AND undone IS NULL ORDER BY rowid DESC",
        (space_id, day),
    )
    out: TidiedUndone = {"undone": 0, "stayed": 0}
    for r in rows:
        try:
            out["undone"] += undo(daemon, space_id, r["id"])["undone"]
        except ApiError:
            with daemon.store.tx() as db:
                row = db.execute("SELECT * FROM tidy_lines WHERE id = ?", (r["id"],)).fetchone()
                out["stayed"] += (
                    row is not None and _shown(db, row) is not None
                )  # one not seen is not counted
    return out


def reach(daemon: Daemon, space_id: str, day_or_line: str) -> set[str]:
    """The spaces whose memory reads another way when these lines are taken back."""
    rows = daemon.store.query(
        "SELECT DISTINCT about FROM tidy_lines WHERE space_id = ? AND ? IN (id, day)", (space_id, day_or_line)
    )
    return {space_id, *(r["about"] for r in rows if r["about"] is not None)}
