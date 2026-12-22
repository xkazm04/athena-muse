"""Dates, spans, counts and figures in plain words, for the outcome and the develop view, and as the
codes the window words (`athena.codes`). Pure."""

from __future__ import annotations

import re
from datetime import datetime

from athena.codes import Said, phrase, said
from athena.contracts import BlockValue, Phrase

MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")

MINUTE = 60.0
HOUR = 3600.0
DAY = 86400.0

#: The unit a span is counted in, by how long it is: minutes under two hours, hours under two days.
SPAN_UNITS: tuple[tuple[float, str, float], ...] = (
    (2 * HOUR, "minutes", MINUTE),
    (2 * DAY, "hours", HOUR),
    (float("inf"), "days", DAY),
)


def day(when: datetime) -> str:
    """`21 Dec 2026`."""
    return f"{when.day} {MONTHS[when.month - 1]} {when.year}"


def count(n: int, one: str, many: str | None = None) -> str:
    """`1 receipt`, `3 receipts`, with thousands grouped."""
    return f"{n:,} {one if n == 1 else (many or one + 's')}"


def unit_for(seconds: float) -> tuple[str, float]:
    """The unit a span of `seconds` reads in, and how many seconds that unit holds."""
    for under, unit, size in SPAN_UNITS:
        if seconds < under:
            return unit, size
    return "days", DAY  # pragma: no cover - the last unit has no bound


def tenths(value: float) -> int | float:
    """A figure as a value: whole when it reads whole, else to one decimal (as `amount` writes it)."""
    rounded = round(value, 1)
    return int(rounded) if rounded == int(rounded) else rounded


def amount(value: float) -> str:
    """A number as a person reads it: whole when it is, else one decimal, thousands grouped."""
    rounded = round(value, 1)
    return f"{rounded:,.0f}" if rounded == int(rounded) else f"{rounded:,.1f}"


def span(seconds: float) -> str:
    """How long, in the unit that reads best: `under a minute`, `40 minutes`, `5 hours`, `12 days`."""
    if seconds < MINUTE:
        return "under a minute"
    unit, size = unit_for(seconds)
    value = seconds / size
    text = amount(value)
    return f"{text} {unit[:-1] if text == '1' else unit}"


def span_code(seconds: float) -> Phrase:
    """How long, as a phrase: `span` in the window's words."""
    if seconds < MINUTE:
        return phrase("span.under_minute")
    unit, size = unit_for(seconds)
    return phrase(f"span.{unit}", n=tenths(seconds / size))


def counted(code: str, n: int) -> Phrase:
    """A count of something inside a sentence (`count.fact`, 3)."""
    return phrase(code, n=n)


_CURRENCY = re.compile(r"[A-Z]{3}")
_UNITS = {"count": "", "percent": "%", "seconds": " s", "minutes": " min", "hours": " h", "days": " days"}


def figure(value: BlockValue | None) -> str | None:
    """One figure for a report part's value, with its unit: a value, a count, or how many items; None
    when it has none to show (a series, stages or cards only)."""
    if not value:
        return None
    if "value" in value:
        unit = value.get("unit", "count")
        number = amount(float(value["value"]))
        if _CURRENCY.fullmatch(unit):
            return f"{number} {unit}"
        if unit == "bytes":
            return f"{number} bytes"
        return number + _UNITS.get(unit, f" {unit}")
    if "count" in value:
        return f"{value['count']:,}"
    if "items" in value:
        return f"{len(value['items']):,}"
    if "range" in value:
        r = value["range"]
        return f"{amount(r['low'])} to {amount(r['high'])}"
    return None


_FIGURE_UNITS = {"percent": "figure.percent", "seconds": "figure.seconds", "minutes": "figure.minutes"}
_FIGURE_UNITS |= {"hours": "figure.hours", "days": "figure.days", "bytes": "figure.bytes"}


def figure_said(value: BlockValue | None) -> Said | None:
    """`figure` with its phrase: the same figure, in the window's words."""
    if not value:
        return None
    if "value" in value:
        unit = value.get("unit", "count")
        n = tenths(float(value["value"]))
        if unit == "count":
            return said("figure.number", n=n)
        if _CURRENCY.fullmatch(unit):
            return said("figure.unit", n=n, unit=unit)
        if unit in _FIGURE_UNITS:
            return said(_FIGURE_UNITS[unit], n=n)
        return said("figure.unit", n=n, unit=unit)
    if "count" in value:
        return said("figure.number", n=int(value["count"]))
    if "items" in value:
        return said("figure.number", n=len(value["items"]))
    if "range" in value:
        r = value["range"]
        return said("figure.range", low=tenths(r["low"]), high=tenths(r["high"]))
    return None
