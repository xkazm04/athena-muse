"""A design as a window reads it (`contracts.Lab`): what is alive, in the order it came. Pure."""

from __future__ import annotations

from typing import Any, cast

from athena.contracts import (
    LAB_LOOSE,
    Lab,
    LabAsk,
    LabDoing,
    LabOut,
    LabRound,
    LabTools,
    LabTrouble,
    LabWorked,
)
from athena.lab import sums, waits
from athena.lab.changes import Design, alive, lacks

#: What a row keeps for the daemon alone.
_OURS = ("why", "draw")


def _bare(row: dict[str, Any], *ours: str) -> Any:
    return {k: v for k, v in row.items() if k not in ours}


def _point(row: dict[str, Any], design: Design, worked: dict[str, LabWorked], sep: str) -> Any:
    """A point with its numbers worked out as the design stands."""
    out = {**_bare(row, *_OURS), "text": sums.filled(row["text"], design, worked, sep)}
    return {**out, "worked": worked[row["id"]]} if row["id"] in worked else out


def wire(
    space_id: str,
    name: str,
    sentence: str,
    rev: int,
    design: Design,
    asks: list[LabAsk],
    doing: list[LabDoing],
    rounds: int,
    tools: LabTools,
    *,
    last: LabRound | None = None,
    turn: LabRound | None = None,
    trouble: LabTrouble | None = None,
) -> Lab:
    areas, points = design["areas"], design["points"]
    here = {k for k, p in points.items() if alive(p)}
    worked, sep = sums.worked(design), sums.style(design, sentence)
    # an empty place for what is not sorted yet is no place
    loose = any(points[k]["area"] == LAB_LOOSE for k in here)
    out: list[LabOut] = [
        {"id": k, "name": row["name"], "why": row.get("why", "")}
        for rows in (areas, points)
        for k, row in rows.items()
        if not alive(row) and k != LAB_LOOSE
    ]
    lab: Lab = {
        "space_id": space_id,
        "name": name,
        "sentence": sentence,
        "rev": rev,
        "areas": [
            _bare(a, *_OURS, "at_rev") for k, a in areas.items() if alive(a) and (k != LAB_LOOSE or loose)
        ],
        "points": [_point(points[k], design, worked, sep) for k in points if k in here],
        "links": [
            _bare(x, "state", "stale")
            for x in design["links"].values()
            if alive(x) and x["point"] in here and x["on"] in here
        ],
        "clashes": [
            _bare(x, "state", "ask", "ways") for x in design["clashes"].values() if x["state"] == "open"
        ],
        "ideas": [cast("Any", i) for i in design["ideas"].values() if i["state"] == "open"],
        "out": out,
        "next": waits.waiting(design),
        "lacks": [{"id": k, "names": names} for k, names in lacks(design).items()],
        "asks": asks,
        "doing": doing,
        "rounds": rounds,
        "tools": tools,
    }
    if design["order"] is not None:
        lab["order"] = design["order"]
    if design["look"]:
        lab["look"] = design["look"]
    if last is not None:
        lab["last"] = last
    if turn is not None:
        lab["turn"] = turn
    if trouble is not None:
        lab["trouble"] = trouble
    return lab
