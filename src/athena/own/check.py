"""What cannot hold in a set, a line each, as she is told it: a field that is not there, a rule that cannot be
read, euros added to crowns. Nothing here asks a model, and nothing is mended silently."""

from __future__ import annotations

import re
from collections.abc import Iterator, Mapping
from typing import Any

from athena.contracts import (
    OWN_CHOICES_MAX,
    OWN_FIELDS_MAX,
    OWN_FIGURES_MAX,
    OWN_KINDS_MAX,
    OWN_LISTS_MAX,
    OWN_READINGS_MAX,
    OWN_RESERVED,
    OwnSet,
)
from athena.errors import ApiError
from athena.own import rules, uses
from athena.pages import bodies

#: A key stands in "kind:key", in "kind.field" and in the page's code.
KEY = re.compile(r"[a-z][a-z0-9_]{0,39}")
REGION = re.compile(r"[A-Z]{2}(-[A-Z0-9]{1,3})?")
#: A day nothing hangs on, to read the rules on.
A_DAY = "2027-01-11"


def faults(own: OwnSet) -> list[str]:
    """What is wrong in the set; empty when it can be kept."""
    try:
        bodies.check(OwnSet, own, "the set")
    except ApiError as e:
        return [e.reason]
    return list(dict.fromkeys([*_named(own), *_kinds(own), *_values(own), *_lists(own), *_rules(own)]))


def _named(own: OwnSet) -> Iterator[str]:
    many: tuple[tuple[str, Any, int], ...] = (
        ("kinds", own["kinds"], OWN_KINDS_MAX),
        ("figures", own["figures"], OWN_FIGURES_MAX),
        ("lists", own["lists"], OWN_LISTS_MAX),
        ("values", own["values"], OWN_FIELDS_MAX),
        ("readings", own.get("readings", []), OWN_READINGS_MAX),
    )
    for what, them, most in many:
        if len(them) > most:
            yield f"there are {len(them)} {what}; at most {most} are kept"
        if what != "readings":
            yield from _keys(f"the {what}", [x["key"] for x in them])
    if "region" in own and not REGION.fullmatch(own["region"]):
        yield f'the region is a country\'s two letters ("CZ"), not "{own["region"][:20]}"'
    there = {x["key"] for x in (*own["figures"], *own["lists"])}
    for r in own.get("readings", []):
        for key in r["changes"]:
            if key not in there:
                yield f'the reading of "{r["word"]}" changes "{key}", and there is no such figure or list'


def _keys(where: str, keys: list[str]) -> Iterator[str]:
    for key in keys:
        if not KEY.fullmatch(key):
            yield f'{where}: "{key[:40]}" is no key; small letters, figures and _, at most 40'
        if keys.count(key) > 1:
            yield f'{where}: "{key}" stands there twice'


def _field(where: str, f: Mapping[str, Any]) -> Iterator[str]:
    """What a field and a value have in common."""
    if f["type"] == "money" and not f.get("unit"):
        yield f"{where} is money and names no currency"
    choices = f.get("choices") or []
    if f["type"] == "choice" and not choices:
        yield f"{where} is a choice of nothing"
    if len(choices) > OWN_CHOICES_MAX:
        yield f"{where} has {len(choices)} choices; at most {OWN_CHOICES_MAX}"
    if "start" in f and f["start"] not in choices:
        yield f'{where} starts as "{f["start"]}", which is none of its choices'


def _type(fields: Mapping[str, Mapping[str, Any]], key: Any) -> Any:
    return fields[key]["type"] if key in fields else None


