"""Money with its currency, read by code and never assumed (ADR 0042, ADR 0057).

An amount is an exact number and an ISO 4217 code. Text such as `€1,200`, `1 200 EUR`, `US$ 40` or
`CHF 9.50` is read here, and the currency comes from the text or from a known context, never from
habit:

- **An ISO code, a symbol or a word that names one currency** (`EUR`, `€`, `£`, `US$`, `C$`, `₹`,
  `euros`) is that currency. It must agree with the context when there is one, or the amount is
  refused.
- **A symbol or a word several currencies print** (`$`, `¥`, `kr`, `dollars`) is refused unless the
  context names one of the currencies it may mean. `$` in a field declared in US dollars is US
  dollars; `$` with no context is refused, never read as US dollars.
- **A bare number** takes the context's currency, and is refused with none.

The digits are read by one function, `number`, for records, the senses, the claim checker and the
redactor alike (ADR 0057):

- `1200`, `1,200`, `1,200.50`, `1.200,50`, `1 200` and `0.5` read one way each. With both `,` and
  `.`, the last is the decimal mark and the other groups in threes.
- **What reads two ways is refused, never guessed**: `12,50` (12.50 or 1250), `1.200` (1.2 or 1200),
  `1,5`. So is grouping that is not in threes (`1,2,3`, `1,20,000`).
- **A scale** (`k`, `m`, `thousand`, `million`, `bn`) multiplies after the decimals: `1.5k` is 1500.

`find` reads every amount of money in a text, with where it is: a number with a currency marker
before or after it. A number with none (`120 chairs`) is not money.

Pure functions; every refusal is a `MoneyError` whose message is plain words.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from decimal import Decimal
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
#: Words written after an amount ("300 dollars"), and the currencies each may mean.
WORDS: dict[str, tuple[str, ...]] = {
    "dollars": AMBIGUOUS["$"],
    "dollar": AMBIGUOUS["$"],
    "bucks": AMBIGUOUS["$"],
    "euros": ("EUR",),
    "euro": ("EUR",),
    "pounds": ("GBP",),
    "pound": ("GBP",),
    "crowns": ("CZK", "SEK", "NOK", "DKK"),
    "crown": ("CZK", "SEK", "NOK", "DKK"),
    "kc": ("CZK",),  # Kč typed without its accent
}
#: Scales after a number, as powers of ten: `1.5k` is 1500.
SCALES: dict[str, int] = {
    "k": 3,
    "thousand": 3,
    "m": 6,
    "mn": 6,
    "million": 6,
    "bn": 9,
    "billion": 9,
}
#: A code that is also an English word is read in prose only in capitals ("3 TRY", never "3 try").
_WORDLIKE_CODES = frozenset({"TRY"})

_SPACES = "\u00a0\u202f"  # a no-break space and a narrow one, as grouping prints them
_NO_LETTER = r"(?![^\W\d_])"  # not followed by a letter of any script (`Kč` is no `k` scale)
_MARKERS = sorted([*SYMBOLS, *AMBIGUOUS, *CURRENCIES, *WORDS], key=len, reverse=True)
_MARK = "|".join(re.escape(m) for m in _MARKERS)
_SCALE = "|".join(sorted(SCALES, key=len, reverse=True))
_AMOUNT = rf"(-?)\s*(\d[\d.,\s{_SPACES}]*\d|\d)(?:\s*({_SCALE}){_NO_LETTER})?"
#: `<marker> <amount>`, `<amount> <marker>`, `<marker> <amount> <marker>` or `<amount>` alone, with a
#: sign before either.
_TEXT = re.compile(
    rf"^\s*(-?)\s*(?:({_MARK})\s*{_AMOUNT}(?:\s*({_MARK}){_NO_LETTER})?|{_AMOUNT}(?:\s*({_MARK}){_NO_LETTER})?)\s*$",
    re.I,
)

#: What may print before an amount in prose: a symbol, or a code standing alone as a word (never one
#: inside a token such as a fence's nonce, `3cad12`).
_BEFORE = "|".join(
    [
        *(re.escape(s) for s in sorted([*SYMBOLS, *AMBIGUOUS], key=len, reverse=True) if s != "kr"),
        rf"(?<!\w)(?:{'|'.join(sorted(CURRENCIES))}|kr){_NO_LETTER}",
    ]
)
#: What may print after an amount in prose: a code, a symbol or a word, ending there (`12cad3` is none).
_AFTER = "|".join(re.escape(m) for m in _MARKERS)
_SPACE = rf"[ {_SPACES}]"
#: A number in prose: digit runs joined by `,` or `.`, or by a space before a group of three.
_PROSE_NUMBER = rf"\d+(?:[.,]\d+|{_SPACE}\d{{3}}(?!\d))*"
_PROSE = re.compile(
    rf"(?:(?P<before>{_BEFORE}){_SPACE}?)?"
    rf"(?P<number>{_PROSE_NUMBER})(?:{_SPACE}?(?P<scale>{_SCALE}){_NO_LETTER})?"
    rf"(?:{_SPACE}?(?P<after>{_AFTER})(?!\w))?",
    re.I,
)
_GROUP_HEAD = re.compile(r"[1-9]\d{0,2}")


class MoneyError(ValueError):
    """An amount that cannot be read as money without a guess; the message says why, in plain words."""


def check_currency(code: Any) -> str:
    """An ISO 4217 code from `CURRENCIES`, upper-cased; else MoneyError."""
    if not isinstance(code, str) or code.strip().upper() not in CURRENCIES:
        shown = str(code)[:12] if code is not None else "nothing"
        raise MoneyError(f"{shown} is not a currency code like USD or EUR")
    return code.strip().upper()


def _marker(raw: str) -> str:
    """A marker as the tables spell it (codes upper-cased, symbols as printed, words lower-cased)."""
    upper = raw.upper()
    if upper in CURRENCIES:
        return upper
    for known in (*SYMBOLS, *AMBIGUOUS, *WORDS):
        if known.upper() == upper:
            return known
    return raw


def meanings(marker: str) -> tuple[str, ...]:
    """Every currency a marker may mean: one for a code or a symbol of one currency, several for `$`,
    `¥`, `kr` or `dollars`; else MoneyError."""
    mark = _marker(marker)
    if mark in CURRENCIES:
        return (mark,)
    if mark in SYMBOLS:
        return (SYMBOLS[mark],)
    if mark in AMBIGUOUS:
        return AMBIGUOUS[mark]
    if mark in WORDS:
        return WORDS[mark]
    raise MoneyError(f"{marker} is not a currency")


def _one_currency(markers: list[str], context: str | None, shown: str) -> str:
    """The one currency every marker may mean, given the context's currency (or None); else
    MoneyError. `$500 USD` is US dollars; `€500 USD` names two currencies."""
    found = list(meanings(markers[0]))
    for other in markers[1:]:
        found = [c for c in found if c in meanings(other)]
    if not found:
        raise MoneyError(f"{shown} names two currencies")
    if len(found) > 1:
        if context is None or context not in found:
            said = ", ".join(found)
            raise MoneyError(f"{_marker(markers[0])} could be any of {said}; say which currency")
        return context
    if context is not None and found[0] != context:
        raise MoneyError(f"the amount is in {found[0]}, not {context}")
    return found[0]


def currency_of(marker: str, context: str | None) -> str:
    """The one currency a marker names, given the context's currency (or None); else MoneyError."""
    return _one_currency([marker], context, marker)


