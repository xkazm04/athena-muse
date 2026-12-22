"""SSE broadcast to every open window.

`publish` is called from sync threads (the turn stream runs in a threadpool), so each subscriber's
queue is fed through its own loop with `call_soon_threadsafe`. A part of the daemon that acts on what
the windows are told (`listen`) hears each event in the publishing thread, after the windows.

ADR 0084: every event gets an id, `<boot>.<n>`, and the newest RING_MAX are kept. A window that
reconnects names the last id it had and hears what it missed, in order; when that is no longer kept,
or the id is from another run of the daemon, it hears `resync` first: read what it shows again. A
window too slow to keep up loses events past QUEUE_MAX, and hears `resync` once it has caught up.
"""

from __future__ import annotations

import asyncio
import logging
import secrets
import threading
from collections import deque
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass

from athena.contracts import AppEvent

QUEUE_MAX = 256
RING_MAX = 1024  # the newest events kept for a window that reconnects
RESYNC: AppEvent = {"type": "resync"}

log = logging.getLogger(__name__)

_Item = tuple[int, AppEvent]


@dataclass
class _Behind:
    """Set when a subscriber's queue was full and an event was dropped for it."""

    dropped: bool = False


def _offer(queue: asyncio.Queue[_Item], item: _Item, behind: _Behind) -> None:
    # A stuck window loses events; it never slows the others, and it is told once it catches up.
    try:
        queue.put_nowait(item)
    except asyncio.QueueFull:
        behind.dropped = True


class Events:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._subs: list[tuple[asyncio.AbstractEventLoop, asyncio.Queue[_Item], _Behind]] = []
        self._hear: list[Callable[[AppEvent], None]] = []
        self.boot = secrets.token_hex(4)  # ids from another run of the daemon mean nothing here
        self._seq = 0
        self._ring: deque[_Item] = deque(maxlen=RING_MAX)

    def listen(self, hear: Callable[[AppEvent], None]) -> None:
        """`hear` is called with every event published from now on, in the publishing thread, after the
        windows were offered it. One that raises is logged and never fails the publish."""
        with self._lock:
            self._hear.append(hear)

    def publish(self, event: AppEvent) -> None:
        """Thread-safe; never blocks on a slow subscriber."""
        with self._lock:
            self._seq += 1
            item = (self._seq, event)
            self._ring.append(item)
            subs = list(self._subs)
            hear = list(self._hear)
        for loop, queue, behind in subs:
            try:
                loop.call_soon_threadsafe(_offer, queue, item, behind)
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

    def event_id(self, seq: int) -> str:
        return f"{self.boot}.{seq}"

    def _missed(self, last: str) -> list[_Item] | None:
        """Under the lock: the kept events after `last`, or None when what was missed cannot be told."""
        boot, _, raw = last.strip().partition(".")
        if boot != self.boot or not raw.isdigit():
            return None
        after = int(raw)
        oldest = self._ring[0][0] if self._ring else self._seq + 1
        if after > self._seq or after < oldest - 1:
            return None
        return [item for item in self._ring if item[0] > after]

    async def subscribe_from(self, last: str | None = None) -> AsyncIterator[tuple[str, AppEvent]]:
        """Each event with its id, from now on; with `last`, what came after it first (or `resync`).
        Registers on first iteration, unregisters when the iterator closes."""
        entry = (asyncio.get_running_loop(), asyncio.Queue[_Item](maxsize=QUEUE_MAX), _Behind())
        with self._lock:
            self._subs.append(entry)
            missed = [] if not last else self._missed(last)
            now = self._seq
        try:
            if missed is None:
                yield self.event_id(now), RESYNC
            else:
                for seq, event in missed:
                    yield self.event_id(seq), event
            queue, behind = entry[1], entry[2]
            while True:
                seq, event = await queue.get()
                yield self.event_id(seq), event
                if behind.dropped and queue.empty():
                    behind.dropped = False
                    with self._lock:
                        now = self._seq
                    yield self.event_id(now), RESYNC
        finally:
            with self._lock:
                self._subs.remove(entry)

    async def subscribe(self) -> AsyncIterator[AppEvent]:
        """The events alone, from now on. Registers on first iteration, unregisters when it closes."""
        events = self.subscribe_from()
        try:
            async for _, event in events:
                yield event
        finally:
            await events.aclose()  # type: ignore[attr-defined]  # AsyncIterator has no aclose in typeshed
