"""The rows of `agent_runs`. `body` is what a run is and came to (what an export carries), `place` the folders
and commits on this computer (what it does not)."""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Collection
from dataclasses import dataclass, field
from typing import Any, cast

from athena.contracts import AgentRun, RunStatus
from athena.store import Store, readable

#: What `body` holds that the wire's run does not.
_OURS = ("title",)
#: An agent's own failures: with nothing changed they are the agent's, not the goal's.
AGENT_BROKE = frozenset({"runs.agent_failed", "runs.no_start"})

#: The computers the project `r.space_id` is on now. A run of one that is not in it any more holds nothing:
#: how it ended is never heard here.
_THERE = (
    "EXISTS (SELECT 1 FROM both_projects p WHERE p.space_id = r.space_id) AND EXISTS (SELECT 1 FROM"
    " both_devices d WHERE d.space_id = r.space_id AND d.device = r.device"
    " AND d.state NOT IN ('offered', 'declined', 'ended'))"
)


@dataclass
class Run:
    id: str
    space_id: str
    status: RunStatus
    started: str
    night: str | None  # the night it was started by itself; None when the person asked for it
    body: dict[str, Any] = field(default_factory=dict)
    place: dict[str, str] = field(default_factory=dict)

    @property
    def blameless(self) -> bool:
        """Its agent could not start or ended with an error, and nothing was changed: it says nothing
        about its goal."""
        return bool(self.place.get("blameless"))

    @property
    def slept(self) -> bool:
        """The computer's sleep broke its agent off (ADR 0103), or Athena renewed herself (ADR 0212), so
        its goal goes on from what was done."""
        code: str = self.body.get("reason_code", {}).get("code", "")
        return code in ("runs.slept", "runs.renewed")

    def wire(self, goals: Collection[str] | None = None) -> AgentRun:
        """`goals`: the ids on the project's list. The run of one that is off it brings its title."""
        seen = {k: v for k, v in self.body.items() if k not in _OURS}
        if self.status != "review":  # why it waited says nothing of one that waits no more
            for word in ("waits", "waits_code"):
                seen.pop(word, None)
        if self.night:
            seen["night"] = self.night
        off = goals is not None and self.body["goal"] not in goals and "title" in self.body
        if off or "swarm" in self.body:  # its chapters share one goal: each is told apart by its own name
            seen["title"] = self.body["title"]
        return cast("AgentRun", {"id": self.id, "status": self.status, "started": self.started, **seen})


@dataclass
class Had:
    """What a project's runs came to so far, for the choice of the next one."""

    worked: set[str] = field(default_factory=set)  # the goals some run has worked (`Runs.worked`)
    waiting: set[str] = field(default_factory=set)  # those `RunTable.waiting` answers
    last_started: str = ""  # when its newest run began


