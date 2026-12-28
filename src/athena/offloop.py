"""A route's work runs in a worker thread, never on the event loop (ADR 0124).

A handler written as a plain ``def`` is run in a worker thread by the server, so its reads of the store and
the building of its answer hold up nobody: not another request, not the events the windows listen to. The one
thing it needs the loop for is the request's body, which it asks for here."""

from __future__ import annotations

from collections.abc import Callable, Coroutine
from functools import partial
from typing import Any

from anyio import from_thread


def body_of[**P, T](read: Callable[P, Coroutine[Any, Any, T]], *args: P.args, **kwargs: P.kwargs) -> T:
    """What ``read`` answers, from inside a plain ``def`` handler: the loop reads, this thread waits."""
    return from_thread.run(partial(read, *args, **kwargs))
