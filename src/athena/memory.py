"""The memory wall, and the person's hand on it.

Every memory is stamped with the space it was written in (CORE = ""). A view sees its `Scope`
(ADR 0038, amending ADR 0003): core sees core; a project sees all of its own memory and, only while the
project lets core in, core's facts (kept on purpose) and the core exchanges that were about it. A core
fact that is `personal` stays between her and the person: no project, agent or other computer ever has it,
and an exchange she was not sure about reaches no project (ADR 0119).

Every new row says where it came from (ADR 0039): by whom, the person's turn, the card, the device,
and what that turn had read from outside (`read`, ADR 0064: a fact such a turn asked for is written
only by the person's signed card).
The person can add a fact, change a memory's words, delete one (restorable for `MEMORY_UNDO_S`,
then swept) and move a core fact back into a project. Episodes older than the retention setting are
swept; facts never are.

A fact may hold always (ADR 0137): it is before her, whole, in every turn it reaches (`standing`). How much
may, is limited where one is written (`ALWAYS_ROOM` for each space), so none is ever left out where it is
read. A fact that changed is ended, not deleted: it goes to `memory_was` (`memory_past`) and is found only by
who asks for it (`ended`).
"""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from collections.abc import Callable, Collection, Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from itertools import zip_longest
from typing import Any, cast, get_args

from athena import (
    clock,
    copies,
    memory_find,
    memory_past,
    memory_scrub,
    memory_told,
    memory_unread,
    recall_terms,
)
from athena.clock import mint, now_iso
from athena.codes import said
from athena.contracts import (
    ALWAYS_ROOM,
    MEMORY_TEXT_MAX,
    MEMORY_UNDO_S,
    AlwaysRoom,
    ForgottenRow,
    MemoryBecause,
    MemoryBy,
    MemoryDetail,
    MemoryKind,
    MemoryPage,
    MemoryRow,
    MemoryUndone,
    SpaceCounts,
)
from athena.errors import ApiError
from athena.settings import Settings
from athena.store import Store
from athena.tidy import ground

LINE_MAX = 240
#: What replicates between devices (ADR 0017): write-once kinds in the core space, ids shaped like our own.
REPLICATED_KINDS = ("episode", "fact")
#: Which of core's rows another computer may have: nothing personal, and no fact for one project alone, since
#: the wire cannot say whom it is for and there every project would read it.
_TRAVELS = "personal IS NULL AND (kind != 'fact' OR about IS NULL)"
_MEM_ID = re.compile(r"^mem_[0-9a-f]{12}$")
_STAMP = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
RECEIVE_TEXT_MAX = 1_048_576
_COLUMNS = memory_past.COLUMNS
#: The columns of a project's memory that are the same on every computer the project is on.
_CROSSES = ("kind", "text", "created", "by", "turn_id", "edited", "read", "always", "tidied")
#: What `receive` answers for a row this computer changed on purpose: edited, moved into a project,
#: deleted (in the trash or for good) or, for an exchange, older than the retention setting.
LOCAL = "local"
#: Why a core episode or fact was withdrawn from paired devices (ADR 0052): the person deleted it, or
#: changed its words (the old words go; the new ones stay on the computer they were written on).
MARK_WHY = ("deleted", "corrected")
_SHA = re.compile(r"^[0-9a-f]{64}$")


@dataclass(frozen=True)
class Source:
    """Where a new memory came from (ADR 0039). `device` is None for this computer. `read`: what the
    turn it came from had read from outside, in the words its card named (ADR 0064); None when it
    read nothing."""

    by: MemoryBy = "athena"
    turn_id: str | None = None
    card_id: str | None = None
    device: str | None = None
    read: str | None = None


@dataclass(frozen=True)
class Kept:
    """What keeping a fact came to: the fact, and the one it took the place of, as that one stood. `full`: it
    was to hold always, and there was no room, so it is a plain fact."""

    row: MemoryRow
    was: MemoryRow | None = None
    full: bool = False


@dataclass(frozen=True)
class Swept:
    """What one sweep ended: deleted memories past their undo window, exchanges past retention."""

    trash: int
    episodes: int


def _stamp(at: datetime) -> str:
    return at.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def _clean_text(v: Any) -> str:
    """A person's words for a memory: text, 1 to MEMORY_TEXT_MAX characters once trimmed."""
    if not isinstance(v, str):
        raise ApiError("bad_request", "text must be text")
    text = v.strip()
    if not 1 <= len(text) <= MEMORY_TEXT_MAX:
        raise ApiError("bad_request", f"a memory is 1 to {MEMORY_TEXT_MAX} characters")
    return text


@dataclass(frozen=True)
class Scope:
    """What one view of memory sees (ADR 0038, ADR 0119). Its own space, every kind; and in a project
    whose `core_facts` is on, what core shares: its facts, and the rows `about` this project. A row about one
    project reaches no other, a `personal` one reaches none, whatever it is about, and a project's memory
    never reaches core or another project. `outsider`: who asks is no turn of hers (an agent's lease, a
    host's), so of core it sees only the facts kept for every project."""

    space_id: str
    core_facts: bool
    outsider: bool = False

    def sees(self, space_id: str, kind: str, *, personal: bool = False, about: str | None = None) -> bool:
        if space_id == self.space_id and (space_id != "" or not self.outsider):
            return True
        if space_id != "" or personal or not (self.core_facts or self.space_id == ""):
            return False
        return kind == "fact" if about is None else about == self.space_id

    def sees_row(self, row: sqlite3.Row) -> bool:
        return self.sees(row["space_id"], row["kind"], personal=bool(row["personal"]), about=row["about"])

    def where(self, alias: str = "m") -> tuple[str, tuple[str, ...]]:
        """The SQL that keeps a query inside this scope, and its parameters."""
        shared = f"{alias}.space_id = '' AND {alias}.personal IS NULL"
        for_all = f"{alias}.about IS NULL AND {alias}.kind = 'fact'"
        if self.space_id == "" and self.outsider:
            return f"({shared} AND {for_all})", ()
        if self.space_id == "" or not self.core_facts:
            return f"{alias}.space_id = ?", (self.space_id,)
        core = f"({shared} AND ({alias}.about = ? OR ({for_all})))"
        return f"({alias}.space_id = ? OR {core})", (self.space_id, self.space_id)


@dataclass(frozen=True)
class Look:
    """What a page of memory is narrowed to (`Memory.page`): `words`, all of which are in it; kept from
    `since` until before `until`, as the wire writes a time; before the row `before`; and `everywhere`, in
    core and every project at once."""

    words: str = ""
    before: str | None = None
    since: str | None = None
    until: str | None = None
    everywhere: bool = False


def line(text: str) -> str:
    """A memory's words on one line, LINE_MAX at most: how a row is shown."""
    one = " ".join(text.split())
    return one if len(one) <= LINE_MAX else one[: LINE_MAX - 1].rstrip() + "…"


#: What a memory cut to fit a turn's budget ends with, in her instructions (`recall` gives more of it)
#: and in what `recall` answers.
CUT_ASK = " … [cut: ask recall for it]"
CUT = " … [cut]"
#: So many of a space's newest facts are looked through for those that fit.
_NEWEST_OF = 2_000


def _cut(text: str, room: int, mark: str) -> str:
    """`text` in at most `room` characters, cut at a word and saying so."""
    if len(text) <= room:
        return text
    head = max(0, room - len(mark))
    at = max(text.rfind(" ", 0, head + 1), text.rfind("\n", 0, head + 1))
    return text[: at if at > 0 else head].rstrip() + mark


