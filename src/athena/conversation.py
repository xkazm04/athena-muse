"""A conversation per space."""

from __future__ import annotations

import builtins
import json
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager

from athena.clock import mint, now_iso
from athena.codes import said, sentence
from athena.contracts import Role, Turn, TurnList, TurnPart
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
        start, when no turn runs. A question asked before these rows were kept, a design's, a chore's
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

    def erase_space(self, space_id: str) -> int:
        return self._store.run("DELETE FROM turns WHERE space_id = ?", (space_id,))
