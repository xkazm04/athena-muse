"""A conversation per space."""

from __future__ import annotations

import builtins
import json
import sqlite3
from collections.abc import Collection, Iterator, Mapping
from contextlib import contextmanager
from typing import Any, NamedTuple

from athena.clock import mint, now_iso
from athena.codes import said, sentence
from athena.contracts import Focus, Role, Turn, TurnList, TurnPart
from athena.errors import ApiError
from athena.store import Store

#: A row of `settings` per question whose reply is being made, `<prefix><question id>`: what is left of
#: them at the next start was never answered because the app closed or died (ADR NEXT-v).
_AWAITED = "awaiting_reply:"
_LAST = 2**63 - 1  # after every row


def _parts(raw: str | None) -> list[TurnPart] | None:
    """A turn's stored parts; None for a turn stored before parts were kept (or a row that does not
    read), which then shows as its text and card alone."""
    if not raw:
        return None
    try:
        parts = json.loads(raw)
    except ValueError:
        return None
    return parts if isinstance(parts, list) else None


def _focus(r: sqlite3.Row) -> Focus | None:
    """What a turn's exchange was about (ADR 0119); None when she was not sure, and inside a project."""
    if r["focus"] is None:
        return None
    out: Focus = {"kind": r["focus"]}
    if r["focus_space"] is not None:
        out["space_id"] = r["focus_space"]
    return out


class Exchange(NamedTuple):
    """A question and her reply to it; None for a question that has none (yet)."""

    asked: Turn
    reply: Turn | None


class Moment(NamedTuple):
    """One message of a talk without its words: which, when and what it was about."""

    id: str
    created: str
    focus: Focus | None


def _turn(r: sqlite3.Row) -> Turn:
    t: Turn = {
        "id": r["id"],
        "space_id": r["space_id"],
        "role": r["role"],
        "text": r["text"],
        "created": r["created"],
    }
    if r["cost_usd"] is not None:
        t["cost_usd"] = float(r["cost_usd"])
    if r["card_id"] is not None:
        t["card_id"] = r["card_id"]
    parts = _parts(r["parts"])
    if parts is not None:
        t["parts"] = parts
    if r["duration_ms"] is not None:
        t["duration_ms"] = int(r["duration_ms"])
    if r["stopped"] is not None:
        t["stopped"] = r["stopped"]
        if (code := sentence(r["stopped"])) is not None:
            t["stopped_code"] = code
    if r["app"] is not None:
        t["app"] = r["app"]
    if r["answers"] is not None:
        t["answers"] = r["answers"]
    if (focus := _focus(r)) is not None:
        t["focus"] = focus
    return t


def _paired(turns: list[Turn]) -> list[Turn]:
    """Each reply that names its question right after it: two turns may run at once, so the order they
    were stored in does not say it. A reply whose question is not among `turns` is older than all of
    them and goes first. A reply that names none keeps its place."""
    ids = {t["id"] for t in turns}
    replies: dict[str, list[Turn]] = {}
    older: list[Turn] = []
    for t in turns:
        if "answers" in t:
            if t["answers"] in ids:
                replies.setdefault(t["answers"], []).append(t)
            else:
                older.append(t)
    out = older
    for t in turns:
        if "answers" not in t:
            out += [t, *replies.get(t["id"], [])]
    return out


