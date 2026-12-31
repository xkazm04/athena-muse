"""The one gate everything that starts an agent asks first (ADR 0217): a run, a try of a swarm, help for
a paired computer. It holds new work back and never touches what works.

**What a start is charged.** An agent begins small and grows for minutes, so several starts would each
believe the same free memory. Each counts from its start with what an agent of its kind was seen to take
with all it started (the largest of the last ones), less what it has by now, until it has had that much once
or `CHARGED_S` is over.

**Unknown holds nothing**, and so does a computer nobody reads (a test, a command line beside the app)."""

from __future__ import annotations

import logging
import re
import threading
from collections import deque
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from typing import TYPE_CHECKING

from athena import clock
from athena.codes import Said
from athena.contracts import AppEvent
from athena.runs.process import Program, ceiling
from athena.vitals import TASKS_RUNNING_CAP
from athena.vitals.gate import Lines
from athena.vitals.load import Load
from athena.vitals.probe import Reading
from athena.vitals.service import VitalsService

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: What an agent is charged before one of its kind was measured. Eight at work left 23 GB of 64 where four
#: had left 30 (docs/concepts/swarms/EXERCISES.md, 28 and 29 December 2026): 1.75 GB each.
AGENT_MB = 2000
#: How long a start is charged at most. After that the reading is believed alone.
CHARGED_S = 600.0
#: Of how many of an agent's last pieces of work the largest counts.
LAST = 5
_MB = 1 << 20
#: A copy is called by its run's or try's id, and what stands beside it has an ending more.
_ID = re.compile(r"[\\/.]")


@dataclass
class _Work:
    """A run or a try that has begun and has not ended."""

    agent: str
    began: float
    run: bool
    now: int = 0  # MB, by the last reading
    peak: int = 0


class Room:
    def __init__(self, seconds: Callable[[], float] = clock.awake_s) -> None:
        self._seconds = seconds
        self._daemon: Daemon | None = None
        self._service: VitalsService | None = None
        self._load: Load | None = None
        self._lock = threading.Lock()  # never held while the store is asked
        self._works: dict[str, _Work] = {}
        self._seen: dict[str, deque[int]] = {}

    def bind(self, daemon: Daemon) -> None:
        if daemon.data_dir is None:
            return
        self._daemon = daemon
        self._load = Load(daemon.store)
        self._service = VitalsService(
            data_dir=daemon.data_dir, host=daemon.peers, lines=self._lines, owed=self._owed, read=self._read
        )
        daemon.events.listen(self._heard)

    @property
    def service(self) -> VitalsService | None:
        return self._service

    def start(self) -> None:
        """Reads this computer from now on. The server calls it; a daemon that is only built reads nothing."""
        if self._service is not None:
            self._limit()
            self._service.start()

    def stop(self) -> None:
        if self._service is not None and self._load is not None:
            self._service.stop()
            self._load.close()

    # --- the gate -------------------------------------------------------------------------------------

    def held(self) -> Said | None:
        """Why nothing new is to begin on this computer now; None while there is room. Asked when something
        is to begin: the record says that it waited."""
        why = self.why()
        if why is not None and self._load is not None:
            self._load.waits()
        return why

    def why(self) -> Said | None:
        """The same for somebody who only looks."""
        return self._service.gate.why() if self._service is not None else None

    def slots(self) -> int:
        """How many small agents more the memory has room for, `TASKS_RUNNING_CAP` at most."""
        view = self._service.gate.vitals() if self._service is not None else None
        return TASKS_RUNNING_CAP if view is None else view["slots"]

    def began(self, key: str, agent: str) -> None:
        """A try of a swarm begins; its copy is called by `key`. A run is known by its row."""
        with self._lock:
            self._works[key] = _Work(agent, self._seconds(), run=False)

    def ended(self, key: str) -> None:
        with self._lock:
            self._over(key)

    # --- what it goes by ------------------------------------------------------------------------------

    def _lines(self) -> Lines:
        if self._daemon is None:
            return Lines()
        params = self._daemon.usage.params
        return Lines(ram=params.number("room_ram_pct"), cpu=params.number("room_cpu_pct"))

    def _owed(self) -> int:
        """The MB that what has begun will still take, as far as is known."""
        self._runs()
        with self._lock:
            now, out = self._seconds(), 0
            for work in self._works.values():
                needs = self._needs(work.agent)
                if work.peak < needs and now - work.began < CHARGED_S:
                    out += needs - work.now
            return out

    def _needs(self, agent: str) -> int:
        """What an agent is known to take; one at work that has more by now says so at once."""
        known = self._seen.get(agent) or (AGENT_MB,)
        return max(*known, *(work.peak for work in self._works.values() if work.agent == agent), 0)

    def _over(self, key: str) -> None:
        work = self._works.pop(key, None)
        if work is not None and work.peak:
            self._seen.setdefault(work.agent, deque(maxlen=LAST)).append(work.peak)

    def _runs(self) -> None:
        """Takes in the runs that began, and lets go of those that ended."""
        assert self._daemon is not None
        rows = self._daemon.store.query(
            "SELECT id, json_extract(body, '$.agent') AS agent FROM agent_runs WHERE status = 'running'"
        )
        going = {str(row["id"]): str(row["agent"]) for row in rows}
        with self._lock:
            for key in [key for key, work in self._works.items() if work.run and key not in going]:
                self._over(key)
            for key in going.keys() - self._works.keys():
                self._works[key] = _Work(going[key], self._seconds(), run=True)

    def _read(self, reading: Reading) -> None:
        """At each reading: what the agents have, the limit as it is set, and the minute's record."""
        try:
            self._limit()
            self._runs()
            programs = self._programs()
            each = [(program, program.in_memory()) for program in programs]
            self._measured(each)
            assert self._load is not None
            total = [size for _, size in each if size is not None]
            with self._lock:
                runs = sum(work.run for work in self._works.values())
            self._load.read(
                ram=reading.ram_pct,
                cpu=reading.cpu_pct,
                runs=runs,
                agents=sum(program.agent is not None for program in programs),
                agents_mb=sum(total) // _MB if len(total) == len(each) else None,
            )
        except Exception as e:  # the gate still gets its reading
            log.warning("how hard this computer works was not written down (%s)", type(e).__name__)

    def _programs(self) -> list[Program]:
        """Those that work for this Athena's agents."""
        assert self._daemon is not None and self._daemon.data_dir is not None
        data = self._daemon.data_dir.resolve()
        return [one for one in ceiling.working() if one.cwd.is_relative_to(data)]

    def _measured(self, each: Iterable[tuple[Program, int | None]]) -> None:
        with self._lock:
            sizes = dict.fromkeys(self._works, 0)
            for program, size in each:
                for key in sizes.keys() & set(_ID.split(str(program.cwd))):
                    sizes[key] += size or 0
            for key, size in sizes.items():
                work = self._works[key]
                work.now = size // _MB
                work.peak = max(work.peak, work.now)

    # --- the ceiling ----------------------------------------------------------------------------------

    def _limit(self) -> None:
        if self._daemon is not None:
            ceiling.set(self._daemon.usage.params.number("work_cpu_pct"))

    def _heard(self, event: AppEvent) -> None:
        if event["type"] == "usage":  # a setting may have changed
            self._limit()
