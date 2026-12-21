"""SSE broadcast to every open window.

`publish` is called from sync threads (the turn stream runs in a threadpool), so each subscriber's
queue is fed through its own loop with `call_soon_threadsafe`. A part of the daemon that acts on what
the windows are told (`listen`) hears each event in the publishing thread, after the windows.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import threading
from collections.abc import AsyncIterator, Callable

from athena.contracts import AppEvent

QUEUE_MAX = 256

log = logging.getLogger(__name__)


def _offer(queue: asyncio.Queue[AppEvent], event: AppEvent) -> None:
    # A stuck window loses events; it never slows the others.
    with contextlib.suppress(asyncio.QueueFull):
        queue.put_nowait(event)


class Events:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._subs: list[tuple[asyncio.AbstractEventLoop, asyncio.Queue[AppEvent]]] = []
        self._hear: list[Callable[[AppEvent], None]] = []

    def listen(self, hear: Callable[[AppEvent], None]) -> None:
        """`hear` is called with every event published from now on, in the publishing thread, after the
        windows were offered it. One that raises is logged and never fails the publish."""
        with self._lock:
            self._hear.append(hear)

    def publish(self, event: AppEvent) -> None:
        """Thread-safe; never blocks on a slow subscriber."""
        with self._lock:
            subs = list(self._subs)
            hear = list(self._hear)
        for loop, queue in subs:
            try:
                loop.call_soon_threadsafe(_offer, queue, event)
            except RuntimeError:  # that loop is closed; its subscriber unregisters on close
                continue
        for listener in hear:
            try:
                listener(event)
            except Exception:  # what the daemon does with an event never stops the windows hearing it
                log.exception("an event listener failed on %s", event.get("type"))

    def heard(self) -> bool:
        """Whether any window is listening now. Nothing published is kept for one that comes later, so a
        part that says something only once asks first (ADR 0072)."""
        with self._lock:
            return bool(self._subs)

    async def subscribe(self) -> AsyncIterator[AppEvent]:
        """Registers on first iteration, unregisters when the iterator closes."""
        entry = (asyncio.get_running_loop(), asyncio.Queue[AppEvent](maxsize=QUEUE_MAX))
        with self._lock:
            self._subs.append(entry)
        try:
            while True:
                yield await entry[1].get()
        finally:
            with self._lock:
                self._subs.remove(entry)
