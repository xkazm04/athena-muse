"""Which picture stands for an area or a look, and which is still to be drawn (ADR 0101). Pure.

Pictures are kept beside the design (`Kept["pictures"]`), each with the scene it shows and the look it was
drawn in, so no round makes one and no undo loses one: an area that comes back, or a look that was taken
back, finds its picture there. An area's scene is the `draw` it was opened or changed with, else one a later
call gave it (`Kept["draws"]`)."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any, NamedTuple

from athena.contracts import LAB_LOOSE, PictureRef
from athena.lab.changes import alive
from athena.lab.store import Kept

#: How a picture is drawn while the design has no look of its own.
PLAIN_LOOK = "a quiet painted picture in muted colours, soft brushwork, soft light from one side"


class Scene(NamedTuple):
    """One picture to be drawn: what it shows, how, and what it is for."""

    draw: str
    look: str
    about: str  # the area's name, or the option's label, for `doing`
    area: str  # its id; empty for an option


def look_of(kept: Kept) -> str:
    return kept["design"]["look"] or PLAIN_LOOK


def scene_of(kept: Kept, area: str) -> str:
    return str(kept["design"]["areas"][area].get("draw") or kept.get("draws", {}).get(area, ""))


def look_in(option: dict[str, Any]) -> str:
    """The look an option would give the design."""
    return next((str(c.get("words") or "") for c in option["changes"] if c.get("do") == "look"), "")


def _drawn(kept: Kept, draw: str, look: str) -> PictureRef | None:
    rows = kept.get("pictures", [])
    return next((r["picture"] for r in reversed(rows) if (r["draw"], r["look"]) == (draw, look)), None)


def of_area(kept: Kept, area: str) -> PictureRef | None:
    """The picture that shows an area now: in the look the design has, else the newest one it had, which
    stands until the new one is there."""
    draw = scene_of(kept, area)
    if draw and (picture := _drawn(kept, draw, look_of(kept))) is not None:
        return picture
    mine = [r for r in kept.get("pictures", []) if r["area"] == area or (draw and r["draw"] == draw)]
    return mine[-1]["picture"] if mine else None


def of_option(kept: Kept, option: dict[str, Any]) -> PictureRef | None:
    return _drawn(kept, option["draw"], look_in(option)) if option.get("draw") else None


def bare(kept: Kept) -> list[str]:
    """The areas nobody said a scene for."""
    areas = kept["design"]["areas"].items()
    return [k for k, a in areas if alive(a) and k != LAB_LOOSE and not scene_of(kept, k)]


def to_draw(kept: Kept) -> Iterator[Scene]:
    """What is still to be drawn, in turn: the looks of a question that waits, the kept areas that have no
    picture, as they came, then those whose picture is of another look, the newest first."""
    for ask in kept["asks"]:
        for option in ask["options"]:
            if option.get("draw") and look_in(option) and of_option(kept, option) is None:
                yield Scene(option["draw"], look_in(option), option["label"], "")
    look = look_of(kept)
    areas = [k for k, a in kept["design"]["areas"].items() if a["state"] == "kept" and scene_of(kept, k)]
    without = [k for k in areas if of_area(kept, k) is None]
    old = [k for k in reversed(areas) if k not in without and _drawn(kept, scene_of(kept, k), look) is None]
    for key in [*without, *old]:
        yield Scene(scene_of(kept, key), look, kept["design"]["areas"][key]["name"], key)
