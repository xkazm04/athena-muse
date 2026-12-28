"""Every number on the report, computed from records. The model's spec only says what to count; a block's
value is read here from the latest revisions, so a figure always traces to a records query.

A count of nothing is a real `count: 0`; a sum or a last reading over no records is absent (the key is
omitted), never 0. So is a range, a distribution or a cost at stake (ADR 0046): uncertainty is drawn
from the records' own figures, and none means no value.

A figure carries its unit (ADR 0042): a money field's currency, or a stat's `unit`. A sum, a series, a
range and bins are of one unit (ADR NEXT-r): the one most of their records are in, the first one's when
as many are in another. The others are never converted or mixed in: they are named in `apart` (a sum's
with their totals), and money beside figures with no unit is never assumed to share its currency. A sum
says how many of its records had no figure (`without`). The value names its unit (`unit`); a last
reading names its own. A gauge and a map over two units still give no value.

Requests and promises are overdue by computation, never by a kept field: `overdue` and `days_overdue`
are pure functions of a body and the time passed in, and a block reads them as if they were fields
(`{"overdue": true}` as a filter, `days_overdue` as a figure in days). They are read in the person's own
zone, this computer's (ADR NEXT-r): a due date without a time holds through the end of that day, a due
time that names no zone is local, and days overdue are the days of the person's calendar since.

Readings, conversations and rows are put in order by the instant their time names, never by its text
(ADR 0061): `10:00+02:00` is earlier than `09:30Z`.

The figures in panels are read the same way. A graph draws promises or requests and what each waits on
(`after`), and marks the chain of open work that ends latest: from the open piece nothing open waits on
with the latest due time, back through the open piece it waits on that is due latest. A gauge sets one
figure on a range read from the part's own data, never a constant: a percent on 0 to 100 (wider when a
reading strays past), a count on 0 to the whole it is counted of, any other reading between its lowest
and highest, with its first reading as a mark. An evidence matrix sets findings out, sources down and
claims across, in the order each was first found. A map draws the latest reading of each subject at the
place it names; a reading with no place is counted, not drawn. A gallery shows the project's files that
are pictures, as the files store keeps them on this computer.

A table, a checklist and a timeline draw lines: `item` records of one list (a table any kind's), in
their own order (`order`, then as they were kept); a table may sort by one of its columns, figures
before words and nothing last. A timeline goes by the instant each step names when every one names
one, else as listed. A checklist counts what is ticked among all its items, shown or not."""

from __future__ import annotations

import statistics
from collections.abc import Mapping
from datetime import UTC, date, datetime, timedelta, tzinfo
from typing import Any, cast

from athena import clock
from athena.contracts import (
    BINS_DEFAULT,
    COLUMNS_MAX,
    FRAMES_MAX,
    GRAPH_NODES_MAX,
    LINES_MAX,
    MATRIX_CLAIMS_MAX,
    MATRIX_SOURCES_MAX,
    PLACES_MAX,
    BinCount,
    Binding,
    Block,
    BlockValue,
    Card,
    CheckItem,
    ChecklistValue,
    FileItem,
    GalleryFrame,
    GalleryValue,
    GaugeValue,
    GraphEdge,
    GraphNode,
    GraphNodeState,
    GraphValue,
    MapPlace,
    MapValue,
    MatrixCell,
    MatrixValue,
    RangeValue,
    RecordItem,
    RecordOrigin,
    SeriesPoint,
    SideCost,
    StageCount,
    SumApart,
    TableRow,
    TableValue,
    TimelineStep,
    TimelineValue,
    TrendRow,
)
from athena.money import CURRENCIES
from athena.records.kinds import EARLIEST, instant
from athena.records.store import RecordReads
from athena.report import vocab

#: The status a request or a promise has while it is still owed; any other is closed and never overdue.
OPEN = "open"


#: The person's zone, which due dates are read in (ADR NEXT-r). None is this computer's; a test sets one.
ZONE: tzinfo | None = None


def local_day(when: datetime) -> date:
    """The day `when` falls on in the person's calendar."""
    try:
        return when.astimezone(ZONE).date()
    except (OSError, OverflowError, ValueError):  # the computer's zone does not reach that far
        return when.date()


