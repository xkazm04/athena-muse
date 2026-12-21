"""Money with its currency, read by code and never assumed (ADR 0042).

An amount is a number and an ISO 4217 code. Text such as `€1,200`, `1 200 EUR`, `US$ 40` or `CHF 9.50`
is read here, and the currency comes from the text or from a known context, never from habit:

- **An ISO code or a symbol that names one currency** (`EUR`, `€`, `£`, `US$`, `C$`, `₹`) is that
  currency. It must agree with the context when there is one, or the amount is refused.
- **A symbol several currencies print** (`$`, `¥`, `kr`) is refused unless the context names one of
  the currencies it may mean. `$` in a field declared in US dollars is US dollars; `$` with no
  context is refused, never read as US dollars.
- **A bare number** takes the context's currency, and is refused with none.

Pure functions; every refusal is a `MoneyError` whose message is plain words.
"""

from __future__ import annotations

import math
import re
from typing import Any

#: The currencies a record or a sensed field may name. A code outside this list is refused by name
#: rather than kept unchecked.
CURRENCIES: frozenset[str] = frozenset(
    {
        *("USD", "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "NZD", "SEK", "NOK", "DKK", "PLN", "CZK"),
        *("HUF", "RON", "CNY", "HKD", "SGD", "INR", "KRW", "BRL", "MXN", "ZAR", "TRY", "ILS", "AED"),
    }
)
#: Symbols that name exactly one currency, longest first when read.
SYMBOLS: dict[str, str] = {
    "US$": "USD",
    "CA$": "CAD",
    "C$": "CAD",
    "AU$": "AUD",
    "A$": "AUD",
    "NZ$": "NZD",
    "HK$": "HKD",
    "S$": "SGD",
    "MX$": "MXN",
    "R$": "BRL",
    "€": "EUR",
    "£": "GBP",
    "₹": "INR",
    "₩": "KRW",
    "₪": "ILS",
    "zł": "PLN",
    "Kč": "CZK",
}
#: Symbols several currencies print, and the currencies each may mean.
AMBIGUOUS: dict[str, tuple[str, ...]] = {
    "$": ("USD", "CAD", "AUD", "NZD", "HKD", "SGD", "MXN"),
    "¥": ("JPY", "CNY"),
    "kr": ("SEK", "NOK", "DKK"),
}
_MARKERS = sorted([*SYMBOLS, *AMBIGUOUS, *CURRENCIES], key=len, reverse=True)
_MARK = "|".join(re.escape(m) for m in _MARKERS)
_AMOUNT = r"(-?)\s*([0-9][0-9,\s]*(?:\.[0-9]+)?)"
#: `<marker> <amount>`, `<amount> <marker>` or `<amount>` alone, with a sign before either.
_TEXT = re.compile(rf"^\s*(-?)\s*(?:({_MARK})\s*{_AMOUNT}|{_AMOUNT}\s*({_MARK})?)\s*$", re.I)


class MoneyError(ValueError):
    """An amount that cannot be read as money without a guess; the message says why, in plain words."""


def check_currency(code: Any) -> str:
    """An ISO 4217 code from `CURRENCIES`, upper-cased; else MoneyError."""
    if not isinstance(code, str) or code.strip().upper() not in CURRENCIES:
        shown = str(code)[:12] if code is not None else "nothing"
        raise MoneyError(f"{shown} is not a currency code like USD or EUR")
    return code.strip().upper()


def _marker(raw: str) -> str:
    """A marker as the tables spell it (codes upper-cased, symbols as printed)."""
    upper = raw.upper()
    if upper in CURRENCIES:
        return upper
    for known in (*SYMBOLS, *AMBIGUOUS):
        if known.upper() == upper:
            return known
    return raw


def currency_of(marker: str, context: str | None) -> str:
    """The one currency a marker names, given the context's currency (or None); else MoneyError."""
    mark = _marker(marker)
    if mark in CURRENCIES:
        found = mark
    elif mark in SYMBOLS:
        found = SYMBOLS[mark]
    elif mark in AMBIGUOUS:
        meanings = AMBIGUOUS[mark]
        if context is None or context not in meanings:
            said = ", ".join(meanings)
            raise MoneyError(f"{mark} could be any of {said}; say which currency")
        return context
    else:
        raise MoneyError(f"{marker} is not a currency")
    if context is not None and found != context:
        raise MoneyError(f"the amount is in {found}, not {context}")
    return found


def parse(value: Any, context: str | None = None) -> tuple[float, str]:
    """(amount, ISO code) from a number or text, under the rules above. `context` is the currency the
    place it came from declares (a field named `..._usd`, a record's unit), or None."""
    if context is not None:
        context = check_currency(context)
    if isinstance(value, bool):
        raise MoneyError("yes or no is not an amount")
    if isinstance(value, int | float):
        if not math.isfinite(value):
            raise MoneyError("the amount is not a number")
        if context is None:
            raise MoneyError("say which currency the amount is in")
        return float(value), context
    match = _TEXT.match(str(value))
    if match is None:
        raise MoneyError(f"{str(value)[:40]!r} is not an amount")
    sign_before, mark_first, sign_a, digits_a, sign_b, digits_b, mark_after = match.groups()
    digits = digits_a if digits_a is not None else digits_b
    negative = bool(sign_before or sign_a or sign_b)
    marker = mark_first or mark_after
    if marker is None:
        if context is None:
            raise MoneyError("say which currency the amount is in")
        currency = context
    else:
        currency = currency_of(marker, context)
    try:
        amount = float(re.sub(r"[,\s]", "", digits))
    except ValueError:
        raise MoneyError(f"{str(value)[:40]!r} is not an amount") from None
    return (-amount if negative else amount), currency


def amount_in(value: Any, context: str | None) -> float | None:
    """The amount when `value` reads as money in `context`'s currency without a guess, else None."""
    try:
        return parse(value, context)[0]
    except MoneyError:
        return None
