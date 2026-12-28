"""Where the person put things on a design's canvas (docs/features/think-lab.md). It stands beside the
design and is no part of it: moving a card makes no round and no revision, and nobody else is told. Taking a
move back is the window's, which knows what was before."""

from __future__ import annotations

import math
from typing import TYPE_CHECKING, Any

from athena import admission
from athena.contracts import LAB_SPOT_MAX, LabPlaces
from athena.errors import ApiError
from athena.lab import session
from athena.lab.changes import Design, alive
from athena.lab.store import Kept, Labs

if TYPE_CHECKING:
    from athena.app import Daemon

#: The design's own card, which is no row of it.
HEART = "heart"
_MAPS = ("areas", "points", "ideas")


def _known(design: Design, key: str) -> bool:
    """Whether the design has or had it: what is out may come back, and then stands where it did."""
    return key == HEART or any(key in design[name] for name in _MAPS)


def _stands(design: Design, key: str) -> bool:
    if key == HEART:
        return True
    idea = design["ideas"].get(key)
    return idea["state"] == "open" if idea else any(alive(design[n].get(key)) for n in ("areas", "points"))


def _shown(kept: Kept) -> LabPlaces:
    rows = kept.get("places", {}).items()
    return {"spots": [{"id": k, "x": x, "y": y} for k, (x, y) in rows if _stands(kept["design"], k)]}


def _spot(raw: Any) -> tuple[str, list[float]]:
    if not isinstance(raw, dict) or not isinstance(raw.get("id"), str):
        raise ApiError("bad_request", "a place needs an id, x and y")
    at = [raw.get("x"), raw.get("y")]
    for n in at:
        if not isinstance(n, int | float) or isinstance(n, bool):
            raise ApiError("bad_request", "x and y must be numbers")
        if abs(n) > LAB_SPOT_MAX or not math.isfinite(n):
            raise ApiError("bad_request", f"x and y must lie between -{LAB_SPOT_MAX} and {LAB_SPOT_MAX}")
    return raw["id"], at  # type: ignore[return-value]


def read(daemon: Daemon, space_id: str) -> LabPlaces:
    return _shown(Labs(daemon.store).get(space_id))


def put(daemon: Daemon, space_id: str, put: list[Any], clear: list[str]) -> LabPlaces:
    """`clear` first, then `put`, all of it or nothing. Once nothing that stands has a place of its own,
    those of what is out are forgotten too: the person tidied up."""
    spots = [_spot(raw) for raw in put]
    admission.admit(daemon, space_id, session.DOING)
    with session.noting(daemon, space_id) as kept:
        design = kept["design"]
        places = {k: at for k, at in kept.get("places", {}).items() if k not in clear}
        places |= {k: at for k, at in spots if _known(design, k)}
        kept["places"] = places if any(_stands(design, k) for k in places) else {}
        return _shown(kept)
