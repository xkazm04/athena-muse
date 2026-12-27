"""Which spaces have a turn running. Erase and the active-space switch wait on it.

Two holders: `turn` counts every model turn (a chat, a mission, a draft step), and `chat` counts only
the person's own chat turns (turn.py holds both). A routine waits only on `live`: a chat turn open in
its space (business Phase 2); a mission or a draft step never holds a routine back.
A connected app's question is let in one at a time, and only while no chat turn runs (`ask`).
"""

from __future__ import annotations

import threading
from collections import Counter
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

from athena.clock import now_iso
from athena.errors import ApiError

#: Why a connected app's question waits; it names no project, since the app may not reach that one.
ASK_BUSY = "Athena is answering someone now; ask again in a minute"


@dataclass(frozen=True, eq=False)
class Chat:
    """A chat turn that is open now: where, since when, and the person's words it answers ("" when a
    connected app asked)."""

    space_id: str
    since: str
    about: str


class Busy:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._running: Counter[str] = Counter()
        self._closing: set[str] = set()
        self._chats: list[Chat] = []
        self._asking = False

    def live(self, space_id: str) -> bool:
        """A chat turn is open in the space (a routine waits for it to end)."""
        with self._lock:
            return any(c.space_id == space_id for c in self._chats)

    def chats(self) -> list[Chat]:
        """Every chat turn that is open now, the first to begin first."""
        with self._lock:
            return list(self._chats)

    @contextmanager
    def chat(self, space_id: str, about: str = "") -> Iterator[None]:
        """Held for a chat turn's life, beside `turn`."""
        held = Chat(space_id, now_iso(), about)
        with self._lock:
            self._chats.append(held)
        try:
            yield
        finally:
            with self._lock:
                self._chats.remove(held)

    @contextmanager
    def ask(self) -> Iterator[None]:
        """Held while a connected app's question is answered. Refused while any chat turn of hers runs, in
        any project, or another app's question does: whatever reached Athena from inside one of her own
        turns arrives while that turn still runs, so no question can come round to her again. The
        person's own turns are never held back by it."""
        with self._lock:
            if self._asking or self._chats:
                raise ApiError("space_busy", ASK_BUSY)
            self._asking = True
        try:
            yield
        finally:
            with self._lock:
                self._asking = False

    def running(self, space_id: str) -> bool:
        with self._lock:
            return self._running[space_id] > 0

    def any_running(self) -> bool:
        with self._lock:
            return any(n > 0 for n in self._running.values())

    @contextmanager
    def turn(self, space_id: str) -> Iterator[None]:
        """Held for a turn's life. Refused while the space is being erased."""
        with self._lock:
            if space_id in self._closing:
                raise ApiError("space_busy", "this project is being erased")
            self._running[space_id] += 1
        try:
            yield
        finally:
            with self._lock:
                self._running[space_id] -= 1

    @contextmanager
    def closing(self, space_id: str) -> Iterator[None]:
        """Held for an erase. Refused while a turn runs in the space."""
        with self._lock:
            if self._running[space_id] > 0:
                raise ApiError("space_busy", "Athena is working in this project; try again when she is done")
            self._closing.add(space_id)
        try:
            yield
        finally:
            with self._lock:
                self._closing.discard(space_id)