def _kinds(own: OwnSet) -> Iterator[str]:
    kinds = {k["key"]: k for k in own["kinds"]}
    for k in own["kinds"]:
        name = f'kind "{k["key"]}"'
        fields: dict[str, Mapping[str, Any]] = {f["key"]: f for f in k["fields"]}
        if k["key"] == "value":
            yield 'no kind is called "value"'
        if len(k["fields"]) > OWN_FIELDS_MAX:
            yield f"{name} has {len(k['fields'])} fields; at most {OWN_FIELDS_MAX}"
        yield from _keys(f"{name}, its fields", [f["key"] for f in k["fields"]])
        if k["title"] not in fields:
            yield f'{name}: "{k["title"]}" names its records, and there is no such field'
        for old in k.get("was", []):
            if old in kinds:
                yield f'{name} was "{old}", and there is a kind of that name'
        for f in k["fields"]:
            where = f'{name}, "{f["key"]}"'
            yield from _field(where, f)
            if f["key"] in OWN_RESERVED:
                yield f"{where}: that word is taken; call the field something else"
            if f["type"] in ("link", "links") and f.get("kind") not in kinds:
                yield f'{where} points to "{f.get("kind", "")}", and there is no such kind'
            for old in f.get("was", []):
                if old in fields:
                    yield f'{where} was "{old}", and there is a field of that name'
            for word, kind in uses.BESIDE.items():
                beside = f.get(word)
                if beside is None:
                    continue
                if f["type"] != "rhythm":
                    yield f"{where} is no rhythm and has no {word}"
                elif _type(fields, beside) != kind:
                    yield f'{where}: {word} is a field of the same kind, a {kind}, and "{beside}" is none'
        if "done" in k and _type(fields, k["done"]) not in ("yes_no", "day"):
            yield f'{name}, done: "{k["done"]}" is no yes or no and none of its days'
        if "passed" in k:
            asked = k["passed"]
            if any(f["type"] == "rhythm" for f in k["fields"]):
                yield f"{name} comes again, so nobody is asked what came of its day (passed)"
            if _type(fields, asked["day"]) != "day":
                yield f'{name}, passed: "{asked["day"]}" is none of its days'
            if _type(fields, asked["field"]) not in ("yes_no", "choice"):
                yield f'{name}, passed: "{asked["field"]}" is no yes or no and no choice'


def _values(own: OwnSet) -> Iterator[str]:
    for v in own["values"]:
        if v["type"] in ("link", "links"):
            yield f'value "{v["key"]}": a value points to no record'
        yield from _field(f'value "{v["key"]}"', v)


def _lists(own: OwnSet) -> Iterator[str]:
    work = rules._Work(own, [], A_DAY)
    for x in own["lists"]:
        try:
            work.listed(x["key"])
        except rules.Unread as e:
            yield f'list "{x["key"]}": {e}'
        except Exception:  # what stands instead of a rule can be anything
            yield f'list "{x["key"]}": {rules.UNREAD}'
        for where, kind in _wheres(x):
            yield from _choices(own, f'list "{x["key"]}"', kind, where)


def _wheres(x: Mapping[str, Any]) -> Iterator[tuple[Any, str]]:
    if "days" in x:
        for held in x["unless"]:
            yield held.get("where", []), str(held["on"]).partition(".")[0]
    else:
        yield x.get("where", []), x["kind"]


def _rules(own: OwnSet) -> Iterator[str]:
    for f in rules.figures(own, [], A_DAY).values():
        if "error" in f:
            yield f'figure "{f["key"]}": {f["error"]}'
    units = _Units(own)
    for figure in own["figures"]:
        where = f'figure "{figure["key"]}"'
        for kind, conditions in _conditions(figure["rule"]):
            yield from _choices(own, where, kind, conditions)
        yield from units.of(figure, where)


def _conditions(rule: Any) -> Iterator[tuple[str, Any]]:
    """(the kind asked of, its conditions) of every part of a rule."""
    if isinstance(rule, list):
        for x in rule:
            yield from _conditions(x)
    if not isinstance(rule, dict):
        return
    if "where" in rule:
        kind = next((rule[h] for h in ("count", "sum", "from", "own", "falls") if h in rule), None)
        if isinstance(kind, str):
            yield kind.partition(".")[0], rule["where"]
    for head, x in rule.items():
        if head not in ("where", "of"):
            yield from _conditions(x)


def _end(own: OwnSet, kind: str, path: Any) -> Mapping[str, Any] | None:
    """The field a path ends in; None for a key, and where the rules find fault with it themselves."""
    kinds: dict[str, dict[str, Mapping[str, Any]]] = {
        k["key"]: {f["key"]: f for f in k["fields"]} for k in own["kinds"]
    }
    steps = str(path).split(".")
    if len(steps) > 1 and steps[0] == kind and kind not in kinds.get(kind, {}):
        steps = steps[1:]
    at = kind
    found: Mapping[str, Any] | None = None
    for step in steps:
        found = kinds.get(at, {}).get(step)
        if found is None:
            return None
        at = found.get("kind", "")
    return found


