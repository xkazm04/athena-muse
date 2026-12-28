"""How a design's map was left (docs/features/think-lab.md): what the person moved, what is unfolded, and the
side each area stands on. It is kept beside the design and is no part of it: moving a branch makes no round
and no revision, nobody else is told, and no model ever hears of it. Taking a move back is the window's,
which knows what was before."""

from __future__ import annotations

import math
from typing import TYPE_CHECKING, Any

from athena import admission
from athena.contracts import LAB_SPOT_MAX, LabPlaces
from athena.errors import ApiError
from athena.lab import session
from athena.lab.store import Kept, Labs

if TYPE_CHECKING:
    from athena.app import Daemon

_MAPS = ("areas", "points", "ideas")


def _shown(kept: Kept) -> LabPlaces:
    at = kept.get("places") or {"offs": {}, "depth": 1, "own": {}, "sides": {}}
    return {
        "offs": [{"id": k, "x": x, "y": y} for k, (x, y) in at["offs"].items()],
        "depth": at["depth"],
        "own": [{"id": k, "shows": n} for k, n in at["own"].items()],
        "sides": [{"id": k, "side": n} for k, n in at["sides"].items()],
    }


def _rows(body: dict[str, Any], name: str) -> list[dict[str, Any]]:
    rows = body.get(name)
    if not isinstance(rows, list) or not all(
        isinstance(r, dict) and isinstance(r.get("id"), str) for r in rows
    ):
        raise ApiError("bad_request", f"send {name} as a list of things with an id")
    return rows


def _px(raw: dict[str, Any], name: str) -> float:
    n = raw.get(name)
    if not isinstance(n, int | float) or isinstance(n, bool) or not math.isfinite(n) or abs(n) > LAB_SPOT_MAX:
        raise ApiError("bad_request", f"{name} must be a number, at most {LAB_SPOT_MAX} either way")
    return n


def _one_of(raw: dict[str, Any], name: str, of: tuple[int | str, ...]) -> Any:
    n = raw.get(name)
    if isinstance(n, bool) or not isinstance(n, int | str) or n not in of:
        raise ApiError("bad_request", f"{name} must be one of {', '.join(map(str, of))}")
    return n


def read(daemon: Daemon, space_id: str) -> LabPlaces:
    return _shown(Labs(daemon.store).get(space_id))


def put(daemon: Daemon, space_id: str, body: dict[str, Any]) -> LabPlaces:
    """All of it or nothing. What the design never had is left out; what is out of it keeps its place, for
    it may come back."""
    at: dict[str, Any] = {
        "offs": {r["id"]: [_px(r, "x"), _px(r, "y")] for r in _rows(body, "offs")},
        "depth": _one_of(body, "depth", (1, 2, 3)),
        "own": {r["id"]: _one_of(r, "shows", (0, 1, 2)) for r in _rows(body, "own")},
        "sides": {r["id"]: _one_of(r, "side", ("right", "left")) for r in _rows(body, "sides")},
    }
    admission.admit(daemon, space_id, session.DOING)
    with session.noting(daemon, space_id) as kept:
        design = kept["design"]
        for name in ("offs", "own", "sides"):
            at[name] = {k: v for k, v in at[name].items() if any(k in design[of] for of in _MAPS)}
        kept["places"] = at
        return _shown(kept)