def kept(runs: list[Run]) -> dict[str, str]:
    """For each goal, the newest run whose branch holds work a new run can go on from: the goal's id and
    the run's. `runs` newest first. Nothing older than a merge, or than a run that waits for one, counts."""
    out: dict[str, str] = {}
    settled: set[str] = set()
    for run in runs:
        goal = run.body["goal"]
        if goal in settled:
            continue
        if run.status in ("done", "review"):
            settled.add(goal)
        elif run.status in ("failed", "stopped") and run.place.get("kept"):
            out[goal] = run.id
            settled.add(goal)
    return out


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

    def refuse(self, run_ids: list[str], tip: str) -> None:
        """Notes on the runs of `run_ids` that still wait that the checks fail with their work in the branch
        as it is at `tip`. Written into the row as it is by now: a signature may be writing it too."""
        for run_id in run_ids:
            self._store.run(
                "UPDATE agent_runs SET place = json_set(place, '$.refused_on', ?) "
                "WHERE id = ? AND status = 'review'",
                (tip, run_id),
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
        """The goals of a project that have a run waiting for the signature, and those that a run on another
        computer of the person holds: nothing begins on either here."""
        own = {run.body["goal"] for run in self.of_space(space_id) if run.status == "review"}
        return own | self.held_elsewhere(space_id).keys()

    # --- made on other computers of the person (ADR 0206) ---------------------------------------------

    def elsewhere(self, space_id: str) -> list[sqlite3.Row]:
        """The runs other computers made in the project, newest first, with `there`: that computer is still in
        it."""
        return self._store.query(
            f"SELECT r.*, {_THERE} AS there FROM both_runs r WHERE r.space_id = ?"
            " AND NOT EXISTS (SELECT 1 FROM agent_runs a WHERE a.id = r.id)"
            " ORDER BY r.started DESC, r.id DESC",
            (space_id,),
        )

    def held_elsewhere(self, space_id: str) -> dict[str, str]:
        """The goals a run on another computer works, or waits for a signature on there, each with that
        computer."""
        return {
            str(json.loads(r["body"])["goal"]): str(r["device"])
            for r in self.elsewhere(space_id)
            if r["there"] and r["status"] in ("running", "review")
        }

    def left_elsewhere(self, space_id: str) -> set[str]:
        """The goals whose run is on a computer that left the project before it was heard to end."""
        return {
            str(json.loads(r["body"])["goal"])
            for r in self.elsewhere(space_id)
            if not r["there"] and r["status"] in ("running", "review")
        } - self.held_elsewhere(space_id).keys()

    def worked_elsewhere(self, space_id: str) -> set[str]:
        """The goals a run on another computer has worked. One whose agent broke and changed nothing says
        nothing of its goal, there as here."""
        out = set()
        for r in self.elsewhere(space_id):
            body = json.loads(r["body"])
            if body.get("reason_code", {}).get("code") not in AGENT_BROKE or "changed" in body:
                out.add(str(body["goal"]))
        return out

    def shared(self, space_id: str) -> bool:
        """Whether another computer of the person works in the project too."""
        return bool(
            self._store.query(
                "SELECT 1 FROM both_devices d JOIN both_projects p ON p.space_id = d.space_id"
                " WHERE d.space_id = ? AND d.state NOT IN ('offered', 'declined', 'ended')",
                (space_id,),
            )
        )

    def had(self, space_ids: list[str]) -> dict[str, Had]:
        """What the runs of each of these projects came to so far, in one read. A run whose row cannot be
        read says nothing of its goal."""
        out = {space_id: Had() for space_id in space_ids}
        rows = self._store.query(
            "SELECT space_id, status, started,"
            " CASE WHEN json_valid(body) THEN json_extract(body, '$.goal') END AS goal,"
            " CASE WHEN json_valid(place) THEN json_extract(place, '$.blameless') END AS blameless"
            " FROM agent_runs WHERE space_id IN (SELECT value FROM json_each(?))",
            (json.dumps(space_ids),),
        )
        for r in rows:
            had = out[r["space_id"]]
            had.last_started = max(had.last_started, r["started"])
            if r["goal"] and not r["blameless"]:
                had.worked.add(r["goal"])
            if r["goal"] and r["status"] == "review":
                had.waiting.add(r["goal"])
        for r in self._store.query("SELECT DISTINCT space_id FROM both_runs"):
            if (one := out.get(r["space_id"])) is not None:
                one.worked |= self.worked_elsewhere(r["space_id"])
                one.waiting |= self.held_elsewhere(r["space_id"]).keys()
        return out

    def with_status(self, status: RunStatus) -> list[Run]:
        rows = self._store.query("SELECT * FROM agent_runs WHERE status = ? ORDER BY started", (status,))
        return [self._run(r) for r in rows]

    def put_in(self, space_id: str, since: str) -> int:
        """How often something of a project went in by the person's standing word since then. Pieces that
        went in as one count once."""
        rows = self._store.query(
            "SELECT COUNT(*) AS n FROM agent_runs WHERE space_id = ? AND status = 'done'"
            " AND json_valid(place) AND json_extract(place, '$.put_in') >= ?"
            " AND json_extract(place, '$.went_with') IS NULL",
            (space_id, since),
        )
        return int(rows[0]["n"])

    def sent(self) -> list[Run]:
        """The runs whose work was sent to where the branch is sent, and of which it is not written yet that
        it came to stand here, the first first."""
        rows = self._store.query(
            "SELECT * FROM agent_runs WHERE json_valid(place) AND json_extract(place, '$.sent') IS NOT NULL"
            " ORDER BY started, rowid"
        )
        return [self._run(r) for r in rows]

    def _of_night(self, night: str) -> list[Run]:
        rows = self._store.query("SELECT * FROM agent_runs WHERE night = ? ORDER BY started", (night,))
        return [self._run(r) for r in rows]

    def on_night(self, night: str, spared: int = 0) -> int:
        """The runs a night has used: one whose agent broke and changed nothing is not one, nor are the
        first `spared` that the computer's sleep broke off."""
        runs = self._of_night(night)
        slept = sum(run.slept for run in runs)
        return sum(not (run.blameless or run.slept) for run in runs) + max(0, slept - spared)

    def broken(self, night: str, since: str = "") -> dict[str, Run]:
        """The agents that broke on a night (`since`: a time in it), each with the run that says how. One
        whose work came to something after that works again: a run beside the broken one shows it."""
        ended = [run for run in self._of_night(night) if run.status in ("review", "done", "failed")]
        last: dict[str, Run] = {}
        for run in sorted(ended, key=lambda run: str(run.body.get("ended", ""))):
            last[run.body["agent"]] = run
        return {
            agent: run
            for agent, run in last.items()
            if run.blameless and str(run.body.get("ended", "")) >= since
        }

    def lately(self, since: str) -> list[Run]:
        """The runs of every project that began at `since` or after it, and the one before them in each, in
        one read: a project's runs do not overlap, so every run that ended since, or still goes, is among
        them. The first to begin first; one whose row cannot be read is left out and logged."""
        rows = self._store.query(
            "SELECT r.* FROM spaces s JOIN agent_runs r ON r.space_id = s.id AND r.started >= COALESCE("
            "(SELECT MAX(x.started) FROM agent_runs x WHERE x.space_id = s.id AND x.started < ?), ?)"
            " ORDER BY r.started, r.rowid",
            (since, since),
        )
        return readable("an agent run", rows, self._run)

    def last_started(self, space_id: str) -> str:
        rows = self._store.query("SELECT MAX(started) AS at FROM agent_runs WHERE space_id = ?", (space_id,))
        return str(rows[0]["at"] or "")
