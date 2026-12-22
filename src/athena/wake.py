"""Checks that admit they were asleep (ADR 0051).

The daemon's checks (its routines, the twins' missions) run only while it runs and the computer is
awake. A span it could not run in is found two ways:

- **The computer slept.** The routine host measures each wait it asks for (`Wake.mark`, then
  `Wake.after`). The span counts as sleep when the wall clock moved on more than `ASLEEP_MIN_S` past
  the steady clock (where the steady clock stops while the computer sleeps), or when the wait took
  more than `ASLEEP_MIN_S` longer than asked on the wall clock (where both clocks run through sleep).
  A wall clock set forward by hand reads as sleep too; one set back is never sleep. The span runs from
  the last moment the daemon was known awake (the wait's start) to its waking.
- **The daemon was stopped.** The host writes a heartbeat (`meta.alive`) after every wait and when it
  stops. On starting, a heartbeat older than `ASLEEP_MIN_S` is a span from it to now.

`record` keeps the span (`asleep`, the newest `ASLEEP_KEPT`) with, per routine that was on in an open
project, the runs its cadence would have started in it (`missed`, pure): no run is back-filled, and
the host's catch-up rule still runs an overdue routine once. A routine says what it missed for
`ASLEEP_SHOWN_S` after waking (`routine_asleep`); `GET /status` lists the newest spans (`status`).
What the host does on waking (the twins' checks first, unconfirmed sends looked for in Sent mail) is
in `routines/host.py`.
"""

from __future__ import annotations

import json
import math
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from athena import clock
from athena.clock import iso, mint, parse_iso
from athena.contracts import (
    ASLEEP_KEPT,
    ASLEEP_LISTED,
    ASLEEP_MIN_S,
    ASLEEP_SHOWN_S,
    AsleepSpan,
    AsleepWhy,
    DaemonStatus,
    RoutineAsleep,
)
from athena.store import Store

if TYPE_CHECKING:
    from athena.app import Daemon

ALIVE_KEY = "alive"  # meta: the host's last heartbeat
STARTED_KEY = "started"  # meta: when the host last started
SPAN_PREFIX = "slp_"
WHY_WORDS: dict[AsleepWhy, str] = {"slept": "the computer slept", "stopped": "Athena was not running"}


@dataclass(frozen=True)
class Mark:
    """One reading of both clocks: the wall clock (UTC) and the steady clock, in seconds."""

    wall: datetime
    steady_s: float


def slept(before: Mark, after: Mark, expected_s: float, threshold_s: float = ASLEEP_MIN_S) -> bool:
    """Whether the span between two readings was sleep: the wall clock ran on past the steady clock,
    or past what was waited for, by more than `threshold_s`. A wall clock that went back never is."""
    wall = (after.wall - before.wall).total_seconds()
    if wall <= 0:
        return False
    steady = after.steady_s - before.steady_s
    return wall - steady > threshold_s or wall - expected_s > threshold_s


def missed(cadence_s: int, due: datetime, since: datetime, until: datetime) -> int:
    """The runs a routine due at `due`, every `cadence_s`, would have started in [since, until]."""
    if cadence_s <= 0 or until <= since:
        return 0
    first = max(due, since)
    if first > until:
        return 0
    return math.floor((until - first).total_seconds() / cadence_s) + 1


class Wake:
    """The host's two clocks and its heartbeat. The clocks are passed in so a test can pin them."""

    def __init__(
        self,
        store: Store,
        *,
        wall: Callable[[], datetime] = clock.now,
        steady_s: Callable[[], float] = lambda: clock.monotonic_ms() / 1000,
        threshold_s: float = ASLEEP_MIN_S,
    ) -> None:
        self._store = store
        self._wall = wall
        self._steady = steady_s
        self.threshold_s = threshold_s

    def now(self) -> datetime:
        return self._wall()

    def mark(self) -> Mark:
        return Mark(self._wall(), self._steady())

    def beat(self) -> None:
        """The heartbeat: the daemon was awake now."""
        _put(self._store, ALIVE_KEY, iso(self._wall()))

    def started(self) -> tuple[datetime, datetime] | None:
        """On starting: the span since the last heartbeat, when it is longer than the threshold. Notes
        the start and beats."""
        now = self._wall()
        alive = parse_iso(_get(self._store, ALIVE_KEY) or "")
        _put(self._store, STARTED_KEY, iso(now))
        self.beat()
        if alive is None or (now - alive).total_seconds() <= self.threshold_s:
            return None
        return alive, now

    def after(self, before: Mark, expected_s: float) -> tuple[datetime, datetime] | None:
        """After a wait of `expected_s` that began at `before`: the span slept through, if any. Beats."""
        now = self.mark()
        self.beat()
        if not slept(before, now, expected_s, self.threshold_s):
            return None
        return before.wall, now.wall


def _get(store: Store, key: str) -> str | None:
    rows = store.query("SELECT value FROM meta WHERE key = ?", (key,))
    return str(rows[0]["value"]) if rows else None


