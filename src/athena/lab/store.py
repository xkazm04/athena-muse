"""The labs and their rounds (ADR 0101). A lab is one row, everything in it as JSON in `body`: the
person's sentence, the design (`lab/changes.py`), the questions ready, those put away, and how many ideas
there ever were. A round is a row of its own, appended; the one later write to it marks it taken back. Both
are erased with the project (spaces.erase) and carried by an export."""

from __future__ import annotations

import json
from typing import Any, NamedTuple

from athena.clock import now_iso
from athena.codes import said
from athena.contracts import LabChanged, LabRound
from athena.errors import ApiError
from athena.store import Store

#: What a lab's body keeps. `rev` stands in its own column and is here while the lab is being changed.
#: Beside the design: `asks`, `skipped`, `ideas_made`, `trouble`, `first_name` (the name made by rule, while
#: Athena may still give a better one), `owed` (the areas the person touched that she has not drafted for
#: since, each with the revision), `moved` (the points their steps reworded, moved or took out since she last
#: went over the design, each with the revision and what it said before), `drafted` (those she has),
#: `put_off` (the round "Not yet" was said in),
#: `held` (why she prepares nothing for now), `lookups` (what is still to be looked up: `id`, `query`,
#: `area`, empty when the person asked for it, `rev`, `failed`), `looked` (the queries that were), `wishes`
#: (what the person asked to decide and has no question yet: `id`, `what`, `rev`, `failed`), `no_idea` (the
#: person's step after which an idea was due and she had none), `draws` (scenes said for areas opened without
#: one), `pictures` (every picture drawn: `draw`, `look`, `area`, `picture`), `drawn` (how many), `offered`
#: (the tools she asked about), `places` (how the map was left, as `lab/places.py` keeps it),
#: `way` (`ask`: she shows what she would change before it is changed), `offer` (that, as `lab/offers.py`
#: keeps it), `left` (what they did not want of it: `id`, `would`, `rev`), `spoken` (the person's step after
#: which she last took a turn by herself), `unput` (what they said and is not on the map yet: `round`, `rev`,
#: `said`, `reply`, `about`, `way`, `ideas`, `ask`, the question it answered, `there`, what the
#: tool beside it says, and `failed`), `sheet` (the
#: design on one page, with `of`, the mark of the design it was written from) and `sheet_due` (they asked for
#: it),
#: `counts_on` (what she named as counted on and looked at by nobody: `what`, `round`).
#: A wish with `hers` is a fork she named, not one they asked for.
Kept = dict[str, Any]
#: What a round keeps: `round` as the wire carries it, `changes` as they were asked for, `before` (what each
#: row they touched held), `dropped` with the reasons, `asked` (the whole question it answered) and `left`
#: (the questions that left the queue, or lost an option, because of it, as they were), `settled`, the wishes
#: the person's words settled before their question was there, and `offer`, the one that waited before it.
Body = dict[str, Any]

#: The rounds that are the person's, the ones "Take it back" goes to.
PERSONS = ("answer", "words", "hand", "idea", "keep", "offer")
#: Those, and what they said as it was put on the map after it was answered.
THEIRS = (*PERSONS, "put")
_STANDS = "json_extract(r.body, '$.round.taken_back') IS NULL"
_LAST = (
    f"SELECT r.body FROM lab_rounds r WHERE r.space_id = l.space_id AND {_STANDS} "
    f"AND r.source IN ({', '.join(f"'{s}'" for s in PERSONS)}) ORDER BY r.n DESC LIMIT 1"
)
#: The round with her last words to the person.
_TURN = (
    f"SELECT r.body FROM lab_rounds r WHERE r.space_id = l.space_id AND {_STANDS} "
    "AND json_extract(r.body, '$.round.reply') IS NOT NULL ORDER BY r.n DESC LIMIT 1"
)


class Read(NamedTuple):
    """One lab as one statement read it, so its parts are of one moment."""

    name: str
    kept: Kept
    rounds: int
    last: LabRound | None
    turn: LabRound | None


class Row(NamedTuple):
    space_id: str
    name: str
    kept: Kept
    updated: str


def none() -> ApiError:
    return ApiError("unknown_ref", said("lab.none"))


def _worded(told: LabRound, before: dict[str, Any]) -> LabRound:
    """The round with what each point it changed or took out said until then."""
    changed: list[LabChanged] = []
    for c in told["changed"]:
        row = before.get(c["id"]) if c["what"] in ("changed", "out") and "was" not in c else None
        changed.append({**c, "was": {"name": row["name"], "text": row["text"]}} if row else c)
    return {**told, "changed": changed}


