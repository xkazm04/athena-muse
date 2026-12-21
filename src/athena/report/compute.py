"""Every number on the report, computed from records. The model's spec only says what to count; a block's
value is read here from the latest revisions, so a figure always traces to a records query.

A count of nothing is a real `count: 0`; a sum or a last reading over no records is absent (the key is
omitted), never 0. So is a range, a distribution or a cost at stake (ADR 0046): uncertainty is drawn
from the records' own figures, and none means no value.

A figure carries its unit (ADR 0042): a money field's currency, or a stat's `unit`. A sum or a series
adds or draws one unit only: figures in two units (euros and dollars, views and percent) give no value
rather than a mixed one, and money beside figures with no unit is never assumed to share its currency.
The value then names its unit (`unit`); a last reading names its own.

Requests and promises are overdue by computation, never by a kept field: `overdue` and `days_overdue`
are pure functions of a body and the time passed in, and a block reads them as if they were fields
(`{"overdue": true}` as a filter, `days_overdue` as a figure in days). A due date without a time is
due by the end of that day in UTC.

Readings, conversations and rows are put in order by the instant their time names, never by its text
(ADR 0061): `10:00+02:00` is earlier than `09:30Z`."""

from __future__ import annotations

import statistics
from datetime import datetime, timedelta
from typing import Any

from athena import clock
from athena.contracts import (
    BINS_DEFAULT,
    BinCount,
    Binding,
    Block,
    BlockValue,
    Card,
    RangeValue,
    RecordItem,
    SeriesPoint,
    SideCost,
    StageCount,
)
from athena.money import CURRENCIES
from athena.records.kinds import EARLIEST, instant
from athena.records.store import Records
from athena.report import vocab

#: The status a request or a promise has while it is still owed; any other is closed and never overdue.
OPEN = "open"


def due_by(due: str) -> datetime | None:
    """The instant `due` passes: a date and time as given (UTC when it names no zone), a bare date at
    the end of that day in UTC. None when it is not a time, or not one inside the range the code
    computes in (ADR 0061: a due date kept before that rule is read as none, never an overflow)."""
    when = instant(due)
    if when is None:
        return None
    if "T" not in due and " " not in due.strip():  # a date alone: due by the day's end
        return when + timedelta(days=1)
    return when


def overdue(body: dict[str, Any], now: datetime) -> bool:
    """True when the request or promise is still open and its due time has passed at `now`."""
    due = body.get("due")
    if body.get("status") != OPEN or not isinstance(due, str):
        return False
    passes = due_by(due)
    return passes is not None and now >= passes


def days_overdue(body: dict[str, Any], now: datetime) -> int | None:
    """Whole days past due at `now` (0 on the first day), or None when it is not overdue."""
    if not overdue(body, now):
        return None
    passes = due_by(str(body["due"]))
    assert passes is not None
    return (now - passes) // timedelta(days=1)


def computed(item: RecordItem, now: datetime) -> dict[str, Any]:
    """The read-time fields of a record (the kind catalog's `computed`): a request's or a promise's
    `overdue`, and `days_overdue` while it is. Empty for any other kind."""
    if item["kind"] not in ("request", "commitment"):
        return {}
    body = item["body"]
    days = days_overdue(body, now)
    return {"overdue": days is not None} | ({"days_overdue": days} if days is not None else {})


def _matches(item: RecordItem, filt: dict[str, Any], now: datetime) -> bool:
    body = {**item["body"], **computed(item, now)}
    for field, want in filt.items():
        if want is None:
            if field in body:
                return False
        elif field not in body or body[field] != want:
            return False
    return True


def matching(
    records: Records, space_id: str, binding: Binding, now: datetime | None = None
) -> list[RecordItem]:
    """The latest revision of every key of the bound kind that passes the filter at `now` (computed
    fields included), newest first: every key, not one page (ADR 0061)."""
    items = records.every(space_id, binding["kind"])
    filt = binding.get("filter") or {}
    at = now or clock.now()
    return [i for i in items if _matches(i, filt, at)]


def _when(item: RecordItem) -> str:
    """When a reading was taken: a stat's `measured_at`, else when the revision was written."""
    measured = item["body"].get("measured_at")
    return measured if isinstance(measured, str) and measured else item["created"]


def _instant_of(text: Any, item: RecordItem) -> datetime:
    """`text` as the instant it names, to put records in order (ADR 0061: `10:00+02:00` is earlier than
    `09:30Z`); when it names none, the instant the revision was written."""
    return (isinstance(text, str) and instant(text)) or instant(item["created"]) or EARLIEST


def _number(raw: Any) -> float | None:
    if isinstance(raw, bool) or not isinstance(raw, int | float):
        return None
    return float(raw)


def _count(records: Records, space_id: str, binding: Binding, now: datetime) -> int:
    if not binding.get("filter"):
        return records.count(space_id, binding["kind"])  # every key, past the page cap
    return len(matching(records, space_id, binding, now))


def figure(item: RecordItem, field: str, now: datetime | None = None) -> tuple[float, str | None] | None:
    """(figure, its unit) of one record's field, or None when the field holds no figure. Money is
    `{amount, currency}`; a stat's `value` is in its `unit` (None when it names none); `days_overdue`
    is computed at `now`, in days."""
    if field == "days_overdue":
        days = computed(item, now or clock.now()).get("days_overdue")
        return None if days is None else (float(days), "days")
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


