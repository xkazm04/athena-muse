"""The rows of `swarms`. `body` is what the window reads, `place` what is this computer's: the folder, the
commits, what each try was given and holds. A row is the one truth about its swarm; every step reads it again,
changes it and writes it in one transaction."""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass, field
from typing import Any, cast

from athena.contracts import Swarm, SwarmPiece, SwarmStatus, SwarmTry, SwarmUsed
from athena.store import Store

#: Signed and not over: at most one swarm of this computer is in one of these.
LIVE: tuple[SwarmStatus, ...] = ("working", "asking", "paused", "finishing")
#: And something may still start in it.
GOES: tuple[SwarmStatus, ...] = LIVE[:3]
#: Nothing of it is settled yet.
OPEN: tuple[SwarmStatus, ...] = ("drafting", "to_sign", *LIVE)
#: An agent may be at it.
ACTIVE = ("starting", "working", "checking")


@dataclass
class Kept:
    id: str
    space_id: str
    status: SwarmStatus
    created: str
    body: dict[str, Any] = field(default_factory=dict)
    place: dict[str, Any] = field(default_factory=dict)

    @property
    def pieces(self) -> list[SwarmPiece]:
        return cast("list[SwarmPiece]", self.body["pieces"])

    @property
    def held(self) -> dict[str, dict[str, Any]]:
        """What stands behind each try, by its id: its order, its share of the tokens, how it ended."""
        return cast("dict[str, dict[str, Any]]", self.place.setdefault("tries", {}))

    def piece(self, piece_id: str) -> SwarmPiece | None:
        return next((p for p in self.pieces if p["id"] == piece_id), None)

    def about(self, piece_id: str) -> dict[str, Any]:
        """What is kept of a piece beside what the window reads: its rounds, its tests, its last remarks."""
        kept = cast("dict[str, dict[str, Any]]", self.place.setdefault("pieces", {}))
        return kept.setdefault(piece_id, {})

    def found(self, try_id: str) -> tuple[SwarmPiece, SwarmTry] | None:
        return next(((p, t) for p in self.pieces for t in p["tries"] if t["id"] == try_id), None)

    def running(self, piece: SwarmPiece | None = None) -> list[SwarmTry]:
        """The tries whose end was not heard yet."""
        among = self.pieces if piece is None else [piece]
        return [
            t
            for p in among
            for t in p["tries"]
            if t["status"] in ACTIVE and "outcome" not in self.held.get(t["id"], {})
        ]

    def goal_words(self) -> str:
        """The person's goal, or their question, as they wrote it, for those who work at a part of it."""
        asked = self.place.get("asked")
        if isinstance(asked, str):  # a question
            return asked
        return f"{asked['title']}\nDone when: {asked['done_when']}" if asked else str(self.body["title"])

    def used(self) -> SwarmUsed:
        """Reckoned from the tries each time, so that a share set aside cannot outlive its try."""
        running = {t["id"] for t in self.running()}
        spent = sum(int(one.get("spent", 0)) for one in self.held.values())
        assumed = sum(int(one.get("spent", 0)) for one in self.held.values() if not one.get("counted"))
        used: SwarmUsed = {
            "tokens": spent + int(self.place.get("own_tokens", 0)),
            "held": sum(int(one["share"]) for tid, one in self.held.items() if tid in running),
            "minutes": int(self.place.get("awake_s", 0.0) // 60),
            "tries": sum(len(p["tries"]) for p in self.pieces),
        }
        if assumed:
            used["assumed"] = assumed
        return used

    def wire(self) -> Swarm:
        return cast(
            "Swarm",
            {
                "id": self.id,
                "space_id": self.space_id,
                "status": self.status,
                "created": self.created,
                "used": self.used(),
                **self.body,
            },
        )


class SwarmTable:
    def __init__(self, store: Store) -> None:
        self._store = store

    @staticmethod
    def _kept(row: sqlite3.Row) -> Kept:
        return Kept(
            row["id"],
            row["space_id"],
            row["status"],
            row["created"],
            json.loads(row["body"]),
            json.loads(row["place"]),
        )

    def insert(self, kept: Kept) -> None:
        self._store.run(
            "INSERT INTO swarms(id, space_id, status, created, body, place) VALUES (?,?,?,?,?,?)",
            (kept.id, kept.space_id, kept.status, kept.created, _json(kept.body), _json(kept.place)),
        )

    def save(self, kept: Kept) -> None:
        self._store.run(
            "UPDATE swarms SET status = ?, body = ?, place = ? WHERE id = ?",
            (kept.status, _json(kept.body), _json(kept.place), kept.id),
        )

    def get(self, swarm_id: str) -> Kept | None:
        rows = self._store.query("SELECT * FROM swarms WHERE id = ?", (swarm_id,))
        return self._kept(rows[0]) if rows else None

    def of_space(self, space_id: str) -> list[Kept]:
        """Newest first."""
        rows = self._store.query(
            "SELECT * FROM swarms WHERE space_id = ? ORDER BY created DESC, rowid DESC", (space_id,)
        )
        return [self._kept(r) for r in rows]

    def standing(self, among: tuple[SwarmStatus, ...] = LIVE) -> list[Kept]:
        """Those in one of these states, the oldest first."""
        rows = self._store.query(
            "SELECT * FROM swarms WHERE status IN (SELECT value FROM json_each(?)) ORDER BY created, rowid",
            (json.dumps(among),),
        )
        return [self._kept(r) for r in rows]

    def goals(self) -> set[tuple[str, str]]:
        """The projects and goals a signed swarm holds now."""
        return {(kept.space_id, str(kept.body["goal"])) for kept in self.standing()}


def _json(value: dict[str, Any]) -> str:
    return json.dumps(value, ensure_ascii=False)
