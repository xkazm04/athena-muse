"""What is used of an agent's plan before a run starts, read through the agent's own program (ADR 0071). A
plan nothing could be read of never holds a run back (ADR 0072)."""

from __future__ import annotations

import time
from datetime import datetime
from typing import TYPE_CHECKING

from athena import clock
from athena.contracts import CodingAgent
from athena.usage import readers

if TYPE_CHECKING:
    from athena.app import Daemon

#: How old a reading a night start may still go by, so a night at the limit does not ask every minute.
NIGHT_READING_S = 15 * 60


def counts(window: str, model: str) -> bool:
    """Whether a plan's window holds this run back: a week of one model only when that model runs."""
    if not window.startswith("week:"):
        return True
    return window.removeprefix("week:") in model.lower()


class PlanReadings:
    def __init__(self) -> None:
        self._kept: dict[CodingAgent, tuple[float, readers.Reading | None]] = {}
        self._billed = False  # a reading that took a model call is not asked for again by itself

    def used(
        self, daemon: Daemon, agent: CodingAgent, program: str, model: str, *, night: bool
    ) -> float | None:
        """The most used share, in percent, of the windows that count; None when it is not known."""
        kept = self._kept.get(agent)
        if night and kept is not None and time.monotonic() - kept[0] < NIGHT_READING_S:
            reading = kept[1]
        else:
            reading = self._read(daemon, agent, program)
            self._kept[agent] = (time.monotonic(), reading)
        if reading is None:
            return None
        return max((w.used_pct for w in reading.windows if counts(w.id, model)), default=None)

    def forget(self, agent: CodingAgent) -> None:
        """A run of that agent began: before the next one its plan is read anew. A reading is kept for a night
        in which nothing starts, and several runs would else all begin on the same one."""
        self._kept.pop(agent, None)

    def opens(self, agent: CodingAgent, model: str, line: float) -> datetime | None:
        """When the plan last read has room under `line` again: the last reset of the windows past it. None
        when that is not known."""
        reading = self._kept.get(agent, (0.0, None))[1]
        past = [w for w in reading.windows if counts(w.id, model) and w.used_pct >= line] if reading else []
        resets = [w.resets_at for w in past if w.resets_at is not None]
        return max(resets) if past and len(resets) == len(past) else None

    def _read(self, daemon: Daemon, agent: CodingAgent, program: str) -> readers.Reading | None:
        accounts = daemon.usage.accounts
        try:
            if agent == "codex":
                return readers.read_codex(accounts.programs.run, program, readers.LocalOnly(daemon.settings))
            if self._billed:
                return None
            return readers.read_claude(
                accounts.programs.run,
                program,
                accounts.folder(),
                readers.LocalOnly(daemon.settings),
                clock.now(),
            )
        except readers.ReadFailure as e:
            self._billed = self._billed or e.billed
            return None
