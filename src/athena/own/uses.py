"""What a set's rules look at: the fields and values without which a figure or a list would come out wrong.
A page is given only what its promise reads, so the promise names these too, whether she thought of it or
not."""

from __future__ import annotations

from collections.abc import Iterator, Mapping
from typing import Any, cast

from athena.contracts import OwnField, OwnFreeDays, OwnSet

#: The words of a rhythm that name a field beside it, and the type that field has.
BESIDE = {"last": "day", "next": "day", "until": "day", "begins": "day", "paused": "yes_no"}


def fields(own: OwnSet) -> dict[str, list[str]]:
    """Own kind -> its fields that a rule, a list or a passed day looks at, in the order the kind has them."""
    kinds = {k["key"]: {f["key"]: f for f in k["fields"]} for k in own["kinds"]}
    found: dict[str, set[str]] = {}
    for figure in own["figures"]:
        _rule(kinds, figure["rule"], found)
    for x in own["lists"]:
        if "days" in x:
            for held in cast(OwnFreeDays, x)["unless"]:
                kind = str(held["on"]).partition(".")[0]
                _path(kinds, kind, held["on"], found)
                _where(kinds, kind, held.get("where"), found)
        else:
            _where(kinds, x["kind"], x.get("where"), found)
            for order in x.get("order", []):
                for path in _many(order["by"]):
                    _path(kinds, x["kind"], path, found)
    for k in own["kinds"]:
        if k["key"] in found and "passed" in k:
            found[k["key"]] |= {k["passed"]["day"], k["passed"]["field"]} & kinds[k["key"]].keys()
    return {k: [f for f in kinds[k] if f in there] for k, there in found.items() if k in kinds}


def _rule(kinds: Mapping[str, Mapping[str, OwnField]], rule: Any, found: dict[str, set[str]]) -> None:
    if isinstance(rule, list):
        for x in rule:
            _rule(kinds, x, found)
    if not isinstance(rule, dict):
        return
    whole = next((rule[h] for h in ("own", "falls") if h in rule), None)
    kind = str(whole).partition(".")[0] if whole else next((rule[h] for h in _HEADS if h in rule), None)
    if isinstance(kind, str):
        found.setdefault(kind, set())
        of = rule.get("of", [])
        for path in [whole, rule.get("take"), rule.get("on"), rule.get("each"), *_many(of)]:
            _path(kinds, kind, path, found)
        _where(kinds, kind, rule.get("where"), found)
    for head, x in rule.items():
        if head not in ("where", "of"):
            _rule(kinds, x, found)


_HEADS = ("count", "sum", "from")


def _many(x: Any) -> list[Any]:
    return x if isinstance(x, list) else [x]


def _where(
    kinds: Mapping[str, Mapping[str, OwnField]], kind: str, where: Any, found: dict[str, set[str]]
) -> None:
    for c in where if isinstance(where, list) else []:
        if isinstance(c, dict):
            _where(kinds, kind, c.get("any"), found)
            days = [c[ask] for ask in ("before", "after") if isinstance(c.get(ask), dict)]
            for path in (p for x in (c, *days) for p in _many(x.get("field"))):
                _path(kinds, kind, path, found)


def _path(
    kinds: Mapping[str, Mapping[str, OwnField]], kind: str, path: Any, found: dict[str, set[str]]
) -> None:
    if not isinstance(path, str):
        return
    steps, at = path.split("."), kind
    if len(steps) > 1 and steps[0] == kind and kind not in kinds.get(kind, {}):
        steps = steps[1:]
    found.setdefault(kind, set())
    for step in steps:
        f = kinds.get(at, {}).get(step)
        if f is None:
            return
        found.setdefault(at, set()).add(step)
        if f["type"] == "rhythm":
            found[at] |= {f[b] for b in BESIDE if b in f}  # type: ignore[literal-required]
        at = f.get("kind", "")


def values(own: OwnSet) -> list[str]:
    """The keys of the values the rules count with."""

    def walk(x: Any) -> Iterator[str]:
        if isinstance(x, list):
            for one in x:
                yield from walk(one)
        elif isinstance(x, dict):
            yield from (x[h] for h in ("value", "told") if isinstance(x.get(h), str))
            for one in x.values():
                yield from walk(one)

    used = {*walk([f["rule"] for f in own["figures"]]), *walk(own["lists"])}
    return [v["key"] for v in own["values"] if v["key"] in used]
