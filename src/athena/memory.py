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
"""

from __future__ import annotations

import hashlib
import re
import sqlite3
from collections.abc import Callable, Collection, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, cast

from athena import clock, copies, memory_scrub, recall_terms
from athena.clock import mint, now_iso
from athena.codes import said
from athena.contracts import (
    MEMORY_TEXT_MAX,
    MEMORY_UNDO_S,
    ForgottenRow,
    MemoryBy,
    MemoryDetail,
    MemoryKind,
    MemoryPage,
    MemoryRow,
    SpaceCounts,
)
from athena.errors import ApiError
from athena.settings import Settings
from athena.store import Store

LINE_MAX = 240
#: What replicates between devices (ADR 0017): write-once kinds in the core space, ids shaped like our own.
REPLICATED_KINDS = ("episode", "fact")
_MEM_ID = re.compile(r"^mem_[0-9a-f]{12}$")
_STAMP = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
RECEIVE_TEXT_MAX = 1_048_576
#: A memory row's columns, shared by `memory` and `memory_trash` (a deleted row keeps all of them).
_COLUMNS = "id, kind, text, space_id, created, by, turn_id, card_id, device, edited, read, personal, about"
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


def line(text: str) -> str:
    """A memory's words on one line, LINE_MAX at most: how a row is shown."""
    one = " ".join(text.split())
    return one if len(one) <= LINE_MAX else one[: LINE_MAX - 1].rstrip() + "…"