class Labs:
    def __init__(self, store: Store) -> None:
        self._store = store

    def create(self, space_id: str, kept: Kept) -> None:
        now = now_iso()
        self._store.run(
            "INSERT INTO labs(space_id, rev, body, created, updated) VALUES (?,?,?,?,?)",
            (space_id, kept["rev"], _text(kept), now, now),
        )

    def get(self, space_id: str) -> Kept:
        rows = self._store.query("SELECT rev, body FROM labs WHERE space_id = ?", (space_id,))
        if not rows:
            raise none()
        return {**json.loads(rows[0]["body"]), "rev": rows[0]["rev"]}

    def read(self, space_id: str) -> Read:
        rows = self._store.query(
            "SELECT l.rev, l.body, s.name, "
            "(SELECT COUNT(*) FROM lab_rounds r WHERE r.space_id = l.space_id) AS rounds, "
            f"({_LAST}) AS last, ({_TURN}) AS turn "
            "FROM labs l JOIN spaces s ON s.id = l.space_id WHERE l.space_id = ?",
            (space_id,),
        )
        if not rows:
            raise none()
        r = rows[0]
        last, turn = (json.loads(r[k])["round"] if r[k] else None for k in ("last", "turn"))
        return Read(r["name"], {**json.loads(r["body"]), "rev": r["rev"]}, r["rounds"], last, turn)

    def note(self, space_id: str, kept: Kept) -> None:
        """What the daemon keeps for itself beside the design: the lab has not moved."""
        self._store.run("UPDATE labs SET body = ? WHERE space_id = ?", (_text(kept), space_id))

    def put(self, space_id: str, kept: Kept) -> None:
        done = self._store.run(
            "UPDATE labs SET rev = ?, body = ?, updated = ? WHERE space_id = ?",
            (kept["rev"], _text(kept), now_iso(), space_id),
        )
        if not done:
            raise none()

    def all(self) -> list[Row]:
        """Every lab, the one that moved last first."""
        rows = self._store.query(
            "SELECT l.space_id, l.rev, l.body, l.updated, s.name FROM labs l "
            "JOIN spaces s ON s.id = l.space_id ORDER BY l.updated DESC, l.rowid DESC"
        )
        return [
            Row(r["space_id"], r["name"], {**json.loads(r["body"]), "rev": r["rev"]}, r["updated"])
            for r in rows
        ]

    # rounds

    def next_n(self, space_id: str) -> int:
        rows = self._store.query("SELECT MAX(n) AS n FROM lab_rounds WHERE space_id = ?", (space_id,))
        return int(rows[0]["n"] or 0) + 1

    def newest(self, space_id: str, *sources: str) -> int:
        """The number of the newest round from one of `sources`, taken back or not; 0 for none."""
        marks = ", ".join("?" * len(sources))
        rows = self._store.query(
            f"SELECT MAX(n) AS n FROM lab_rounds WHERE space_id = ? AND source IN ({marks})",
            (space_id, *sources),
        )
        return int(rows[0]["n"] or 0)

    def stepped(self, space_id: str) -> int:
        """The revision of the person's newest step, taken back or not, or of an undo; 0 for none."""
        marks = ", ".join("?" * (len(THEIRS) + 2))
        rows = self._store.query(
            f"SELECT MAX(rev) AS rev FROM lab_rounds WHERE space_id = ? AND source IN ({marks})",
            (space_id, *THEIRS, "undo", "again"),
        )
        return int(rows[0]["rev"] or 0)

    def add_round(self, space_id: str, rev: int, body: Body) -> None:
        r = body["round"]
        self._store.run(
            "INSERT INTO lab_rounds(id, space_id, n, rev, source, body, created) VALUES (?,?,?,?,?,?,?)",
            (r["id"], space_id, r["n"], rev, r["source"], json.dumps(body, ensure_ascii=False), r["at"]),
        )

    def rounds(self, space_id: str) -> list[LabRound]:
        """Every round as the wire carries it, newest first, with the words its points had before."""
        rows = self._store.query(
            "SELECT json_extract(body, '$.round') AS round, json_extract(body, '$.before.points') AS points "
            "FROM lab_rounds WHERE space_id = ? ORDER BY n DESC",
            (space_id,),
        )
        return [_worded(json.loads(r["round"]), json.loads(r["points"] or "{}")) for r in rows]

    def last(self, space_id: str) -> LabRound | None:
        """The person's newest round that stands."""
        rows = self._store.query(
            f"SELECT ({_LAST}) AS last FROM labs l WHERE l.space_id = ?",
            (space_id,),
        )
        return json.loads(rows[0]["last"])["round"] if rows and rows[0]["last"] else None

    def standing_since(self, space_id: str, n: int) -> list[tuple[int, Body]]:
        """The rounds from `n` on that changed the design as it stands, each with its revision, newest
        first: not those already taken back, nor the undos that took them."""
        rows = self._store.query(
            f"SELECT r.rev, r.body FROM lab_rounds r WHERE r.space_id = ? AND r.n >= ? AND {_STANDS} "
            "AND r.source NOT IN ('undo', 'again') ORDER BY r.n DESC",
            (space_id, n),
        )
        return [(r["rev"], json.loads(r["body"])) for r in rows]

    def newest_body(self, space_id: str) -> Body | None:
        """The newest round of any source, with all that was kept of it."""
        rows = self._store.query(
            "SELECT body FROM lab_rounds WHERE space_id = ? ORDER BY n DESC LIMIT 1", (space_id,)
        )
        return json.loads(rows[0]["body"]) if rows else None

    def body_of(self, space_id: str, round_id: str) -> Body | None:
        rows = self._store.query(
            "SELECT body FROM lab_rounds WHERE id = ? AND space_id = ?", (round_id, space_id)
        )
        return json.loads(rows[0]["body"]) if rows else None

    def mark_back(self, space_id: str, body: Body, *, back: bool = True) -> None:
        """The one write a round gets after it was appended: it was taken back, or stands again."""
        told = {k: v for k, v in body["round"].items() if k != "taken_back"}
        marked = {**body, "round": {**told, "taken_back": True} if back else told}
        self._store.run(
            "UPDATE lab_rounds SET body = ? WHERE id = ? AND space_id = ?",
            (json.dumps(marked, ensure_ascii=False), body["round"]["id"], space_id),
        )


def _text(kept: Kept) -> str:
    return json.dumps({k: v for k, v in kept.items() if k != "rev"}, ensure_ascii=False)
