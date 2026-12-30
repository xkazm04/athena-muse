"""Lists of changes on their way into a design (ADR 0101). Pure.

`lab/changes.py` makes one list. Here a list written beside others is fitted to what is there by now
(`homed`), and what makes one step of the person's together is put together: the ideas they took in their own
words, and what else they said (`taken`, then `followed`)."""

from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Any

from athena.contracts import LabWhat
from athena.lab import changes as lab
from athena.lab import sums
from athena.lab.changes import MAPS, Applied, Before, Design, alive

_KEY = re.compile(r"[^a-z0-9_]+")
#: Where a change names something that is there already. The `id` of a new area or point is its own.
_POINTS_AT = ("id", "area", "beside", "point", "on", "a", "b")
_AGED = ("areas", "points")  # the maps whose rows say when they last changed


def homed(design: Design, changes: Iterable[Any]) -> list[Any]:
    """The changes with an area that is there already taken as that area. Two questions written side by side
    often add the same one: the second is no fault, and what it puts there belongs to the first."""
    here = {a["name"].casefold(): k for k, a in design["areas"].items() if alive(a)}
    same: dict[str, str] = {}  # an area's id as written, without its "a_" -> the area that is there
    out: list[Any] = []
    for c in changes:
        if not isinstance(c, dict):
            out.append(c)
            continue
        if c.get("do") == "area_add" and isinstance(c.get("name"), str):
            there = here.get(" ".join(c["name"].split()).casefold())
            if there is not None:
                same[_bare(c.get("id"))] = there
                continue
        moved = {k: same[_bare(c[k])] for k in ("area", "beside") if _bare(c.get(k)) in same}
        out.append({**c, **moved} if moved else c)
    return out


def _bare(raw: Any) -> str:
    return _KEY.sub("_", str(raw or "").lower()).strip("_").removeprefix("a_")


def in_numbers(design: Design, changes: list[Any], sentence: str = "") -> list[Any]:
    """The changes as a person reads them: with a number for each brace, as it would be once they are made."""
    if not any(isinstance(c, dict) and sums.braced(str(c.get("text", ""))) for c in changes):
        return changes
    made = lab.apply(design, homed(design, changes), "offer", 0)
    now, sep = sums.worked(made.design), sums.style(made.design, sentence)
    return [
        {**c, "text": sums.filled(lab.given(c["text"], made.ids), made.design, now, sep)}
        if isinstance(c, dict) and isinstance(c.get("text"), str)
        else c
        for c in changes
    ]


def renamed(changes: Iterable[Any], ids: dict[str, str]) -> list[Any]:
    """The changes with each id that another list wrote as the id it was given there."""
    out: list[Any] = []
    for c in changes:
        if isinstance(c, dict):
            fields = _POINTS_AT[1:] if str(c.get("do")).endswith("_add") else _POINTS_AT
            c = {**c, **{k: lab.given(c[k], ids) for k in ("sum", "text") if k in c}}
            c = {**c, **{k: ids[c[k]] for k in fields if isinstance(c.get(k), str) and c[k] in ids}}
        out.append(c)
    return out


def taken(design: Design, ideas: Iterable[dict[str, Any]], rev: int) -> Applied:
    """The design with these ideas of hers, one after another, each as if it was taken by itself: never over
    what changed since it was written."""
    made = Applied(design, [], {})
    for idea in ideas:
        wanted = homed(made.design, idea["changes"])
        made = joined(made, lab.apply(made.design, wanted, "idea", rev, basis_rev=idea["basis_rev"]))
    return made


def followed(
    first: Applied, changes: Iterable[Any], rev: int, *, basis_rev: int, settles: str | None = None
) -> Applied:
    """What the person said beside the ideas they took (`first`), made after those and over them, as one
    step. Their words knew these ideas, so for them a row counts as old as it was before."""
    rows = [(name, key, was) for name in _AGED for key, was in first.before.get(name, {}).items()]
    design = {**first.design, **{name: dict(first.design[name]) for name in _AGED}}
    for name, key, was in rows:
        design[name][key] = {**design[name][key], "at_rev": was["at_rev"] if was else basis_rev}
    wanted = homed(design, renamed(changes, first.ids))
    made = lab.apply(design, wanted, "words", rev, basis_rev=basis_rev, settles=settles)
    for name, key, _ in rows:
        row = made.design[name][key]
        row["at_rev"] = max(row["at_rev"], first.design[name][key]["at_rev"])
    return joined(first, made)


def joined(first: Applied, then: Applied) -> Applied:
    """Two lists made one after the other, told and taken back as one."""
    before: Before = dict(then.before)
    for name, was in first.before.items():  # what was there before the first of them
        before[name] = {**then.before.get(name, {}), **was} if name in MAPS else was
    what: dict[str, LabWhat] = {c["id"]: c["what"] for c in first.changed}
    for c in then.changed:  # as within one list: what is new stays new, unless it left or clashes
        had = what.get(c["id"])
        weak = c["what"] == "shaken" or (had == "new" and c["what"] in ("changed", "kept"))
        if had is None or not weak:
            what[c["id"]] = c["what"]
    return Applied(
        then.design,
        [{"id": k, "what": w} for k, w in what.items()],
        before,
        [*first.dropped, *then.dropped],
        {**then.ids, **first.ids},
    )
