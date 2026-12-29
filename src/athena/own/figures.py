"""What a project's figures and lists are on a day, by its own rules (`own/rules.py`, the Python of
`pages/frame/rules.js`). Every reader takes them from here: the page's view, a report, another program."""

from __future__ import annotations

import logging
from typing import Any

from athena.contracts import OwnFigureValue, OwnListed, OwnSet, PageRecord, Phrase
from athena.own import rules, spoken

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
    now = rules.figures(own, _rows(records), day)
    told = {r["key"]: r["fields"].get("value") for r in records if r["kind"] == "value"}
    single = {f["key"]: f.get("value") for f in now.values() if f["of"] is None}
    language = own.get("language", "")
    for f in now.values():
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
        near = spoken.said(own, f["key"], told, {**single, f["key"]: f.get("value")})
        if near:  # the exact one stays in `value`; whoever says it takes this one
            one["said"] = {"n": near.n, "about": spoken.word(language) if near.about else ""}
            words = words and spoken.put(words, "n", "{n}", near.about, language)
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


def _rows(records: list[PageRecord]) -> list[dict[str, Any]]:
    return [rules.of_row(r) for r in records]


def _worded(states: Any, value: Any) -> str | None:
    """The sentence that is true now, {n} still in it: the window writes the number as the page does."""
    said = rules.worded(states, value)
    return str(said["words"]) if said else None
