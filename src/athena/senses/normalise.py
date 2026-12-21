"""How two reads of one printed value are compared, and how a read value is stored.

Two reads agree when they are equal after normalising: whitespace and case; the currency marker,
commas and spaces off money; any date written out (`August 3, 2026`, `08/03/2026`, `3 August 2026`) to
ISO. The same normaliser compares a read value with the answer key.

Money is read in the currency its field declares, never assumed (ADR 0042): a field named
`<name>_<iso code>` (`amount_due_usd`, `fee_eur`) is money in that currency. `$1,640.00` reads as
1640.0 in a `_usd` field; `€1,640.00` or `C$1,640.00` there does not (it is kept as printed, so it
never agrees with a dollar amount); `$` in a field without a dollar currency, or with no currency at
all, is not read as money.
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any

from athena.money import CURRENCIES, amount_in

MONTHS = {
    m: i + 1
    for i, m in enumerate(
        [
            *("january", "february", "march", "april", "may", "june"),
            *("july", "august", "september", "october", "november", "december"),
        ]
    )
}
SLASHED = re.compile(r"^(\d{1,2})/(\d{1,2})/(\d{4})$")
ISO = re.compile(r"^(\d{4})-(\d{1,2})-(\d{1,2})$")
MONTH_FIRST = re.compile(r"^([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$")
DAY_FIRST = re.compile(r"^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\.?,?\s+(\d{4})$")


def as_text(value: Any) -> str:
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def collapse(text: str) -> str:
    return " ".join(text.split())


def money(value: Any, currency: str | None = None) -> float | None:
    """An amount in `currency` as a number, or None when the value is not one without a guess: another
    currency named, or `$` (or a bare number) with no currency to read it in."""
    return amount_in(value, currency)


def iso_date(value: Any) -> str | None:
    """Any whole-value date to `YYYY-MM-DD`, or None when the value is not a date."""
    text = collapse(str(value)).lower()
    parts: tuple[int, int, int] | None = None
    if m := ISO.match(text):
        parts = (int(m.group(1)), int(m.group(2)), int(m.group(3)))
    elif m := SLASHED.match(text):
        parts = (int(m.group(3)), int(m.group(1)), int(m.group(2)))  # US month/day/year
    elif (m := MONTH_FIRST.match(text)) and m.group(1) in MONTHS:
        parts = (int(m.group(3)), MONTHS[m.group(1)], int(m.group(2)))
    elif (m := DAY_FIRST.match(text)) and m.group(2) in MONTHS:
        parts = (int(m.group(3)), MONTHS[m.group(2)], int(m.group(1)))
    if parts is None:
        return None
    try:
        return date(*parts).isoformat()
    except ValueError:
        return None


def currency_of_field(name: str) -> str | None:
    """The currency a field declares by its suffix (`amount_due_usd` -> USD), or None."""
    head, _, tail = name.rpartition("_")
    return tail.upper() if head and tail.upper() in CURRENCIES and tail == tail.lower() else None


def is_money_field(name: str) -> bool:
    return currency_of_field(name) is not None


def comparable(name: str, value: Any) -> str:
    """The form two values of one field are compared in."""
    currency = currency_of_field(name)
    if currency is not None:
        amount = money(value, currency)
        if amount is not None:
            return f"{amount:.2f} {currency}"
    day = iso_date(value)
    if day is not None:
        return day
    return "".join(as_text(value).split()).casefold()


def stored(name: str, value: str) -> Any:
    """The value a sensed table keeps: money as a number, a date as ISO, other text as printed."""
    currency = currency_of_field(name)
    if currency is not None:
        amount = money(value, currency)
        if amount is not None:
            return amount
    day = iso_date(value)
    if day is not None:
        return day
    return collapse(value)


def agree(name: str, a: str, b: str) -> bool:
    return comparable(name, a) == comparable(name, b)
