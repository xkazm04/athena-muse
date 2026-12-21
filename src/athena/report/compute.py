"""Every number on the report, computed from records. The model's spec only says what to count; a block's
value is read here from the latest revisions, so a figure always traces to a records query.

A count of nothing is a real `count: 0`; a sum or a last reading over no records is absent (the key is
omitted), never 0.

A figure carries its unit (ADR 0042): a money field's currency, or a stat's `unit`. A sum or a series
adds or draws one unit only: figures in two units (euros and dollars, views and percent) give no value
rather than a mixed one, and money beside figures with no unit is never assumed to share its currency.
The value then names its unit (`unit`); a last reading names its own."""

from __future__ import annotations

from typing import Any

from athena.contracts import Binding, Block, BlockValue, Card, RecordItem, SeriesPoint, StageCount
from athena.money import CURRENCIES
from athena.records.store import Records
from athena.report import vocab


def _matches(item: RecordItem, filt: dict[str, Any]) -> bool:
    body = item["body"]
    for field, want in filt.items():
        if want is None:
            if field in body:
                return False
        elif field not in body or body[field] != want:
            return False
    return True


def matching(records: Records, space_id: str, binding: Binding) -> list[RecordItem]:
    """The latest revision of every key of the bound kind that passes the filter, newest first."""
    items = records.latest(space_id, binding["kind"])
    filt = binding.get("filter") or {}
    return [i for i in items if _matches(i, filt)]


def _when(item: RecordItem) -> str:
    """When a reading was taken: a stat's `measured_at`, else when the revision was written."""
    measured = item["body"].get("measured_at")
    return measured if isinstance(measured, str) and measured else item["created"]


def _number(raw: Any) -> float | None:
    if isinstance(raw, bool) or not isinstance(raw, int | float):
        return None
    return float(raw)


def _count(records: Records, space_id: str, binding: Binding) -> int:
    if not binding.get("filter"):
        return records.count(space_id, binding["kind"])  # every key, past the page cap
    return len(matching(records, space_id, binding))


def figure(item: RecordItem, field: str) -> tuple[float, str | None] | None:
    """(figure, its unit) of one record's field, or None when the field holds no figure. Money is
    `{amount, currency}`; a stat's `value` is in its `unit` (None when it names none)."""
    raw = item["body"].get(field)
    if isinstance(raw, dict):
        amount, currency = _number(raw.get("amount")), raw.get("currency")
        if amount is None or not isinstance(currency, str):
            return None
        return amount, currency
    v = _number(raw)
    if v is None:
        return None
    unit = item["body"].get("unit") if field == "value" else None
    return v, unit if isinstance(unit, str) and unit else None


def one_unit(units: list[str | None]) -> tuple[bool, str | None]:
    """(whether these figures may be added or drawn together, their unit). Two known units never mix,
    and a currency beside figures with no unit is never assumed to be theirs."""
    known = {u for u in units if u is not None}
    if len(known) > 1:
        return False, None
    unit = next(iter(known), None)
    if unit in CURRENCIES and None in units:
        return False, None
    return True, unit


def _numbers(records: Records, space_id: str, binding: Binding) -> list[tuple[str, float, str | None]]:
    """(when, figure, unit) of each matching record whose field holds a figure, oldest first."""
    field = binding.get("field", "")
    out = []
    for item in matching(records, space_id, binding):
        found = figure(item, field)
        if found is not None:
            out.append((_when(item), found[0], found[1]))
    out.sort(key=lambda p: p[0])
    return out


def _items(records: Records, space_id: str, block: Block) -> list[RecordItem]:
    binding = block.get("binding")
    if binding is None:
        return []
    items = matching(records, space_id, binding)
    if block["kind"] == "thread":
        items.sort(key=lambda i: str(i["body"].get("last_at") or i["created"]), reverse=True)
    else:
        items.sort(key=lambda i: i["created"], reverse=True)
    return items[: int(block["config"].get("limit", vocab.ITEMS_MAX))]


def value(records: Records, space_id: str, block: Block, cards: list[Card]) -> BlockValue:
    kind = block["kind"]
    binding = block.get("binding")
    out: BlockValue = {}
    if kind == "cards":
        out["cards"] = [c for c in cards if c["space_id"] == space_id and c["state"] == "waiting"]
    elif kind == "pipeline":
        stages: list[StageCount] = []
        for stage in block["config"].get("stages", []):
            stages.append({"label": stage["label"], "count": _count(records, space_id, stage["binding"])})
        out["stages"] = stages
    elif kind in ("queue", "list", "thread"):
        out["items"] = _items(records, space_id, block)
    elif binding is not None and kind in ("stat", "trend"):
        agg = binding.get("agg", "series" if kind == "trend" else "count")
        if agg == "count":
            out["count"] = _count(records, space_id, binding)
        elif agg == "series":
            drawn = _numbers(records, space_id, binding)[-vocab.SERIES_MAX :]
            ok, unit = one_unit([u for _, _, u in drawn])
            if ok:  # two units are never drawn as one line
                points: list[SeriesPoint] = [{"t": t, "v": v} for t, v, _ in drawn]
                out["series"] = points
                if unit is not None:
                    out["unit"] = unit
        else:
            figures = _numbers(records, space_id, binding)
            if figures and agg == "last":  # no records: the value is absent, never 0
                out["value"] = figures[-1][1]
                if figures[-1][2] is not None:
                    out["unit"] = figures[-1][2]
            elif figures:
                ok, unit = one_unit([u for _, _, u in figures])
                if ok:  # two units are never added
                    out["value"] = sum(v for _, v, _ in figures)
                    if unit is not None:
                        out["unit"] = unit
    return out
