"""The blueprint graphic of a need's page (COMPOSITION.md 5): an abstracted overview drawn by a fourth
thread once the parts are filled, from the checklist's data: a collage or a map of the items with their
price tags for a wedding, a dashboard of similar flats' prices nearby for a sale. With the checklist it is
the overview the person comes back to. `needs/threads.py` runs `draw` while `overview_thread` is on and the
page holds a checklist or a table, and shows what it answers as a part of kind `overview`, id `overview`.

A stub with its final signatures until the overview package fills it: nothing is drawn. The overview
package owns this module.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import TYPE_CHECKING, Any, TypedDict

from starlette.routing import BaseRoute

from athena.contracts import Block, BlockValue, OutlineMode, OutlineSlot, OverviewSpec

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.engine import Engine

#: The overview part's id on the page (its Block.id), the same every turn so it keeps its place.
PART_ID = "overview"


class OverviewContext(TypedDict):
    """What the fourth thread draws from (`needs/threads.py`)."""

    need: str  # the need's conversation, a line per turn, as every call of the reply reads it
    slots: list[OutlineSlot]  # the outline as it was sent
    mode: OutlineMode  # how the reply started
    blocks: list[Block]  # the parts that were filled, in the outline's order
    values: dict[str, BlockValue]  # their values, by block id
    #: One call with no tools on the parts' model, held against the turn's budget and counted in its cost
    #: and calls like a part; answers the model's words. Raises EngineError or SpendRefused.
    call: Callable[[list[dict[str, Any]]], str]


def draw(daemon: Daemon, engine: Engine, space_id: str, context: OverviewContext) -> OverviewSpec | None:
    """The overview of the page now, kept as the newest; None when there is nothing to draw."""
    return None


def latest(daemon: Daemon, space_id: str) -> OverviewSpec | None:
    """The newest overview drawn for this space; None when none was (GET /spaces/{id}/overview is 404)."""
    return None


def routes(daemon: Daemon) -> list[BaseRoute]:
    """GET /spaces/{id}/overview. Planned (`routes_planned`) until served here."""
    return []
