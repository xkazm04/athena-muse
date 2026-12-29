"""Several drawings at once, each handed over as it comes (ADR 0192). It knows nothing of pictures: a job
is a call, and what it answers is passed on with its place in the list.

Each job runs on a thread of its own under the limits of whoever asked (`engine.cli.call_limits`), so a Stop
set there ends every one. When the reader goes away in the middle, or one fails in a way nobody expected, the
others are stopped too, and nothing goes on once the round is over."""

from __future__ import annotations

import contextvars
import queue
import threading
from collections import deque
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass, replace

from athena.engine.cli import Stop, call_limits, current_limits


@dataclass(frozen=True)
class _Broke:
    why: BaseException


def side_by_side[T](jobs: Sequence[Callable[[], T]], at_once: int) -> Iterator[tuple[int, T]]:
    """What each job answers, with its number, in the order they end; at most `at_once` run at a time."""
    ended = Stop()
    with call_limits(replace(current_limits(), cancel=ended)):  # beside the Stop already set around it
        inside = [contextvars.copy_context() for _ in jobs]
    waiting = deque(enumerate(jobs))
    came: queue.SimpleQueue[tuple[int, T | _Broke]] = queue.SimpleQueue()

    def work() -> None:
        while not ended.is_set():
            try:
                k, job = waiting.popleft()
            except IndexError:
                return
            try:
                came.put((k, inside[k].run(job)))
            except BaseException as e:  # it is the reader's to raise
                came.put((k, _Broke(e)))

    count = max(1, min(at_once, len(jobs)))
    threads = [threading.Thread(target=work, name=f"athena-draw-{n + 1}", daemon=True) for n in range(count)]
    for thread in threads:
        thread.start()
    try:
        for _ in jobs:
            k, got = came.get()
            if isinstance(got, _Broke):
                raise got.why
            yield k, got
    finally:
        ended.set()
        for thread in threads:
            thread.join()
