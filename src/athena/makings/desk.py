"""What Athena is on in each making now (ADR 0192): in memory, for the daemon's life.

Two things may be under way for one making and no more: she reads what the person said, and she draws, a round
or the second picture. What was ended, by Stop or by a step taken back, is no longer on the desk, and whatever
it brings afterwards is not taken.

The lock of a making is taken before the database's, always: her package is written while it is held, and the
shelf asks the database in its own time (`alive.py`)."""

from __future__ import annotations

import threading
import weakref
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Literal

from athena.clock import mint
from athena.contracts import MakingDoingWhat
from athena.engine.cli import Stop

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.store import Store

Slot = Literal["talk", "draw"]
SLOTS: tuple[Slot, ...] = ("talk", "draw")
WORK_PREFIX = "w_"

#: Starts a piece of work; a test puts one that works at once, or when it says so.
RUNNER: Callable[[Callable[[], None]], None] = lambda work: threading.Thread(  # noqa: E731
    target=work, name="athena-making", daemon=True
).start()


@dataclass(eq=False)
class Work:
    what: MakingDoingWhat
    step: int  # the number of the person's step it belongs to
    id: str = field(default_factory=lambda: mint(WORK_PREFIX))
    cancel: Stop = field(default_factory=Stop)

    @property
    def slot(self) -> Slot:
        return "talk" if self.what == "talk" else "draw"


class Desk:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._works: dict[tuple[str, Slot], Work] = {}
        self._locks: dict[str, threading.RLock] = {}

    def lock(self, space_id: str) -> threading.RLock:
        with self._lock:
            return self._locks.setdefault(space_id, threading.RLock())

    def begin(self, space_id: str, work: Work) -> bool:
        """False when something of its kind is under way already."""
        with self._lock:
            return self._works.setdefault((space_id, work.slot), work) is work

    def now(self, space_id: str, slot: Slot) -> Work | None:
        with self._lock:
            return self._works.get((space_id, slot))

    def all(self, space_id: str) -> list[Work]:
        with self._lock:
            return [w for slot in SLOTS if (w := self._works.get((space_id, slot))) is not None]

    def on(self, space_id: str, work: Work) -> bool:
        return self.now(space_id, work.slot) is work

    def end(self, space_id: str, work: Work) -> None:
        with self._lock:
            if self._works.get((space_id, work.slot)) is work:
                del self._works[space_id, work.slot]


_DESKS: weakref.WeakKeyDictionary[Store, Desk] = weakref.WeakKeyDictionary()
_OPENING = threading.Lock()


def of(daemon: Daemon) -> Desk:
    """The daemon's own desk, told by its store."""
    with _OPENING:
        return _DESKS.setdefault(daemon.store, Desk())