# --- the digits --------------------------------------------------------------------------------------


def _grouped(head: str, groups: list[str]) -> bool:
    """Digits grouped in threes: a head of one to three digits (not a lone 0), then groups of three."""
    return bool(_GROUP_HEAD.fullmatch(head)) and all(len(g) == 3 for g in groups)


def number(digits: str) -> Decimal:
    """The exact value of a number as printed, or MoneyError when reading it would be a guess.

    `,` and `.` are told apart by their places. A space only ever groups. With a mark of each kind
    (or a space and one mark), the last mark is the decimal mark and the others group in threes. One
    `,` before three digits groups (`1,200`); one `.` that cannot group is the decimal mark (`12.50`,
    `0.500`). What else could mean two numbers (`12,50`, `1.200`) or groups other than in threes
    (`1,2,3`) is refused."""
    shown = " ".join(digits.split())
    flat = re.sub(r"\s", " ", "".join(" " if c in _SPACES else c for c in digits.strip()))
    if not re.fullmatch(r"\d+(?:[., ]\d+)*", flat):
        raise MoneyError(f"{shown} is not an amount")
    marks = [c for c in flat if not c.isdigit()]
    runs = re.split(r"[., ]", flat)
    if not marks:
        return Decimal(flat)
    last = marks[-1]
    if len(marks) == 1 and last != " ":  # one `,` or `.`: its place says which it is, or nothing does
        head, tail = runs
        could_group = len(tail) == 3 and _grouped(head, [tail])
        if last == "," and could_group:
            return Decimal(head + tail)  # 1,200
        if last == "." and not could_group:
            return Decimal(f"{head}.{tail}")  # 12.50, 0.500, 1234.567
        decimal = f"{head}.{tail}" if last == "," else bare(Decimal(f"{head}.{tail}"))
        raise MoneyError(
            f"{shown} could mean {decimal} or {int(head + tail)}; write it so it reads one way, like 1,200.50"
        )
    point = last != " " and marks.count(last) == 1 and len(set(marks)) > 1
    groups, groups_marks = (runs[:-1], marks[:-1]) if point else (runs, marks)
    if len(set(groups_marks)) > 1 or not _grouped(groups[0], groups[1:]):
        raise MoneyError(f"{shown} is not grouped in threes; write it like 1,200,000.50")
    whole = "".join(groups)
    return Decimal(f"{whole}.{runs[-1]}") if point else Decimal(whole)


def scaled(value: Decimal, scale: str | None) -> Decimal:
    """`value` times its scale (`k`, `m`, `thousand`, ...), applied after the decimals."""
    if not scale:
        return value
    return value.scaleb(SCALES[scale.lower()])