class Conversation:
    def __init__(self, store: Store) -> None:
        self._store = store

    def append(
        self,
        space_id: str,
        role: Role,
        text: str,
        *,
        cost_usd: float | None = None,
        card_id: str | None = None,
        parts: list[TurnPart] | None = None,
        duration_ms: int | None = None,
        stopped: str | None = None,
        picked: bool = False,
        app: str | None = None,
        turn_id: str | None = None,
        answers: str | None = None,
    ) -> Turn:
        """`parts` is an Athena turn's text runs, tool lines and cards in the order they streamed;
        `text` stays the whole reply, which the next turn's history reads. `duration_ms` is how long
        the turn took; `stopped` is why the engine ended it early (ADR 0024). `picked` marks a person's
        turn that is one of her suggested answers, picked rather than typed (ADR 0028). `app` is the
        connected app that asked, on its question (role `app`) and on her answer to it. `answers` is the
        question a reply answers, by its turn id; `turn_id` keeps a reply under the id its stream named."""
        turn_id = turn_id or mint("turn_")
        stored = json.dumps(parts, ensure_ascii=False) if parts is not None else None
        self._store.run(
            "INSERT INTO turns(id, space_id, role, text, created, cost_usd, card_id, parts, duration_ms,"
            " stopped, picked, app, answers) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                turn_id,
                space_id,
                role,
                text,
                now_iso(),
                cost_usd,
                card_id,
                stored,
                duration_ms,
                stopped,
                1 if picked else None,
                app,
                answers,
            ),
        )
        return _turn(self._store.query("SELECT * FROM turns WHERE id = ?", (turn_id,))[0])

    def take_in(self, space_id: str, turn_id: str, values: Mapping[str, Any]) -> None:
        """A turn said on another computer of the person (ADR 0206), put where it was said: before every
        turn here that is later. A conversation is read in the order of its rows, and what was said there this
        morning is not the last thing that was said. Nothing when it is here already."""
        with self._store.tx() as db:
            had = db.execute("SELECT space_id FROM turns WHERE id = ?", (turn_id,)).fetchone()
            if had is not None:
                if had["space_id"] != space_id:
                    raise ApiError("bad_request", "that turn is of another conversation here")
                return
            names = list(values)
            made = db.execute(
                f"INSERT INTO turns(id, space_id, {', '.join(names)})"
                f" VALUES ({','.join('?' * (len(names) + 2))})",
                (turn_id, space_id, *values.values()),
            ).lastrowid
            assert made is not None
            later = [
                int(r[0])
                for r in db.execute(
                    "SELECT rowid FROM turns WHERE space_id = ? AND created > ? AND id != ? ORDER BY rowid",
                    (space_id, values["created"], turn_id),
                )
            ]
            if not later:
                return
            db.execute("UPDATE turns SET rowid = -1 WHERE rowid = ?", (made,))
            to = made
            for at in reversed(later):  # each takes the place after it, the last one first
                db.execute("UPDATE turns SET rowid = ? WHERE rowid = ?", (to, at))
                to = at
            db.execute("UPDATE turns SET rowid = ? WHERE rowid = -1", (to,))

    def get(self, space_id: str, turn_id: str) -> Turn | None:
        """One turn of that space; None when it is not there (or is another space's)."""
        rows = self._store.query("SELECT * FROM turns WHERE id = ? AND space_id = ?", (turn_id, space_id))
        return _turn(rows[0]) if rows else None

    def list(self, space_id: str, limit: int = 200) -> list[Turn]:
        """Oldest first, the last `limit` turns."""
        rows = self._store.query(
            "SELECT * FROM turns WHERE space_id = ? ORDER BY rowid DESC LIMIT ?", (space_id, limit)
        )
        return [_turn(r) for r in reversed(rows)]

    def page(self, space_id: str, limit: int, before: str | None = None) -> TurnList:
        """The last `limit` turns, or the last before the turn `before`, and how many questions came
        earlier. A reply whose question is on the page before goes with it. ApiError("unknown_ref") for a
        `before` that is no turn of this conversation."""
        rows = self._store.query(
            "SELECT rowid AS n, * FROM turns WHERE space_id = ?"
            " AND rowid < COALESCE((SELECT rowid FROM turns WHERE id = ? AND space_id = ?), ?)"
            " ORDER BY rowid DESC LIMIT ?",
            (space_id, before, space_id, _LAST if before is None else 0, limit + 1),
        )
        if before is not None and not rows and self.get(space_id, before) is None:
            raise ApiError("unknown_ref", "no such turn in this conversation")
        whole = len(rows) <= limit
        rows = rows[:limit][::-1]
        if whole:
            return {"turns": [_turn(r) for r in rows]}
        first = next((i for i, r in enumerate(rows) if r["role"] != "athena"), 0)
        rows = rows[first:]
        earlier = self._store.query(
            "SELECT COUNT(*) AS n FROM turns WHERE space_id = ? AND rowid < ? AND role != 'athena'",
            (space_id, rows[0]["n"]),
        )
        return {"turns": [_turn(r) for r in rows], "earlier": int(earlier[0]["n"])}

    def between(self, since: str, until: str, limit: int, space_id: str | None = None) -> TurnList:
        """What was asked from `since` until before `until`, oldest first, in every conversation or in one: a
        reply that names its question is told with it, whenever it was given. The last `limit` turns, and
        how many questions of that time came before them."""
        inside = "" if space_id is None else " AND t.space_id = ?"
        spaces = () if space_id is None else (space_id,)
        # `+`: by the days, not by going back over every turn there ever was in the order they were written
        rows = self._store.query(
            "SELECT t.* FROM turns t LEFT JOIN turns q ON q.id = t.answers"
            f" WHERE t.created >= ? AND COALESCE(q.created, t.created) >= ?"
            f" AND COALESCE(q.created, t.created) < ?{inside} ORDER BY +t.rowid DESC LIMIT ?",
            (since, since, until, *spaces, limit + 1),
        )
        whole = len(rows) <= limit
        rows = rows[:limit][::-1]
        if whole:
            return {"turns": [_turn(r) for r in rows]}
        rows = rows[next((i for i, r in enumerate(rows) if r["role"] != "athena"), 0) :]
        asked = self._store.query(
            "SELECT COUNT(*) AS n FROM turns t"
            f" WHERE t.created >= ? AND t.created < ? AND t.role != 'athena'{inside}",
            (since, until, *spaces),
        )
        shown = sum(r["role"] != "athena" for r in rows)
        return {"turns": [_turn(r) for r in rows], "earlier": int(asked[0]["n"]) - shown}

    @contextmanager
    def awaiting(self, space_id: str, question_id: str, turn_id: str) -> Iterator[None]:
        """A question whose reply will be kept, while its turn runs. It is forgotten when the turn ends,
        however it ends; only a process that goes away leaves it (`close_unanswered`). `turn_id` is the
        id the turn's stream gave its reply, so a window waiting for it finds the closed one."""
        key = _AWAITED + question_id
        self._store.run(
            "INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)",
            (key, json.dumps({"space_id": space_id, "turn_id": turn_id})),
        )
        try:
            yield
        finally:
            self._store.run("DELETE FROM settings WHERE key = ?", (key,))

    def close_unanswered(self) -> int:
        """Puts a stopped reply under each question the app closed on; how many. Only for the daemon's
        start, when no turn runs. A question asked before these rows were kept, a design's
        and a connected app's have none, so they stay as they are."""
        closed = 0
        reason = said("engines.closed").text
        with self._store.tx():
            for row in self._store.query(
                "SELECT key, value FROM settings WHERE key LIKE ?", (_AWAITED + "%",)
            ):
                question = str(row["key"]).removeprefix(_AWAITED)
                held = json.loads(row["value"])
                asked = self.get(held["space_id"], question)  # None: its project is gone
                answered = self._store.query("SELECT 1 FROM turns WHERE answers = ?", (question,))
                if asked is not None and not answered:
                    self.append(
                        held["space_id"],
                        "athena",
                        "",
                        stopped=reason,
                        turn_id=held["turn_id"],
                        answers=question,
                    )
                    closed += 1
                self._store.run("DELETE FROM settings WHERE key = ?", (row["key"],))
        return closed

    def said(
        self, space_id: str, limit: int, *, app: str | None = None, cut: bool = False
    ) -> builtins.list[Turn]:
        """What was said, oldest first, each reply after its own question (`_paired`), for a model's
        history: the last `limit` turns without the ones
        the engine stopped (they hold no reply of hers, and an empty assistant line misleads a model),
        unless `cut` asks for those too, for a reader that words them as cut (`turn._framed`).
        What a connected app asked and her answers to it are left out, so an app's words are in no turn
        the person asks for; `app` names the one app whose own exchanges come in (its own ask)."""
        rows = self._store.query(
            "SELECT * FROM turns WHERE space_id = ? AND (app IS NULL OR app = ?) ORDER BY rowid DESC LIMIT ?",
            (space_id, app, limit),
        )
        return _paired([t for t in map(_turn, reversed(rows)) if cut or "stopped" not in t])

    def asked_by(self, space_id: str, limit: int) -> builtins.list[str]:
        """The connected apps that asked her something among the last `limit` turns, by name."""
        found = [t["app"] for t in self.list(space_id, limit) if "app" in t]
        return list(dict.fromkeys(found))

    def persons(self, space_id: str) -> tuple[builtins.list[str], builtins.list[str]]:
        """(what the person typed, the answers they picked from her suggestions), oldest first. A
        picked answer is her wording that the person agreed to, never their own words (ADR 0028). What a
        connected app asked is neither: it is stored under its own role and is never here."""
        rows = self._store.query(
            "SELECT text, picked FROM turns WHERE space_id = ? AND role = 'person' ORDER BY rowid",
            (space_id,),
        )
        typed = [r["text"] for r in rows if not r["picked"]]
        return typed, [r["text"] for r in rows if r["picked"]]

    # --- what an exchange was about (ADR 0119), outside any project only --------------------------------

    def set_focus(self, turn_ids: Collection[str], focus: Focus | None) -> None:
        """Says what these turns were about; None: she was not sure."""
        kind, about = (focus["kind"], focus.get("space_id")) if focus is not None else (None, None)
        self._store.run(
            f"UPDATE turns SET focus = ?, focus_space = ? WHERE id IN ({','.join('?' * len(turn_ids))})",
            (kind, about, *turn_ids),
        )

    def last_reply(self, space_id: str) -> Turn | None:
        """Her last reply to the person there, stopped ones included; never words she said first, nor her
        answer to a connected app."""
        rows = self._store.query(
            "SELECT * FROM turns WHERE space_id = ? AND role = 'athena' AND answers IS NOT NULL "
            "AND app IS NULL ORDER BY rowid DESC LIMIT 1",
            (space_id,),
        )
        return _turn(rows[0]) if rows else None

    def exchange(self, space_id: str, turn_id: str) -> Exchange | None:
        """The exchange of the person's that either of its two turns names; None for any other turn: one that
        is not there, an app's, words she said first."""
        rows = self._store.query(
            "SELECT * FROM turns WHERE space_id = ? AND app IS NULL AND id = COALESCE("
            "(SELECT answers FROM turns WHERE id = ? AND role = 'athena'), ?)",
            (space_id, turn_id, turn_id),
        )
        if not rows or rows[0]["role"] != "person":
            return None
        replies = self._store.query(
            "SELECT * FROM turns WHERE space_id = ? AND answers = ? ORDER BY rowid DESC LIMIT 1",
            (space_id, rows[0]["id"]),
        )
        return Exchange(_turn(rows[0]), _turn(replies[0]) if replies else None)

    def answering(self, space_id: str, turn_id: str) -> bool:
        """Whether a reply is being made now to the question `turn_id`, or under that id (`awaiting`)."""
        for row in self._store.query("SELECT key, value FROM settings WHERE key LIKE ?", (_AWAITED + "%",)):
            held = json.loads(row["value"])
            asked = str(row["key"]).removeprefix(_AWAITED)
            if held["space_id"] == space_id and turn_id in (asked, held["turn_id"]):
                return True
        return False

    def moments(self, space_id: str, since: str) -> builtins.list[Moment]:
        """The exchanges of the person's from `since` on, message by message, oldest first."""
        rows = self._store.query(
            "SELECT id, created, focus, focus_space FROM turns WHERE space_id = ? AND created >= ? "
            "AND app IS NULL AND (role = 'person' OR answers IS NOT NULL) ORDER BY rowid",
            (space_id, since),
        )
        return [Moment(r["id"], r["created"], _focus(r)) for r in rows]
