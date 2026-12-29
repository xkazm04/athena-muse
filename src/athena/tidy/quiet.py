"""When the person was last there. Whatever they do in a window that changes something (a word typed is kept,
a message sent, a button pressed) reaches the daemon as a request that writes; the first one ends what she
does by herself at once."""

from __future__ import annotations

import threading
from collections.abc import Iterator
from contextlib import contextmanager

from athena import clock

#: So long nobody has done anything, and nothing has been asked of a model.
REST_S = 300.0


class Quiet:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._last = clock.awake_s()  # she has just been opened
        self._stop: threading.Event | None = None

    def stir(self) -> None:
        """The person is there."""
        with self._lock:
            self._last = clock.awake_s()
            if self._stop is not None:
                self._stop.set()

    def rested(self) -> bool:
        """The computer's sleep is no rest: whoever wakes it is there."""
        with self._lock:
            return clock.awake_s() - self._last >= REST_S

    @contextmanager
    def working(self) -> Iterator[threading.Event]:
        """Set as soon as the person is there, or she is closed."""
        stop = threading.Event()
        with self._lock:
            if clock.awake_s() - self._last < REST_S:
                stop.set()
            self._stop = stop
        try:
            yield stop
        finally:
            with self._lock:
                self._stop = None
