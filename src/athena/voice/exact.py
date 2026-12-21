"""Whether the voice said Athena's line as she wrote it.

Case, punctuation and spacing do not count. Numbers do, to the digit. The voice's transcript spells them
out ("four hundred twelve euros and fifty cents" for "€412.50", measured 2026-12-21), so spelled-out
English numbers are read back to digits, and a written number is matched against the ways it is read
aloud: a year in pairs, a time without its colon, a day as "the twelfth of March", digits one by one. A
currency counts, whichever way it is written: "$412" is not "€412".

A reading not listed here is called different. That errs towards a false alarm (the window shows the
line instead), never towards calling a wrong amount right.
"""

from __future__ import annotations

import re
import unicodedata
from decimal import Decimal

_CURRENCIES = {
    "eur": ("€", "eur", "euro", "euros"),
    "usd": ("$", "usd", "dollar", "dollars"),
    "gbp": ("£", "gbp", "pound", "pounds"),
    "aed": ("aed", "dirham", "dirhams"),
    "czk": ("kč", "czk", "koruna", "koruny", "korun"),
    "jpy": ("¥", "jpy", "yen"),
    "inr": ("₹", "inr", "rupee", "rupees"),
    "chf": ("chf", "franc", "francs"),
}
_CODE = {word: code for code, words in _CURRENCIES.items() for word in words}
_HUNDREDTHS = {"cent": ("eur", "usd"), "cents": ("eur", "usd"), "pence": ("gbp",), "fils": ("aed",)}
_SPOKEN = {"%": "percent", "&": "and", "+": "plus", "=": "equals", "@": "at", "°": "degrees"}
_SPOKEN["negative"] = "minus"


def _counted(words: str, start: int) -> dict[str, int]:
    return {word: n for n, word in enumerate(words.split(), start)}


_UNITS = _counted(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
    "sixteen seventeen eighteen nineteen",
    0,
)
_TENS = {w: 10 * n for w, n in _counted("twenty thirty forty fifty sixty seventy eighty ninety", 2).items()}
_SCALES = {"thousand": 10**3, "million": 10**6, "billion": 10**9, "trillion": 10**12}
_ORDINALS = {"thirtieth": 30} | _counted(
    "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth "
    "fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth",
    1,
)
_MONTHS = _counted("january february march april may june july august september october november december", 1)

#: Marks inside an address or a file name, which the voice names or passes over: "kestrel dot example".
_MARKS = {".": "dot", "/": "slash", ":": "colon", "?": "questionmark", "_": "underscore"}
_RANGE = "~"  # the dash of "10-12"

#: An ordinal, a number with the marks that belong to it, a word (its apostrophes gone already), or a
#: sign with a meaning. Anything else is punctuation.
_TOKEN = re.compile(
    r"\d+(?:st|nd|rd|th)\b|\d+(?:[.,:]\d+)*|[^\W\d_]+|[€$£¥₹%&+=@°]|-(?=[€$£¥₹]?\d)"
    r"|(?<=[^\W\d_])[.:/?_](?=[^\W\d_]|/)|(?<=[:/])/(?=[^\W\d_]|/)"
)
#: Words a number may still go on with, for a line that is not finished.
_OPEN = frozenset([*_UNITS, *_TENS, *_SCALES, *_ORDINALS, *_CODE, *_HUNDREDTHS])
_OPEN |= {"hundred", "and", "point", "minus", "percent", "oh"}


