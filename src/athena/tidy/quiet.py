"""When the person was last there. What they do in a window that changes something reaches the daemon as a
request that writes, and a window tells it of the first key, press or scroll, then once a minute at most
(`lib/present.ts`); the first of these ends what she does by herself at once. What a window sends by itself,
with nobody there, does not count (`BY_ITSELF`)."""

from __future__ import annotations

import re
import threading
from collections.abc import Iterator
from contextlib import contextmanager

from athena import clock
from athena.contracts.routes import ROUTES

#: So long nobody has done anything, and nothing has been asked of a model.
REST_S = 300.0
#: What an open window sends by itself: it asks every minute which friends are there, which pages are being
#: written after each change of one, shows a page (again, when its content changed), and tries a new one.
BY_ITSELF = ("people_friends_ask", "pages_at_work", "space_page_show", "space_page_checked")
_BY_ITSELF = re.compile("|".join(re.sub(r"\{\w+\}", "[^/]+", ROUTES[name]) for name in BY_ITSELF))


def by_a_person(method: str, path: str) -> bool:
    """Whether a request to the daemon says that somebody is there."""
    return method != "GET" and _BY_ITSELF.fullmatch(path) is None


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
