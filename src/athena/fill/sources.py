"""What the project's files say, put beside what stands already. One call for each stretch of a file (surface
`fill`, told by `file.md`), its words fenced. A program then looks for every value in the line it is said to
come from: what does not stand there word for word is left out, and nothing of a file becomes a draft of
hers, for a draft's words go where a file's words may not."""

from __future__ import annotations

import re
from collections.abc import Iterator, Mapping
from dataclasses import dataclass, field
from functools import cache
from importlib import resources
from typing import TYPE_CHECKING, Any

from athena.calls import Call, first_object
from athena.contracts import FileItem, FilePart, OwnSet, PageRecord, PageRow
from athena.engine import EngineError
from athena.fill import relied, shape
from athena.fill import talk as talks
from athena.fill.state import Waits
from athena.own import rules

if TYPE_CHECKING:
    from athena.app import Daemon

#: How much of one file is read into a page, in calls of about 24,000 letters.
STRETCHES = 4
#: So much of what a line says in words has to stand there.
WORDS_SHARE = 0.75

_NUMBER = re.compile(r"\d+(?:[.,'\u00a0\u202f ]\d{3})+(?:[.,]\d+)?(?!\d)|\d+(?:[.,]\d+)?")
_ISO = re.compile(r"(?<!\d)(\d{4})-(\d\d)-(\d\d)(?!\d)")
_DOTTED = re.compile(r"(?<!\d)(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4}|\d{2})?(?!\d)")
_SLASHED = re.compile(r"(?<![\w/])(\d{1,2})/(\d{1,2})/(\d{4}|\d{2})(?![\w/])")
_CELL = re.compile(r"(.*!)[A-Z]{1,3}(\d+)$")
#: How the names of the months begin: English, German, Czech, French, Spanish and Arabic.
_MONTHS = (
    ("jan", "jän", "led", "ene", "يناير", "كانون الثاني"),
    ("feb", "úno", "fév", "فبراير", "شباط"),
    ("mar", "mär", "bře", "مارس", "آذار"),
    ("apr", "dub", "avr", "abr", "أبريل", "ابريل", "نيسان"),
    ("may", "mai", "kvě", "مايو", "أيار"),
    ("jun", "juin", "červen", "června", "يونيو", "حزيران"),
    ("jul", "juil", "červenec", "července", "يوليو", "تموز"),
    ("aug", "srp", "août", "ago", "أغسطس", "آب"),
    ("sep", "zář", "سبتمبر", "أيلول"),
    ("oct", "okt", "říj", "أكتوبر", "تشرين الأول"),
    ("nov", "lis", "نوفمبر", "تشرين الثاني"),
    ("dec", "dez", "pro", "déc", "dic", "ديسمبر", "كانون الأول"),
)


@dataclass
class Found:
    """What one stretch of a file brings."""

    rows: list[PageRow] = field(default_factory=list)
    places: dict[str, dict[str, str]] = field(default_factory=dict)
    sure: list[Waits] = field(default_factory=list)


@cache
def told() -> str:
    """The instructions of the call."""
    return resources.files("athena").joinpath("fill", "file.md").read_text(encoding="utf-8")


def ask(call: Call, own: OwnSet, records: list[PageRecord], words: str, day: str) -> dict[str, Any]:
    """What she finds in one stretch; `words` are fenced (`intake.reading.told`)."""
    there = "\n".join(_there(own, r) for r in records if r["kind"] in shape.kinds(own)) or "- nothing"
    prompt = (
        f"Today is {day}.\n\n{shape.told(own)}\n\nWhat stands there already:\n{there}\n\nThe file:\n{words}"
    )
    for more in ("", "\n\nYour last answer could not be read. Answer with the JSON object only."):
        found = first_object(call.ask("writer", told(), prompt + more, "fill", "file").text, "records")
        if isinstance(found, dict):
            return found
    raise EngineError("What the file says could not be put into the page")


def _there(own: OwnSet, r: PageRecord) -> str:
    held = ", ".join(f"{f} {rules.json_text(v)}" for f, v in r["fields"].items() if not shape.empty(v))
    return f"- {r['kind']}:{r['key']}: {held}"


def read(
    raw: Mapping[str, Any],
    own: OwnSet,
    records: list[PageRecord],
    item: FileItem,
    parts: Mapping[str, FilePart],
    taken: set[str],
) -> Found:
    """Her answer held against the lines of the file. `taken`: every key there ever was, so that nothing the
    person took out comes back under its name."""
    return _Reading(own, records, item, parts, taken).read(raw)