def _local(written: datetime) -> datetime:
    """A time written with no zone, as the instant it names where the person is."""
    try:
        here = written.astimezone() if ZONE is None else written.replace(tzinfo=ZONE)
        return here.astimezone(UTC)
    except (OSError, OverflowError, ValueError):  # the computer's zone does not reach that far
        return written.replace(tzinfo=UTC)


def day_begins(day: date) -> datetime:
    """The first instant of a day in the person's calendar: where the clocks change at midnight, not 0:00."""
    return _local(datetime(day.year, day.month, day.day))


def _date_alone(due: str) -> bool:
    return "T" not in due and " " not in due.strip()


def day_named(text: str) -> date | None:
    """The day a bare date names; None for a date with a time, whose hour is known."""
    return datetime.fromisoformat(text.strip()).date() if _date_alone(text) and instant(text) else None


def _read(text: str, bare: int) -> datetime | None:
    """The instant a kept time names: a date and time that names its zone as given, one that names none in
    the person's (`ZONE`), a bare date at the start of the day `bare` days after it there. None when it is
    not a time, or not one inside the range the code computes in (ADR 0061: a due date kept before that rule
    is read as none, never an overflow)."""
    when = instant(text)
    if when is None:
        return None
    written = datetime.fromisoformat(text.strip())
    if written.tzinfo is not None:
        return when
    return _local(written + timedelta(days=bare) if _date_alone(text) else written)


def due_by(due: str) -> datetime | None:
    """The instant `due` passes: a bare date at the end of that day."""
    return _read(due, 1)


def begins_at(starts: str) -> datetime | None:
    """The instant something begins: a bare date at the start of that day."""
    return _read(starts, 0)


def overdue(body: dict[str, Any], now: datetime) -> bool:
    """True when the request or promise is still open and its due time has passed at `now`."""
    due = body.get("due")
    if body.get("status") != OPEN or not isinstance(due, str):
        return False
    passes = due_by(due)
    return passes is not None and now >= passes


def days_overdue(body: dict[str, Any], now: datetime) -> int | None:
    """Days of the person's calendar from the due day to `now`'s (0 later the same day for a due time, 1
    the day after), or None when it is not overdue."""
    if not overdue(body, now):
        return None
    due = str(body["due"])
    passes = due_by(due)
    assert passes is not None
    day = datetime.fromisoformat(due.strip()).date() if _date_alone(due) else local_day(passes)
    return (local_day(now) - day).days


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
    records: RecordReads, space_id: str, binding: Binding, now: datetime | None = None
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


def _count(records: RecordReads, space_id: str, binding: Binding, now: datetime) -> int:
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


Figure = tuple[str, float, str | None]  # (when, figure, unit)


def split(found: list[Figure]) -> tuple[str | None, list[Figure], list[tuple[str | None, list[Figure]]]]:
    """(the main unit, its figures, the others by unit): all of them when they may go together
    (`one_unit`), else the unit most are in, the first one's when as many are in another, as a
    checklist's cost is (`costs_of`)."""
    ok, unit = one_unit([u for _, _, u in found])
    if ok:
        return unit, found, []
    groups: dict[str | None, list[Figure]] = {}
    for one in found:
        groups.setdefault(one[2], []).append(one)
    (main, mine), *rest = sorted(groups.items(), key=lambda g: -len(g[1]))  # stable: the first of the most
    return main, mine, rest


def apart_of(figures: list[Figure], *, added: bool) -> list[SumApart]:
    """What a figure counted apart, by unit and most records first; `added` gives each its total."""
    groups: dict[str | None, list[float]] = {}
    for _, v, unit in figures:
        groups.setdefault(unit, []).append(v)
    out: list[SumApart] = []
    for unit, values in sorted(groups.items(), key=lambda g: -len(g[1])):
        one: SumApart = {"count": len(values)}
        if added:
            one["value"] = sum(values)
        if unit is not None:
            one["unit"] = unit
        out.append(one)
    return out


def _others(rest: list[tuple[str | None, list[Figure]]]) -> list[Figure]:
    return [one for _, figures in rest for one in figures]