#: What a memory cut to fit a turn's budget ends with, in her instructions (`recall` gives more of it)
#: and in what `recall` answers.
CUT_ASK = " … [cut: ask recall for it]"
CUT = " … [cut]"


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
    return out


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
    ) -> MemoryRow:
        if space_id and self._store.query("SELECT 1 FROM spaces WHERE id = ? AND life = 'once'", (space_id,)):
            raise ApiError("bad_request", said("needs.nothing_kept"))
        mem_id = mint("mem_")
        self._store.run(
            "INSERT INTO memory(id, kind, text, space_id, created, by, turn_id, card_id, device, read,"
            " personal, about) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                mem_id,
                kind,
                text,
                space_id,
                now_iso(),
                source.by,
                source.turn_id,
                source.card_id,
                source.device,
                source.read,
                1 if personal else None,
                about,
            ),
        )
        return self.get(mem_id)

    def append_episode(
        self, space_id: str, text: str, *, source: Source | None = None, about: str | None = None
    ) -> MemoryRow:
        """One exchange; by Athena unless `source` says otherwise. `about`: the project an exchange in core
        was about, which recalls it too (ADR 0119)."""
        return self._insert("episode", space_id, text, source or Source(), about=about)

    def write_fact(
        self, space_id: str, text: str, *, source: Source | None = None, personal: bool = False
    ) -> MemoryRow:
        """One fact; by Athena unless `source` says otherwise. `personal`, in core only: between her and the
        person (ADR 0119)."""
        return self._insert("fact", space_id, text, source or Source(), personal=personal and space_id == "")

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
        """A new fact takes the place of an old one of the same space, in one transaction: the old
        words go to the trash, restorable, and a paired device's copy of them is withdrawn as
        corrected (ADR 0052). The new one reaches as far as the old one did: a personal fact stays
        personal. ApiError when `old_id` is no fact kept in `space_id`."""
        with self._store.tx() as db:
            row = self._own(db, space_id, old_id)
            if row["kind"] != "fact":
                raise ApiError("bad_request", "only a fact is replaced; an exchange is forgotten")
            self._mark(db, row, "corrected")
            self._trash(db, old_id, mark=False)
            personal = bool(row["personal"])
            return self._insert("fact", space_id, text, source, personal=personal, about=row["about"])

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
        exclude: Collection[str] = (),
        skip: Collection[str] = (),
        core: bool = True,
        outsider: bool = False,
    ) -> list[MemoryRow]:
        """The memories inside `scope(space_id)` that the words of `query` find (`recall_terms`), best
        first: facts and exchanges have `limit` places each, so neither crowds the other out. An
        episode whose stored text is in `exclude`, and a memory whose id is in `skip` (a handful each:
        each is one bound value), is left out before the limit, so the next match takes its place.
        `core=False` keeps everything of core's out of a project's recall whatever the project lets in (a
        connected app asked); `outsider`, in core, everything but the facts kept for every project."""
        terms = recall_terms.terms(query)
        if not terms:
            return []
        scope = self.scope(space_id, outsider=outsider) if core else Scope(space_id, False, outsider=True)
        inside, params = scope.where()
        out = ",".join("?" * len(exclude))
        sent = f"AND NOT (m.kind = 'episode' AND m.text IN ({out})) " if exclude else ""
        sent += f"AND m.id NOT IN ({','.join('?' * len(skip))}) " if skip else ""
        within = f"{inside} {sent}AND m.kind = ? "
        bound = (*params, *exclude, *skip)
        found: list[tuple[float, int, sqlite3.Row]] = []
        ranks: list[sqlite3.Row] = []
        if self._store.fts:  # ranking every match is what recall costs, so both kinds share one
            ranks = self._store.query(
                "WITH hit AS MATERIALIZED (SELECT rowid AS at, rank AS score FROM memory_fts"
                " WHERE memory_fts MATCH ?), best AS (SELECT m.rowid AS at, hit.score AS score,"
                " ROW_NUMBER() OVER (PARTITION BY m.kind ORDER BY hit.score, m.rowid DESC) AS nth"
                f" FROM hit CROSS JOIN memory m ON m.rowid = hit.at WHERE {inside} {sent})"
                " SELECT m.*, best.at AS at, best.score AS score FROM best JOIN memory m ON m.rowid = best.at"
                " WHERE best.nth <= ? ORDER BY best.score, best.at DESC",
                (recall_terms.match(terms), *bound, limit),
            )
        # only an Arabic word can be hidden behind a vowel mark; any other the index has found
        marked = any(recall_terms.is_arabic(t.word) for t in terms) or not self._store.fts
        for kind in ("fact", "episode"):
            if self._store.fts:
                rows = [r for r in ranks if r["kind"] == kind]
            else:
                patterns = recall_terms.likes(terms)
                like = " OR ".join("lower(m.text) LIKE ?" for _ in patterns)
                rows = self._store.query(
                    f"SELECT m.*, m.rowid AS at, 0 AS score FROM memory m WHERE ({like}) AND {within}"
                    "ORDER BY m.rowid DESC LIMIT ?",
                    (*patterns, *bound, kind, limit),
                )
            ranked = [(float(r["score"]), -r["at"], r) for r in rows]
            if marked and len(ranked) < limit:
                have = {r["id"] for r in rows}
                ranked += self._marked(within, (*bound, kind), terms, have)[: limit - len(ranked)]
            found += ranked
        return [_row(r) for *_, r in sorted(found, key=lambda f: f[:2])]

    def _marked(
        self, within: str, bound: tuple[str, ...], terms: list[recall_terms.Term], have: set[str]
    ) -> list[tuple[float, int, sqlite3.Row]]:
        """The rows written with Arabic vowel marks that hold a word asked for: the index splits a word
        at each mark, so these are read and compared without them. Behind every match of the index."""
        rows = self._store.query(
            f"SELECT m.*, m.rowid AS at FROM memory m WHERE m.text GLOB ? AND {within}",
            (f"*[{recall_terms.MARKS}]*", *bound),
        )
        scored = [(recall_terms.score(r["text"], terms), r) for r in rows if r["id"] not in have]
        return sorted(((float(-n) / 1000, -r["at"], r) for n, r in scored if n), key=lambda f: f[:2])

    def kept(self, space_id: str, limit: int = 12, *, skip: Collection[str] = ()) -> list[MemoryRow]:
        """Exactly this space's facts (core's when ""), newest first: the frame's kept lines. A fact
        whose id is in `skip` is left out before the limit, so the next one takes its place."""
        skipped = f" AND id NOT IN ({','.join('?' * len(skip))})" if skip else ""
        rows = self._store.query(
            f"SELECT * FROM memory WHERE space_id = ? AND kind = 'fact'{skipped} ORDER BY rowid DESC LIMIT ?",
            (space_id, *skip, limit),
        )
        return [_row(r) for r in rows]

    def page(self, space_id: str, kind: MemoryKind | None, limit: int) -> MemoryPage:
        """Exactly this space's memory (core's when ""), newest first."""
        where, params = "space_id = ?", [space_id]
        if kind is not None:
            where += " AND kind = ?"
            params.append(kind)
        with self._store.tx():  # one snapshot for the rows and the total
            rows = self._store.query(
                f"SELECT * FROM memory WHERE {where} ORDER BY rowid DESC LIMIT ?", (*params, limit)
            )
            total = self._store.query(f"SELECT COUNT(*) AS n FROM memory WHERE {where}", tuple(params))[0][
                "n"
            ]
        return {"rows": [_row(r) for r in rows], "showing": len(rows), "total": total}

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

    def entries(self, rows: Sequence[MemoryRow], budget: int, mark: str) -> list[str]:
        """Each row as an entry of her instructions or of `recall`: its id, the day its words were kept
        (or changed) and the whole of them, inside `budget` characters for all the words together
        (`fit`). A line break continues indented, so a memory's words never read as a heading or
        another entry."""
        held: dict[str, str] = {}
        if rows:
            marks = ",".join("?" * len(rows))
            found = self._store.query(
                f"SELECT id, text FROM memory WHERE id IN ({marks})", tuple(r["id"] for r in rows)
            )
            held = {r["id"]: "\n".join(r["text"].strip().splitlines()) for r in found}
        words = fit([held.get(r["id"], r["line"]) for r in rows], budget, mark)
        return [
            f"- [{r['id']}] (kept {r.get('edited', r['created'])[:10]}) " + w.replace("\n", "\n  ")
            for r, w in zip(rows, words, strict=True)
        ]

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

    def _trash(self, db: sqlite3.Connection, mem_id: str, *, mark: bool = True) -> ForgottenRow:
        """Moves a row into the trash in the open transaction. The delete trigger drops it from the
        index, so recall stops finding it at once. A core row is marked deleted for paired devices
        unless `mark` is False (a paired device's marker is being applied)."""
        if mark:
            row = db.execute("SELECT * FROM memory WHERE id = ?", (mem_id,)).fetchone()
            if row is not None:
                self._mark(db, row, "deleted")
        now = self._now()
        until = now + timedelta(seconds=MEMORY_UNDO_S)
        db.execute(
            f"INSERT OR REPLACE INTO memory_trash({_COLUMNS}, at, deleted, until) "
            f"SELECT {_COLUMNS}, rowid, ?, ? FROM memory WHERE id = ?",
            (_stamp(now), _stamp(until), mem_id),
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
            db.execute("UPDATE memory SET text = ?, edited = ? WHERE id = ?", (clean, now_iso(), mem_id))
        return self.get(mem_id)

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
            free = db.execute("SELECT 1 FROM memory WHERE rowid = ?", (row["at"],)).fetchone() is None
            columns = f"rowid, {_COLUMNS}" if free else _COLUMNS
            picked = f"at, {_COLUMNS}" if free else _COLUMNS
            db.execute(
                f"INSERT INTO memory({columns}) SELECT {picked} FROM memory_trash WHERE id = ?", (mem_id,)
            )
            db.execute("DELETE FROM memory_trash WHERE id = ?", (mem_id,))
            # The person wants these words here: a marker withdrawing them, this computer's or a peer's,
            # is no longer served, and one offered again is not applied (ADR 0052). A marker for words
            # an edit replaced stands.
            db.execute(
                "UPDATE memory_marks SET restored = ? WHERE id = ? AND sha256 = ?",
                (_stamp(self._now()), mem_id, memory_sha(row["text"])),
            )
        return self.get(mem_id)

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
        return self.get(mem_id)

    def set_about(self, turn_id: str, about: str | None) -> set[str]:
        """The person said what the core exchange of `turn_id` was about (ADR 0119): a project, which
        recalls it from then on, or None, and it stays between her and the person. In the trash too, so a
        restored one comes back right. A fact kept in that turn keeps its own reach: `personal` and "for every
        project" were said of the fact, not of the talk. Answers the spaces whose memory reads another way."""
        with self._store.tx() as db:
            held = "space_id = '' AND turn_id = ? AND kind = 'episode' AND personal IS NULL"
            before = {
                r["about"]
                for r in db.execute(f"SELECT about FROM memory WHERE {held}", (turn_id,))
                if r["about"] != about
            }
            for table in ("memory", "memory_trash"):
                db.execute(f"UPDATE {table} SET about = ? WHERE {held}", (about, turn_id))
        if not before:
            return set()
        return {"", *(p for p in (*before, about) if p is not None and self.scope(p).core_facts)}

    def sweep(self) -> Swept:
        """Ends what the person's rules say has ended: deleted memories past their undo window (their
        ids are kept, no words, so a paired device cannot bring them back) and exchanges older than
        the retention setting. Never a fact. The copies of their words that cards, receipts and the
        conversation's lines hold go with them (`memory_scrub`). When it ended any, the log is checkpointed
        and emptied (ADR 0058) and the copy made before an upgrade goes: with secure delete on, the words are
        then in no byte of the database's files."""
        now = _stamp(self._now())
        days = self._settings.episode_days()
        with self._store.tx() as db:
            db.execute(
                "INSERT OR IGNORE INTO memory_gone(id, gone) SELECT id, ? FROM memory_trash WHERE until <= ?",
                (now, now),
            )
            went = db.execute(
                "SELECT id, text, card_id FROM memory_trash WHERE until <= ?", (now,)
            ).fetchall()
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
        where = f"space_id = '' AND edited IS NULL AND personal IS NULL AND kind IN ({marks})"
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
        return [{"id": r["id"], "kind": r["kind"], "text": r["text"], "created": r["created"]} for r in rows]

    def replicable(self, mem_id: str) -> dict[str, Any] | None:
        """One core episode or fact, never edited nor personal, as a replication row; None for any other."""
        rows = self._store.query(
            "SELECT id, kind, text, created FROM memory "
            "WHERE id = ? AND space_id = '' AND edited IS NULL AND personal IS NULL",
            (mem_id,),
        )
        if not rows or rows[0]["kind"] not in REPLICATED_KINDS:
            return None
        r = rows[0]
        return {"id": r["id"], "kind": r["kind"], "text": r["text"], "created": r["created"]}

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
                "UNION ALL SELECT 1 FROM memory_marks WHERE id = ?",
                (mem_id, mem_id, mem_id),
            ).fetchone()
            if deleted is not None or (cutoff is not None and created < cutoff):
                return LOCAL
            db.execute(
                "INSERT INTO memory(id, kind, text, space_id, created, by, device) VALUES (?,?,?,?,?,?,?)",
                (mem_id, kind, text, "", created, "device", peer_id),
            )
        return "added"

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
    """Of `ids`, those this computer holds nowhere, neither kept nor in the trash (ADR 0058): what a
    replication conflict kept aside for one of them is about a memory that has gone."""
    wanted = sorted(set(ids))
    held: set[str] = set()
    for at in range(0, len(wanted), _HELD_BATCH):
        part = wanted[at : at + _HELD_BATCH]
        marks = ",".join("?" * len(part))
        rows = store.query(
            f"SELECT id FROM memory WHERE id IN ({marks}) "
            f"UNION SELECT id FROM memory_trash WHERE id IN ({marks})",
            (*part, *part),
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
        "WHERE space_id = ? AND kind = 'fact'",
        (at, space_id, at, space_id),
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
    for row in (*rows, *trash):
        _withdrawn(db, row, "deleted", at)
    for table in ("memory", "memory_trash"):
        db.execute(f"DELETE FROM {table} WHERE {held}", (space_id, space_id))
    from_core = "space_id = ? AND turn_id IN (SELECT id FROM turns WHERE space_id = '')"
    there = [
        r
        for table in ("memory", "memory_trash")
        for r in db.execute(f"SELECT * FROM {table} WHERE {from_core}", (space_id,)).fetchall()
    ]
    memory_scrub.scrub(db, [*rows, *trash, *there])
    episodes = sum(r["kind"] == "episode" for r in rows)
    return {"episodes": episodes, "facts": len(rows) - episodes}
