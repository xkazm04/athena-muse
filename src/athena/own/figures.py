"""What a project's figures and lists are on a day, by its own rules (`own/rules.py`, the Python of
`pages/frame/rules.js`). Every reader takes them from here: the page's view, a report, another program."""

from __future__ import annotations

import logging
from collections.abc import Mapping
from typing import Any, cast

from athena.contracts import OwnFigureValue, OwnListed, OwnSet, PageRecord, Phrase
from athena.own import rules

log = logging.getLogger(__name__)

#: Why a rule's answer is not known, in a sentence of ours; whatever else stands there is hers (`none`).
WHY = {
    "not told yet": "own.why.untold",
    "there is none": "own.why.none",
    "nothing of it is known yet": "own.why.nothing",
    "a part of it is not known": "own.why.part",
    "no day yet": "own.why.day",
    "it would be divided by nothing": "own.why.divided",
    "it has no rule": "own.why.rule",
    "it cannot be worked out": "own.why.rule",
}


_UNTOLD = " is not told yet"


def why_code(why: str) -> Phrase | None:
    """The sentence of ours for a reason the rules give; None for one that is hers."""
    if why in WHY:
        return {"code": WHY[why], "values": {}}
    if why.endswith(_UNTOLD):
        return {"code": "own.why.untold_of", "values": {"what": why.removesuffix(_UNTOLD)}}
    return None


def figures(own: OwnSet, records: list[PageRecord], day: str) -> list[OwnFigureValue]:
    """Every figure of the set on that day, one for each record where its rule says so; one that cannot be
    known says why and has no value."""
    states = {f["key"]: f.get("states") for f in own["figures"]}
    out: list[OwnFigureValue] = []
    for f in rules.figures(own, _rows(records), day).values():
        if "error" in f:  # refused before it is kept (`own/check.py`): nobody should ever see one
            log.warning("a figure of a project's own cannot be worked out")
        one: OwnFigureValue = {
            "id": f["id"],
            "key": f["key"],
            "missing": f["missing"],
            "assumed": f["assumed"],
            "records": f["records"],
        }
        if f["of"] is not None:
            one["of"] = f["of"]
        for part in ("value", "told", "day", "since", "parts"):
            if part in f:
                one[part] = f[part]
        why = f.get("why")
        if "value" not in f and why:
            if phrase := why_code(why):
                one["why_code"] = phrase
            else:
                one["why"] = why
        words = _worded(states[f["key"]], f.get("value"))
        if words:
            one["in_words"] = words
        out.append(one)
    return out


def lists(own: OwnSet, records: list[PageRecord], day: str) -> list[OwnListed]:
    """Who or what stands on every list on that day, in its order."""
    held_ = _rows(records)
    work, unsure = rules.lists(own, held_, day), rules.unsure(own, held_, day)
    out: list[OwnListed] = []
    for x in own["lists"]:
        held = work[x["key"]]
        one: OwnListed = {"key": x["key"], "records": []}
        if "days" in x:
            one["days"] = held
        else:
            one["records"] = [f"{r['kind']}:{r['key']}" for r in held]
        words = _worded(x.get("states"), None if x["key"] in unsure else len(held))
        if words:
            one["in_words"] = words
        out.append(one)
    return out


def passed(own: OwnSet, records: list[PageRecord], day: str) -> list[str]:
    """ "kind:key" of the records whose day is behind them and that nobody was asked about yet."""
    return rules.passed(own, _rows(records), day)


def stands(own: OwnSet, record: PageRecord, field: str, day: str) -> dict[str, Any]:
    """How something that comes again stands on that day: `how` ("open", "away", "done", "over", "late",
    "today", "moved" or "coming"), and `day`, `since`, `missed`, `instead`, `on` where they say something."""
    fields = next((k["fields"] for k in own["kinds"] if k["key"] == record["kind"]), [])
    found = next((f for f in fields if f["key"] == field and f["type"] == "rhythm"), None)
    if found is None:
        return {"how": "open"}
    held = rules.stands(cast(Mapping[str, Any], found), rules.of_row(record), day)
    return {"how": held.pop("state"), **held}


def _rows(records: list[PageRecord]) -> list[dict[str, Any]]:
    return [rules.of_row(r) for r in records]


def _worded(states: Any, value: Any) -> str | None:
    """The sentence that is true now, {n} still in it: the window writes the number as the page does."""
    said = rules.worded(states, value)
    return str(said["words"]) if said else None
