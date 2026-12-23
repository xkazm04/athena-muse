"""The rows of `agent_runs`. `body` is what a run is and came to (what an export carries), `place` the folders
and commits on this computer (what it does not)."""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass, field
from typing import Any, cast

from athena.contracts import AgentRun, RunStatus
from athena.store import Store

#: What `body` holds that the wire's run does not.
_OURS = ("title",)


@dataclass
class Run:
    id: str
    space_id: str
    status: RunStatus
    started: str
    night: str | None  # the night it was started by itself; None when the person asked for it
    body: dict[str, Any] = field(default_factory=dict)
    place: dict[str, str] = field(default_factory=dict)

    def wire(self) -> AgentRun:
        seen = {k: v for k, v in self.body.items() if k not in _OURS}
        if self.night:
            seen["night"] = self.night
        return cast("AgentRun", {"id": self.id, "status": self.status, "started": self.started, **seen})


class RunTable:
    def __init__(self, store: Store) -> None:
        self._store = store

    @staticmethod
    def _run(row: sqlite3.Row) -> Run:
        return Run(
            row["id"],
            row["space_id"],
            row["status"],
            row["started"],
            row["night"],
            json.loads(row["body"]),
            json.loads(row["place"]),
        )

    def insert(self, run: Run) -> None:
        self._store.run(
            "INSERT INTO agent_runs(id, space_id, status, started, night, body, place) "
            "VALUES (?,?,?,?,?,?,?)",
            (
                run.id,
                run.space_id,
                run.status,
                run.started,
                run.night,
                json.dumps(run.body, ensure_ascii=False),
                json.dumps(run.place, ensure_ascii=False),
            ),
        )

    def save(self, run: Run) -> None:
        """Writes a run back; nothing when its project was erased meanwhile."""
        self._store.run(
            "UPDATE agent_runs SET status = ?, body = ?, place = ? WHERE id = ?",
            (
                run.status,
                json.dumps(run.body, ensure_ascii=False),
                json.dumps(run.place, ensure_ascii=False),
                run.id,
            ),
        )

    def get(self, run_id: str) -> Run | None:
        rows = self._store.query("SELECT * FROM agent_runs WHERE id = ?", (run_id,))
        return self._run(rows[0]) if rows else None

    def of_space(self, space_id: str, limit: int = -1) -> list[Run]:
        """Newest first."""
        rows = self._store.query(
            "SELECT * FROM agent_runs WHERE space_id = ? ORDER BY started DESC, rowid DESC LIMIT ?",
            (space_id, limit),
        )
        return [self._run(r) for r in rows]

    def waiting(self, space_id: str) -> set[str]:
        """The goals of a project that have a run waiting for the signature."""
        return {run.body["goal"] for run in self.of_space(space_id) if run.status == "review"}

    def with_status(self, status: RunStatus) -> list[Run]:
        rows = self._store.query("SELECT * FROM agent_runs WHERE status = ? ORDER BY started", (status,))
        return [self._run(r) for r in rows]

    def on_night(self, night: str) -> int:
        return int(
            self._store.query("SELECT COUNT(*) AS n FROM agent_runs WHERE night = ?", (night,))[0]["n"]
        )

    def last_started(self, space_id: str) -> str:
        rows = self._store.query("SELECT MAX(started) AS at FROM agent_runs WHERE space_id = ?", (space_id,))
        return str(rows[0]["at"] or "")