class _Reading:
    def __init__(
        self,
        own: OwnSet,
        records: list[PageRecord],
        item: FileItem,
        parts: Mapping[str, FilePart],
        taken: set[str],
    ) -> None:
        self.own, self.item, self.parts = own, item, parts
        self.held = {(r["kind"], r["key"]): r for r in records}
        self.taken = taken
        self.out = Found()

    def read(self, raw: Mapping[str, Any]) -> Found:
        given = list(self._given(raw))
        #: What she called a new record -> its key. A key goes where a file's words may not, so it holds none.
        self.keys: dict[tuple[str, str], str] = {}
        #: The lines each of them was read in.
        self.lines: dict[tuple[str, str], set[str]] = {}
        for kind, key, _, at in given:
            if kind != "value" and (kind, key) not in self.held:
                self.keys.setdefault((kind, key), self._new(kind))
                self.lines[(kind, key)] = {str(x) for x in (at.values() if isinstance(at, dict) else [at])}
        for kind, key, fields, at in given:
            self._record(kind, key, fields, at)
        self._links()
        return self.out

    def _given(self, raw: Mapping[str, Any]) -> Iterator[tuple[str, str, dict[str, Any], Any]]:
        values = raw.get("values")
        for key, x in (values if isinstance(values, dict) else {}).items():
            if isinstance(x, dict) and shape.fields(self.own, "value", str(key)):
                yield "value", str(key), {"value": x.get("is")}, x.get("from")
        seen = set()
        records = raw.get("records")
        for r in records if isinstance(records, list) else []:
            if not isinstance(r, dict) or not isinstance(r.get("fields"), dict):
                continue
            kind, key = str(r.get("kind") or ""), shape.key_of(str(r.get("key") or "").partition(":")[2])
            key = key or shape.key_of(r.get("key"))
            if kind == "value" or not key or (kind, key) in seen or not shape.fields(self.own, kind, key):
                continue
            seen.add((kind, key))
            yield kind, key, r["fields"], r.get("from")

    def _new(self, kind: str) -> str:
        n = 1
        while f"{kind}:file-{n}" in self.taken:
            n += 1
        self.taken.add(f"{kind}:file-{n}")
        return f"file-{n}"

    def _record(self, kind: str, key: str, fields: dict[str, Any], at: Any) -> None:
        found = self.held.get((kind, key))
        name = key if kind == "value" or found else self.keys[(kind, key)]
        ref, specs = f"{kind}:{name}", shape.fields(self.own, kind, key)
        now: Mapping[str, Any] = found["fields"] if found else {}
        drafts = found.get("guessed", []) if found else []
        put: dict[str, Any] = {}
        for f, raw in fields.items():
            place = str((at.get(f) if isinstance(at, dict) else at) or "").strip("[] ")
            part = self._part(place)
            if f not in specs or part is None:
                continue
            spec, v = specs[f], raw
            if spec["type"] in ("link", "links"):
                v = self._linked(spec, raw, part)
            else:
                v, _ = shape.fits(spec, raw, ())
                if v is not None and not stands(spec, v, part, self.item):
                    v = None
            if v is None:
                continue
            before = now.get(f)
            open_ = shape.empty(before) or f in drafts
            kinds = shape.kinds(self.own).get(kind)
            if relied.rests(spec, v) or relied.state(spec, v, kinds):
                if not rules.same(before, v):  # a paper that says "paid" is asked about, never taken over
                    self._sure(ref, f, v, place, "relied")
            elif open_:
                put[f] = v
                self.out.places.setdefault(ref, {})[f] = place
            elif not rules.same(before, v) and spec["type"] not in ("words", "link", "links"):
                self._sure(ref, f, v, place, "differs")
        if put:
            self.out.rows.append({"kind": kind, "key": name, "fields": put})

    def _sure(self, ref: str, f: str, v: Any, at: str, why: Any) -> None:
        self.out.sure.append(
            {"record": ref, "field": f, "says": v, "origin": f"file:{self.item['id']}", "at": at, "why": why}
        )

    def _part(self, at: str) -> FilePart | None:
        cell = _CELL.match(at)
        return self.parts.get(at) or (self.parts.get(cell.group(1) + cell.group(2)) if cell else None)

    def _linked(self, spec: Mapping[str, Any], raw: Any, part: FilePart) -> Any:
        """The keys she links to, where the line speaks of them; a new one was read in that line."""
        to, out = str(spec.get("kind") or ""), []
        for x in raw if isinstance(raw, list) else [raw]:
            key = str(x or "").removeprefix(f"{to}:")
            found = self.held.get((to, key))
            if found and talks.names(shape.named(self.own, to, key, found["fields"]), part["text"]):
                out.append(key)
            elif part["at"] in self.lines.get((to, key), ()):
                out.append(self.keys[(to, key)])
        return (out or None) if spec["type"] == "links" else (out[0] if out else None)

    def _links(self) -> None:
        """A link to a new record of which nothing could be put in points to nothing."""
        there = {f"{k}:{key}" for k, key in self.held} | {f"{r['kind']}:{r['key']}" for r in self.out.rows}
        for row in list(self.out.rows):
            for f, spec in shape.fields(self.own, row["kind"], row["key"]).items():
                if spec["type"] in ("link", "links") and f in row["fields"]:
                    v = row["fields"][f]
                    if any(
                        f"{spec.get('kind')}:{x}" not in there for x in (v if isinstance(v, list) else [v])
                    ):
                        del row["fields"][f]
        self.out.rows = [r for r in self.out.rows if r["fields"]]


