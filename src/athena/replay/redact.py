"""The redactor (ADR 0053): what a judged example keeps of a conversation, with what names people and
their money replaced by stand-ins.

Four kinds are replaced:
- **addresses**: every e-mail address, Message-IDs included (they carry a domain);
- **amounts** of money, as the claim checker reads them (ADR 0037);
- **phone numbers**: 9 to 15 digits in one run of digits, spaces, dots, dashes and brackets, never a
  date;
- **names** it can tell: the names the mail's headers give (and each part of them), and a capitalised
  name after a greeting ("Hi Lumen,") or alone under a sign-off ("cheers" then "Alex").

Each distinct value gets one stand-in for the whole example, numbered in the order the fields are read,
so the same input always redacts the same way and a replay reads the same words every time. A stand-in
keeps its kind's shape, so the claim checker still reads it: an address becomes `contact1@example.invalid`
(`.invalid` is nobody's domain), an amount keeps its currency and becomes `9001`, `9002`, ... (one per
bare value, so "$1,200.00" and "1200 EUR" stay one amount), a phone `+1-555-0101` (the range kept for
fiction), a name `Person A`.

Pure: no clock, no store, no I/O. What it cannot tell stays as written (a name never in a header nor
after a greeting, an amount in words, a street address); the example counts what was replaced.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from typing import Literal

# The claim checker's own reading of money, so what the redactor replaces is exactly what it compares.
from athena.twins.claims import _MONEY as MONEY
from athena.twins.claims import _amount as bare_amount

Kind = Literal["addresses", "phones", "amounts", "names"]
KINDS: tuple[Kind, ...] = ("addresses", "phones", "amounts", "names")

ADDRESS = re.compile(r"(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_PHONE = re.compile(r"(?<![\w+])\+?\(?\d[\d ().-]{7,}\d(?!\w)")
_DATEISH = re.compile(r"\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}")
PHONE_DIGITS = (9, 15)

_TITLE = r"(?:(?:Mr|Mrs|Ms|Mx|Dr|Prof)\.?\s+)?"
_NAME = r"([A-Z][a-z]+(?:[ -][A-Z][a-z]+)?)"
_GREETING = re.compile(
    r"\b(?i:hi|hello|hey|dear|thanks|thank you|morning|evening)[ \t]*,?[ \t]+" + _TITLE + _NAME
)
_SIGNOFF = re.compile(
    r"^[ \t]*(?i:cheers|best|best wishes|regards|kind regards|best regards|warm regards|thanks|thank you|"
    r"many thanks|sincerely|yours|warmly|love|take care)[ \t]*[,.!-]*[ \t]*\r?\n[ \t]*" + _NAME + r"[ \t]*$",
    re.M,
)
#: Capitalised words a greeting or sign-off is followed by that name nobody.
_NOT_NAMES = frozenset(
    {
        *("There", "All", "Everyone", "Everybody", "Team", "Folks", "Again", "So", "For", "You", "Sir"),
        *("Madam", "Both", "Guys", "Friend", "Friends", "Regards", "Wishes", "Much", "Very", "Thanks"),
        *("Hi", "Hello", "Hey", "Dear", "Good", "The", "This", "That", "Just", "Sure", "Yes", "No", "Ok"),
        *("Okay", "Today", "Tomorrow", "Tonight"),
        # a day or a month is a date the claim checker compares, never a name
        *("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"),
        *("January", "February", "March", "April", "May", "June", "July", "August", "September"),
        *("October", "November", "December"),
    }
)
_PART = re.compile(r"[A-Za-z][A-Za-z'-]+")
NAME_PART_MIN = 3  # a header name's part shorter than this is not looked for alone


def _letters(n: int) -> str:
    """0 -> A, 25 -> Z, 26 -> AA."""
    out = ""
    n += 1
    while n:
        n, r = divmod(n - 1, 26)
        out = chr(65 + r) + out
    return out


def _digits(text: str) -> int:
    return sum(c.isdigit() for c in text)


@dataclass
class Redactor:
    """One example's redaction: `learn` the names first, then pass every field through `text` in a fixed
    order. The same inputs always give the same stand-ins."""

    _seen: dict[tuple[Kind, str], str] = field(default_factory=dict)
    _numbered: dict[Kind, int] = field(default_factory=lambda: dict.fromkeys(KINDS, 0))
    _names: dict[str, str] = field(default_factory=dict)  # a name as written -> its stand-in
    _used: set[tuple[Kind, str]] = field(default_factory=set)
    _pattern: re.Pattern[str] | None = None

    # --- names ------------------------------------------------------------------------------------

    def learn(self, known: Iterable[str], texts: Iterable[str]) -> None:
        """Names from the headers first (each full name and its parts share one stand-in), then the ones
        a greeting or a sign-off names in `texts`, in the order met."""
        for raw in known:
            if "@" in raw:
                continue
            parts = [p for p in _PART.findall(raw) if p[0].isupper()]
            if not parts:
                continue
            full = " ".join(parts)
            stand_in = self._names.get(full) or self._new_name(full)
            for part in parts:
                if len(part) >= NAME_PART_MIN:
                    self._names.setdefault(part, stand_in)
        for text in texts:
            for pattern in (_GREETING, _SIGNOFF):
                for m in pattern.finditer(text):
                    said = re.split(r"[ -]", m.group(1))
                    if said[0] in _NOT_NAMES:
                        continue  # "Hi There" or "Thanks Friday" names nobody
                    words = [w for w in said if w not in _NOT_NAMES]
                    found = m.group(1) if len(words) == len(said) else words[0]
                    if found not in self._names:
                        stand_in = self._names.get(words[0]) or self._new_name(found)
                        self._names[found] = stand_in
                        for word in words:
                            if len(word) >= NAME_PART_MIN:
                                self._names.setdefault(word, stand_in)
        ordered = sorted(self._names, key=lambda n: (-len(n), n))
        self._pattern = (
            re.compile(r"(?<![\w@])(?:" + "|".join(re.escape(n) for n in ordered) + r")(?![\w@])")
            if ordered
            else None
        )

    def _new_name(self, full: str) -> str:
        stand_in = f"Person {_letters(self._numbered['names'])}"
        self._numbered["names"] += 1
        self._names[full] = stand_in
        return stand_in

    # --- the other kinds --------------------------------------------------------------------------

    def _stand_in(self, kind: Kind, key: str) -> str:
        found = self._seen.get((kind, key))
        if found is None:
            self._numbered[kind] += 1
            n = self._numbered[kind]
            if kind == "addresses":
                found = f"contact{n}@example.invalid"
            elif kind == "amounts":
                found = str(9000 + n)
            else:
                found = f"+1-555-01{n:02d}" if n < 100 else f"+1-555-{n:04d}"
            self._seen[(kind, key)] = found
        self._used.add((kind, key))
        return found

    def _money(self, m: re.Match[str]) -> str:
        """The amount's digits (and its k or m) become its stand-in; its currency stays as written."""
        digits_at, scale_at = (1, 2) if m.group(1) else (3, 4)
        start = m.start(digits_at)
        end = m.end(scale_at) if m.group(scale_at) else m.end(digits_at)
        bare = bare_amount(m.group(digits_at), m.group(scale_at) or "")
        whole = m.group(0)
        return whole[: start - m.start()] + self._stand_in("amounts", bare) + whole[end - m.start() :]

    def _phone(self, m: re.Match[str]) -> str:
        found = m.group(0)
        low, high = PHONE_DIGITS
        if not low <= _digits(found) <= high or _DATEISH.search(found):
            return found
        return self._stand_in("phones", re.sub(r"\D", "", found))

    def text(self, value: str) -> str:
        """One field, redacted: addresses, then amounts, then phone numbers, then names."""
        out = ADDRESS.sub(lambda m: self._stand_in("addresses", m.group(0).lower()), value)
        out = MONEY.sub(self._money, out)
        out = _PHONE.sub(self._phone, out)
        if self._pattern is not None:
            pattern = self._pattern

            def name(m: re.Match[str]) -> str:
                self._used.add(("names", self._names[m.group(0)]))
                return self._names[m.group(0)]

            out = pattern.sub(name, out)
        return out

    def texts(self, values: Iterable[str]) -> list[str]:
        return [self.text(v) for v in values]

    def counts(self) -> dict[Kind, int]:
        """How many distinct values of each kind were replaced."""
        return {kind: sum(1 for k, _ in self._used if k == kind) for kind in KINDS}


def redact(fields: Sequence[str], names: Iterable[str] = ()) -> tuple[list[str], dict[Kind, int]]:
    """`fields` redacted in order with one set of stand-ins, and the counts of what was replaced."""
    redactor = Redactor()
    redactor.learn(names, fields)
    return redactor.texts(fields), redactor.counts()
