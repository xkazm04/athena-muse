"""The gate: from a reading of this PC to slots, room and the held reason (ADR 0017, vitals).

One gate per PC reads the sampler's latest reading and answers three things:

``held``
    The named reason background work should wait, as a sentence beginning "Waiting for room", or
    ``None``. It holds on **RAM** at or above the person's line (:class:`Lines`, by default
    :data:`RAM_HOLD_PCT`) until it falls below the line to resume at, **CPU** at or above its line for
    :data:`CPU_HOLD_SAMPLES` readings in a row, likewise, **battery** below
    :data:`BATTERY_TASK_FLOOR_PCT` and **disk** under :data:`DISK_HOLD_MB` free. The two lines of
    each hold are hysteresis: a PC hovering at the line does not flap. What was started and does not
    show in the reading yet (``owed``, ADR 0217) counts as taken. Changed lines count at once.

``slots``
    ``min(TASKS_RUNNING_CAP, floor(max(0, ram_total * line / 100 - used) / charge))``: how many tasks
    the RAM has room for; the line is :data:`RAM_ROOM_PCT`, or the person's when that is lower.

``room``
    ``full`` when held, ``tight`` when no task fits (``slots == 0``), else ``ok``; ``None`` when RAM
    is unknown.

**Unknown fails open.** A figure the probe could not read never holds work. A reading older than
:data:`VITALS_STALE_S` is unknown too. Each reading that changes ``room``, ``held`` or ``slots``
publishes one ``vitals.changed {room, held, slots}``, and only then.
"""

from __future__ import annotations

import math
import threading
import time
from collections import deque
from collections.abc import Callable
from contextlib import suppress
from dataclasses import dataclass

from athena.codes import Said, said
from athena.vitals import (
    BATTERY_TASK_FLOOR_PCT,
    CPU_HOLD_PCT,
    CPU_HOLD_SAMPLES,
    CPU_RESUME_PCT,
    DISK_HOLD_MB,
    RAM_HOLD_PCT,
    RAM_RESUME_PCT,
    RAM_ROOM_PCT,
    TASK_CHARGE_DEFAULT_MB,
    TASKS_RUNNING_CAP,
    VITALS_STALE_S,
    Room,
    VitalsView,
)
from athena.vitals.probe import Reading

__all__ = ["Gate", "Lines", "slots_for"]


@dataclass(frozen=True)
class Lines:
    """How full this PC may be when something new begins, in percent. It resumes below each by a margin
    that scales with it: 92 and 85, 90 and 70, as measured for the defaults."""

    ram: float = RAM_HOLD_PCT
    cpu: float = CPU_HOLD_PCT

    @property
    def ram_back(self) -> float:
        return self.ram * RAM_RESUME_PCT / RAM_HOLD_PCT

    @property
    def cpu_back(self) -> float:
        return self.cpu * CPU_RESUME_PCT / CPU_HOLD_PCT


def slots_for(
    ram_total_mb: int | None,
    ram_free_mb: int | None,
    charge_mb: int = TASK_CHARGE_DEFAULT_MB,
    line: float = RAM_ROOM_PCT,
) -> int:
    """How many tasks the RAM has room for, capped. Unknown RAM fails open to the cap."""
    if ram_total_mb is None or ram_free_mb is None or ram_total_mb <= 0:
        return TASKS_RUNNING_CAP
    used = ram_total_mb - ram_free_mb
    spare = max(0.0, ram_total_mb * line / 100.0 - used)
    return max(0, min(TASKS_RUNNING_CAP, math.floor(spare / max(1, charge_mb))))


