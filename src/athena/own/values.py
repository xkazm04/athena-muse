"""One value as its field keeps it: a figure somebody typed as "12.5", a day, a choice, the key of another
record. What does not belong in the field is refused in words that name it."""

from __future__ import annotations

from collections.abc import Collection, Mapping
from typing import Any

from athena.contracts import TEXT_MAX
from athena.errors import ApiError
from athena.own import rules

#: The most links or numbers one field holds.
MANY_MAX = 200


def _number(v: Any) -> Any:
    """What a person types where a number stands: "12.5" is one, "about ten" is not."""
    if not isinstance(v, str):
        return v
    said = rules.number(v)
    return v if said != said else rules.plain(said)


def _key(v: Any, kind: str) -> Any:
    """The other record's key, alone, also when it came as "kind:key"."""
    return v.strip().removeprefix(f"{kind}:") if isinstance(v, str) else v


def clean(field: Mapping[str, Any], v: Any, keys: Collection[str], name: str) -> Any:
    """`v` as the field keeps it, None when it is empty. `keys`: "kind:key" of every record there is, with
    those written in the same act; `name`: how a refusal calls the field."""
    if isinstance(v, str):
        v = v.strip()
    if rules.empty(v):
        return None
    kind = field["type"]
    if kind in ("number", "money"):
        v = _number(v)
    elif kind == "numbers" and isinstance(v, list):
        v = [_number(x) for x in v]
    elif kind == "yes_no" and v in ("yes", "no"):
        v = v == "yes"
    elif kind == "link":
        v = _key(v, field.get("kind", ""))
    elif kind == "links":
        v = [_key(x, field.get("kind", "")) for x in (v if isinstance(v, list) else [v])]
        v = list(dict.fromkeys(x for x in v if isinstance(x, str))) if all(map(_is_text, v)) else v
    if kind in ("link", "links") and not all(map(_is_text, v if isinstance(v, list) else [v])):
        raise ApiError("bad_request", f"{name}: a link is the key of a record")
    if isinstance(v, str) and len(v) > TEXT_MAX:
        raise ApiError("bad_request", f"{name}: at most {TEXT_MAX} characters")
    if isinstance(v, list) and len(v) > MANY_MAX:
        raise ApiError("bad_request", f"{name}: at most {MANY_MAX} at once")
    for wrong in rules.misfit(field, v, keys):
        raise ApiError("bad_request", f"{name}: {wrong}")
    return v


def _is_text(v: Any) -> bool:
    return isinstance(v, str) and bool(v.strip())
