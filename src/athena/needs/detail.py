"""The layer under a checklist line (COMPOSITION.md 4, 6): composed for that line, holding what its decision
needs (options with pictures and costs, the usual and the economic among them), a plan to the day as a
part, or a letter to the guests, a draft that is never sent this round. Choosing an option sets the line's
cost. Addressed by the line's key (`<list>/<text>`, which stays when it is ticked); its routes take any
revision's record id, since a key's slash cannot be one segment of a path.

A stub with its final signatures until the detail package fills it: nothing is composed, so a line has no
layer; composing and choosing are not built. The detail package owns this module.
"""

from __future__ import annotations

import typing
from collections.abc import Iterator
from typing import TYPE_CHECKING, Any

from starlette.routing import BaseRoute

from athena.contracts import ItemDetail, ItemDetailKind
from athena.money import CURRENCIES

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.engine import Engine


_KINDS: tuple[str, ...] = typing.get_args(ItemDetailKind)


def line_fields(line: Any) -> dict[str, Any]:
    """What a checklist line the model wrote says of its cost and its layer, as an item keeps them: a
    cost of zero or more, its currency's code, and the layer's kind. Anything else is left out, so a
    figure she wrote in words never fails the part."""
    if not isinstance(line, dict):
        return {}
    out: dict[str, Any] = {}
    cost = line.get("cost")
    if isinstance(cost, int | float) and not isinstance(cost, bool) and cost >= 0:
        out["cost"] = float(cost)
    currency = line.get("currency")
    if isinstance(currency, str) and currency.strip().upper() in CURRENCIES:
        out["currency"] = currency.strip().upper()
    if line.get("detail") in _KINDS:
        out["detail"] = line["detail"]
    return out


def compose(daemon: Daemon, engine: Engine, space_id: str, key: str) -> Iterator[dict[str, Any]]:
    """Composes the layer under the line `key`: the NDJSON events of DetailStreamEvent (start, text,
    detail, done, error), the layer kept as it was sent."""
    raise NotImplementedError("the detail package composes a line's layer")


def get(daemon: Daemon, space_id: str, key: str) -> ItemDetail | None:
    """The layer under the line `key` as last composed; None when none was."""
    return None


def choose(daemon: Daemon, space_id: str, key: str, option: str) -> ItemDetail:
    """One of the layer's options chosen: the layer with it marked, and the line's cost set from it."""
    raise NotImplementedError("the detail package chooses an option in a line's layer")


def routes(daemon: Daemon) -> list[BaseRoute]:
    """GET and POST /spaces/{id}/items/{record_id}/detail, POST .../choose. Planned (`routes_planned`)
    until served here."""
    return []