def fit(texts: Sequence[str], budget: int, mark: str) -> list[str]:
    """Every text inside one budget of characters, in the given order. The shortest are served first
    and each takes at most an equal share of what is left, so a huge one gets only what the others
    did not need and never pushes them out."""
    out = [""] * len(texts)
    left = budget
    for n, i in enumerate(sorted(range(len(texts)), key=lambda k: len(texts[k]))):
        out[i] = _cut(texts[i], left // (len(texts) - n), mark)
        left -= len(out[i])
    return out


_PROVENANCE = ("by", "turn_id", "card_id", "device", "edited", "read", "about")


def _row(r: sqlite3.Row) -> MemoryRow:
    out: MemoryRow = {
        "id": r["id"],
        "kind": r["kind"],
        "line": line(r["text"]),
        "created": r["created"],
        "space_id": r["space_id"],
    }
    for key in _PROVENANCE:  # omitted when unknown: a row stored before provenance was kept
        if r[key] is not None:
            out[key] = r[key]  # type: ignore[literal-required]
    if r["personal"]:
        out["personal"] = True
    if r["always"]:
        out["always"] = True
    return out


def _entry(mem_id: str, day: str, words: str) -> str:
    """One memory as she reads it. A line break continues indented, so its words never read as a heading or
    another entry."""
    return f"- [{mem_id}] (kept {day[:10]}) " + words.replace("\n", "\n  ")


def _whole(text: str) -> str:
    return "\n".join(text.strip().splitlines())


#: What stands above the facts that hold always, in every prompt that carries them.
ALWAYS_HEAD = (
    "### What always holds\nThe person said how they want things done, or what must never be forgotten here. "
    "Keep to each of these in everything you do, say or make, until they say otherwise."
)

#: Under a fact: what it took the place of. What that means is said once above them (`BEFORE_SAID`).
BEFORE = "\n  (before, until {until}: {line})"
BEFORE_SAID = (
    "`before` is what a line took the place of. It tells what the line is about and does not hold any more: "
    "never give a time, day, amount or name from it as current."
)

#: From this share of the shorter text's words on, two facts sound alike.
ALIKE = 0.5
#: How many of the best matches are compared for it.
_ALIKE_OF = 24


def likeness(a: str, b: str) -> float:
    """The share of the shorter text's words that the other one has too: a short correction is as like the
    long fact it corrects as the other way round."""
    one, two = recall_terms.terms(a), recall_terms.terms(b)
    if not one or not two:
        return 0.0
    short, other = (one, b) if len(one) <= len(two) else (two, a)
    return recall_terms.score(other, short) / len(short)


def _day(row: MemoryRow) -> str:
    """The day its words are from."""
    return row.get("edited", row["created"])


def _forgotten(r: sqlite3.Row) -> ForgottenRow:
    return cast("ForgottenRow", {**_row(r), "deleted": r["deleted"], "restore_until": r["until"]})


class Memory:
    def __init__(self, store: Store, now: Callable[[], datetime] | None = None) -> None:
        self._store = store
        self._settings = Settings(store)
        self._now = now or clock.now  # a test pins the clock the sweep reads

    def _insert(
        self,
        kind: MemoryKind,
        space_id: str,
        text: str,
        source: Source,
        *,
        personal: bool = False,
        about: str | None = None,
        always: bool = False,
        mem_id: str | None = None,
        created: str | None = None,
    ) -> MemoryRow:
        """Writes the row, `created` now unless it was said before. One that is to hold always and has no room
        is written plain."""
        if space_id and self._store.query("SELECT 1 FROM spaces WHERE id = ? AND life = 'once'", (space_id,)):
            raise ApiError("bad_request", said("needs.nothing_kept"))
        mem_id = mem_id or mint("mem_")
        with self._store.tx() as db:
            db.execute(
                "INSERT INTO memory(id, kind, text, space_id, created, by, turn_id, card_id, device, read,"
                " personal, about, always) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    mem_id,
                    kind,
                    text,
                    space_id,
                    created or now_iso(),
                    source.by,
                    source.turn_id,
                    source.card_id,
                    source.device,
                    source.read,
                    1 if personal else None,
                    about,
                    1 if always and kind == "fact" else None,
                ),
            )
            self._in_room(db, mem_id)
            return self.get(mem_id)

    def append_episode(
        self, space_id: str, text: str, *, source: Source | None = None, about: str | None = None
    ) -> MemoryRow:
        """One exchange; by Athena unless `source` says otherwise. `about`: the project an exchange in core
        was about, which recalls it too (ADR 0119)."""
        return self._insert("episode", space_id, text, source or Source(), about=about)

    def write_fact(
        self,
        space_id: str,
        text: str,
        *,
        source: Source | None = None,
        personal: bool = False,
        always: bool = False,
        about: str | None = None,
        created: str | None = None,
    ) -> MemoryRow:
        """One fact; by Athena unless `source` says otherwise. `personal`, in core only: between her and the
        person (ADR 0119). `always`: it holds in every turn it reaches; the row says so only when there was
        room (ADR 0137). `about`, in core only: the one project it reaches, as the exchange it was said in
        does, and `created`: when it was said, for one kept later (ADR 0180)."""
        core = space_id == ""
        return self._insert(
            "fact",
            space_id,
            text,
            source or Source(),
            personal=personal and core,
            always=always,
            about=about if core and not personal else None,
            created=created,
        )

    def add(self, space_id: str, text: Any, *, replaces: Any = None) -> MemoryRow:
        """A fact in the person's own words (ADR 0039): `by` person, 1 to MEMORY_TEXT_MAX characters.
        With `replaces`, it takes the place of that fact of the same space (`replace`)."""
        clean = _clean_text(text)
        if replaces is None:
            return self.write_fact(space_id, clean, source=Source(by="person"))
        if not isinstance(replaces, str):
            raise ApiError("bad_request", "replaces names a fact by its id")
        return self.replace(space_id, replaces, clean, source=Source(by="person"))

    def replace(self, space_id: str, old_id: str, text: str, *, source: Source) -> MemoryRow:
        """A new fact in the place of one that was wrong: the old words go to the trash, restorable."""
        return self.supersede(space_id, old_id, text, source=source, because="was_wrong").row

    def supersede(
        self,
        space_id: str,
        old_id: str,
        text: str,
        *,
        source: Source,
        because: MemoryBecause = "changed",
        always: bool | None = None,
        said_at: str | None = None,
    ) -> Kept:
        """A new fact takes the place of an old one of the same space, in one transaction. `changed`: the old
        one held until now, and is kept as what held then (ADR 0137); `was_wrong`: it goes to the trash,
        restorable. A paired device's copy of it is withdrawn as corrected either way (ADR 0052). The new one
        reaches as far as the old one did, and holds always when that did, unless `always` says otherwise.
        Words that are kept already are not kept twice: the old one only ends. `said_at`: when the person said
        so, if that was not now (ADR 0180). ApiError when `old_id` is no
        fact kept in `space_id`."""
        with self._store.tx() as db:
            old = self._own(db, space_id, old_id)
            if old["kind"] != "fact":
                raise ApiError("bad_request", "only a fact is replaced; an exchange is forgotten")
            stays = bool(old["always"]) if always is None else always
            if old["text"] == text:
                if stays == bool(old["always"]):
                    return Kept(_row(old))
                because = "was_wrong"  # the same words, held otherwise: nothing about them has a past
            again = db.execute(
                "SELECT * FROM memory WHERE space_id = ? AND kind = 'fact' AND text = ? AND id != ?"
                " AND personal IS ? AND about IS ? ORDER BY rowid DESC LIMIT 1",
                (space_id, text, old_id, old["personal"], old["about"]),
            ).fetchone()
            new_id = again["id"] if again is not None else mint("mem_")
            pins = again is not None and stays and not again["always"]
            did = "made" if again is None else "pinned" if pins else None
            was, found_by = _row(old), f"{old['text']} {memory_find.of(db, old_id)}".strip()
            self._mark(db, old, "corrected")
            if because == "changed":
                at = said_at or _stamp(self._now())
                memory_past.end(db, old_id, new_id, at=at, by=source.by, turn_id=source.turn_id, did=did)
            else:
                self._trash(db, old_id, mark=False)
                db.execute("UPDATE memory_trash SET now_id = ?, did = ? WHERE id = ?", (new_id, did, old_id))
            if again is None:
                row = self._insert(
                    "fact",
                    space_id,
                    text,
                    source,
                    personal=bool(old["personal"]),
                    about=old["about"],
                    always=stays,
                    mem_id=new_id,
                    created=said_at,
                )
            else:
                if pins:
                    db.execute("UPDATE memory SET always = 1 WHERE id = ?", (new_id,))
                    self._in_room(db, new_id)
                row = self.get(new_id)
            if because == "changed":  # what found the old one finds what holds now; a wrong one finds nothing
                words = f"{found_by} {memory_find.of(db, new_id)}".strip()
                memory_find.beside(db, new_id, words, hers=False)
            return Kept(row, was, full=stays and "always" not in row)

    def end(self, space_id: str, mem_id: str, *, source: Source, said_at: str | None = None) -> None:
        """A fact of this space holds no more, and nothing takes its place (ADR 0180): it is never before her
        again, and `recall` finds it as what held once. ApiError when it is no fact kept here."""
        with self._store.tx() as db:
            row = self._own(db, space_id, mem_id)
            if row["kind"] != "fact":
                raise ApiError("bad_request", "only a fact ends; an exchange is forgotten")
            self._mark(db, row, "deleted")
            at = said_at or _stamp(self._now())
            memory_past.end(
                db, mem_id, memory_past.ALONE, at=at, by=source.by, turn_id=source.turn_id, did=None
            )

    def give_way(self, mem_id: str, to: str, *, source: Source) -> None:
        """Of two facts of core that both stood the person said that `to` holds: the other one ends and leads
        to it. The words that found it do not go along: one of the two may be private."""
        with self._store.tx() as db:
            row = self._own(db, "", mem_id)
            self._mark(db, row, "deleted")
            at = _stamp(self._now())
            memory_past.end(
                db, mem_id, to, at=at, by=source.by, turn_id=source.turn_id, did=memory_past.ASKED
            )

    def begin_again(self, space_id: str, mem_id: str) -> MemoryUndone:
        """A fact that ended alone stands again as it stood; nothing happens when it stands already.
        ApiError when it is not here any more."""
        with self._store.tx() as db:
            row = db.execute(
                "SELECT * FROM memory_was WHERE id = ? AND space_id = ? AND now_id = ?",
                (mem_id, space_id, memory_past.ALONE),
            ).fetchone()
            if row is None:
                if db.execute("SELECT 1 FROM memory WHERE id = ?", (mem_id,)).fetchone() is None:
                    raise ApiError("bad_request", said("memory.undo.changed"), status=409)
                return {"id": mem_id, "undone": False}
            memory_past.back(db, "memory_was", mem_id)
            self._stands_again(db, row)
            self._in_room(db, mem_id)
            return {"id": mem_id, "undone": True, "row": self.get(mem_id)}

    def take_back(self, space_id: str, mem_id: str, was: Any = None) -> MemoryUndone:
        """The person takes back what one call of hers did (ADR 0137): the fact it kept goes to the trash,
        and what it took the place of (`was`) stands again as it stood. Taken back already: nothing more
        happens. ApiError when either was changed, moved, replaced or forgotten since."""
        if was is not None and not isinstance(was, str):
            raise ApiError("bad_request", "was names a fact by its id")
        changed = ApiError("bad_request", said("memory.undo.changed"), status=409)
        with self._store.tx() as db:
            kept = db.execute("SELECT * FROM memory WHERE id = ?", (mem_id,)).fetchone()
            ended = [
                (table, r)
                for table in ("memory_was", "memory_trash")
                for r in db.execute(f"SELECT * FROM {table} WHERE now_id = ?", (mem_id,)).fetchall()
                if was is None or r["id"] == was
            ]
            if was is not None and not ended:
                if db.execute("SELECT 1 FROM memory WHERE id = ?", (was,)).fetchone() is None:
                    raise changed
                return {"id": mem_id, "undone": False}
            if kept is None:
                later = db.execute("SELECT 1 FROM memory_was WHERE id = ?", (mem_id,)).fetchone()
                if later is not None or was is not None:
                    raise changed
                return {"id": mem_id, "undone": False}
            made = was is None or ended[0][1]["did"] == "made"
            if kept["space_id"] != space_id or (made and kept["edited"] is not None):
                raise changed
            memory_past.say_undone(db, kept["turn_id"], mem_id, was)
            if made:  # first: the room and the place in the order are free for what comes back
                self._trash(db, mem_id)
            elif ended[0][1]["did"] == "pinned":
                db.execute("UPDATE memory SET always = NULL WHERE id = ?", (mem_id,))
            for table, row in ended:
                memory_past.back(db, table, row["id"])
                self._stands_again(db, row)
                self._in_room(db, row["id"])
            out: MemoryUndone = {"id": mem_id, "undone": True}
            if ended:
                out["row"] = self.get(ended[-1][1]["id"])
            return out

    # --- what holds always (ADR 0137) --------------------------------------------------------------

    def _in_room(self, db: sqlite3.Connection, mem_id: str) -> None:
        """A row that holds always and came to be more than its space has room for is a plain fact."""
        row = db.execute("SELECT space_id, always FROM memory WHERE id = ?", (mem_id,)).fetchone()
        if row["always"] and self.always_room(row["space_id"])["used"] > ALWAYS_ROOM:
            db.execute("UPDATE memory SET always = NULL WHERE id = ?", (mem_id,))

    def always_room(self, space_id: str) -> AlwaysRoom:
        """How many characters the facts of this space that hold always take, of how many."""
        used = self._store.query(
            "SELECT COALESCE(SUM(LENGTH(text)), 0) AS n FROM memory WHERE space_id = ? AND always = 1",
            (space_id,),
        )[0]["n"]
        return {"used": used, "of": ALWAYS_ROOM}

    def hold(self, space_id: str, mem_id: str, on: Any) -> MemoryRow:
        """The person pins a fact kept in exactly this space, or takes the pin off. ApiError when it is no
        fact, or when there is no room: it stays a plain fact then."""
        if not isinstance(on, bool):
            raise ApiError("bad_request", "on is true or false")
        with self._store.tx() as db:
            row = self._own(db, space_id, mem_id)
            if row["kind"] != "fact":
                raise ApiError("bad_request", "only a fact can always hold")
            if bool(row["always"]) == on:
                return _row(row)
            db.execute("UPDATE memory SET always = ? WHERE id = ?", (1 if on else None, mem_id))
            self._in_room(db, mem_id)
            now = self.get(mem_id)
            if on and "always" not in now:
                raise ApiError("bad_request", said("memory.always.full", of=ALWAYS_ROOM))
            return now

    def standing(
        self, space_id: str, *, skip: Collection[str] = (), core: bool = True, outsider: bool = False
    ) -> list[MemoryRow]:
        """The facts that hold in every turn a view in `space_id` has, core's before the project's own, each
        the oldest first: all of them, always. `core` and `outsider` as in `recall`."""
        inside, params = self._sees(space_id, core=core, outsider=outsider).where()
        out = f" AND m.id NOT IN ({','.join('?' * len(skip))})" if skip else ""
        rows = self._store.query(
            f"SELECT m.* FROM memory m WHERE m.always = 1 AND m.kind = 'fact' AND {inside}{out}"
            " ORDER BY m.space_id != '', m.rowid",
            (*params, *skip),
        )
        return [_row(r) for r in rows]

    def standing_words(self, rows: Sequence[MemoryRow]) -> str:
        """These facts as a prompt holds them, whole, under their heading; "" for none."""
        return "\n".join([ALWAYS_HEAD, *self.whole(rows)]) if rows else ""

    def alike(self, row: MemoryRow, limit: int = 3) -> list[MemoryRow]:
        """The facts of the same reach that sound like this one and still stand, the most alike first."""
        text = self._store.query("SELECT text FROM memory WHERE id = ?", (row["id"],))[0]["text"]
        reach = [(k, row.get(k)) for k in ("personal", "about")]
        found = [
            r
            for r in self.recall(
                row["space_id"], text, _ALIKE_OF, skip=[row["id"]], core=row["space_id"] == ""
            )
            if r["kind"] == "fact" and all(r.get(k) == v for k, v in reach)
        ]
        words = self._texts(found)
        scored = [(likeness(text, words[r["id"]]), r) for r in found]
        best = sorted((s for s in scored if s[0] >= ALIKE), key=lambda s: -s[0])
        return [r for _, r in best[:limit]]

    def _sees(self, space_id: str, *, core: bool, outsider: bool) -> Scope:
        return self.scope(space_id, outsider=outsider) if core else Scope(space_id, False, outsider=True)

    def scope(self, space_id: str, *, outsider: bool = False) -> Scope:
        """What a view in `space_id` sees. A project lets core's facts in unless the person switched
        `core_recall` off; a project that is not on record lets nothing in (fails closed). `outsider`: who
        asks is no turn of hers."""
        if space_id == "":
            return Scope("", core_facts=False, outsider=outsider)
        rows = self._store.query("SELECT core_recall FROM spaces WHERE id = ?", (space_id,))
        return Scope(space_id, core_facts=bool(rows) and rows[0]["core_recall"] != 0)

    def recall(
        self,
        space_id: str,
        query: str,
        limit: int = 8,
        *,
        facts: int | None = None,
        exclude: Collection[str] = (),
        skip: Collection[str] = (),
        core: bool = True,
        outsider: bool = False,
    ) -> list[MemoryRow]:
        """The memories inside `scope(space_id)` that the words of `query` find (`recall_terms`), best
        first: facts and exchanges have `limit` places each (`facts`: the facts' own, if they have more), so
        neither crowds the other out, and they are answered in turn. A fact is found by the words kept beside
        it too, and the same words kept twice take one place (`memory_find`). An episode whose stored text is
        in `exclude`, and a memory whose id is in `skip` (a handful each:
        each is one bound value), is left out before the limit, so the next match takes its place.
        `core=False` keeps everything of core's out of a project's recall whatever the project lets in (a
        connected app asked); `outsider`, in core, everything but the facts kept for every project."""
        terms = recall_terms.terms(query)
        if not terms:
            return []
        inside, params = self._sees(space_id, core=core, outsider=outsider).where()
        out = ",".join("?" * len(exclude))
        sent = f"AND NOT (m.kind = 'episode' AND m.text IN ({out})) " if exclude else ""
        sent += f"AND m.id NOT IN ({','.join('?' * len(skip))}) " if skip else ""
        bound = (*params, *exclude, *skip)
        found: list[list[sqlite3.Row]] = []
        # only an Arabic word can be hidden behind a vowel mark; any other the index has found
        marked = any(recall_terms.is_arabic(t.word) for t in terms) or not self._store.fts
        for kind, most in (("fact", limit if facts is None else facts), ("episode", limit)):
            within = f"{inside} {sent}AND m.kind = '{kind}' "
            if not self._store.fts:
                patterns = recall_terms.likes(terms)
                like = " OR ".join("lower(m.text) LIKE ?" for _ in patterns)
                rows = self._store.query(
                    f"SELECT m.*, m.rowid AS at FROM memory m WHERE ({like}) AND {within}"
                    "ORDER BY m.rowid DESC LIMIT ?",
                    (*patterns, *bound, most),
                )
            elif kind == "fact":
                rows = memory_find.facts(self._store, terms, f"{inside} {sent}", bound, most)
            else:
                rows = self._store.query(
                    "WITH hit AS MATERIALIZED (SELECT rowid AS at, rank AS score FROM memory_fts"
                    " WHERE memory_fts MATCH ?), best AS (SELECT hit.at, hit.score"
                    f" FROM hit CROSS JOIN memory m ON m.rowid = hit.at WHERE {within}"
                    " ORDER BY hit.score, hit.at DESC LIMIT ?)"
                    " SELECT m.*, best.at AS at FROM best JOIN memory m ON m.rowid = best.at"
                    " ORDER BY best.score, best.at DESC",
                    (recall_terms.match(terms), *bound, most),
                )
            if marked and len(rows) < most:
                rows += self._marked(within, bound, terms, {r["id"] for r in rows})[: most - len(rows)]
            found.append(rows)
        return [_row(r) for two in zip_longest(*found) for r in two if r is not None]

    def _marked(
        self, within: str, bound: tuple[str, ...], terms: list[recall_terms.Term], have: set[str]
    ) -> list[sqlite3.Row]:
        """The rows written with Arabic vowel marks that hold a word asked for: the index splits a word
        at each mark, so these are read and compared without them. Behind every match of the index."""
        rows = self._store.query(
            f"SELECT m.*, m.rowid AS at FROM memory m WHERE m.text GLOB ? AND {within}",
            (f"*[{recall_terms.MARKS}]*", *bound),
        )
        scored = [(recall_terms.score(r["text"], terms), r) for r in rows if r["id"] not in have]
        return [r for n, r in sorted(scored, key=lambda f: (-f[0], -f[1]["at"])) if n]

    def kept(self, space_id: str, limit: int = 12, *, skip: Collection[str] = ()) -> list[MemoryRow]:
        """Exactly this space's facts (core's when ""), newest first: the frame's kept lines. A fact
        whose id is in `skip` is left out before the limit, so the next one takes its place."""
        skipped = f" AND id NOT IN ({','.join('?' * len(skip))})" if skip else ""
        rows = self._store.query(
            f"SELECT * FROM memory WHERE space_id = ? AND kind = 'fact'{skipped}"
            " ORDER BY created DESC, rowid DESC LIMIT ?",
            (space_id, *skip, limit),
        )
        return [_row(r) for r in rows]

    def newest(
        self, space_id: str, room: int, *, skip: Collection[str] = (), asked_for: bool = False
    ) -> tuple[list[MemoryRow], int, int]:
        """The newest facts of exactly this space that fit into `room` characters, each whole, the oldest of
        them first; how many characters they take, and how many facts there are. One too long for what is left
        is passed over, and the same words stand once. Those that hold always are not among them (`standing`).
        `asked_for`: without those she found that nobody would ever ask for (ADR 0187)."""
        skipped = f" AND id NOT IN ({','.join('?' * len(skip))})" if skip else ""
        where = f"space_id = ? AND kind = 'fact' AND always IS NULL{skipped}"
        (total,) = self._store.query(
            f"SELECT COUNT(DISTINCT text) FROM memory WHERE {where}", (space_id, *skip)
        )[0]
        if room <= 0:
            return [], 0, total
        if asked_for:
            where += " AND id NOT IN (SELECT id FROM memory_words WHERE words = '')"
        have = {_whole(r["text"]) for r in self._read(skip)}
        picked, used = [], 0
        for r in self._store.query(
            f"SELECT * FROM memory WHERE {where} ORDER BY created DESC, rowid DESC LIMIT ?",
            (space_id, *skip, _NEWEST_OF),
        ):
            text = _whole(r["text"])
            if text not in have and used + len(text) <= room:
                have.add(text)
                picked.append(_row(r))
                used += len(text)
        return picked[::-1], used, total

    def passes_over(self, space_id: str) -> bool:
        """Whether this space has facts she found that nobody would ever ask for (ADR 0187)."""
        return bool(
            self._store.query(
                "SELECT 1 FROM memory_words w JOIN memory m ON m.id = w.id WHERE w.words = ''"
                " AND m.space_id = ? LIMIT 1",
                (space_id,),
            )
        )

    def _read(self, ids: Collection[str]) -> list[sqlite3.Row]:
        marks = ",".join("?" * len(ids))
        return self._store.query(f"SELECT text FROM memory WHERE id IN ({marks})", tuple(ids)) if ids else []

    def page(
        self, space_id: str, kind: MemoryKind | None, limit: int, look: Look | None = None
    ) -> MemoryPage:
        """Exactly this space's memory (core's when ""), newest first. With its facts: those that hold always
        here, core's before a project's own, how much room is left for more, and what held before each. `look`
        narrows the rows and `total` alike; with `everywhere` nothing that belongs to one space is told."""
        look = look or Look()
        where, params = self._looked(space_id, kind, look)
        with self._store.tx() as db:  # one snapshot for the rows and the total
            after, more = "", []
            if look.before is not None:
                after = " AND (m.created, m.rowid) < (SELECT created, rowid FROM memory WHERE id = ?)"
                more = [look.before]
                if not self._store.query("SELECT 1 FROM memory WHERE id = ?", (look.before,)):
                    raise ApiError("unknown_ref", "no such memory")
            rows = self._store.query(
                f"SELECT m.* FROM memory m WHERE {where}{after}"
                " ORDER BY m.created DESC, m.rowid DESC LIMIT ?",
                (*params, *more, limit),
            )
            total = self._store.query(f"SELECT COUNT(*) AS n FROM memory m WHERE {where}", tuple(params))[0][
                "n"
            ]
            out: MemoryPage = {"rows": [_row(r) for r in rows], "showing": len(rows), "total": total}
            if kind != "episode":
                if not look.everywhere:
                    out["standing"] = self.standing(space_id)
                    out["room"] = self.always_room(space_id)
                shown = [*out["rows"], *out.get("standing", [])]
                before = memory_past.last(db, {r["id"] for r in shown if r["kind"] == "fact"})
                for row in shown:
                    if (was := before.get(row["id"])) is not None:
                        since = was["edited"] or was["created"]
                        row["was"] = {"line": line(was["text"]), "since": since, "until": was["ended"]}
        return out

    def _looked(self, space_id: str, kind: MemoryKind | None, look: Look) -> tuple[str, list[Any]]:
        """The condition of a page on `memory m`, and its parameters. Every word asked for is in a row it
        finds, whole or as the beginning of a longer one."""
        where: list[str] = ["1"]
        params: list[Any] = []
        if not look.everywhere:
            where.append("m.space_id = ?")
            params.append(space_id)
        if kind is not None:
            where.append("m.kind = ?")
            params.append(kind)
        for bound, sign in ((look.since, ">="), (look.until, "<")):
            if bound is not None:
                where.append(f"m.created {sign} ?")
                params.append(bound)
        if asked := " ".join(look.words.split()):
            terms = recall_terms.terms(asked)
            within, held = " AND ".join(where), tuple(params)
            if not terms:  # a letter or a word too common for the index: read as it is typed
                return f"{within} AND instr(lower(m.text), lower(?)) > 0", [*params, asked]
            if self._store.fts:
                found, words = (
                    "m.rowid IN (SELECT rowid FROM memory_fts WHERE memory_fts MATCH ?)",
                    [recall_terms.match_all(terms)],
                )
            else:
                likes = [recall_terms.likes([t]) for t in terms]
                found = " AND ".join(f"({' OR '.join('lower(m.text) LIKE ?' for _ in ps)})" for ps in likes)
                words = [p for ps in likes for p in ps]
            marked: list[str] = []
            if any(recall_terms.is_arabic(t.word) for t in terms):
                rows = self._marked(within, held, terms, set())
                marked = [r["id"] for r in rows if recall_terms.score(r["text"], terms) == len(terms)]
            where.append(f"({found} OR m.id IN (SELECT value FROM json_each(?)))")
            params += [*words, json.dumps(marked)]
        return " AND ".join(where), params

    def get(self, mem_id: str) -> MemoryRow:
        """ApiError("unknown_ref") when absent."""
        rows = self._store.query("SELECT * FROM memory WHERE id = ?", (mem_id,))
        if not rows:
            raise ApiError("unknown_ref", "no such memory")
        return _row(rows[0])

    def detail(self, space_id: str, mem_id: str) -> MemoryDetail:
        """One memory kept in exactly `space_id` with every word of it, line breaks included: what the
        person reads and what an edit starts from. ApiError("unknown_ref") otherwise."""
        with self._store.tx() as db:
            row = self._own(db, space_id, mem_id)
            out: MemoryDetail = {"row": _row(row), "text": row["text"]}
            if (said := self._exchange(db, row)) is not None:
                out["exchange"] = _row(said)
            return out

    def _exchange(self, db: sqlite3.Connection, row: sqlite3.Row) -> sqlite3.Row | None:
        """The exchange a fact came from: the one of its turn, while it is kept in the same space."""
        if row["kind"] != "fact" or row["turn_id"] is None:
            return None
        found: sqlite3.Row | None = db.execute(
            "SELECT * FROM memory WHERE turn_id = ? AND space_id = ? AND kind = 'episode' "
            "ORDER BY rowid DESC LIMIT 1",
            (row["turn_id"], row["space_id"]),
        ).fetchone()
        return found

    def _texts(self, rows: Sequence[MemoryRow]) -> dict[str, str]:
        """Every word of each of these memories, by its id."""
        if not rows:
            return {}
        marks = ",".join("?" * len(rows))
        found = self._store.query(
            f"SELECT id, text FROM memory WHERE id IN ({marks})", tuple(r["id"] for r in rows)
        )
        return {r["id"]: _whole(r["text"]) for r in found}

    def entries(self, rows: Sequence[MemoryRow], budget: int, mark: str) -> list[str]:
        """Each row as an entry of her instructions or of `recall`: its id, the day its words were kept
        (or changed) and the whole of them, inside `budget` characters for all the words together
        (`fit`)."""
        held = self._texts(rows)
        words = fit([held.get(r["id"], r["line"]) for r in rows], budget, mark)
        return [_entry(r["id"], _day(r), w) for r, w in zip(rows, words, strict=True)]

    def words(self, rows: Sequence[MemoryRow]) -> list[str]:
        """All the words of each of these memories."""
        held = self._texts(rows)
        return [held.get(r["id"], r["line"]) for r in rows]

    def sizes(self, rows: Sequence[MemoryRow]) -> list[int]:
        """How many characters the words of each of these memories are."""
        return [len(w) for w in self.words(rows)]

    def whole(self, rows: Sequence[MemoryRow], before: Mapping[str, str] | None = None) -> list[str]:
        """Each row as such an entry with every word of it, however long; under it what it took the place of,
        for those that have a line in `before`."""
        held, past = self._texts(rows), before or {}
        return [_entry(r["id"], _day(r), held.get(r["id"], r["line"])) + past.get(r["id"], "") for r in rows]

    def before(self, rows: Sequence[MemoryRow], room: int) -> dict[str, str]:
        """What these facts took the place of, by id, each on a line that says until when it held, in at most
        `room` characters, the last changed first (ADR 0187). People say only what is new ("from today they
        come at 13:15"), and what it is about stands in the old line alone. One whose words the new fact all
        has, but for its numbers and days, says nothing more and is left out."""
        out: dict[str, str] = {}
        with self._store.tx() as db:
            past = memory_past.last(db, [r["id"] for r in rows if r["kind"] == "fact"])
        texts = self._texts([r for r in rows if r["id"] in past])
        for mem_id, was in sorted(past.items(), key=lambda p: p[1]["ended"], reverse=True):
            if memory_past.private(was) or not ground.leaves_open(was["text"], texts[mem_id]):
                continue
            said_then = BEFORE.format(until=was["ended"][:10], line=line(was["text"]))
            if len(said_then) <= room:
                out[mem_id] = said_then
                room -= len(said_then)
        return out

    def overtaken(self, rows: Sequence[MemoryRow]) -> set[str]:
        """Which of these exchanges say little more than a fact that has ended since: shown, they would bring
        the old value back beside the new one. `recall` finds them all the same."""
        out: set[str] = set()
        texts = self._texts(rows)
        for row in rows:
            words = memory_unread.persons_words(texts.get(row["id"], ""))
            past = self._store.query(
                "SELECT text FROM memory_was WHERE space_id = ? AND (turn_id = ? OR instr(?, text))",
                (row["space_id"], row.get("turn_id"), words),
            )
            for was in past:
                said_it = memory_unread.held_in(memory_unread.words_of(was["text"]), words)
                if said_it >= memory_unread.SAYS and len(words) <= 2 * len(was["text"]):
                    out.add(row["id"])
        return out

    def ended(
        self,
        space_id: str,
        query: str,
        budget: int,
        *,
        limit: int = 8,
        skip: Collection[str] = (),
        core: bool = True,
        outsider: bool = False,
    ) -> list[str]:
        """What held once and is found by these words, best first, each saying from when to when and what
        holds now: for who asks outright, never for her instructions. Only where that newer fact is seen
        too."""
        terms = recall_terms.terms(query)
        scope = self._sees(space_id, core=core, outsider=outsider)
        inside, params = scope.where("w")
        out: list[str] = []
        with self._store.tx() as db:
            rows = db.execute(f"SELECT w.* FROM memory_was w WHERE {inside}", params).fetchall()
            scored = [(recall_terms.score(r["text"], terms), r) for r in rows if r["id"] not in skip]
            for n, r in sorted(scored, key=lambda f: (f[0], f[1]["ended"]), reverse=True):
                if not n or len(out) == limit:
                    break
                now = memory_past.now(db, r)
                alone = r["now_id"] == memory_past.ALONE
                if not alone and (now is None or now["id"] in skip or not scope.sees_row(now)):
                    continue
                since, until = (r["edited"] or r["created"])[:10], r["ended"][:10]
                words = _whole(r["text"]).replace("\n", "\n  ")
                said_now = "nothing since"
                if now is not None:
                    said_now = f"now: [{now['id']}] {line(now['text'])}"
                entry = f"- (held {since} to {until}; {said_now}) {words}"
                if len(entry) > budget:
                    continue
                budget -= len(entry)
                out.append(entry)
        return out

    def by_card(self, card_id: str) -> bool:
        """Whether a memory the signed card `card_id` wrote is here, kept or in the trash (ADR 0064):
        how the next start tells a signed `remember` that ran from one that did not."""
        return bool(
            self._store.query(
                "SELECT 1 FROM memory WHERE card_id = ? "
                "UNION ALL SELECT 1 FROM memory_trash WHERE card_id = ?",
                (card_id, card_id),
            )
        )

    def make_core(self, space_id: str, mem_id: str) -> MemoryRow:
        """Facts only: ApiError("bad_request") for an episode, ("unknown_ref") when not in that space."""
        with self._store.tx() as db:
            row = db.execute("SELECT * FROM memory WHERE id = ?", (mem_id,)).fetchone()
            if row is None or space_id == "" or row["space_id"] != space_id:
                raise ApiError("unknown_ref", "no such memory in this project")
            if row["kind"] != "fact":
                raise ApiError("bad_request", "only a fact can be made core")
            # the person says it by hand: it is for every project, and between nobody
            db.execute(
                "UPDATE memory SET space_id = '', personal = NULL, about = NULL WHERE id = ?", (mem_id,)
            )
            memory_past.follow(db, mem_id)
            self._in_room(db, mem_id)
        return self.get(mem_id)

    def seen(self, space_id: str, mem_id: str, *, outsider: bool = False) -> MemoryRow:
        """The memory as a view in `space_id` sees it; ApiError("unknown_ref") when it is absent or
        outside that view's scope (another project's, a core exchange about something else, a personal
        fact, a core fact kept out). `outsider` as in `scope`."""
        rows = self._store.query("SELECT * FROM memory WHERE id = ?", (mem_id,))
        if not rows or not self.scope(space_id, outsider=outsider).sees_row(rows[0]):
            raise ApiError("unknown_ref", "no such memory in this project")
        return _row(rows[0])

    def forget(self, mem_id: str, *, seen_from: str | None = None) -> ForgottenRow:
        """Deletes one memory into the trash, restorable for MEMORY_UNDO_S (ADR 0039). With
        `seen_from`, only one that view's scope sees (`seen`)."""
        with self._store.tx() as db:
            if seen_from is not None:
                self.seen(seen_from, mem_id)
            if db.execute("SELECT 1 FROM memory WHERE id = ?", (mem_id,)).fetchone() is None:
                raise ApiError("unknown_ref", "no such memory")
            return self._trash(db, mem_id)

    # --- the person's corrections (ADR 0039) ----------------------------------------------------------

    def _own(self, db: sqlite3.Connection, space_id: str, mem_id: str) -> sqlite3.Row:
        """The row kept in exactly `space_id` (core when ""); ApiError("unknown_ref") otherwise."""
        row: sqlite3.Row | None = db.execute("SELECT * FROM memory WHERE id = ?", (mem_id,)).fetchone()
        if row is None or row["space_id"] != space_id:
            raise ApiError("unknown_ref", "no such memory here")
        return row

    def _mark(self, db: sqlite3.Connection, row: sqlite3.Row, why: str) -> None:
        """A deletion marker for a core episode or fact a paired device may hold (ADR 0052), in the open
        transaction: its id, kind, stamp and the digest of the words withdrawn, never the words. A row
        is marked whenever no live marker (one not restored) is held for it (ADR 0058): an edited row
        that holds one was marked when its words changed, and those are the words a paired device
        holds. An edited row without one (an edit to the same words stamped `edited` and marked
        nothing before ADR 0058) is marked by its words now. A marker held before (a peer's, or one
        this computer restored) becomes this computer's own. A personal row never left, so it has none."""
        _withdrawn(db, row, why, _stamp(self._now()))

    def _trash(
        self, db: sqlite3.Connection, mem_id: str, *, mark: bool = True, cleared: bool = False
    ) -> ForgottenRow:
        """Moves a row into the trash in the open transaction. The delete trigger drops it from the
        index, so recall stops finding it at once. A core row is marked deleted for paired devices
        unless `mark` is False (a paired device's marker is being applied). `cleared`: with every other
        exchange of its project, so what she wrote out of it stays (`memory_told`)."""
        row = db.execute("SELECT * FROM memory WHERE id = ?", (mem_id,)).fetchone()
        if row is not None:
            if not cleared:
                memory_told.tell(self._store, db, row)
            if mark:
                self._mark(db, row, "deleted")
        gone = db.execute("SELECT * FROM memory WHERE id = ? AND kind = 'fact'", (mem_id,)).fetchone()
        if gone is not None:
            memory_unread.never(db, gone, now_iso())
        now = self._now()
        until = now + timedelta(seconds=MEMORY_UNDO_S)
        db.execute(
            f"INSERT OR REPLACE INTO memory_trash({_COLUMNS}, at, deleted, until, did) "
            f"SELECT {_COLUMNS}, rowid, ?, ?, ? FROM memory WHERE id = ?",
            (_stamp(now), _stamp(until), memory_told.CLEARED if cleared else None, mem_id),
        )
        db.execute("DELETE FROM memory WHERE id = ?", (mem_id,))
        return _forgotten(db.execute("SELECT * FROM memory_trash WHERE id = ?", (mem_id,)).fetchone())

    def edit(self, space_id: str, mem_id: str, text: Any) -> MemoryRow:
        """The person's words replace a memory's (episode or fact), in the space it is kept in;
        `edited` is stamped and the update trigger re-indexes it. A core row edited here is this
        computer's own from then on: it stops replicating, and a paired device's copy of the old words
        is withdrawn by a marker (ADR 0052); the new words stay here. The same words again change
        nothing, not even the stamp (ADR 0058): the row is still the one a paired device holds."""
        clean = _clean_text(text)
        with self._store.tx() as db:
            row = self._own(db, space_id, mem_id)
            if row["text"] == clean:
                return _row(row)
            self._mark(db, row, "corrected")
            self._reworded(db, row)
            db.execute("UPDATE memory SET text = ?, edited = ? WHERE id = ?", (clean, now_iso(), mem_id))
            self._in_room(db, mem_id)
        return self.get(mem_id)

    def _reworded(self, db: sqlite3.Connection, row: sqlite3.Row) -> None:
        """Before other words take the place of this memory's: what was made of the old ones goes, and she
        never keeps them by herself again."""
        memory_told.tell(self._store, db, row)
        memory_told.gone(db, [row], _stamp(self._now()))
        if row["kind"] == "fact":
            memory_unread.never(db, row, now_iso())

    def delete(self, space_id: str, mem_id: str, *, exchange: bool = False) -> ForgottenRow:
        """The person deletes a memory kept in `space_id`: into the trash, restorable until its
        `restore_until`, then swept for good. With `exchange`, the exchange a fact came from goes in
        the same transaction, named on the answer; each is restored by itself."""
        with self._store.tx() as db:
            row = self._own(db, space_id, mem_id)
            said = self._exchange(db, row) if exchange else None
            out = self._trash(db, mem_id)
            if said is not None:
                out["exchange"] = self._trash(db, said["id"])["id"]
            return out

    def clear_exchanges(self, space_id: str) -> list[str]:
        """Every exchange of a project goes into the trash together, the newest first, as when it is
        delivered; their ids. Only her recall of them ends: what she wrote out of them stays."""
        with self._store.tx() as db:
            rows = db.execute(
                "SELECT id FROM memory WHERE space_id = ? AND kind = 'episode' ORDER BY rowid DESC",
                (space_id,),
            ).fetchall()
            return [self._trash(db, r["id"], cleared=True)["id"] for r in rows]

    def forgotten(self, space_id: str) -> list[ForgottenRow]:
        """Exactly this space's deleted memories that can still be restored, last deleted first."""
        rows = self._store.query(
            "SELECT * FROM memory_trash WHERE space_id = ? AND until > ? ORDER BY deleted DESC, at DESC",
            (space_id, _stamp(self._now())),
        )
        return [_forgotten(r) for r in rows]

    def restore(self, space_id: str, mem_id: str) -> MemoryRow:
        """Puts a deleted memory back where it was, with its words, stamp and provenance (and its old
        place in the order when that is free). ApiError("unknown_ref") once its undo window passed."""
        with self._store.tx() as db:
            row = db.execute(
                "SELECT * FROM memory_trash WHERE id = ? AND space_id = ? AND until > ?",
                (mem_id, space_id, _stamp(self._now())),
            ).fetchone()
            if row is None:
                raise ApiError(
                    "unknown_ref", "nothing to restore: it was not deleted here, or its time passed"
                )
            memory_past.back(db, "memory_trash", mem_id)  # and what held before it is found again
            self._stands_again(db, row)
            self._in_room(db, mem_id)
        return self.get(mem_id)

    def _stands_again(self, db: sqlite3.Connection, row: sqlite3.Row) -> None:
        """The person wants these words here: a marker withdrawing them, this computer's or a peer's, is no
        longer served, and one offered again is not applied (ADR 0052). A marker for words an edit replaced
        stands."""
        memory_told.tell(self._store, db, row)
        db.execute(
            "UPDATE memory_marks SET restored = ? WHERE id = ? AND sha256 = ?",
            (_stamp(self._now()), row["id"], memory_sha(row["text"])),
        )
        memory_unread.wanted(db, row)

    def move(self, space_id: str, mem_id: str, to: Any) -> MemoryRow:
        """A core fact back into a project, the way `make_core` takes one out. Only from core, only a
        fact, only into a project on record. It stops replicating (only core does); a paired device
        keeps its copy in its core."""
        if space_id != "":
            raise ApiError(
                "bad_request", "only a core fact moves into a project; a project's fact is made core"
            )
        if not isinstance(to, str) or to == "":
            raise ApiError("bad_request", "space_id must name a project")
        with self._store.tx() as db:
            if db.execute("SELECT 1 FROM spaces WHERE id = ?", (to,)).fetchone() is None:
                raise ApiError("unknown_ref", "no such project")
            row = self._own(db, "", mem_id)
            if row["kind"] != "fact":
                raise ApiError(
                    "bad_request", "only a fact moves into a project; an exchange stays where it was said"
                )
            db.execute(
                "UPDATE memory SET space_id = ?, personal = NULL, about = NULL WHERE id = ?", (to, mem_id)
            )
            memory_past.follow(db, mem_id)
            self._in_room(db, mem_id)
        return self.get(mem_id)

    def set_about(self, turn_id: str, about: str | None) -> set[str]:
        """The person said what the core exchange of `turn_id` was about (ADR 0119): a project, which
        recalls it from then on, or None, and it stays between her and the person. In the trash too, so a
        restored one comes back right. A fact kept in that turn keeps its own reach: `personal` and "for every
        project" were said of the fact, not of the talk. One she kept later by herself has its reach from the
        exchange and goes with it (ADR 0180), but what was between the two of them is never let out by that.
        Answers the spaces whose memory reads another way."""
        with self._store.tx() as db:
            held = "space_id = '' AND turn_id = ? AND kind = 'episode' AND personal IS NULL"
            before = {
                r["about"]
                for r in db.execute(f"SELECT about FROM memory WHERE {held}", (turn_id,))
                if r["about"] != about
            }
            for table in ("memory", "memory_trash"):
                db.execute(f"UPDATE {table} SET about = ? WHERE {held}", (about, turn_id))
            before |= self._facts_follow(db, turn_id, about)
        if not before:
            return set()
        return {"", *(p for p in (*before, about) if p is not None and self.scope(p).core_facts)}

    def _facts_follow(self, db: sqlite3.Connection, turn_id: str, about: str | None) -> set[str | None]:
        """The facts she kept by herself for one project out of the exchange of `turn_id`: they reach the one
        it is about now, or nobody. Answers the projects that had them."""
        held = "space_id = '' AND turn_id = ? AND kind = 'fact' AND about IS NOT NULL AND about IS NOT ?"
        had: set[str | None] = set()
        for table in ("memory", "memory_trash", "memory_was"):
            for row in db.execute(f"SELECT id, about FROM {table} WHERE {held}", (turn_id, about)).fetchall():
                had.add(row["about"])
                db.execute(
                    f"UPDATE {table} SET about = ?, personal = ? WHERE id = ?",
                    (about, 1 if about is None else None, row["id"]),
                )
                for past in memory_past.of(db, [row["id"]]):
                    db.execute(
                        "UPDATE memory_was SET about = ?, personal = ? WHERE id = ?",
                        (about, 1 if about is None else None, past["id"]),
                    )
                db.execute("UPDATE tidy_lines SET about = ? WHERE ? IN (fact_id, was_id)", (about, row["id"]))
        return had

    def sweep(self) -> Swept:
        """Ends what the person's rules say has ended: deleted memories past their undo window (their
        ids are kept, no words, so a paired device cannot bring them back) and exchanges older than
        the retention setting. Never a fact. The copies of their words that cards, receipts and the
        conversation's lines hold go with them (`memory_scrub`), and with a deleted one what she wrote out of
        it (`memory_told`). When it ended any, the log is checkpointed and emptied (ADR 0058) and the copy
        made before an upgrade goes: with secure delete on, the words are then in no byte of the database's
        files."""
        now = _stamp(self._now())
        days = self._settings.episode_days()
        with self._store.tx() as db:
            db.execute(
                "INSERT OR IGNORE INTO memory_gone(id, gone) SELECT id, ? FROM memory_trash WHERE until <= ?",
                (now, now),
            )
            went = db.execute(
                "SELECT t.id, t.text, t.card_id, t.turn_id, t.did, m.id AS same FROM memory_trash t"
                " LEFT JOIN memory m ON m.id = t.now_id AND m.text = t.text WHERE t.until <= ?",
                (now,),
            ).fetchall()
            past = memory_past.drop(db, [r["id"] for r in went])
            db.executemany(
                "INSERT OR IGNORE INTO memory_gone(id, gone) VALUES (?, ?)", [(r["id"], now) for r in past]
            )
            for r in went:
                if r["same"] is not None:
                    memory_told.renamed(db, r["id"], r["same"])
            forgotten = [r for r in went if r["same"] is None and r["did"] != memory_told.CLEARED]
            memory_told.gone(db, [*forgotten, *past], now)
            went += past
            trash = db.execute("DELETE FROM memory_trash WHERE until <= ?", (now,)).rowcount
            episodes = 0
            if days is not None:
                cutoff = _stamp(self._now() - timedelta(days=days))
                went += db.execute(
                    "SELECT id, text, card_id FROM memory WHERE kind = 'episode' AND created < ?", (cutoff,)
                ).fetchall()
                episodes = db.execute(
                    "DELETE FROM memory WHERE kind = 'episode' AND created < ?", (cutoff,)
                ).rowcount
            memory_scrub.scrub(db, went)
            if trash or episodes:
                copies.owe(self._store.data)
        if trash or episodes:
            self._store.gone_for_good()
        return Swept(trash=trash, episodes=episodes)

    def _cutoff(self) -> str | None:
        """The oldest stamp an exchange may carry under the retention setting; None keeps all."""
        days = self._settings.episode_days()
        return None if days is None else _stamp(self._now() - timedelta(days=days))

    def counts(self, space_id: str) -> SpaceCounts:
        rows = self._store.query(
            "SELECT kind, COUNT(*) AS n FROM memory WHERE space_id = ? GROUP BY kind", (space_id,)
        )
        by = {r["kind"]: r["n"] for r in rows}
        return {"episodes": by.get("episode", 0), "facts": by.get("fact", 0)}

    # --- replication (ADR 0017): core episodes and facts only; a project's space ids are per-device ---
    # What is personal stays here, and an exchange leaves without the project it was about (ADR 0119).

    def replicable_page(self, since: str | None, after: str | None, limit: int) -> list[dict[str, Any]]:
        """Core episodes and facts from `since` (inclusive; past `after` when given) by (created, id).
        A row the person edited is no longer the write-once row a paired device holds: never listed."""
        marks = ",".join("?" * len(REPLICATED_KINDS))
        where = f"space_id = '' AND edited IS NULL AND {_TRAVELS} AND kind IN ({marks})"
        params = list(REPLICATED_KINDS)
        if since is not None and after is not None:
            where += " AND (created > ? OR (created = ? AND id > ?))"
            params += [since, since, after]
        elif since is not None:
            where += " AND created >= ?"
            params.append(since)
        rows = self._store.query(
            f"SELECT id, kind, text, created FROM memory WHERE {where} ORDER BY created, id LIMIT ?",
            (*params, limit),
        )
        return [dict(r) for r in rows]

    def replicable(self, mem_id: str) -> dict[str, Any] | None:
        """One core episode or fact, never edited nor personal, as a replication row; None for any other. One
        that holds always says so, which an older Athena does not read."""
        rows = self._store.query(
            "SELECT id, kind, text, created, always FROM memory "
            f"WHERE id = ? AND space_id = '' AND edited IS NULL AND {_TRAVELS}",
            (mem_id,),
        )
        if not rows or rows[0]["kind"] not in REPLICATED_KINDS:
            return None
        out = dict(rows[0])
        if not out.pop("always"):
            return out
        return {**out, "always": True}

    def receive(self, row: Mapping[str, Any], *, peer_id: str | None = None) -> str:
        """File a memory another device wrote, under its own id and stamp: `added`, `same`, `differs`
        or `local`.

        Idempotent. Core space only, episodes and facts only, an id shaped like ours: anything else is
        ValueError. An id held in core, unedited, with other text stays as it is and answers `differs`.
        An id this computer changed on purpose (edited, moved into a project, deleted, in the trash) or
        an exchange older than the retention setting answers `local` and is not filed: the person's
        change here stands (ADR 0039). An added row is `by` device, its `device` the sender's peer id.
        It goes through the same insert as a local write, so the FTS triggers keep recall honest.
        """
        mem_id, kind, text, created = (row.get(k) for k in ("id", "kind", "text", "created"))
        if not (isinstance(mem_id, str) and _MEM_ID.match(mem_id)):
            raise ValueError("not a memory id")
        if kind not in REPLICATED_KINDS:
            raise ValueError("only an episode or a fact is received")
        if not isinstance(text, str) or not text or len(text) > RECEIVE_TEXT_MAX:
            raise ValueError("a memory has text")
        if not isinstance(created, str) or not _STAMP.match(created):
            raise ValueError("created is a UTC stamp")
        cutoff = self._cutoff() if kind == "episode" else None
        always = 1 if kind == "fact" and row.get("always") is True else None
        with self._store.tx() as db:
            have = db.execute(
                "SELECT kind, text, space_id, edited, personal FROM memory WHERE id = ?", (mem_id,)
            ).fetchone()
            if have is not None:
                if have["space_id"] != "" or have["edited"] is not None or have["personal"]:
                    return LOCAL
                return "same" if have["text"] == text and have["kind"] == kind else "differs"
            deleted = db.execute(
                "SELECT 1 FROM memory_trash WHERE id = ? UNION ALL SELECT 1 FROM memory_gone WHERE id = ? "
                "UNION ALL SELECT 1 FROM memory_marks WHERE id = ? "
                "UNION ALL SELECT 1 FROM memory_was WHERE id = ?",
                (mem_id, mem_id, mem_id, mem_id),
            ).fetchone()
            if deleted is not None or (cutoff is not None and created < cutoff):
                return LOCAL
            db.execute(
                "INSERT INTO memory(id, kind, text, space_id, created, by, device, always)"
                " VALUES (?,?,?,?,?,?,?,?)",
                (mem_id, kind, text, "", created, "device", peer_id, always),
            )
            self._in_room(db, mem_id)
        return "added"

    # --- a project on several computers of the person (ADR 0206) --------------------------------------

    def bodies(self, space_id: str, mem_id: str | None = None) -> Iterator[tuple[str, dict[str, Any]]]:
        """The memories kept in exactly this project, or one of them, as another computer of the person keeps
        them too, the oldest first. The card and the device one came by are this computer's."""
        which, params = (" AND id = ?", (space_id, mem_id)) if mem_id is not None else ("", (space_id,))
        for r in self._store.query(f"SELECT * FROM memory WHERE space_id = ?{which} ORDER BY rowid", params):
            yield r["id"], {c: r[c] for c in _CROSSES if r[c] is not None}

    def take_in(self, space_id: str, mem_id: str, body: Mapping[str, Any]) -> None:
        """A memory of a project as it stands on another computer of the person. One that lies in the trash
        here, or that another one took the place of, stands again: it was put back there. One of core's was
        moved into the project there (`move`). An exchange older than this computer keeps any is not taken.
        One that is to hold always and has no room here is a plain fact here."""
        text, created = body.get("text"), body.get("created")
        if not _MEM_ID.match(mem_id) or body.get("kind") not in REPLICATED_KINDS or not space_id:
            raise ValueError("that is no memory of a project")
        if not isinstance(text, str) or not text or len(text) > RECEIVE_TEXT_MAX:
            raise ValueError("a memory has text")
        if not isinstance(created, str) or not _STAMP.match(created):
            raise ValueError("created is a UTC stamp")
        if not all(isinstance(body.get(c), str | None) for c in ("by", "turn_id", "edited", "read")):
            raise ValueError("where it came from does not read")
        if body.get("by") not in (None, *get_args(MemoryBy)):
            raise ValueError("nobody like that writes a memory")
        kind = body["kind"]
        flags = {c: 1 if body.get(c) else None for c in ("always", "tidied")}
        values = {c: body.get(c) for c in _CROSSES} | flags
        if kind != "fact":
            values["always"] = None
        cutoff = self._cutoff() if kind == "episode" else None
        with self._store.tx() as db:
            have = self._held(db, "memory", mem_id)
            if have is None and cutoff is not None and created < cutoff:
                return
            for table in ("memory_trash", "memory_was"):
                gone = self._held(db, table, mem_id) if have is None else None
                if gone is not None and gone["space_id"] in ("", space_id):
                    memory_past.back(db, table, mem_id)
                    self._stands_again(db, gone)
                    have = self._held(db, "memory", mem_id)
            if have is None:
                names = ", ".join(values)
                db.execute(
                    f"INSERT INTO memory(id, space_id, {names}) VALUES ({','.join('?' * (len(values) + 2))})",
                    (mem_id, space_id, *values.values()),
                )
            elif have["space_id"] not in ("", space_id) or have["kind"] != kind:
                raise ValueError("that id is another memory's here")
            else:
                if have["text"] == text:  # naming the text would take the words it is found by (ADR 0187)
                    del values["text"]
                else:
                    self._reworded(db, have)
                sets = ", ".join(f"{c} = ?" for c in values)
                db.execute(
                    f"UPDATE memory SET {sets}, space_id = ?, personal = NULL, about = NULL WHERE id = ?",
                    (*values.values(), space_id, mem_id),
                )
                if have["space_id"] != space_id:
                    memory_past.follow(db, mem_id)
            self._in_room(db, mem_id)

    @staticmethod
    def _held(db: sqlite3.Connection, table: str, mem_id: str) -> sqlite3.Row | None:
        row: sqlite3.Row | None = db.execute(f"SELECT * FROM {table} WHERE id = ?", (mem_id,)).fetchone()
        return row

    def take_out(self, space_id: str, mem_id: str) -> None:
        """A memory of a project went on another computer of the person: into the trash here, as if it was
        deleted here, so that either computer can bring it back on both."""
        with self._store.tx() as db:
            row = self._held(db, "memory", mem_id)
            if row is not None and row["space_id"] == space_id:
                self._trash(db, mem_id)

    def swept(self, ids: Iterable[str]) -> list[str]:
        """Those of these memories, not kept any more, that no person took away: exchanges that ended by this
        computer's retention setting, or with the delivery of the project here; and those that are core's now,
        which there stay with the project rather than go."""
        out = []
        with self._store.tx() as db:
            for mem_id in ids:
                now = self._held(db, "memory", mem_id)
                if now is not None and now["space_id"] == "":
                    out.append(mem_id)
                    continue
                row = self._held(db, "memory_trash", mem_id)
                if row is not None:
                    if row["did"] == memory_told.CLEARED:
                        out.append(mem_id)
                elif all(self._held(db, t, mem_id) is None for t in ("memory", "memory_was", "memory_gone")):
                    out.append(mem_id)
        return out

    # --- deletion markers (ADR 0052) ------------------------------------------------------------------

    def marks_page(self, since: str | None, after: str | None, limit: int) -> list[dict[str, Any]]:
        """The markers this computer serves from `since` (inclusive; past `after` when given), by when
        they were noted here, then id: its own and those it took from a paired device, so a marker
        reaches a computer paired only through another. A restored one is not served."""
        where, params = "restored IS NULL", []
        if since is not None and after is not None:
            where += " AND (noted > ? OR (noted = ? AND id > ?))"
            params += [since, since, after]
        elif since is not None:
            where += " AND noted >= ?"
            params.append(since)
        rows = self._store.query(
            "SELECT id, kind, created, sha256, why, at, noted FROM memory_marks "
            f"WHERE {where} ORDER BY noted, id LIMIT ?",
            (*params, limit),
        )
        return [dict(r) for r in rows]

    def withdraw(self, mark: Mapping[str, Any], *, peer_id: str | None = None) -> str:
        """Apply a paired device's deletion marker: `withdrawn`, `absent`, `local`, `differs` or `same`.

        Idempotent; the same checks as `receive` (ValueError for anything out of shape). The copy here,
        core and as it was written, with the same words (by digest), goes to the trash, restorable for a
        day like a deletion here: `withdrawn`. Never here, or already deleted here: `absent`. Changed
        here on purpose (edited, moved into a project) or restored here after a marker: `local`, the
        person's change stands. Other words under the same id: `differs`, the copy here stays. Held
        already: `same`. The marker is kept in every case but `differs`, so a later copy is refused
        (`receive` answers `local`) and the marker is served on to the next computer."""
        mem_id, kind, created, digest, why, at = (
            mark.get(k) for k in ("id", "kind", "created", "sha256", "why", "at")
        )
        if not (isinstance(mem_id, str) and _MEM_ID.match(mem_id)):
            raise ValueError("not a memory id")
        if kind not in REPLICATED_KINDS or why not in MARK_WHY:
            raise ValueError("only an episode or a fact is withdrawn, deleted or corrected")
        if not (isinstance(digest, str) and _SHA.match(digest)):
            raise ValueError("a marker carries a digest")
        if not all(isinstance(s, str) and _STAMP.match(s) for s in (created, at)):
            raise ValueError("created and at are UTC stamps")
        with self._store.tx() as db:
            held = db.execute("SELECT sha256, restored FROM memory_marks WHERE id = ?", (mem_id,)).fetchone()
            if held is not None and held["restored"] is not None:
                return LOCAL
            if held is not None:
                return "same"
            row = db.execute("SELECT * FROM memory WHERE id = ?", (mem_id,)).fetchone()
            outcome = "withdrawn"
            if row is None:
                outcome = "absent"
            elif row["space_id"] != "" or row["edited"] is not None or row["personal"]:
                outcome = LOCAL
            elif memory_sha(row["text"]) != digest or row["kind"] != kind:
                return "differs"
            db.execute(
                "INSERT INTO memory_marks(id, kind, created, sha256, why, at, device, noted) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (mem_id, kind, created, digest, why, at, peer_id, _stamp(self._now())),
            )
            if outcome == "withdrawn":
                self._trash(db, mem_id, mark=False)
        return outcome


