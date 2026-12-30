"""Puts right what a model got wrong in the form of a plan, before the door holds it against the schema.

A slip in form is no reason to end a talk or to have the whole plan written again: a suggestion nobody can
take is left out, a word that is on no list falls back to the plainest one, a sentence that is too long ends
earlier, and a question that cannot be asked is not asked. What is meant is never made up: a plan without a
title, or without anything the person gets, goes back to her. A plan that is right leaves here as it came."""

from __future__ import annotations

import copy
import math
import re
import textwrap
import typing
from collections.abc import Iterable
from typing import Any

from athena.buildup import plan as plans
from athena.buildup import rules
from athena.contracts import ASK_TEXT_MAX
from athena.contracts.buildup import (
    BUILDUP_SENTENCE_MAX,
    BUILDUP_TITLE_MAX,
    OPTION_LABEL_MAX,
    PART_LABEL_MAX,
    TWIN_WHY_MAX,
    ConditionOp,
    PartRole,
    PartSourceKind,
    ProfileExpertise,
    ProfileHorizon,
    ProfileRecurrence,
)

#: What a plan is taken for where she gave no such word, or one that is on no list.
USUAL = {"recurrence": "ongoing", "horizon": "weeks", "expertise": "novice"}
WORDS = {"recurrence": ProfileRecurrence, "horizon": ProfileHorizon, "expertise": ProfileExpertise}


def _clip(raw: Any, n: int) -> Any:
    if not isinstance(raw, str):
        return raw
    text = " ".join(raw.split())
    return text if len(text) <= n else textwrap.shorten(text, n, placeholder="…") or text[:n]


def _clips(d: dict[str, Any], sizes: dict[str, int]) -> None:
    for k, n in sizes.items():
        if k in d:
            d[k] = _clip(d[k], n)


def _slug(raw: Any) -> Any:
    if not isinstance(raw, str) or plans.ID.fullmatch(raw):
        return raw
    text = re.sub(r"[^a-z0-9_-]+", "-", raw.strip().lower()).strip("-_")
    text = text if text[:1].isalpha() else f"x{text}"
    return text[:32].rstrip("-_")


def _dicts(raw: Any) -> list[dict[str, Any]]:
    return [x for x in raw if isinstance(x, dict)] if isinstance(raw, list) else []


def _once(rows: list[dict[str, Any]], key: str) -> list[dict[str, Any]]:
    seen: dict[Any, dict[str, Any]] = {}
    for r in rows:
        r[key] = _slug(r.get(key))
        if isinstance(r[key], str):
            seen.setdefault(r[key], r)
    return list(seen.values())


def _lines(raw: Any) -> list[str]:
    lines = (
        [_clip(x, plans.TEXT_MAX) for x in raw if isinstance(x, str) and x.strip()]
        if isinstance(raw, list)
        else []
    )
    return lines[: plans.LINES_MAX]


def _when(d: dict[str, Any], seen: dict[str, set[Any]]) -> None:
    """Leaves only the conditions that something said before can meet."""
    if d.get("when") is None:
        d.pop("when", None)
        return
    kept = []
    for c in _dicts(d["when"]):
        c.update(question=_slug(c.get("question")), value=_slug(c.get("value")))
        if (
            c["question"] in seen
            and c["value"] in seen[c["question"]]
            and c.get("op") in typing.get_args(ConditionOp)
        ):
            kept.append(c)
    d["when"] = kept
    if not kept:
        del d["when"]


def _layout(d: dict[str, Any]) -> None:
    raw = d.get("layout")
    if raw is None:
        d.pop("layout", None)
        return
    raw = raw if isinstance(raw, dict) else {}
    whole = {k: v for k, v in raw.items() if k in ("w", "h", "order") and type(v) is int and 0 <= v <= 12}
    named = {
        k: _clip(v, plans.SHORT_MAX)
        for k, v in raw.items()
        if k in ("group", "at") and isinstance(v, str) and v.strip()
    }
    d["layout"] = {**whole, **named}
    if not d["layout"]:
        del d["layout"]


def _parts(raw: Any) -> list[dict[str, Any]]:
    out = _once(
        [p for p in _dicts(raw) if p.get("role") in typing.get_args(PartRole) and p.get("label")], "id"
    )
    for p in out:
        _clips(p, {"label": PART_LABEL_MAX, "detail": plans.TEXT_MAX})
        _layout(p)
        if p.get("kind") not in typing.get_args(PartSourceKind):
            p.pop("kind", None)
    return out[: plans.PARTS_MAX]


