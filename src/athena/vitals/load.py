"""How hard this computer worked, a row a minute (ADR 0217): figures, no words, `KEPT_DAYS` long."""

from __future__ import annotations

import sqlite3
import threading
from dataclasses import dataclass, field
from datetime import timedelta
from typing import TYPE_CHECKING

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import clock
from athena.contracts import ROUTES, LoadPoint, LoadView
from athena.errors import ApiError
from athena.store import Store

if TYPE_CHECKING:
    from athena.app import Daemon

KEPT_DAYS = 14
HOURS, HOURS_MAX = 24, 168
#: The minutes one point stands for when more than `HOURS` are asked for.
TOGETHER = 10


@dataclass
class _Minute:
    at: str
    ram: list[float] = field(default_factory=list)
    cpu: list[float] = field(default_factory=list)
    runs: int = 0
    agents: int = 0
    agents_mb: int | None = None


def _mean(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 1) if values else None


class Load:
    """Gathers the minute that goes on and writes the one that is over."""

    def __init__(self, store: Store) -> None:
        self._store = store
        self._lock = threading.Lock()  # never held while the store is written
        self._minute: _Minute | None = None
        self._waited: set[str] = set()

    @staticmethod
    def _now() -> str:
        return clock.iso(clock.now().replace(second=0, microsecond=0))

    def waits(self) -> None:
        with self._lock:
            self._waited.add(self._now())

    def read(
        self, *, ram: float | None, cpu: float | None, runs: int, agents: int, agents_mb: int | None
    ) -> None:
        at = self._now()
        with self._lock:
            over = self._minute if self._minute is not None and self._minute.at != at else None
            if self._minute is None or over is not None:
                self._minute = _Minute(at)
            now = self._minute
            now.ram += [ram] if ram is not None else []
            now.cpu += [cpu] if cpu is not None else []
            now.runs, now.agents = max(now.runs, runs), max(now.agents, agents)
            if agents_mb is not None:
                now.agents_mb = max(now.agents_mb or 0, agents_mb)
        if over is not None:
            self._write(over)

    def close(self) -> None:
        """The app closes: the minute is written as far as it got."""
        with self._lock:
            over, self._minute = self._minute, None
        if over is not None:
            self._write(over)

    def _write(self, one: _Minute) -> None:
        with self._lock:
            waited = one.at in self._waited
            self._waited = {at for at in self._waited if at > one.at}
        row = (one.at, _mean(one.ram), _mean(one.cpu), one.runs, one.agents, one.agents_mb, int(waited))
        oldest = clock.iso(clock.now() - timedelta(days=KEPT_DAYS))
        with self._store.tx() as db:
            db.execute(
                "INSERT OR REPLACE INTO work_load(at, ram, cpu, runs, agents, agents_mb, waited)"
                " VALUES (?,?,?,?,?,?,?)",
                row,
            )
            db.execute("DELETE FROM work_load WHERE at < ?", (oldest,))


def _point(at: str, rows: list[sqlite3.Row]) -> LoadPoint:
    """One point for these minutes: the mean of what is a mean, the most of the rest."""
    point: LoadPoint = {
        "at": at,
        "runs": max(row["runs"] for row in rows),
        "agents": max(row["agents"] for row in rows),
    }
    if (ram := _mean([row["ram"] for row in rows if row["ram"] is not None])) is not None:
        point["ram_pct"] = ram
    if (cpu := _mean([row["cpu"] for row in rows if row["cpu"] is not None])) is not None:
        point["cpu_pct"] = cpu
    if sizes := [row["agents_mb"] for row in rows if row["agents_mb"] is not None]:
        point["agents_mb"] = max(sizes)
    if any(row["waited"] for row in rows):
        point["waited"] = True
    return point


def points(store: Store, hours: int) -> list[LoadPoint]:
    since = clock.iso(clock.now() - timedelta(hours=hours))
    rows = store.query("SELECT * FROM work_load WHERE at >= ? ORDER BY at", (since,))
    if hours <= HOURS:
        return [_point(row["at"], [row]) for row in rows]
    held: dict[str, list[sqlite3.Row]] = {}
    for row in rows:
        minute = int(row["at"][14:16]) // TOGETHER * TOGETHER
        held.setdefault(f"{row['at'][:14]}{minute:02}:00Z", []).append(row)
    return [_point(at, some) for at, some in held.items()]


def view(daemon: Daemon, hours: int) -> LoadView:
    params = daemon.usage.params
    out: LoadView = {
        "points": points(daemon.store, hours),
        "ram_limit": params.number("room_ram_pct"),
        "cpu_limit": params.number("room_cpu_pct"),
        "at_once": int(params.number("runs_at_once")),
    }
    if (why := daemon.room.why()) is not None:
        out["held"], out["held_code"] = why.text, why.code
    return out


def routes(daemon: Daemon) -> list[BaseRoute]:
    async def load(request: Request) -> Response:
        asked = request.query_params.get("hours", str(HOURS))
        if not asked.isascii() or not asked.isdigit() or not 1 <= int(asked) <= HOURS_MAX:
            raise ApiError("bad_request", f"hours is a whole number from 1 to {HOURS_MAX}")
        return JSONResponse(await run_in_threadpool(view, daemon, int(asked)))

    own = daemon.room.service.routes() if daemon.room.service is not None else []
    return [Route(ROUTES["load"], load, methods=["GET"]), *own]