def _put(store: Store, key: str, value: str) -> None:
    store.run(
        "INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, value),
    )


def _when(at: datetime) -> str:
    return at.strftime("%Y-%m-%d %H:%M")


def line(since: datetime, until: datetime, why: AsleepWhy, runs: int, routines: int) -> str:
    """The span in plain words."""
    said = f"Asleep from {_when(since)} to {_when(until)} UTC ({WHY_WORDS[why]})."
    if runs == 0:
        return f"{said} No routine missed a run."
    plural = "s" if runs != 1 else ""
    each = "it caught up once" if routines == 1 else "each caught up once"
    return f"{said} {runs} routine run{plural} missed; {each}, nothing was back-filled."


def _span(r: Any) -> AsleepSpan:
    counts = {k: int(v) for k, v in json.loads(r["missed"] or "{}").items()}
    since, until = parse_iso(r["since"]), parse_iso(r["until"])
    runs, routines = sum(counts.values()), sum(1 for v in counts.values() if v > 0)
    assert since is not None and until is not None
    return {
        "id": r["id"],
        "since": r["since"],
        "until": r["until"],
        "why": r["why"],
        "missed": runs,
        "routines": routines,
        "line": line(since, until, r["why"], runs, routines),
    }


def record(daemon: Daemon, since: datetime, until: datetime, why: AsleepWhy) -> AsleepSpan:
    """Keeps the span, with the runs each routine that was on in an open project missed in it (counted
    from when it was due before it), and lets the oldest past ASLEEP_KEPT go."""
    counts: dict[str, int] = {}
    for routine_id in daemon.routines.ids():
        try:
            routine = daemon.routines.get(routine_id)
        except Exception:  # gone between the list and the read
            continue
        if (
            routine["state"] != "on"
            or "trust" in routine
            or daemon.spaces.phase(routine["space_id"]) == "closed"
        ):
            continue
        rows = daemon.store.query("SELECT created FROM routines WHERE id = ?", (routine_id,))
        if not rows:
            continue
        due = daemon.routines.due_at(routine_id, routine["cadence_s"], rows[0]["created"])
        n = missed(routine["cadence_s"], due, since, until)
        if n > 0:
            counts[routine_id] = n
    span_id = mint(SPAN_PREFIX)
    with daemon.store.tx() as db:
        db.execute(
            "INSERT INTO asleep(id, since, until, why, missed, created) VALUES (?,?,?,?,?,?)",
            (span_id, iso(since), iso(until), why, json.dumps(counts), iso(until)),
        )
        db.execute(
            "DELETE FROM asleep WHERE id NOT IN "
            "(SELECT id FROM asleep ORDER BY until DESC, rowid DESC LIMIT ?)",
            (ASLEEP_KEPT,),
        )
    found = daemon.store.query("SELECT * FROM asleep WHERE id = ?", (span_id,))
    return _span(found[0])


def missed_by(store: Store, span_id: str) -> dict[str, int]:
    """The routines that missed runs in one span, and how many each."""
    rows = store.query("SELECT missed FROM asleep WHERE id = ?", (span_id,))
    return {k: int(v) for k, v in json.loads(rows[0]["missed"] or "{}").items()} if rows else {}


def spans(store: Store, limit: int = ASLEEP_LISTED) -> list[AsleepSpan]:
    rows = store.query("SELECT * FROM asleep ORDER BY until DESC, rowid DESC LIMIT ?", (limit,))
    return [_span(r) for r in rows]


def routine_asleep(store: Store, routine_id: str, now: datetime | None = None) -> RoutineAsleep | None:
    """The newest span, ended within ASLEEP_SHOWN_S of `now`, in which the routine missed runs."""
    at = now or clock.now()
    since = iso(at - timedelta(seconds=ASLEEP_SHOWN_S))
    for r in store.query("SELECT * FROM asleep WHERE until >= ? ORDER BY until DESC, rowid DESC", (since,)):
        n = int(json.loads(r["missed"] or "{}").get(routine_id, 0))
        if n > 0:
            return {"since": r["since"], "until": r["until"], "why": r["why"], "missed": n}
    return None


def missed_now(store: Store, now: datetime) -> set[str]:
    """Every routine `routine_asleep` would answer a span for at `now`, in one read (ADR 0061: the
    project list)."""
    since = iso(now - timedelta(seconds=ASLEEP_SHOWN_S))
    out: set[str] = set()
    for r in store.query("SELECT missed FROM asleep WHERE until >= ?", (since,)):
        out |= {k for k, v in json.loads(r["missed"] or "{}").items() if int(v) > 0}
    return out


def status(store: Store) -> DaemonStatus:
    """What GET /status answers. A host that never ran here (its checks are off) leaves out its start
    and its heartbeat rather than invent them."""
    out: DaemonStatus = {"asleep": spans(store)}
    started, alive = _get(store, STARTED_KEY), _get(store, ALIVE_KEY)
    if started is not None:
        out["started"] = started
    if alive is not None:
        out["alive_at"] = alive
    return out
