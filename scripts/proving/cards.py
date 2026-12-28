"""The people: one card each (`people/*.json`), and what holds on their card on a given day.

Days are counted from the first day of a run (day 0). `{+12}` in a card's words is that day written out, so a
card never grows old. What a card's fields mean is told in docs/features/proving.md."""

from __future__ import annotations

import hashlib
import json
import re
from datetime import date, timedelta
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
PEOPLE = HERE / "people"
AREAS = ("work", "family", "health", "learning", "making", "community")
_DAY = re.compile(r"\{\+(\d+)\}")

Card = dict[str, Any]
Fact = dict[str, Any]


def written(day: date) -> str:
    """A day as people say it: 9 January."""
    return f"{day.day} {day:%B}"


def _render(value: Any, day0: date) -> Any:
    if isinstance(value, str):
        return _DAY.sub(lambda m: written(day0 + timedelta(days=int(m.group(1)))), value)
    if isinstance(value, list):
        return [_render(v, day0) for v in value]
    if isinstance(value, dict):
        return {k: _render(v, day0) for k, v in value.items()}
    return value


def _dated(fact: Fact, day0: date) -> Fact:
    if fact["kind"] == "date":
        return {**fact, "value": (day0 + timedelta(days=int(fact["value"]))).isoformat()}
    return fact


def on(card: Card, day0: date) -> Card:
    """The card with its days written out."""
    out: Card = _render(card, day0)
    out["facts"] = [_dated(f, day0) for f in out["facts"]]
    out["change"] = _dated(out["change"], day0)
    for how in ("slip", "mind"):
        if how in out["temper"]:
            out["temper"][how] = _dated(out["temper"][how], day0)
    return out


def load(folder: Path = PEOPLE, day0: date | None = None, only: list[str] | None = None) -> list[Card]:
    found = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(folder.glob("*.json"))]
    if only:
        missing = set(only) - {c["id"] for c in found}
        if missing:
            raise SystemExit(f"no card called {', '.join(sorted(missing))}")
        found = [c for c in found if c["id"] in only]
    return found if day0 is None else [on(c, day0) for c in found]


def digest(folder: Path = PEOPLE) -> str:
    """One hash over every card, whatever the line ends are."""
    h = hashlib.sha256()
    for p in sorted(folder.glob("*.json")):
        h.update(p.name.encode() + b"\0" + p.read_bytes().replace(b"\r\n", b"\n") + b"\0")
    return h.hexdigest()


def _over(fact: Fact, new: Fact) -> Fact:
    given: Fact = {k: new[k] for k in ("kind", "value", "say") if k in new}
    return {**fact, **given, "ways": new.get("ways", [])}


def fact_of(card: Card, fact_id: str) -> Fact:
    return next(f for f in card["facts"] if f["id"] == fact_id)


def holds(card: Card, day: int) -> dict[str, Fact]:
    """What is true at the end of that day (0 or 1), by id: a mind changes on day 0, a fact on day 1."""
    out = {f["id"]: f for f in card["facts"]}
    changes = [card["temper"].get("mind")] + ([card["change"]] if day >= 1 else [])
    for new in changes:
        if new:
            out[new["fact"]] = _over(out[new["fact"]], new)
    return out


def was(card: Card, day: int) -> dict[str, list[Fact]]:
    """The values that held once and do not on that day, by id."""
    now = holds(card, day)
    earlier = [{f["id"]: f for f in card["facts"]}] + ([holds(card, 0)] if day >= 1 else [])
    out: dict[str, list[Fact]] = {}
    for then in earlier:
        for k, f in then.items():
            if f["value"] != now[k]["value"] and f["value"] not in [o["value"] for o in out.get(k, [])]:
                out.setdefault(k, []).append(f)
    return out