def bare(value: Decimal) -> str:
    """An exact amount written one way only, so equal amounts compare equal: `1,200.00` and `1.2k`
    are both "1200", `50.50` is "50.5"."""
    flat = value.normalize()
    return format(flat, "f") if flat != 0 else "0"


# --- one value --------------------------------------------------------------------------------------


def read(value: Any, context: str | None = None) -> tuple[Decimal, str]:
    """(exact amount, ISO code) from a number or text, under the rules above. `context` is the
    currency the place it came from declares (a field named `..._usd`, a record's unit), or None."""
    if context is not None:
        context = check_currency(context)
    if isinstance(value, bool):
        raise MoneyError("yes or no is not an amount")
    if isinstance(value, int | float):
        if not math.isfinite(value):
            raise MoneyError("the amount is not a number")
        if context is None:
            raise MoneyError("say which currency the amount is in")
        return Decimal(str(value)), context
    match = _TEXT.match(str(value))
    if match is None:
        raise MoneyError(f"{str(value)[:40]!r} is not an amount")
    (sign, first, sign_a, digits_a, scale_a, second, sign_b, digits_b, scale_b, after) = match.groups()
    digits, scale = (digits_a, scale_a) if digits_a is not None else (digits_b, scale_b)
    negative = bool(sign or sign_a or sign_b)
    said = [m for m in (first, second, after) if m]
    if said:
        currency = _one_currency(said, context, repr(str(value)[:40]))
    elif context is None:
        raise MoneyError("say which currency the amount is in")
    else:
        currency = context
    amount = scaled(number(digits), scale)
    return (-amount if negative else amount), currency


def parse(value: Any, context: str | None = None) -> tuple[float, str]:
    """(amount, ISO code) as `read` gives them, the amount as a float for a record's JSON body."""
    amount, currency = read(value, context)
    return float(amount), currency


def amount_in(value: Any, context: str | None) -> float | None:
    """The amount when `value` reads as money in `context`'s currency without a guess, else None."""
    try:
        return parse(value, context)[0]
    except MoneyError:
        return None


# --- every amount in a text -------------------------------------------------------------------------


@dataclass(frozen=True)
class Found:
    """One amount of money as a text writes it.

    `amount` is its exact value, scale applied, or None when its digits read two ways (`problem`
    says why). `currencies` are every currency its marker may mean: one for `EUR` or `€`, several for
    `$` or `dollars`. `span` is where the whole amount is in the text; `number` is where its digits
    and scale are, which is what a redactor replaces."""

    said: str
    span: tuple[int, int]
    number: tuple[int, int]
    digits: str
    amount: Decimal | None
    currencies: tuple[str, ...]
    problem: str | None = None

    @property
    def currency(self) -> str | None:
        """The one ISO code the amount names, or None when its marker may mean several."""
        return self.currencies[0] if len(self.currencies) == 1 else None

    @property
    def value(self) -> str:
        """The amount as compared: `bare` of its value, or its digits as written when they read two
        ways (the same notation always means the same, whatever it means)."""
        return bare(self.amount) if self.amount is not None else self.digits


def _prose_marker(raw: str | None) -> tuple[str, ...] | None:
    """The currencies a marker in prose may mean, or None when it is no marker here (a code that is
    also an English word, written in lower case)."""
    if not raw:
        return None
    if raw.upper() in _WORDLIKE_CODES and raw != raw.upper():
        return None
    return meanings(raw)


def find(text: str) -> list[Found]:
    """Every amount of money in `text`, in order: a number with a currency marker before or after it
    (`$1.5k`, `USD 5000`, `1 200 Kč`, `300 dollars`). A number with no marker is not money."""
    out: list[Found] = []
    for m in _PROSE.finditer(text):
        before, after = _prose_marker(m.group("before")), _prose_marker(m.group("after"))
        start = m.start("number")
        if before is None and (after is None or (start > 0 and re.match(r"[\w.,]", text[start - 1]))):
            continue  # no marker, or a number inside a word or another number (`v2`, `3.14.5`)
        digits, scale = m.group("number"), m.group("scale")
        end = m.end("scale") if scale else m.end("number")  # the number and its scale
        if after is None and re.search(_SPACE, digits):
            # `$5 100 times`: a space groups only when a marker follows (`5 100 Kč`)
            digits, scale = re.split(_SPACE, digits)[0], None
            end = start + len(digits)
        span = (m.start("before") if before is not None else start, m.end("after") if after else end)
        currencies = tuple(c for c in (before or after or ()) if c in (after or before or ()))
        amount: Decimal | None = None
        problem: str | None = None
        if not currencies:
            problem = f"{text[span[0] : span[1]]} names two currencies"
        else:
            try:
                amount = scaled(number(digits), scale)
            except MoneyError as e:
                problem = str(e)
        out.append(
            Found(
                said=" ".join(text[span[0] : span[1]].split()),
                span=span,
                number=(start, end),
                digits="".join(digits.split()) + (scale or "").lower(),
                amount=amount,
                currencies=currencies,
                problem=problem,
            )
        )
    return out
