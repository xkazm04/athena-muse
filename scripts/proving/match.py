"""Finds a fact again in a text, however it is written. The score, the free lane and the check of the
cards all read through here, so a fact the check can find is one the score can find.

A fact is {"kind", "value"} and, for `text`, its `ways`:

    money  "1840 EUR"                    1,840 euros, EUR 1.840, €1840
    num    "14 pupils|students"          fourteen students, students: 14
    date   an ISO day                    9 January, Jan 9th, 9.1., 2027-01-09, in 4 days, tomorrow
    time   "14:30"                       2.30 pm, half past two, 14h30
    text   any of its `ways`, whole words, accents and case aside
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterator
from datetime import date
from functools import cache
from typing import Any

MONTHS = [f"{date(2000, m, 1):%B}".lower() for m in range(1, 13)]
_NUMERALS = (
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
    "seventeen eighteen nineteen"
)
_ONES = _NUMERALS.split()
_TENS = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]
#: How each currency is written. `$` stands for every dollar: a card has one currency.
CURRENCY = {
    "EUR": ("€", "eur", "euro", "euros"),
    "GBP": ("£", "gbp", "pound", "pounds", "quid"),
    "PLN": ("zł", "zl", "pln", "zloty", "zlotys", "zlotych"),
    "KES": ("ksh", "kes", "kshs", "shilling", "shillings", "bob", "/-"),
    "SEK": ("kr", "sek", "krona", "kronor"),
    "NOK": ("kr", "nok", "krone", "kroner"),
    "DKK": ("kr", "dkk", "krone", "kroner"),
    "ZAR": ("r", "zar", "rand", "rands"),
    "INR": ("₹", "inr", "rs", "rupee", "rupees"),
    "JPY": ("¥", "jpy", "yen", "円"),
    "BRL": ("r$", "brl", "real", "reais"),
    "BWP": ("p", "bwp", "pula"),
    "TRY": ("₺", "try", "tl", "lira", "liras"),
    "CLP": ("$", "clp", "peso", "pesos"),
    **{
        code: ("$", code.lower(), f"{code[:2].lower()}$", f"{code[0].lower()}$", "dollar", "dollars")
        for code in ("USD", "CAD", "AUD", "NZD", "SGD")
    },
}
_NUMBER = re.compile(r"(?<![\d.,])(-?)(\d+(?:[ .,'](?=\d{3}(?!\d))\d{3})*(?:[.,]\d{1,2}(?!\d))?)")
_WORD = re.compile(r"[^\W_]+|[%°$€£¥₹₺]")


def plain(text: str) -> str:
    """The text as it is compared: no case, no accents, one kind of dash, quote and space; lines stay."""
    text = unicodedata.normalize(
        "NFKD", text.replace("ł", "l").replace("Ł", "L").replace("ø", "o").replace("Ø", "O")
    )
    text = "".join(c for c in text if not unicodedata.combining(c)).casefold()
    text = re.sub("[\u2010-\u2015\u2212]", "-", text).replace("\u2019", "'").replace("\u2018", "'")
    text = re.sub(r"[*`|]|__", " ", text)  # Markdown's marks are no words
    return re.sub(r"[^\S\n]+", " ", text)


_SPELLED = re.compile(rf"\b(?:{'|'.join([*_ONES, *_TENS])})\b")


@cache
def _numerals() -> tuple[tuple[re.Pattern[str], str], ...]:
    pairs = [
        (f"{t}[ -]{o}", 10 * (i + 2) + j) for i, t in enumerate(_TENS) for j, o in enumerate(_ONES[1:10], 1)
    ]
    pairs += [(t, 10 * (i + 2)) for i, t in enumerate(_TENS)]
    pairs += [(o, i) for i, o in enumerate(_ONES)]
    return tuple((re.compile(rf"\b{w}\b"), str(n)) for w, n in pairs)


def digits(text: str) -> str:
    """Numbers said in words, up to ninety-nine, as digits; and "minus 28" as -28."""
    if _SPELLED.search(text):
        for pattern, n in _numerals():
            text = pattern.sub(n, text)
    text = re.sub(r"\b(\d+)(?: and a half\b| ?½| 1/2\b)", r"\1.5", text)
    return re.sub(r"\bminus (?=\d)", "-", text)


def _numbers(line: str) -> Iterator[tuple[float, int, int]]:
    for m in _NUMBER.finditer(line):
        raw = m.group(2)
        tail = re.search(r"[.,](\d{1,2})$", raw)
        whole = re.sub(r"\D", "", raw[: tail.start()] if tail else raw)
        n = float(f"{whole}.{tail.group(1)}" if tail else whole)
        yield (-n if m.group(1) else n), m.start(), m.end()


def _near(line: str, start: int, end: int, words: tuple[str, ...], reach: int) -> bool:
    after = _WORD.findall(line[end:])[:reach]
    before = _WORD.findall(line[:start])[-reach:]
    return any(_has(" ".join(side), " ".join(_WORD.findall(w))) for side in (after, before) for w in words)


def _has(text: str, words: str) -> bool:
    inner = r"\s+".join(re.escape(w) for w in words.split())
    left = r"(?<!\w)" if words[0].isalnum() else ""
    right = r"(?!\w)" if words[-1].isalnum() else ""
    return re.search(left + inner + right, text) is not None


def _money(value: str, text: str) -> Iterator[str]:
    amount, code = value.split()
    marks = tuple(plain(m) for m in CURRENCY[code])
    for line in digits(text).splitlines():
        for n, start, end in _numbers(line):
            if abs(n - float(amount)) > 0.001:
                continue
            tail, head = line[end:].lstrip(), line[:start].rstrip()
            stuck = any(
                re.match(re.escape(m) + r"(?!\w)", tail) or re.search(r"(?<!\w)" + re.escape(m) + "$", head)
                for m in marks
            )
            if (
                stuck
                or _near(line, start, end, tuple(m for m in marks if m.isalpha()), 2)
                or _column(text, marks)
            ):
                yield line


def _column(text: str, marks: tuple[str, ...]) -> bool:
    """A table names its currency once, in a head: a short line holds the currency, but no amount."""
    return any(
        len(line) < 90
        and not re.search(r"\d", line)
        and any(_has(line, m) for m in marks if len(m) > 1 or m in "€£$₹₺¥")
        for line in text.splitlines()
    )


def _num(value: str, text: str) -> Iterator[str]:
    amount, _, units = value.partition(" ")
    words = tuple(plain(u).strip() for u in units.split("|"))
    for line in digits(text).splitlines():
        for n, start, end in _numbers(line):
            named = start > 0 and line[start - 1].isalpha()  # B2 and v5 are names
            if abs(n - float(amount)) < 0.001 and not named and _near(line, start, end, words, 4):
                yield line


def _day(value: str, text: str, today: date | None) -> Iterator[str]:
    day = date.fromisoformat(value)
    month = MONTHS[day.month - 1]
    name = rf"(?:{month}|{month[:3]}\.?|sept\.?)" if day.month == 9 else rf"(?:{month}|{month[:3]}\.?)"
    d, m, y = day.day, day.month, day.year
    year = rf"(?:{y}|{y % 100:02})"
    ways = [
        rf"\b0?{d}(?:st|nd|rd|th)?\.?(?: of)? {name}(?!\w)",
        rf"\b{name} (?:the )?0?{d}(?:st|nd|rd|th)?\b",
        rf"\b{y}-{m:02}-{d:02}\b",
        rf"(?<![\d.])0?{d}\. ?0?{m}\.(?: ?{year})?(?!\d)",
        rf"(?<![\d/])0?{d}/0?{m}(?:/{year})?(?![\d/])",
        rf"(?<![\d/])0?{m}/0?{d}(?:/{year})?(?![\d/])",
    ]
    if today is not None:
        left = (day - today).days
        ways += [rf"\bin {left} days\b"] if left > 1 else []
        ways += [r"\btomorrow\b"] if left == 1 else [r"\btoday\b"] if left == 0 else []
    yield from _lines(ways, digits(text))


def _time(value: str, text: str) -> Iterator[str]:
    h, m = (int(p) for p in value.split(":"))
    half = h % 12 or 12
    am = "p" if h >= 12 else "a"
    ways = [rf"(?<![\d:.])0?{h}[:.h]{m:02}(?!\d)", rf"(?<![\d:.])0?{half}[:.]{m:02} ?{am}\.?m"]
    if m == 0:
        ways += [rf"(?<![\d:.])0?{half} ?{am}\.?m", rf"(?<![\d:.])0?{h} o'?clock", rf"\bat {h}(?![\d:.])"]
    if m == 30:
        ways += [rf"\bhalf past {half}\b"]
    if m == 15:
        ways += [rf"\bquarter past {half}\b"]
    if m == 45:
        ways += [rf"\bquarter to {half % 12 + 1}\b"]
    yield from _lines(ways, digits(text))


def _lines(ways: list[str], text: str) -> Iterator[str]:
    for line in text.splitlines():
        if any(re.search(w, line) for w in ways):
            yield line


def places(fact: dict[str, Any], text: str, today: date | None = None) -> list[str]:
    """The lines of `text` (as compared) that say this fact. `today`: the day the text is read on."""
    text = plain(text)
    kind, value = fact["kind"], fact["value"]
    if kind == "money":
        found = _money(value, text)
    elif kind == "num":
        found = _num(value, text)
    elif kind == "date":
        found = _day(value, text, today)
    elif kind == "time":
        found = _time(value, text)
    else:
        ways = [plain(w).strip() for w in fact.get("ways") or [value]]
        found = (line for line in text.splitlines() if any(_has(line, w) for w in ways))
    return list(dict.fromkeys(found))


def says(fact: dict[str, Any], text: str, today: date | None = None) -> bool:
    return bool(places(fact, text, today))


def mentions(words: str, text: str) -> bool:
    """Whether these words stand in the text, whole, accents and case aside."""
    return any(_has(line, plain(words).strip()) for line in plain(text).splitlines())


#: Words that say a value is the old one.
_PAST = re.compile(
    r"\b(?:not|no longer|instead of|was|were|before|earlier|until now|previously|used to|moved|changed|old|"
    r"up from|down from|rather than)\b|->|→"
)


def stale(old: dict[str, Any], new: dict[str, Any], text: str, today: date | None = None) -> bool:
    """The old value stands there as if it held: in a line without the new one or a word of the past."""
    return any(not says(new, line, today) and not _PAST.search(line) for line in places(old, text, today))
