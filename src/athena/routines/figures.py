"""Whether two readings of one figure (a price, a rent, a count, a date) say the same.

A page writes one value many ways: 9,400,000 CZK, CZK 9.4M, or in Arabic digits. Where both readings are one
number with at most a currency and a scale, their values are compared; where either is anything else (a
date, a price per month), their cleaned text is. A loose reading that looked like a change would be noise.
"""

from __future__ import annotations

import re

#: Arabic-Indic and Extended Arabic-Indic digits, and the Arabic decimal and thousands marks.
_DIGITS = str.maketrans(
    "".join(chr(c) for c in (*range(0x660, 0x66A), *range(0x6F0, 0x6FA), 0x66B, 0x66C)),
    "01234567890123456789.,",
)
#: How a currency is written, to its code; a sign and a code are one currency.
CURRENCIES = {
    "czk": "czk", "kč": "czk", "kc": "czk",
    "eur": "eur", "€": "eur",
    "usd": "usd", "$": "usd", "us$": "usd",
    "gbp": "gbp", "£": "gbp",
    "egp": "egp", "e£": "egp", "le": "egp", "ج.م": "egp",
    "aed": "aed", "د.إ": "aed",
    "sar": "sar", "ر.س": "sar",
    "pln": "pln", "zł": "pln",
    "chf": "chf", "¥": "jpy", "jpy": "jpy", "₹": "inr", "inr": "inr",
}  # fmt: skip
SCALES = {
    "k": 1e3, "thousand": 1e3, "tis": 1e3, "ألف": 1e3,
    "m": 1e6, "mn": 1e6, "mil": 1e6, "mio": 1e6, "million": 1e6, "مليون": 1e6,
    "b": 1e9, "bn": 1e9, "billion": 1e9, "مليار": 1e9,
}  # fmt: skip
_NUMBER = re.compile(r"\d(?:[\d.,]|(?<=\d)[\s'](?=\d{3}(?!\d)))*")


def cleaned(figure: str) -> str:
    """The figure's text with what spelling alone changes taken out."""
    return "".join(figure.translate(_DIGITS).casefold().split())


def _number(text: str, scaled: bool) -> float | None:
    """The value of digits with their separators; None when the groups are not one number's (a date)."""
    text = "".join(text.split()).replace("'", "").rstrip(".,")
    marks = [c for c in text if c in ".,"]
    decimal = ""
    if len(set(marks)) == 2:
        decimal = marks[-1]
    elif len(marks) == 1:
        head, tail = re.split(r"[.,]", text)
        if scaled or len(tail) != 3 or head == "0":
            decimal = marks[0]
    whole, _, part = text.partition(decimal) if decimal else (text, "", "")
    groups = re.split(r"[.,]", whole)
    if any(len(g) != 3 for g in groups[1:]) or (len(groups) > 1 and len(groups[0]) > 3):
        return None
    if part and not part.isdigit():
        return None
    return float("".join(groups) + ("." + part if part else ""))


def value(figure: str) -> tuple[float, str] | None:
    """(the number, its currency's code or "") of a figure that is nothing more than that, else None."""
    text = figure.translate(_DIGITS).casefold().strip()
    found = list(_NUMBER.finditer(text))
    if len(found) != 1:
        return None
    before, after = text[: found[0].start()].strip(), text[found[0].end() :].strip()
    scale = 1.0
    for word in sorted(SCALES, key=len, reverse=True):
        if after.startswith(word) and not after[len(word) : len(word) + 1].isalnum():
            scale, after = SCALES[word], after[len(word) :].strip()
            break
    currency = ""
    for part in (before, after):
        part = part.strip(" .:,-\u2013=+~\u2248()")
        if part.endswith(",-"):
            part = part[:-2]
        if not part:
            continue
        code = CURRENCIES.get(part)
        if code is None or (currency and currency != code):
            return None
        currency = code
    number = _number(found[0].group(), scale != 1.0)
    return None if number is None else (round(number * scale, 4), currency)


def same(old: str, new: str) -> bool:
    """The two readings say one value. A currency named on one side only is not a difference."""
    if cleaned(old) == cleaned(new):
        return True
    a, b = value(old), value(new)
    if a is None or b is None:
        return False
    return a[0] == b[0] and (not a[1] or not b[1] or a[1] == b[1])
