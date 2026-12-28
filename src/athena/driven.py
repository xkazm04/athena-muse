"""A chat turn driven off its request (ADR NEXT-f, docs/features/needs.md). The window that asked reads the
turn's events while it stays; when it leaves (its stream is closed, the page changed, the window shut into
the tray) the turn runs to its end on its own thread and is kept, so coming back shows the finished page,
and `turn_done` says it ended as it always did. Stop ends it: `POST /turns/{id}/stop` closes the turn
where it stands, and the model call running for it, on a CLI or over HTTP, is told at once
(`engine.cli.call_limits`).

A call whose answer is kept nowhere is the opposite (`attended`, ADR 0113): it ends with the request of the
window that asked."""

from __future__ import annotations

import asyncio
import contextlib
import contextvars
import logging
import queue
import threading
from collections.abc import AsyncGenerator, Callable, Generator, Iterator
from typing import Any

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request

from athena.engine.cli import CLI_TIMEOUT_S, CallLimits, call_limits

log = logging.getLogger(__name__)

_END = object()


class Driven:
    """One turn on its own thread: what it streams waits here for the window, while one reads."""

    def __init__(self, first: dict[str, Any]) -> None:
        self.turn_id = str(first.get("turn_id", ""))
        self.first = first
        self.left = threading.Event()  # the window stopped reading: its events are dropped from now on
        self.stop = threading.Event()  # the person pressed Stop
        self.ended = threading.Event()  # the turn ran to its end, or was stopped and closed
        self._out: queue.Queue[Any] = queue.Queue()
        self._wake: Callable[[], None] = lambda: None  # tells `heard` that something waits here

    def put(self, item: Any) -> None:
        if not self.left.is_set():
            self._out.put(item)
            self._wake()

    async def heard(self) -> AsyncGenerator[dict[str, Any]]:
        """`events` for the request of the window that asked. It waits for her next event without holding a
        thread: any number of turns can be read at once, and a window that leaves while she still thinks is
        let go at once."""
        loop, more = asyncio.get_running_loop(), asyncio.Event()

        def wake() -> None:
            with contextlib.suppress(RuntimeError):  # the app is closing: its loop is gone, nobody reads
                loop.call_soon_threadsafe(more.set)

        self._wake = wake
        try:
            yield self.first
            while True:
                try:
                    item = self._out.get_nowait()
                except queue.Empty:
                    await more.wait()  # set after each `put`, so what came since the look above is seen
                    more.clear()
                    continue
                if item is _END:
                    return
                if isinstance(item, BaseException):
                    raise item
                yield item
        finally:
            self.left.set()

    def events(self) -> Generator[dict[str, Any]]:
        """The turn's events, from its first, for a reader on a thread of its own; leaving (closing this)
        leaves the turn running. A turn that crashed raises here, as its stream did before it was driven."""
        try:
            yield self.first
            while True:
                item = self._out.get()
                if item is _END:
                    return
                if isinstance(item, BaseException):
                    raise item
                yield item
        finally:
            self.left.set()


class Turns:
    """The chat turns running now, by id, each driven to its end (a Daemon part)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._live: dict[str, Driven] = {}

    def drive(self, first: dict[str, Any], rest: Iterator[dict[str, Any]]) -> Driven:
        """Runs `rest`, the turn after its `first` event, to its end on a thread of its own."""
        turn = Driven(first)
        with self._lock:
            self._live[turn.turn_id] = turn
        inside = contextvars.copy_context()
        work = threading.Thread(target=inside.run, args=(self._run, turn, rest), name="athena-turn")
        work.daemon = True  # a turn running as the app quits ends with it, as a call cut off does (ADR 0062)
        work.start()
        return turn

    def _run(self, turn: Driven, rest: Iterator[dict[str, Any]]) -> None:
        try:
            with call_limits(CallLimits(CLI_TIMEOUT_S, turn.stop)):
                for event in rest:
                    if turn.stop.is_set():
                        break
                    turn.put(event)
        except Exception as e:  # its reader is told; with no reader left it is logged
            if turn.left.is_set():
                log.exception("a turn the window left crashed")
            turn.put(e)
        finally:
            close = getattr(rest, "close", None)
            if callable(close):
                close()  # a Stop ends it where it stands; an ended turn closes as nothing
            with self._lock:
                self._live.pop(turn.turn_id, None)
            turn.put(_END)
            turn.ended.set()

    def stop(self, turn_id: str) -> bool:
        """Stops the turn `turn_id`; False when no such turn runs now (it ended already)."""
        with self._lock:
            turn = self._live.get(turn_id)
        if turn is None:
            return False
        turn.stop.set()
        return True

    def running(self, turn_id: str) -> Driven | None:
        with self._lock:
            return self._live.get(turn_id)


async def attended[T](request: Request, work: Callable[[], T], timeout_s: float = CLI_TIMEOUT_S) -> T:
    """Runs `work`, which blocks on a model call, off the event loop and only while somebody waits for it: a
    window that closes, or drops its request because the person went on, presses the call's Stop. The body
    of the request must have been read before, so that all that can still arrive is its end."""
    left = threading.Event()

    async def watch() -> None:
        while (await request.receive())["type"] != "http.disconnect":
            pass
        left.set()

    def inside() -> T:
        with call_limits(CallLimits(timeout_s, left)):
            return work()

    watching = asyncio.create_task(watch())
    try:
        return await run_in_threadpool(inside)
    finally:
        watching.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await watching