# --- whether it stands in the line --------------------------------------------------------------------


def stands(spec: Mapping[str, Any], v: Any, part: FilePart, item: FileItem) -> bool:
    """Whether the line says this value. Where two readings of a picture differ, both have to."""
    texts = [part["text"], *([part["other"]] if "other" in part else [])]
    return all(_in(spec["type"], v, text, item) for text in texts)


def _in(kind: str, v: Any, text: str, item: FileItem) -> bool:
    if kind in ("number", "money"):
        return any(abs(n - float(v)) < 0.005 for n in numbers(text))
    if kind == "numbers":
        return all(_in("number", x, text, item) for x in v)
    if kind == "day":
        return _day(str(v), text, item)
    if kind == "month":
        return _month(int(str(v)[5:7]), text) and str(v)[:4] in text
    if kind == "time":
        hour, _, minute = str(v).partition(":")
        return any(
            int(h) == int(hour) and int(m or 0) == int(minute or 0)
            for h, m in re.findall(r"(?<!\d)(\d{1,2})(?:[:.h](\d\d))?(?!\d)", text)
        )
    if kind == "rhythm":
        return False  # how often something comes again is read by nobody a second time
    wanted = talks.tokens(str(v))
    here = talks.tokens(text)
    return bool(wanted) and len(wanted & here) >= WORDS_SHARE * len(wanted) and not _digits(wanted - here)


def _digits(them: set[str]) -> bool:
    return any(c.isdigit() for w in them for c in w)


def numbers(text: str) -> list[float]:
    """Every number of a line, in each way it can be read: "1.640" is a thousand and more, or one and some."""
    out: list[float] = []
    for m in _NUMBER.finditer(text):
        raw = re.sub(r"['\u00a0\u202f ]", "", m.group(0))
        if len(re.findall(r"[.,]", raw)) > 1 or re.search(r"[.,]\d{3}$", raw):
            last = max(raw.rfind("."), raw.rfind(","))
            whole = len(raw) - last - 1 == 3
            out.append(
                float(
                    re.sub(r"[.,]", "", raw if whole else raw[:last])
                    + ("" if whole else f".{raw[last + 1 :]}")
                )
            )
        if len(re.findall(r"[.,]", raw)) <= 1:
            out.append(float(raw.replace(",", ".")))
        out += [float(x) for x in m.group(0).split() if x.isdigit()] if " " in m.group(0) else []
    return out


def _day(v: str, text: str, item: FileItem) -> bool:
    year, month, day = int(v[:4]), int(v[5:7]), int(v[8:10])
    if whole := _ISO.findall(text):
        return (f"{year:04}", v[5:7], v[8:10]) in whole
    if "days" in item and _SLASHED.search(text):
        order = item["days"]["order"]
        if order == "ask":
            return False  # the person is asked how this file writes its days
        both = [(b, a, y) if order == "month_first" else (a, b, y) for a, b, y in _SLASHED.findall(text)]
        return any((int(d), int(m), int(y) % 100) == (day, month, year % 100) for d, m, y in both)
    if both := [*_DOTTED.findall(text), *_SLASHED.findall(text)]:
        ways = [*both, *((b, a, y) for a, b, y in _SLASHED.findall(text) if int(b) > 12)]
        return any(
            (int(d), int(m)) == (day, month) and (not y or int(y) % 100 == year % 100) for d, m, y in ways
        )
    years = re.findall(r"(?<!\d)(?:19|20)\d\d(?!\d)", text)
    if years and str(year) not in years:
        return False
    return str(day) in re.findall(r"(?<!\d)0?(\d{1,2})(?!\d)", text) and _month(month, text)


def _month(month: int, text: str) -> bool:
    """The month by its name; one written in another language is not taken for it."""
    words = text.casefold()
    return any(re.search(rf"(?<!\w){name}", words) for name in _MONTHS[month - 1])


def lines(daemon: Daemon, space_id: str, file_id: str, start: int, until: int) -> dict[str, FilePart]:
    """The lines a stretch of the file held, by their place."""
    from athena.intake import reading

    out: dict[str, FilePart] = {}
    while start < until:
        read_ = reading.parts(daemon, space_id, file_id, start=start, limit=until - start)
        if not read_["parts"]:
            break
        out |= {p["at"]: p for p in read_["parts"]}
        start += len(read_["parts"])
    return out
