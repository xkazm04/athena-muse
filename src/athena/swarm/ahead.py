"""Several tries read at once. What a try is worth is found by reading alone: it changes nothing, so the desk
need not wait for one before it looks at the next. What comes of it is written down and joined by the desk,
one piece after another, as before."""

from __future__ import annotations

import contextvars
import threading
from collections.abc import Callable, Collection
from concurrent.futures import FIRST_COMPLETED, Future, wait
from dataclasses import dataclass
from typing import Any


@dataclass
class _One:
    stamp: str  # what was known of the piece when the look began
    seen: Future[Any]


class Ahead:
    """Looks by the id of their try. `most` says how many may go on at once."""

    def __init__(self, most: Callable[[], int]) -> None:
        self._most = most
        self._lock = threading.Lock()
        self._by_id: dict[str, _One] = {}
        self._at_work = 0
        self._waiting: list[tuple[Future[Any], Callable[[], Any], contextvars.Context]] = []

    def begin(self, name: str, stamp: str, look: Callable[[], Any]) -> None:
        """Starts a look unless the same is under way or done; one begun from something else is let go."""
        with self._lock:
            known = self._by_id.get(name)
            if known is not None and known.stamp == stamp:
                return
            seen: Future[Any] = Future()
            self._by_id[name] = _One(stamp, seen)
            self._waiting.append((seen, look, contextvars.copy_context()))
        self._go()

    def only(self, names: Collection[str]) -> None:
        """Forgets every look but these."""
        with self._lock:
            for name in [n for n in self._by_id if n not in names]:
                self._by_id.pop(name).seen.cancel()

    def done(self, names: Collection[str]) -> bool:
        with self._lock:
            return all(name in self._by_id and self._by_id[name].seen.done() for name in names)

    def seen(self, name: str) -> Any:
        """What a look came to, left where it is; None while it is under way, and when something broke it."""
        with self._lock:
            one = self._by_id.get(name)
        done = one is not None and one.seen.done() and not one.seen.cancelled()
        return one.seen.result() if one is not None and done and one.seen.exception() is None else None

    def take(self, name: str) -> Any:
        """What a look came to, or what broke it; the next one begins anew."""
        with self._lock:
            one = self._by_id.pop(name)
        return one.seen.result()

    def wait(self, seconds: float) -> None:
        """Until one more is done, at most so long."""
        with self._lock:
            open_ = [one.seen for one in self._by_id.values() if not one.seen.done()]
        if open_:
            wait(open_, timeout=seconds, return_when=FIRST_COMPLETED)

    def _go(self) -> None:
        with self._lock:
            while self._waiting and self._at_work < max(1, self._most()):
                seen, look, context = self._waiting.pop(0)
                if not seen.set_running_or_notify_cancel():
                    continue
                self._at_work += 1
                threading.Thread(
                    target=context.run, args=(self._work, seen, look), name="swarm-look", daemon=True
                ).start()

    def _work(self, seen: Future[Any], look: Callable[[], Any]) -> None:
        try:
            came = look()
        except BaseException as e:  # told to the desk, which knows what each means
            seen.set_exception(e)
        else:
            seen.set_result(came)
        finally:
            with self._lock:
                self._at_work -= 1
            self._go()
