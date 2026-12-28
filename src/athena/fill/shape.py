"""What a project keeps, as the calls that fill it are told it, and which of what they answer has a place
there."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from typing import Any

from athena.contracts import OwnSet
from athena.own import rules
from athena.own.kinds import KEY_MAX

_BESIDE = ("last", "next", "until", "paused")
Fields = Mapping[str, Mapping[str, Any]]


def kinds(own: OwnSet) -> dict[str, Mapping[str, Any]]:
    """The kinds something may be put into, by key."""
    return {k["key"]: k for k in own["kinds"] if not k.get("retired")}


def fields(own: OwnSet, kind: str, key: str) -> Fields:
    """What a record of that kind can hold; of a value, the one thing it holds. Empty where there is none."""
    if kind == "value":
        found = next((v for v in own["values"] if v["key"] == key), None)
        return {"value": {**found}} if found else {}
    there = kinds(own).get(kind)
    return {f["key"]: f for f in there["fields"] if not f.get("retired")} if there else {}


def title(own: OwnSet, kind: str) -> str:
    return "value" if kind == "value" else str(kinds(own).get(kind, {}).get("title", ""))


def named(own: OwnSet, kind: str, key: str, held: Mapping[str, Any]) -> str:
    """What a record is called where somebody reads it; a value is called by its label."""
    if kind == "value":
        return str(next((v["label"] for v in own["values"] if v["key"] == key), key))
    return str(held.get(title(own, kind)) or key.replace("-", " "))


def _line(f: Mapping[str, Any]) -> str:
    more = f" to {f['kind']}" if f.get("kind") else ""
    more += f", {f['unit']}" if f.get("unit") else ""
    more += f": {', '.join(f['choices'])}" if f.get("choices") else ""
    if f["type"] == "rhythm":
        beside = ", ".join(f"{b} = {f[b]}" for b in _BESIDE if f.get(b))
        more += f", counted from {beside or 'nothing yet'}"
    more += f', holds "{f["start"]}" until somebody says otherwise' if f.get("start") else ""
    return f"{f['key']} = {f['label']} ({f['type']}{more})"


def told(own: OwnSet) -> str:
    """The kinds and values, and what is counted with them."""
    values = "\n".join(f"- {_line(v)}" for v in own["values"]) or "- nothing"
    held = "\n".join(
        f"- {k['key']} = {k['name']}, called by its {k['title']}: "
        + "; ".join(_line(f) for f in k["fields"] if not f.get("retired"))
        for k in kinds(own).values()
    )
    says = "\n".join(f"- {f['says']}" for f in own["figures"]) or "- nothing"
    return (
        f"What holds for the whole project (values):\n{values}\n\nWhat the page looks after:\n{held}\n\n"
        f"The figures it works out:\n{says}"
    )


def fits(field: Mapping[str, Any], v: Any, keys: Iterable[str]) -> tuple[Any, str]:
    """The value as the field keeps it, or None and what is wrong with it."""
    from athena.errors import ApiError
    from athena.own import values

    try:
        return values.clean(field, v, set(keys), str(field["key"])), ""
    except ApiError as e:
        return None, e.reason


def key_of(raw: Any) -> str:
    """The key of a record as it can be kept, "" where there is none."""
    key = " ".join(str(raw or "").split())
    return key if key and len(key) <= KEY_MAX and key.isprintable() else ""


def empty(v: Any) -> bool:
    return rules.empty(v)