def _numbers(
    records: Records, space_id: str, binding: Binding, now: datetime
) -> list[tuple[str, float, str | None]]:
    """(when, figure, unit) of each matching record whose field holds a figure, oldest first."""
    field = binding.get("field", "")
    out = []
    for item in matching(records, space_id, binding, now):
        found = figure(item, field, now)
        if found is not None:
            out.append((_instant_of(_when(item), item), _when(item), found[0], found[1]))
    out.sort(key=lambda p: p[0])  # by the instant, never the text
    return [(when, v, unit) for _, when, v, unit in out]


def _items(records: Records, space_id: str, block: Block, now: datetime) -> list[RecordItem]:
    binding = block.get("binding")
    if binding is None:
        return []
    items = matching(records, space_id, binding, now)
    if block["kind"] == "thread":
        items.sort(key=lambda i: _instant_of(i["body"].get("last_at"), i), reverse=True)
    else:
        items.sort(key=lambda i: _instant_of(i["created"], i), reverse=True)
    return items[: int(block["config"].get("limit", vocab.ITEMS_MAX))]


def spread(figures: list[float]) -> RangeValue:
    """The lowest, median and highest of some figures and how many (ADR 0046), with the quartiles from
    four on (inclusive, the way a spreadsheet's QUARTILE reads them)."""
    ordered = sorted(figures)
    out: RangeValue = {
        "low": ordered[0],
        "median": statistics.median(ordered),
        "high": ordered[-1],
        "n": len(ordered),
    }
    if len(ordered) >= 4:
        q1, _, q3 = statistics.quantiles(ordered, n=4, method="inclusive")
        out["q1"], out["q3"] = q1, q3
    return out


def binned(figures: list[float], bins: int) -> list[BinCount]:
    """Equal bins from the lowest figure to the highest, each with how many fall in it; a figure on a
    boundary goes to the higher bin, and the highest to the last. One bin when every figure is equal."""
    low, high = min(figures), max(figures)
    if low == high:
        return [{"low": low, "high": high, "count": len(figures)}]
    width = (high - low) / bins
    counts = [0] * bins
    for f in figures:
        counts[min(int((f - low) / width), bins - 1)] += 1
    edges = [low + i * width for i in range(bins)] + [high]
    return [{"low": edges[i], "high": edges[i + 1], "count": counts[i]} for i in range(bins)]


def _side(records: Records, space_id: str, side: dict[str, Any], now: datetime) -> SideCost:
    binding: Binding = side["binding"]
    found = _numbers(records, space_id, binding, now)
    out: SideCost = {"label": side["label"], "count": len(matching(records, space_id, binding, now))}
    ok, unit = one_unit([u for _, _, u in found])
    if found and ok:  # nothing at stake recorded is absent, never 0; two units are never added
        out["cost"] = sum(v for _, v, _ in found)
        if unit is not None:
            out["unit"] = unit
    return out


def value(
    records: Records, space_id: str, block: Block, cards: list[Card], now: datetime | None = None
) -> BlockValue:
    """A block's value read from records at `now` (the clock's time when not given)."""
    at = now or clock.now()
    kind = block["kind"]
    binding = block.get("binding")
    out: BlockValue = {}
    if kind == "cards":
        out["cards"] = [c for c in cards if c["space_id"] == space_id and c["state"] == "waiting"]
    elif kind == "pipeline":
        stages: list[StageCount] = []
        for stage in block["config"].get("stages", []):
            stages.append({"label": stage["label"], "count": _count(records, space_id, stage["binding"], at)})
        out["stages"] = stages
    elif kind in ("queue", "list", "thread"):
        out["items"] = _items(records, space_id, block, at)
    elif kind == "error_cost":
        out["sides"] = [_side(records, space_id, side, at) for side in block["config"].get("sides", [])]
    elif binding is not None and kind in ("range", "distribution"):
        # ADR 0046: no readings, or readings in two units, give no value: never a spread of nothing.
        found = _numbers(records, space_id, binding, at)
        ok, unit = one_unit([u for _, _, u in found])
        if found and ok:
            readings = [v for _, v, _ in found]
            if kind == "range":
                out["range"] = spread(readings)
            else:
                out["bins"] = binned(readings, int(block["config"].get("bins", BINS_DEFAULT)))
            if unit is not None:
                out["unit"] = unit
    elif binding is not None and kind in ("stat", "trend"):
        agg = binding.get("agg", "series" if kind == "trend" else "count")
        if agg == "count":
            out["count"] = _count(records, space_id, binding, at)
        elif agg == "series":
            drawn = _numbers(records, space_id, binding, at)[-vocab.SERIES_MAX :]
            ok, unit = one_unit([u for _, _, u in drawn])
            if ok:  # two units are never drawn as one line
                points: list[SeriesPoint] = [{"t": t, "v": v} for t, v, _ in drawn]
                out["series"] = points
                if unit is not None:
                    out["unit"] = unit
        else:
            figures = _numbers(records, space_id, binding, at)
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