def _options(q: dict[str, Any], parts: Iterable[str]) -> list[dict[str, Any]]:
    there = set(parts)
    out = _once([o for o in _dicts(q.get("options")) if o.get("label")], "value")[: plans.OPTIONS_MAX]
    texts = dict.fromkeys(("detail", "says", "locked"), plans.TEXT_MAX)
    for o in out:
        _clips(o, {"label": OPTION_LABEL_MAX, "short": plans.SHORT_MAX, **texts})
        for k in ("short", *texts):  # an empty rule is no rule
            if not isinstance(o.get(k), str) or not o[k].strip():
                o.pop(k, None)
        for k in ("adds", "drops"):
            o[k] = [i for i in map(_slug, o[k]) if i in there] if isinstance(o.get(k), list) else []
        changes = []
        for c in _dicts(o.get("changes")):
            c["part"] = _slug(c.get("part"))
            _clips(c, {"label": PART_LABEL_MAX, "detail": plans.TEXT_MAX})
            _layout(c)
            if c["part"] in there and any(
                c.get(k) is not None for k in ("label", "detail", "layout", "gate")
            ):
                changes.append(c)
        o["changes"] = changes
        for k in ("adds", "drops", "changes"):
            if not o[k]:
                del o[k]
    return out


def _question(q: dict[str, Any], parts: Iterable[str]) -> bool:
    """Whether it can be asked, once it is put right."""
    _clips(q, {"ask": ASK_TEXT_MAX, "short": plans.SHORT_MAX, "statement": plans.TEXT_MAX})
    _clips(q, {"why": plans.TEXT_MAX, "because": plans.TEXT_MAX})
    q["options"] = _options(q, parts)
    if q.get("short") is None:
        q.pop("short", None)
    if q.get("module") not in rules.MODULES:
        q["module"] = "quality"
    if q.get("kind") not in plans.KINDS:
        q["kind"] = "choice" if len(q["options"]) >= plans.OPTIONS_MIN else "words"
    ends = q.get("ends")
    if q["kind"] == "scale" and not (
        isinstance(ends, list) and len(ends) == 2 and all(isinstance(e, str) and e.strip() for e in ends)
    ):
        q["kind"] = "choice"
    if q["kind"] == "scale":
        q["ends"] = [_clip(e, plans.SHORT_MAX) for e in ends or []]
    if q["kind"] == "assume" and not q.get("statement"):
        q["kind"] = "choice"
    q["why"] = q.get("why") or q.get("because")
    if not q.get("ask") or not q["why"]:
        return False
    if q["kind"] == "words":
        return True
    if len(q["options"]) < plans.OPTIONS_MIN:
        return False
    q["because"] = q.get("because") or q["why"]
    several = rules.many(q["kind"], q.get("material"))
    suggest = q.get("suggest")
    suggest = [suggest] if isinstance(suggest, str) else suggest if isinstance(suggest, list) else []
    values = [o["value"] for o in q["options"]]
    picked = [v for v in dict.fromkeys(map(_slug, suggest)) if v in values]
    for o in q["options"]:
        if not several:
            o.pop("required", None)
        elif o.get("required") is True and o["value"] not in picked:
            picked.append(o["value"])
    q["suggest"] = picked if several else (picked or values)[:1]
    return True


def _profile(raw: Any) -> dict[str, Any]:
    """What cannot be read counts as the highest: a lower number only ever loosens. With `sensitivity` under 2
    she may suppose something about health, money or children, at 0 passing it on is no lock, and every one
    of the five takes a question away that the person would have been asked."""
    out = dict(raw) if isinstance(raw, dict) else {}
    for name, (low, high) in plans.SCALES.items():
        v = out.get(name)
        read = isinstance(v, int | float) and not isinstance(v, bool) and math.isfinite(v) and v >= low
        out[name] = min(high, math.ceil(typing.cast("float", v))) if read else high
    for name, words in WORDS.items():
        said = out.get(name)
        said = said.strip().lower().replace("-", "_") if isinstance(said, str) else said
        out[name] = said if said in typing.get_args(words) else USUAL[name]
    evidence = out.get("evidence")
    evidence = [evidence] if isinstance(evidence, str) else evidence if isinstance(evidence, list) else []
    out["evidence"] = list(dict.fromkeys(e for e in evidence if isinstance(e, str))) or ["text"]
    return out


def mend(raw: Any) -> Any:
    if not isinstance(raw, dict):
        return raw
    d = copy.deepcopy(raw)
    d["parts"] = _parts(d.get("parts"))
    ids = [p["id"] for p in d["parts"]]
    asked = [q for q in _once(_dicts(d.get("questions")), "id") if _question(q, ids)]
    order = {m: i for i, m in enumerate(rules.MODULES)}
    seen: dict[str, set[Any]] = {}
    for q in sorted(asked, key=lambda q: order[q["module"]]):
        _when(q, seen)
        seen[q["id"]] = {o["value"] for o in q["options"]}
    for p in d["parts"]:
        _when(p, seen)
    d["questions"] = asked[: plans.QUESTIONS_MAX]
    _clips(d, {"title": BUILDUP_TITLE_MAX, "request": BUILDUP_SENTENCE_MAX, "domain": plans.SHORT_MAX})
    if not isinstance(d.get("domain"), str) or not d["domain"]:
        d.pop("domain", None)
    if isinstance(d.get("twin"), dict):
        _clips(d["twin"], {"why": TWIN_WHY_MAX})
    d["profile"] = _profile(d.get("profile"))
    for k in ("gates", "locks", "done"):
        d[k] = _lines(d.get(k))
    d["done"] = d["done"] or [p["label"] for p in d["parts"] if p["role"] == "output"][: plans.LINES_MAX]
    return d
