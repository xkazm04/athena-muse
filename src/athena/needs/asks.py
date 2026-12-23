"""A question's own thread in the decision panel (COMPOSITION.md 2): the person's words about one question,
answered in a few words by her, which may replace that ask (a `shape` event with it changed) while the
others stand. Resolved questions fold away; keeping is the closing question.

A stub with its final signature until the panel package fills it. The panel package owns this module.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import TYPE_CHECKING, Any

from starlette.routing import BaseRoute

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.engine import Engine


def say(daemon: Daemon, engine: Engine, space_id: str, ask_id: str, text: str) -> Iterator[dict[str, Any]]:
    """The person's words about the ask `ask_id`: the NDJSON events of a turn (TurnEvent), her short
    reply, and a `shape` event when the ask changed."""
    raise NotImplementedError("the panel package answers a question in its own thread")


def routes(daemon: Daemon) -> list[BaseRoute]:
    """POST /spaces/{id}/asks/{ask_id}/say. Planned (`routes_planned`) until served here."""
    return []