def memory_sha(text: str) -> str:
    """The digest two devices compare a memory by."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _withdrawn(db: sqlite3.Connection, row: sqlite3.Row, why: str, at: str) -> None:
    """The marker `Memory._mark` writes, in the open transaction."""
    if row["space_id"] != "" or row["kind"] not in REPLICATED_KINDS or row["personal"]:
        return
    if row["kind"] == "fact" and row["about"] is not None:  # it never left (`_TRAVELS`)
        return
    if row["edited"] is not None:
        live = db.execute(
            "SELECT 1 FROM memory_marks WHERE id = ? AND restored IS NULL", (row["id"],)
        ).fetchone()
        if live is not None:
            return
    db.execute(
        "INSERT INTO memory_marks(id, kind, created, sha256, why, at, device, noted, restored) "
        "VALUES (?,?,?,?,?,?,NULL,?,NULL) ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, "
        "created = excluded.created, sha256 = excluded.sha256, why = excluded.why, at = excluded.at, "
        "device = NULL, noted = excluded.noted, restored = NULL",
        (row["id"], row["kind"], row["created"], memory_sha(row["text"]), why, at, at),
    )


#: How many ids `unheld` binds in one query.
_HELD_BATCH = 500


def unheld(store: Store, ids: Collection[str]) -> set[str]:
    """Of `ids`, those this computer holds nowhere: not kept, not in the trash, nor what held once (ADR 0058):
    what a replication conflict kept aside for one of them is about a memory that has gone."""
    wanted = sorted(set(ids))
    held: set[str] = set()
    for at in range(0, len(wanted), _HELD_BATCH):
        part = wanted[at : at + _HELD_BATCH]
        marks = ",".join("?" * len(part))
        rows = store.query(
            f"SELECT id FROM memory WHERE id IN ({marks}) "
            f"UNION SELECT id FROM memory_trash WHERE id IN ({marks}) "
            f"UNION SELECT id FROM memory_was WHERE id IN ({marks})",
            (*part, *part, *part),
        )
        held.update(r["id"] for r in rows)
    return set(wanted) - held


def keep_gone(db: sqlite3.Connection, space_id: str, at: str) -> int:
    """In the open transaction that erases a project (ADR 0058), before its memory goes: the ids of its
    facts, kept and in its trash, are kept in `memory_gone` with when, never the words or the project.
    A core fact moved into the project left its copies on paired devices (ADR 0039), and without its id
    here a pull would file one back into core (`receive` answers `local` instead). An exchange never
    leaves the space it was said in, so none is kept. Answers how many ids were new."""
    return db.execute(
        "INSERT OR IGNORE INTO memory_gone(id, gone) SELECT id, ? FROM memory "
        "WHERE space_id = ? AND kind = 'fact' UNION SELECT id, ? FROM memory_trash "
        "WHERE space_id = ? AND kind = 'fact' UNION SELECT id, ? FROM memory_was WHERE space_id = ?",
        (at, space_id, at, space_id, at, space_id),
    ).rowcount


def forget_about(db: sqlite3.Connection, space_id: str, at: str) -> SpaceCounts:
    """In the open transaction that erases a project (ADR 0119), before its turns go: core's rows about
    it, kept and in the trash, and the exchange of every core turn that was about it, whether or not the
    project recalled it. Each leaves a deletion marker, as when the person deletes it (ADR 0052): a paired
    computer may hold a copy, which goes there too and is not taken back here (`receive` answers `local`). The
    copies of their words that core's cards and lines hold go with them, and those of the project's own facts
    she kept from core. A personal fact is about no project, so it stays. Answers how many went, the trash not
    counted."""
    held = (
        "space_id = '' AND personal IS NULL AND (about = ? OR (kind = 'episode' AND turn_id IN "
        "(SELECT id FROM turns WHERE space_id = '' AND focus_space = ?)))"
    )
    rows = db.execute(f"SELECT * FROM memory WHERE {held}", (space_id, space_id)).fetchall()
    trash = db.execute(f"SELECT * FROM memory_trash WHERE {held}", (space_id, space_id)).fetchall()
    past = memory_past.drop(db, [r["id"] for r in (*rows, *trash)])
    for row in (*rows, *trash, *past):
        _withdrawn(db, row, "deleted", at)
    for table in ("memory", "memory_trash"):
        db.execute(f"DELETE FROM {table} WHERE {held}", (space_id, space_id))
    # what ended with nothing in its place too
    db.execute("DELETE FROM memory_was WHERE space_id = '' AND about = ?", (space_id,))
    for table in ("tidy_lines", "tidy_never"):
        db.execute(f"DELETE FROM {table} WHERE space_id = '' AND about = ?", (space_id,))
    from_core = "space_id = ? AND turn_id IN (SELECT id FROM turns WHERE space_id = '')"
    there = [
        r
        for table in ("memory", "memory_trash", "memory_was")
        for r in db.execute(f"SELECT * FROM {table} WHERE {from_core}", (space_id,)).fetchall()
    ]
    memory_scrub.scrub(db, [*rows, *trash, *past, *there])
    episodes = sum(r["kind"] == "episode" for r in rows)
    return {"episodes": episodes, "facts": len(rows) - episodes}