class Gate:
    """One per PC. Thread-safe. ``publish`` is the peer bus's ``publish``, or ``None``. ``lines`` and
    ``owed`` (the MB that what was started will still take) are asked with no lock held."""

    def __init__(
        self,
        *,
        publish: Callable[..., None] | None = None,
        clock: Callable[[], float] = time.monotonic,
        lines: Callable[[], Lines] = Lines,
        owed: Callable[[], int] = lambda: 0,
    ) -> None:
        self.publish = publish
        self._ask_lines, self._ask_owed = lines, owed
        self._clock = clock
        self._lock = threading.Lock()
        self._reading: Reading | None = None
        self._reading_at: float | None = None
        self._lines = Lines()
        self._owed = 0
        self._ram_held = False
        self._cpus: deque[float] = deque(maxlen=CPU_HOLD_SAMPLES)  # the last readings, none unknown between
        self._cpu_held = False
        self._told: tuple[Room | None, str | None, int] | None = None

    def observe(self, reading: Reading) -> None:
        """Take one reading: move the holds, and publish ``vitals.changed`` when room, held or
        slots moved."""
        lines, owed = self._asked()
        with self._lock:
            self._reading = reading
            self._reading_at = self._clock()
            if reading.cpu_pct is None:
                self._cpus.clear()  # a gap breaks a run of high readings
            else:
                self._cpus.append(reading.cpu_pct)
            self._judge(lines, owed)
        view = self.vitals()
        if view is None:
            return
        told = (view["room"], view["held"], view["slots"])
        with self._lock:
            changed, self._told = told != self._told, told
        if changed and self.publish is not None:
            with suppress(Exception):  # telling never fails a reading
                self.publish("vitals.changed", room=told[0], held=told[1], slots=told[2])

    def held(self) -> str | None:
        """``None`` when background work may start now; otherwise why not."""
        why = self.why()
        return None if why is None else why.text

    def why(self) -> Said | None:
        """:meth:`held` with its code, by the lines and the starts as they are now."""
        lines, owed = self._asked()
        with self._lock:
            self._judge(lines, owed)
            return self._held()

    def _asked(self) -> tuple[Lines, int]:
        return self._ask_lines(), self._ask_owed()

    def _judge(self, lines: Lines, owed: int) -> None:
        """Moves the holds by the latest reading. Lock held."""
        if lines != self._lines:  # what the old lines held says nothing of the new ones
            self._ram_held = self._cpu_held = False
        self._lines, self._owed = lines, owed
        reading = self._reading
        if reading is None:
            return
        # An unknown figure holds nothing, but it is not a reading below the resume line either: the
        # hold is kept across it, so one probe gap does not reopen the gate halfway down the
        # hysteresis band.
        ram = self._taken(reading)
        if ram is None:
            pass
        elif ram >= lines.ram:
            self._ram_held = True
        elif ram < lines.ram_back:
            self._ram_held = False
        if len(self._cpus) == CPU_HOLD_SAMPLES and min(self._cpus) >= lines.cpu:
            self._cpu_held = True
        elif self._cpus and self._cpus[-1] < lines.cpu_back:
            self._cpu_held = False

    def _taken(self, reading: Reading) -> float | None:
        """The share of RAM in use, with what the last starts will still take. Lock held."""
        if reading.ram_pct is None or not reading.ram_total_mb:
            return None
        return reading.ram_pct + self._owed * 100.0 / reading.ram_total_mb

    def _fresh(self) -> Reading | None:
        """The latest reading, or ``None`` when there is none or it is stale. Lock held."""
        if self._reading is None or self._reading_at is None:
            return None
        if self._clock() - self._reading_at > VITALS_STALE_S:
            return None
        return self._reading

    def _held(self) -> Said | None:
        reading = self._fresh()
        if reading is None:
            return None
        lines = self._lines
        if self._ram_held and reading.ram_pct is not None:
            pct = round(reading.ram_pct)
            if self._owed and reading.ram_pct < lines.ram_back:
                return said("vitals.begun", pct=pct, gb=round(self._owed / 1024, 1))
            return said("vitals.memory", pct=pct, back=round(lines.ram_back))
        if self._cpu_held and reading.cpu_pct is not None:
            return said("vitals.processors", pct=round(reading.cpu_pct), back=round(lines.cpu_back))
        if (
            reading.power == "battery"
            and reading.battery_pct is not None
            and reading.battery_pct < BATTERY_TASK_FLOOR_PCT
        ):
            return said("vitals.battery", pct=reading.battery_pct, back=BATTERY_TASK_FLOOR_PCT)
        if reading.disk_free_mb is not None and reading.disk_free_mb < DISK_HOLD_MB:
            return said("vitals.disk", free=reading.disk_free_mb, least=DISK_HOLD_MB)
        return None

    def vitals(self) -> VitalsView | None:
        """The latest snapshot, or ``None`` before the first reading."""
        lines, owed = self._asked()
        with self._lock:
            latest = self._reading
            if latest is None:
                return None
            self._judge(lines, owed)
            reading = self._fresh()
            why = self._held()
            held = None if why is None else why.text
        if reading is None:  # stale: every figure unknown, the slots at the cap
            return {
                "at": latest.at,
                "cpu_pct": None,
                "cores": None,
                "ram_total_mb": None,
                "ram_free_mb": None,
                "ram_pct": None,
                "gpus": None,
                "power": None,
                "battery_pct": None,
                "disk_free_mb": None,
                "room": None,
                "slots": TASKS_RUNNING_CAP,
                "held": None,
                "runs": None,
                "sleep": None,
            }
        free = None if reading.ram_free_mb is None else reading.ram_free_mb - owed
        slots = slots_for(reading.ram_total_mb, free, line=min(RAM_ROOM_PCT, lines.ram))
        return {
            "at": reading.at,
            "cpu_pct": reading.cpu_pct,
            "cores": reading.cores,
            "ram_total_mb": reading.ram_total_mb,
            "ram_free_mb": reading.ram_free_mb,
            "ram_pct": reading.ram_pct,
            "gpus": None if reading.gpus is None else list(reading.gpus),
            "power": reading.power,
            "battery_pct": reading.battery_pct,
            "disk_free_mb": reading.disk_free_mb,
            "room": _room(reading, held, slots),
            "slots": slots,
            "held": held,
            "runs": None,
            "sleep": None,
        }


def _room(reading: Reading, held: str | None, slots: int) -> Room | None:
    if held is not None:
        return "full"
    if reading.ram_pct is None:
        return None
    return "tight" if slots <= 0 else "ok"