def _numbers(
    records: RecordReads, space_id: str, binding: Binding, now: datetime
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


def _items(records: RecordReads, space_id: str, block: Block, now: datetime) -> list[RecordItem]:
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


def _side(
    records: RecordReads, space_id: str, side: dict[str, Any], now: datetime
) -> tuple[SideCost, list[Figure]]:
    """What one way of being wrong has at stake in its main unit, and its figures in any other."""
    binding: Binding = side["binding"]
    found = _numbers(records, space_id, binding, now)
    out: SideCost = {"label": side["label"], "count": len(matching(records, space_id, binding, now))}
    unit, mine, rest = split(found)
    if mine:  # nothing at stake recorded is absent, never 0; two units are never added
        out["cost"] = sum(v for _, v, _ in mine)
        if unit is not None:
            out["unit"] = unit
    return out, _others(rest)


def _series(
    records: RecordReads, space_id: str, binding: Binding, now: datetime
) -> tuple[list[SeriesPoint], str | None, list[Figure]]:
    """The latest SERIES_MAX readings of a series binding in its main unit, oldest first, that unit, and
    the readings in any other (never drawn on the same line)."""
    unit, mine, rest = split(_numbers(records, space_id, binding, now))
    return [{"t": t, "v": v} for t, v, _ in mine[-vocab.SERIES_MAX :]], unit, _others(rest)


def trend_rows(
    records: RecordReads, space_id: str, block: Block, now: datetime
) -> tuple[list[TrendRow], list[Figure]]:
    """A trend's rows, in the part's order, each its own series in its own main unit, and the readings no
    row draws."""
    out: list[TrendRow] = []
    others: list[Figure] = []
    for row in block["config"].get("rows", []):
        points, unit, rest = _series(records, space_id, row["binding"], now)
        drawn: TrendRow = {"label": row["label"], "series": points}
        if unit is not None:
            drawn["unit"] = unit
        out.append(drawn)
        others += rest
    return out, others


def _state(body: dict[str, Any], now: datetime) -> GraphNodeState:
    status = body.get("status")
    if status in ("kept", "done"):
        return "done"
    if status in ("released", "declined"):
        return "dropped"
    return "late" if overdue(body, now) else "open"


def graph(records: RecordReads, space_id: str, block: Block, now: datetime) -> GraphValue | None:
    """The pieces of work a graph part reads, what each waits on, and the chain of open work that ends
    latest (the path that sets the date). None when nothing matches."""
    binding = block.get("binding")
    if binding is None:
        return None
    items = matching(records, space_id, binding, now)
    if not items:
        return None
    field = str(block["config"].get("label", "what"))

    def due(item: RecordItem) -> datetime | None:
        raw = item["body"].get("due")
        return due_by(raw) if isinstance(raw, str) else None

    def rank(item: RecordItem) -> datetime:
        return due(item) or EARLIEST

    items.sort(key=lambda i: (due(i) is None, rank(i), _instant_of(i["created"], i)))
    shown = items[:GRAPH_NODES_MAX]
    by_key = {i["key"]: i for i in shown}
    edges: list[tuple[str, str]] = []
    for item in shown:
        for waited in item["body"].get("after") or []:
            if waited in by_key and waited != item["key"] and (waited, item["key"]) not in edges:
                edges.append((waited, item["key"]))
    live = {k for k, i in by_key.items() if _state(i["body"], now) in ("open", "late")}
    chain: list[str] = []
    ends = [k for k in by_key if k in live and not any(a == k and b in live for a, b in edges)]
    at = max(ends, key=lambda k: rank(by_key[k]), default=None)
    while at is not None and at not in chain:
        chain.append(at)
        waits = [a for a, b in edges if b == at and a in live]
        at = max(waits, key=lambda k: rank(by_key[k]), default=None)
    on_path = set(chain)
    steps = {(chain[i + 1], chain[i]) for i in range(len(chain) - 1)}
    nodes: list[GraphNode] = []
    for item in shown:
        body = item["body"]
        label = body.get(field)
        node: GraphNode = {
            "key": item["key"],
            "label": label.strip() if isinstance(label, str) and label.strip() else item["key"],
            "state": _state(body, now),
            "critical": item["key"] in on_path,
            "record_id": item["id"],
        }
        if isinstance(body.get("due"), str):
            node["due"] = body["due"]
        nodes.append(node)
    drawn: list[GraphEdge] = [{"from": a, "to": b, "critical": (a, b) in steps} for a, b in edges]
    return {"nodes": nodes, "edges": drawn, "more": len(items) - len(shown)}


def gauge(
    records: RecordReads, space_id: str, block: Block, now: datetime
) -> tuple[GaugeValue, str | None] | None:
    """One figure on its range, every end from the part's own data, and its unit. None when there is
    nothing to set (no reading, two units, or a whole of none)."""
    binding = block.get("binding")
    if binding is None:
        return None
    if binding.get("agg") == "count":
        whole = block["config"].get("of")
        total = _count(records, space_id, whole, now) if whole else 0
        if total <= 0:
            return None
        n = _count(records, space_id, binding, now)
        return {"value": float(n), "low": 0.0, "high": float(max(total, n)), "n": total}, None
    found = _numbers(records, space_id, binding, now)
    ok, unit = one_unit([u for _, _, u in found])
    if not found or not ok:
        return None
    readings = [v for _, v, _ in found]
    if unit == "percent":  # a percent's own range, wider only where a reading strays past it
        low, high = min(0.0, *readings), max(100.0, *readings)
    else:
        low, high = min(readings), max(readings)
    out: GaugeValue = {"value": readings[-1], "low": low, "high": high, "n": len(readings)}
    if len(readings) >= 2:
        out["first"] = readings[0]
    return out, unit


def matrix(records: RecordReads, space_id: str, block: Block, now: datetime) -> MatrixValue | None:
    """Findings set out sources down and claims across, each in the order it was first found."""
    binding = block.get("binding")
    if binding is None:
        return None
    items = matching(records, space_id, binding, now)
    if not items:
        return None
    items = items[::-1]  # in the order they were found, and kept where two share an instant
    items.sort(key=lambda i: _instant_of(i["body"].get("at"), i))
    sources: list[str] = []
    claims: list[str] = []
    for item in items:
        source, claim = str(item["body"].get("source", "")), str(item["body"].get("claim", ""))
        if source and source not in sources:
            sources.append(source)
        if claim and claim not in claims:
            claims.append(claim)
    rows, cols = set(sources[:MATRIX_SOURCES_MAX]), set(claims[:MATRIX_CLAIMS_MAX])
    cells: list[MatrixCell] = []
    for item in items:
        body = item["body"]
        if body.get("source") not in rows or body.get("claim") not in cols:
            continue
        cell: MatrixCell = {
            "source": body["source"],
            "claim": body["claim"],
            "holds": body["holds"],
            "record_id": item["id"],
        }
        for extra in ("quote", "where"):
            if isinstance(body.get(extra), str):
                cell[extra] = body[extra]
        cells.append(cell)
    return {
        "sources": sources[:MATRIX_SOURCES_MAX],
        "claims": claims[:MATRIX_CLAIMS_MAX],
        "cells": cells,
        "more": len(items) - len(cells),
    }


def places(
    records: RecordReads, space_id: str, block: Block, now: datetime
) -> tuple[MapValue, str | None] | None:
    """The latest reading of each subject (or spot) at the place it names, newest first, and their
    unit; the readings that name no place counted. None when none is placed, or they are in two units."""
    binding = block.get("binding")
    if binding is None:
        return None
    field = binding.get("field", "")
    placed: list[tuple[datetime, MapPlace, str | None]] = []
    unplaced = 0
    for item in matching(records, space_id, binding, now):
        found = figure(item, field, now)
        if found is None:
            continue
        body = item["body"]
        lat, lon = _number(body.get("lat")), _number(body.get("lon"))
        if lat is None or lon is None:
            unplaced += 1
            continue
        spot: MapPlace = {"lat": lat, "lon": lon, "value": found[0], "record_id": item["id"]}
        if isinstance(body.get("subject"), str) and body["subject"]:
            spot["label"] = body["subject"]
        placed.append((_instant_of(_when(item), item), spot, found[1]))
    placed.sort(key=lambda p: p[0], reverse=True)
    seen: set[str] = set()
    latest: list[tuple[MapPlace, str | None]] = []
    for _, spot, unit in placed:
        mark = spot.get("label") or f"{spot['lat']},{spot['lon']}"
        if mark not in seen:
            seen.add(mark)
            latest.append((spot, unit))
    ok, unit = one_unit([u for _, u in latest])
    if not latest or not ok:
        return None
    drawn = [spot for spot, _ in latest[:PLACES_MAX]]
    return {"places": drawn, "unplaced": unplaced, "more": len(latest) - len(drawn)}, unit


def gallery(
    records: RecordReads, space_id: str, block: Block, files: Mapping[str, FileItem], now: datetime
) -> GalleryValue | None:
    """The project's files a gallery part reads that are pictures, oldest first, each with its caption
    (the record's, else none); the rest counted. None when nothing matches."""
    binding = block.get("binding")
    if binding is None:
        return None
    items = matching(records, space_id, binding, now)
    if not items:
        return None
    items = items[::-1]  # oldest first, and in the order they were kept where two share an instant
    items.sort(key=lambda i: _instant_of(i["created"], i))
    limit = int(block["config"].get("limit", FRAMES_MAX))
    frames: list[GalleryFrame] = []
    other = 0
    for item in items:
        held = files.get(str(item["body"].get("file_id", "")))
        if held is None or not held["mime"].startswith("image/"):
            other += 1
            continue
        frame: GalleryFrame = {
            "file_id": held["id"],
            "name": held["name"],
            "mime": held["mime"],
            "record_id": item["id"],
        }
        caption = item["body"].get("caption")
        if isinstance(caption, str) and caption:
            frame["caption"] = caption
        frames.append(frame)
    shown = frames[:limit]
    return {"frames": shown, "other": other, "more": len(frames) - len(shown)}


def _in_order(items: list[RecordItem]) -> list[RecordItem]:
    """Lines in their own order: by `order`, those with none after, each as it was first kept."""
    kept = sorted(items, key=lambda i: _instant_of(i["created"], i))
    return sorted(
        kept, key=lambda i: (_number(i["body"].get("order")) is None, _number(i["body"].get("order")) or 0)
    )


def _cell(item: RecordItem, column: str) -> str | float | None:
    """What one column of a table reads from a record: an item's own field or one of its cells, any other
    kind's field; money as its amount and currency, a list as its words; anything else nothing."""
    body = item["body"]
    raw = body.get(column)
    if item["kind"] == "item" and column not in ("text", "when", "order", "note"):
        cells = body.get("cells")
        raw = cells.get(column) if isinstance(cells, dict) else None
    if isinstance(raw, bool) or raw is None:
        return None
    if isinstance(raw, int | float):
        return float(raw)
    if isinstance(raw, dict) and "amount" in raw and "currency" in raw:
        return f"{raw['amount']:g} {raw['currency']}"
    if isinstance(raw, list):
        return ", ".join(str(v) for v in raw) or None
    return str(raw) if isinstance(raw, str) and raw else None


def _sorted_by(rows: list[TableRow], at: int, way: str) -> list[TableRow]:
    """Rows by one column: figures before words, nothing last; up or down."""

    def key(row: TableRow) -> tuple[int, float, str]:
        v = row["cells"][at]
        if isinstance(v, float):
            return (0, v, "")
        return (1, 0.0, v.casefold()) if isinstance(v, str) else (2, 0.0, "")

    filled = [r for r in rows if r["cells"][at] is not None]
    empty = [r for r in rows if r["cells"][at] is None]
    return sorted(filled, key=key, reverse=way == "desc") + empty


def table(records: RecordReads, space_id: str, block: Block, now: datetime) -> TableValue | None:
    """A table's rows: its columns (an item list's text and every cell column, by default), each row in
    its own order or the part's sort."""
    binding = block.get("binding")
    if binding is None:
        return None
    items = matching(records, space_id, binding, now)
    if not items:
        return None
    items = _in_order(items) if binding["kind"] == "item" else items
    config = block["config"]
    columns: list[str] = list(config.get("columns") or [])
    if not columns:
        named: list[str] = []
        for item in items:
            cells = item["body"].get("cells")
            named.extend(c for c in (cells if isinstance(cells, dict) else {}) if c not in named)
        columns = ["text", *named][:COLUMNS_MAX] if binding["kind"] == "item" else []
    if not columns:
        return None
    heads = list(config.get("heads") or columns)
    rows: list[TableRow] = []
    for item in items:
        row: TableRow = {"record_id": item["id"], "cells": [_cell(item, c) for c in columns]}
        if item.get("origin") == ASSUMED:
            row["assumed"] = True
        rows.append(row)
    sort = config.get("sort")
    if isinstance(sort, dict) and sort.get("by") in columns:
        rows = _sorted_by(rows, columns.index(sort["by"]), str(sort.get("dir", "asc")))
    return {
        "columns": columns,
        "heads": heads,
        "rows": rows[:LINES_MAX],
        "more": max(0, len(rows) - LINES_MAX),
    }


def checklist(records: RecordReads, space_id: str, block: Block, now: datetime) -> ChecklistValue | None:
    """Things to tick in their order, and how many of all of them are ticked."""
    binding = block.get("binding")
    if binding is None:
        return None
    items = _in_order(matching(records, space_id, binding, now))
    if not items:
        return None
    out: list[CheckItem] = []
    for item in items:
        line: CheckItem = {
            "record_id": item["id"],
            "key": item["key"],
            "text": str(item["body"].get("text", "")),
            "done": item["body"].get("done") is True,
        }
        if isinstance(item["body"].get("when"), str):
            line["when"] = item["body"]["when"]
        if isinstance(item["body"].get("group"), str):
            line["group"] = item["body"]["group"]
        for field in ("cost", "currency", "detail"):  # COMPOSITION.md 4: its cost and its layer
            if field in item["body"]:
                line[field] = item["body"][field]
        if "cost" in line and item.get("origin") == ASSUMED:
            line["assumed"] = True
        out.append(line)
    shown = out[:LINES_MAX]
    value: ChecklistValue = {
        "items": shown,
        "done": sum(1 for i in out if i["done"]),
        "total": len(out),
        "more": len(out) - len(shown),
    }
    value.update(costs_of(out))
    return value


def costs_of(lines: list[CheckItem]) -> ChecklistValue:
    """A checklist's cost (COMPOSITION.md 4): the sum of its lines' costs in the currency most of them are
    in (the first line's, when as many are in another), the rest counted apart, never converted at a
    rate Athena would have to assume; nothing when no line has a cost. A cost with no currency is one
    currency of its own."""
    costed = [line for line in lines if isinstance(line.get("cost"), int | float)]
    if not costed:
        return cast("ChecklistValue", {})
    counts: dict[str | None, int] = {}
    for line in costed:
        counts[line.get("currency")] = counts.get(line.get("currency"), 0) + 1
    main = max(counts, key=lambda c: counts[c])  # the first of the most, as dicts keep their order
    summed = [line for line in costed if line.get("currency") == main]
    out = cast("ChecklistValue", {"cost_total": round(sum(float(line["cost"]) for line in summed), 2)})
    if main is not None:
        out["cost_currency"] = main
    if any(line.get("assumed") for line in summed):
        out["cost_assumed"] = True
    if apart := len(costed) - len(summed):
        out["cost_apart"] = apart
    return out


def timeline(records: RecordReads, space_id: str, block: Block, now: datetime) -> TimelineValue | None:
    """Steps by the instant each names when every one names one, else as listed; an event is a step at
    its start, a cancelled one is not drawn."""
    binding = block.get("binding")
    if binding is None:
        return None
    items = matching(records, space_id, binding, now)
    if binding["kind"] == "event":
        items = [i for i in items if i["body"].get("status") != "cancelled"]
    if not items:
        return None
    steps: list[tuple[TimelineStep, datetime | None]] = []
    for item in _in_order(items):
        body = item["body"]
        event = item["kind"] == "event"
        when = body.get("starts_at") if event else body.get("when")
        step: TimelineStep = {
            "record_id": item["id"],
            "text": str(body.get("title" if event else "text", "")),
        }
        named = instant(when) if isinstance(when, str) else None
        if isinstance(when, str) and when:
            step["when"] = when
        if named is not None:
            step["at"] = named.isoformat().replace("+00:00", "Z")
        if not event and body.get("done") is True:
            step["done"] = True
        steps.append((step, named))
    dated = all(at is not None for _, at in steps)
    if dated:
        steps.sort(key=lambda s: s[1] or EARLIEST)
    drawn = [s for s, _ in steps]
    return {"steps": drawn[:LINES_MAX], "dated": dated, "more": max(0, len(drawn) - LINES_MAX)}


#: The origin of a record Athena assumed or estimated (a need's, LIFECYCLE.md §2); every part that draws
#: from one says so.
ASSUMED: RecordOrigin = {"kind": "model", "ref": "assumed"}


def _draws_on(block: Block) -> list[Binding]:
    """Every binding a part reads: its own, its stages', its sides', its rows' and its whole."""
    config = block["config"]
    found = [block.get("binding"), config.get("of")]
    for key in ("stages", "sides", "rows"):
        found.extend(part.get("binding") for part in config.get(key, []) if isinstance(part, dict))
    return [cast(Binding, b) for b in found if isinstance(b, dict) and "kind" in b]


def assumed_in(records: RecordReads, space_id: str, block: Block, now: datetime) -> int:
    """How many of the records a part draws from Athena assumed."""
    if not records.has_origin(space_id, ASSUMED):  # most projects hold none: nothing to read twice
        return 0
    return len(
        {
            item["id"]
            for binding in _draws_on(block)
            for item in matching(records, space_id, binding, now)
            if item.get("origin") == ASSUMED
        }
    )


def value(
    records: RecordReads,
    space_id: str,
    block: Block,
    cards: list[Card],
    now: datetime | None = None,
    files: Mapping[str, FileItem] | None = None,
) -> BlockValue:
    """A block's value read from records at `now` (the clock's time when not given). `files` are the
    project's files by id, which a gallery reads."""
    at = now or clock.now()
    kind = block["kind"]
    binding = block.get("binding")
    out: BlockValue = {}
    if kind == "trend" and "rows" in block["config"]:
        out["rows"], others = trend_rows(records, space_id, block, at)
        if others:
            out["apart"] = apart_of(others, added=False)
    elif kind == "graph":
        work = graph(records, space_id, block, at)
        if work is not None:
            out["graph"] = work
    elif kind == "gauge":
        gauged = gauge(records, space_id, block, at)
        if gauged is not None:
            out["gauge"] = gauged[0]
            if gauged[1] is not None:
                out["unit"] = gauged[1]
    elif kind == "matrix":
        set_out = matrix(records, space_id, block, at)
        if set_out is not None:
            out["matrix"] = set_out
    elif kind == "map":
        mapped = places(records, space_id, block, at)
        if mapped is not None:
            out["map"] = mapped[0]
            if mapped[1] is not None:
                out["unit"] = mapped[1]
    elif kind == "gallery":
        shown = gallery(records, space_id, block, files or {}, at)
        if shown is not None:
            out["gallery"] = shown
    elif kind == "table":
        tabled = table(records, space_id, block, at)
        if tabled is not None:
            out["table"] = tabled
    elif kind == "checklist":
        ticked = checklist(records, space_id, block, at)
        if ticked is not None:
            out["checklist"] = ticked
    elif kind == "timeline":
        timed = timeline(records, space_id, block, at)
        if timed is not None:
            out["timeline"] = timed
    elif kind == "cards":
        out["cards"] = [c for c in cards if c["space_id"] == space_id and c["state"] == "waiting"]
    elif kind == "pipeline":
        stages: list[StageCount] = []
        for stage in block["config"].get("stages", []):
            stages.append({"label": stage["label"], "count": _count(records, space_id, stage["binding"], at)})
        out["stages"] = stages
    elif kind in ("queue", "list", "thread"):
        out["items"] = _items(records, space_id, block, at)
    elif kind == "error_cost":
        sides = [_side(records, space_id, side, at) for side in block["config"].get("sides", [])]
        out["sides"] = [side for side, _ in sides]
        if others := [one for _, rest in sides for one in rest]:
            out["apart"] = apart_of(others, added=True)
    elif binding is not None and kind in ("range", "distribution"):
        # ADR 0046: no readings give no value: never a spread of nothing. Two units: the main one's.
        unit, mine, rest = split(_numbers(records, space_id, binding, at))
        if rest:
            out["apart"] = apart_of(_others(rest), added=False)
        if mine:
            readings = [v for _, v, _ in mine]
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
            out["series"], unit, others = _series(records, space_id, binding, at)
            if unit is not None:
                out["unit"] = unit
            if others:
                out["apart"] = apart_of(others, added=False)
        else:
            figures = _numbers(records, space_id, binding, at)
            if agg == "sum":
                unit, mine, rest = split(figures)
                if mine:  # no figures: the value is absent, never 0
                    out["value"] = sum(v for _, v, _ in mine)
                    if unit is not None:
                        out["unit"] = unit
                if rest:  # two units are never added: the others are named
                    out["apart"] = apart_of(_others(rest), added=True)
                # a computed figure that is absent is not a missing one (a request on time has no days)
                counted = binding.get("field") != "days_overdue"
                if counted and (missing := _count(records, space_id, binding, at) - len(figures)):
                    out["without"] = missing
            elif figures:
                out["value"] = figures[-1][1]
                if figures[-1][2] is not None:
                    out["unit"] = figures[-1][2]
    if n := assumed_in(records, space_id, block, at):
        out["assumed"] = n
    return out