def _choices(own: OwnSet, where: str, kind: str, conditions: Any) -> Iterator[str]:
    """A choice nobody can make would leave a list empty for ever, and nobody would know why."""
    for c in conditions if isinstance(conditions, list) else []:
        if not isinstance(c, dict):
            continue
        if "any" in c:
            yield from _choices(own, where, kind, c["any"])
        said = c.get("field")
        if isinstance(said, list):
            for one in said:
                yield from _choices(own, where, kind, [{**c, "field": one}])
            continue
        f = _end(own, kind, said)
        if not f or f["type"] != "choice":
            continue
        for ask in ("is", "is_not"):
            wanted = c.get(ask)
            for x in wanted if isinstance(wanted, list) else [wanted] if ask in c else []:
                if not rules.empty(x) and x not in f["choices"]:
                    yield f'{where}: "{x}" is no choice of "{c["field"]}" ({", ".join(f["choices"])})'


class _Units:
    """In what each rule is counted, to find where two measures are added. "" is a bare number, which goes
    with everything; None is not known, and nothing is said about it."""

    def __init__(self, own: OwnSet) -> None:
        self.own = own
        self.figures = {f["key"]: f for f in own["figures"]}
        self.values = {v["key"]: v for v in own["values"]}
        self.lists = {x["key"] for x in own["lists"]}
        self.wrong: list[str] = []

    def of(self, figure: Any, where: str) -> Iterator[str]:
        self.wrong = []
        unit, said = self.rule(figure["rule"], (figure["key"],)), figure.get("unit", "")
        yield from (f"{where}: {w}" for w in self.wrong)
        if unit and unit.startswith("$") and re.fullmatch(r"[A-Z]{3}", said) and said != unit[1:]:
            yield f"{where} says {said} and is counted in {unit[1:]}"

    @staticmethod
    def told(f: Mapping[str, Any] | None) -> str | None:
        if f is None:
            return None
        if f["type"] == "money":
            return "$" + str(f.get("unit", "")).upper()
        if f["type"] == "number":
            return str(f.get("unit", "")).strip().casefold().rstrip("s")
        return None

    def path(self, kind: Any, path: Any) -> str | None:
        return self.told(_end(self.own, str(kind), path))

    def product(self, units: list[str | None]) -> str | None:
        """12 of something x 40 crowns each are crowns. Weeks x 7 are days: any other unit is not known."""
        money = [u for u in units if u and u.startswith("$")]
        if len(money) == 1:
            return money[0]
        return "" if all(u == "" for u in units) else None

    def rule(self, r: Any, seen: tuple[str, ...]) -> str | None:
        if isinstance(r, str):
            if r not in self.figures or r in seen:
                return None
            return self.rule(self.figures[r]["rule"], (*seen, r))
        if not isinstance(r, dict):
            return ""
        if "value" in r:
            return self.told(self.values.get(str(r["value"])))
        if "told" in r:
            unit, since = self.told(self.values.get(str(r["told"]))), r.get("since")
            return self.together([unit, self.rule(since, seen)], "told and since")
        if "own" in r:
            kind, _, path = str(r["own"]).partition(".")
            return self.path(kind, path)
        if "sum" in r:
            return self.product([self.path(r["sum"], p) for p in _many(r.get("of"))])
        if "pick" in r:
            return self.path(r.get("from"), r.get("take", r.get("of")))
        if "days_to" in r:
            return "day"
        if "count" in r or "list" in r or "falls" in r:
            return ""
        for op in ("plus", "minus"):
            if op in r:
                return self.together([self.rule(x, seen) for x in _many(r[op])], op)
        if "times" in r:
            return self.product([self.rule(x, seen) for x in _many(r["times"])])
        if "divide" in r:
            return self.shared([self.rule(x, seen) for x in _many(r["divide"])])
        return None

    def together(self, units: list[str | None], op: str) -> str | None:
        known = list(dict.fromkeys(u for u in units if u))
        if len(known) > 1:
            names = " and ".join(u[1:] if u.startswith("$") else u for u in known)
            self.wrong.append(f"{op} takes {names} together, which are two measures")
            return None
        return None if None in units else known[0] if known else ""

    @staticmethod
    def shared(units: list[str | None]) -> str | None:
        first, rest = (units[0], units[1:]) if units else (None, [])
        if first is None or None in rest:
            return None
        if all(u == "" for u in rest):
            return first if first == "" or first.startswith("$") else None
        return "" if rest == [first] else None


def _many(x: Any) -> list[Any]:
    return x if isinstance(x, list) else []
