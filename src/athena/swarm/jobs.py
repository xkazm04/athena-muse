"""The rows of `swarm_jobs`: work this computer does for a paired one, and work it gave to one. `body` is what
was asked and what came of it, `place` the files and commits on this computer.

A job is named by who asks and by its id, since two computers may choose the same id. One this computer gave
away stands under `to:` and the other's id."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any

from athena.store import Store

GIVEN = "to:"


@dataclass
class JobRow:
    job: str
    peer_id: str
    space_id: str
    status: str
    created: str
    body: dict[str, Any] = field(default_factory=dict)
    place: dict[str, Any] = field(default_factory=dict)


class Jobs:
    def __init__(self, store: Store) -> None:
        self._store = store

    def _rows(self, where: str, *values: str) -> list[JobRow]:
        rows = self._store.query(f"SELECT * FROM swarm_jobs WHERE {where} ORDER BY created, rowid", values)
        return [
            JobRow(
                r["job"],
                r["peer_id"],
                r["space_id"],
                r["status"],
                r["created"],
                json.loads(r["body"]),
                json.loads(r["place"]),
            )
            for r in rows
        ]

    def get(self, peer_id: str, job: str) -> JobRow | None:
        return next(iter(self._rows("peer_id = ? AND job = ?", peer_id, job)), None)

    def of_peer(self, peer_id: str, space_id: str) -> list[JobRow]:
        return self._rows("peer_id = ? AND space_id = ?", peer_id, space_id)

    def taken(self) -> list[JobRow]:
        """What this computer took on for others."""
        return self._rows("peer_id NOT LIKE ?", f"{GIVEN}%")

    def insert(self, row: JobRow) -> None:
        self._store.run(
            "INSERT INTO swarm_jobs(job, peer_id, space_id, status, created, body, place)"
            " VALUES (?,?,?,?,?,?,?)",
            (row.job, row.peer_id, row.space_id, row.status, row.created, _text(row.body), _text(row.place)),
        )

    def save(self, row: JobRow) -> None:
        """Writes a row back; nothing when its project was erased meanwhile."""
        self._store.run(
            "UPDATE swarm_jobs SET status = ?, body = ?, place = ? WHERE peer_id = ? AND job = ?",
            (row.status, _text(row.body), _text(row.place), row.peer_id, row.job),
        )

    def drop(self, row: JobRow) -> None:
        self._store.run("DELETE FROM swarm_jobs WHERE peer_id = ? AND job = ?", (row.peer_id, row.job))


def _text(value: dict[str, Any]) -> str:
    return json.dumps(value, ensure_ascii=False)