def _number(raw: str) -> str:
    """ "1,250" is 1250 and "412,50" is 412.50; every other mark inside a number stays."""
    if re.fullmatch(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?", raw):
        return raw.replace(",", "")
    return raw.replace(",", ".") if re.fullmatch(r"\d+,\d{1,2}", raw) else raw


def _raw(text: str) -> list[str]:
    text = unicodedata.normalize("NFC", text).casefold().replace("\u2212", "-")  # the real minus sign
    text = re.sub(r"(?<=\d)\s?\u2013\s?(?=\d)", "-", text)  # 10\u201312
    text = re.sub(r"(?<=\w)['\u2019`](?=\w)", "", text)  # it's, l'eau
    out: list[str] = []
    for m in _TOKEN.finditer(text):
        raw = m.group()
        if raw == "-":  # a minus, unless it joins two things: 10-12, covid-19
            before = text[m.start() - 1 : m.start()]
            if not before.isalnum():
                out.append("minus")
            elif before.isdecimal() and text[m.end()].isdecimal():
                out.append(_RANGE)
        elif raw[0].isdecimal():
            digits = "".join(str(unicodedata.decimal(c)) if c.isdecimal() else c for c in raw)
            out.append(f"{int(digits[:-2])}th" if digits[-1].isalpha() else _number(digits))
        else:
            out.append(_SPOKEN.get(raw, raw))
    return out


def _below_thousand(words: list[str], i: int) -> tuple[int, int] | None:
    """A spelled-out number under a thousand (or "twenty five hundred") from `i`: (value, where it ends)."""

    def two_digits(i: int) -> tuple[int, int] | None:
        word = words[i] if i < len(words) else ""
        if word in _UNITS:
            return _UNITS[word], i + 1
        if word not in _TENS:
            return None
        unit = _UNITS.get(words[i + 1], 0) if i + 1 < len(words) else 0
        return (_TENS[word] + unit, i + 2) if 0 < unit < 10 else (_TENS[word], i + 1)

    got = two_digits(i)
    if got is None or got[0] == 0 or got[1] >= len(words) or words[got[1]] != "hundred":
        return got
    value, i = got[0] * 100, got[1] + 1
    more = two_digits(i + 1 if i < len(words) and words[i] == "and" else i)
    return (value + more[0], more[1]) if more and more[0] else (value, i)


def _spelled(words: list[str], i: int) -> tuple[str, int] | None:
    """The spelled-out number starting at `i`, as digits, and where it ends."""
    if words[i] in _ORDINALS:
        return f"{_ORDINALS[words[i]]}th", i + 1
    if words[i] in _TENS and i + 1 < len(words) and 0 < _ORDINALS.get(words[i + 1], 0) < 10:
        return f"{_TENS[words[i]] + _ORDINALS[words[i + 1]]}th", i + 2
    part = _below_thousand(words, i)
    if part is None:
        return None
    total, last = 0, 10**15
    while part is not None:
        value, i = part
        scale = _SCALES.get(words[i], 1) if i < len(words) else 1
        if scale == 1 or scale >= last:
            total += value
            break
        total, last, i = total + value * scale, scale, i + 1
        after = i + 1 if i < len(words) and words[i] == "and" else i
        part = _below_thousand(words, after)
        if part is not None and part[0] == 0:
            break
    digits = str(total)
    while i + 1 < len(words) and words[i] == "point" and words[i + 1] in {**_UNITS, **_TENS}:
        i, digits = i + 1, digits + "."
        while (more := _below_thousand(words, i)) is not None and more[0] < 100:
            digits, i = digits + str(more[0]), more[1]
    return digits, i


def _is_number(word: str) -> bool:
    return word[0].isdecimal() and not word.endswith("th")


def tokens(text: str) -> list[str]:
    """The words of `text`; each number as digits, and an amount of money as one word: `412.50 eur`."""
    words, plain = _raw(text), list[str]()
    for at in range(len(words) - 1):  # a million, a hundred
        if words[at] == "a" and (words[at + 1] in _SCALES or words[at + 1] == "hundred"):
            words[at] = "one"
    i = 0
    while i < len(words):
        found = _spelled(words, i)
        word, i = found if found is not None else (words[i], i + 1)
        if i < len(words) and words[i] in _SCALES and re.fullmatch(r"\d+(\.\d+)?", word):  # 1.5 million
            word, i = f"{(Decimal(word) * _SCALES[words[i]]).normalize():f}", i + 1
        plain.append(word)
    return _amounts(plain)


def _money(number: str, code: str) -> str:
    return f"{number}0 {code}" if re.fullmatch(r"\d+\.\d", number) else f"{number} {code}"


def _amounts(words: list[str]) -> list[str]:
    out: list[str] = []
    i = 0
    while i < len(words):
        code = _CODE.get(words[i])
        at = i + 2 if code and words[i + 1 : i + 2] == ["minus"] else i + 1
        if code and at < len(words) and _is_number(words[at]):  # €412, EUR 412, €-5
            out += [*words[i + 1 : at], _money(words[at], code)]
            i = at + 1
        elif _is_number(words[i]) and i + 1 < len(words) and words[i + 1] in _CODE:  # 412 euros
            code, number, i = _CODE[words[i + 1]], words[i], i + 2
            at = i + 1 if words[i : i + 1] == ["and"] else i
            rest = words[at : at + 2]  # and fifty cents
            small = len(rest) == 2 and re.fullmatch(r"\d{1,2}", rest[0])
            if small and code in _HUNDREDTHS.get(rest[1], ()) and number.isdecimal():
                number, i = f"{number}.{int(rest[0]):02d}", at + 2
            out.append(_money(number, code))
        else:
            out.append(words[i])
            i += 1
    return out


def _run(words: list[str]) -> str:
    """Words run together, so spacing cannot matter; a number keeps its edges, so it always does."""
    return "".join(f"<{w}>" if w[0].isdecimal() else w for w in words if w not in _MARKS and w != _RANGE)


def _readings(words: list[str], i: int) -> list[str]:
    """The ways the written word at `i` is read aloud."""
    word = words[i]
    before, after = words[i - 1] if i else "", words[i + 1] if i + 1 < len(words) else ""
    if word in _MARKS:
        return ["", _MARKS[word]]
    if word == _RANGE:
        plain = (
            not before.startswith("0")
            and not after.startswith("0")
            and _RANGE not in words[max(i - 2, 0) : i] + words[i + 1 : i + 3]
        )
        return [
            "",
            *(["to"] if plain else []),
            *(["and"] if words[max(i - 2, 0) : i - 1] == ["between"] else []),
        ]
    ways = [[word]]
    if m := re.fullmatch(r"(\d{1,2}):(\d\d)", word):
        hour, minute = str(int(m[1])), int(m[2])
        if minute >= 10:
            ways.append([hour, str(minute)])
        else:
            ways += [[hour, "oh", str(minute)]] if minute else [[hour], [hour, "oclock"]]
    elif re.fullmatch(r"\d+", word):
        if len(word) > 1:
            ways.append(list(word))
        if re.fullmatch(r"(1[1-9]|20)[1-9]\d", word):
            ways.append([word[:2], word[2:]])
        elif re.fullmatch(r"(1[1-9]|20)0[1-9]", word):
            ways.append([word[:2], "oh", word[3]])
    elif m := re.fullmatch(r"0\.(\d\d) (eur|usd|gbp)", word):
        ways.append([str(int(m[1])), "pence" if m[2] == "gbp" else "cents"])
    elif m := re.fullmatch(r"(\d+)\.(\d\d) ([a-z]+)", word):
        ways.append([f"{m[1]} {m[3]}", str(int(m[2]))])  # 412 euros 50
    if re.fullmatch(r"\d{1,2}(th)?", word):
        day = word if word.endswith("th") else f"{int(word)}th"
        if after in _MONTHS:
            ways += [[day], ["the", day, "of"]]
        elif before in _MONTHS:
            ways += [[day], ["the", day]]
    return [_run(way) for way in ways]


def _match(said: str, written: str) -> tuple[bool, bool]:
    """(all of the line was said and nothing else, what was said is a beginning of the line)"""
    words = tokens(written)
    ends, begun = {0}, not said
    for i in range(len(words)):
        ways, reached = _readings(words, i), set[int]()
        for at in ends:
            left = said[at:]
            begun = begun or any(way.startswith(left) for way in ways)
            reached |= {at + len(way) for way in ways if left.startswith(way)}
        ends = reached
    return len(said) in ends, begun or len(said) in ends


def same(said: str, written: str) -> bool:
    return _match(_run(tokens(said)), written)[0]


def begins(said: str, written: str, *, growing: bool) -> bool:
    """Whether what was said so far is a beginning of the line. While it is still `growing`, its last two
    words are left out, for they may not be whole, and so is a number they may still belong to."""
    if growing:
        words = said.split()[:-2]
        while words and all(w in _OPEN or w[0].isdecimal() for w in _raw(words[-1])):
            words.pop()
        said = " ".join(words)
    return _match(_run(tokens(said)), written)[1]


def anything(text: str) -> bool:
    return bool(_raw(text))
