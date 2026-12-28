"""Where things stand on a design's canvas (docs/features/think-lab.md): where the person put them, and how
the window had arranged the rest when it came to rest. It stands beside the design and is no part of it:
moving a card makes no round and no revision, nobody else is told, and no model ever hears of it. Taking a
move back is the window's, which knows what was before."""

from __future__ import annotations

import math
from typing import TYPE_CHECKING, Any

from athena import admission
from athena.contracts import LAB_SPOT_MAX, LabPlaces, LabStood
from athena.errors import ApiError
from athena.lab import session
from athena.lab.changes import Design, alive
from athena.lab.store import Kept, Labs

if TYPE_CHECKING:
    from athena.app import Daemon

#: The design's own card, which is no row of it.
HEART = "heart"
_MAPS = ("areas", "points", "ideas")
#: A look's name is a word of the window's own.
_LOOK_MAX = 40


def _known(design: Design, key: str) -> bool:
    """Whether the design has or had it: what is out may come back, and then stands where it did."""
    return key == HEART or any(key in design[name] for name in _MAPS)


def _stands(design: Design, key: str) -> bool:
    if key == HEART:
        return True
    idea = design["ideas"].get(key)
    return idea["state"] == "open" if idea else any(alive(design[n].get(key)) for n in ("areas", "points"))


def _shown(kept: Kept) -> LabPlaces:
    design = kept["design"]
    rows = kept.get("places", {}).items()
    out: LabPlaces = {"spots": [{"id": k, "x": x, "y": y} for k, (x, y) in rows if _stands(design, k)]}
    if settled := kept.get("settled"):
        out["settled"] = [_stood(k, at) for k, at in settled["at"].items() if _stands(design, k)]
        out["look"] = settled["look"]
    return out


def _stood(key: str, at: list[float]) -> LabStood:
    row: LabStood = {"id": key, "x": at[0], "y": at[1], "w": at[2], "h": at[3]}
    if len(at) > 4:
        row["name_x"], row["name_y"] = at[4], at[5]
    return row


def _numbers(raw: Any, *names: str) -> list[float]:
    if not isinstance(raw, dict) or not isinstance(raw.get("id"), str):
        raise ApiError("bad_request", f"a place needs an id, {', '.join(names[:-1])} and {names[-1]}")
    at = [raw.get(name) for name in names]
    for name, n in zip(names, at, strict=True):
        if not isinstance(n, int | float) or isinstance(n, bool):
            raise ApiError("bad_request", f"{' and '.join(names)} must be numbers")
        least = 0 if name in ("w", "h") else -LAB_SPOT_MAX
        if not math.isfinite(n) or not least <= n <= LAB_SPOT_MAX:
            raise ApiError("bad_request", f"{name} must lie between {least} and {LAB_SPOT_MAX}")
    return at  # type: ignore[return-value]


def _settled(design: Design, rows: Any, look: Any) -> dict[str, Any]:
    if not isinstance(rows, list) or not isinstance(look, str) or not 0 < len(look) <= _LOOK_MAX:
        raise ApiError("bad_request", "send settled as a list of places, and look as the name of the look")
    at: dict[str, list[float]] = {}
    for raw in rows:
        named = isinstance(raw, dict) and "name_x" in raw
        room = _numbers(raw, "x", "y", "w", "h", *(("name_x", "name_y") if named else ()))
        if _known(design, raw["id"]):
            at[raw["id"]] = room
    return {"look": look, "at": at}


def read(daemon: Daemon, space_id: str) -> LabPlaces:
    return _shown(Labs(daemon.store).get(space_id))


def put(
    daemon: Daemon, space_id: str, put: list[Any], clear: list[str], settled: Any = None, look: Any = None
) -> LabPlaces:
    """`clear` first, then `put`, all of it or nothing. Once nothing that stands has a place of its own,
    those of what is out are forgotten too: the person tidied up."""
    spots = [(raw["id"], at) for raw in put if (at := _numbers(raw, "x", "y"))]
    admission.admit(daemon, space_id, session.DOING)
    with session.noting(daemon, space_id) as kept:
        design = kept["design"]
        rest = None if settled is None else _settled(design, settled, look)
        places = {k: at for k, at in kept.get("places", {}).items() if k not in clear}
        places |= {k: at for k, at in spots if _known(design, k)}
        kept["places"] = places if any(_stands(design, k) for k in places) else {}
        if rest is not None:
            kept["settled"] = rest
        return _shown(kept)
