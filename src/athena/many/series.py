"""Series among the names of a folder's files (ADR 0191): chapters by number, papers by month, one file a
year. Names and days alone: no file is opened, and nothing is asked of a model.

What it says is what the names show, never what is behind it: "no file for November", not "the invoice of
November is missing". So where a name may mean something else (versions of one thing, what a camera or a
program numbered, a size) nothing is said, and where the folder could not be seen whole no gap is."""

from __future__ import annotations

import re
import unicodedata
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import date, timedelta
from itertools import pairwise
from statistics import median
from typing import Any, Literal

from athena.many import days

Unit = Literal["number", "month", "quarter", "year", "day"]

#: So many different members make a series.
LEAST = 3
#: Of a series no more may be missing inside than this share of what is there; else its numbers are names.
GAPS_SHARE = 0.5
#: What follows the last member is told as not there only from so many members on, for so many of them at most
#: (a longer silence is an end), and so many days after the latest one ever came.
DUE_LEAST = 4
DUE_MOST = 3
DUE_DAYS = 7
LATE_OF = 6  # how late one comes is taken from the last so many
#: Members lie still when they were not touched for so many days, and the one right before and the one right
#: after them were touched so many days later: so many in a row at most. Chapters nobody came to yet do not.
STILL_DAYS = 60
STILL_RUN = 20
SERIES_MAX = 6
NAME_CHARS = 40


@dataclass(frozen=True)
class Item:
    """One name in the folder. `loose`: it is there, and is told of nowhere: a file no program of ours knows,
    or one whose name says it holds secrets. It can fill a gap."""

    path: str
    day: float
    folder: bool = False
    loose: bool = False
    picture: bool = False


@dataclass(frozen=True)
class _Reading:
    """One way to read a name: `value` of `unit`, and the words around it."""

    unit: Unit
    value: int
    before: str
    after: str
    shown: tuple[str, str]  # those words as they are written
    until: int = 0  # the last one of several in one file ("chapters 4-6")


# --- names -----------------------------------------------------------------------------------------------


def fold(text: str) -> str:
    """Letters without marks and case, digits as 0-9."""
    text = "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c))
    return "".join(str(unicodedata.digit(c)) if c.isdigit() else c for c in text.casefold())


def _months() -> dict[str, int]:
    """Every name of a month, folded: English, Czech (as named, in a date, and both cut short), Arabic by the
    names of the Nile and of the Levant."""
    told = (
        "january jan leden ledna led يناير كانون_الثاني",
        "february feb unor unora uno فبراير شباط",
        "march mar brezen brezna bre مارس آذار",
        "april apr duben dubna dub أبريل إبريل نيسان",
        "may kveten kvetna kve مايو أيار",
        "june jun cerven cervna يونيو حزيران",
        "july jul cervenec cervence يوليو تموز",
        "august aug srpen srpna srp أغسطس آب",
        "september sep sept zari سبتمبر أيلول",
        "october oct rijen rijna rij أكتوبر تشرين_الأول",
        "november nov listopad listopadu lis نوفمبر تشرين_الثاني",
        "december dec prosinec prosince pro ديسمبر كانون_الأول",
    )
    return {fold(word).replace("_", " "): n for n, words in enumerate(told, 1) for word in words.split()}


MONTHS = _months()
_M = "|".join(sorted((re.escape(w).replace(r"\ ", r"[\s_\-]+") for w in MONTHS), key=len, reverse=True))
_Y = r"(?:19\d\d|20\d\d)"
_S = r"[\s_\-.]*"
#: Where a number or a word begins and ends in a name.
_L, _R = r"(?<![^\W_])", r"(?![^\W_])"
_DAY = re.compile(
    rf"{_L}(?:(?P<y>{_Y})[\-_. ]?(?P<m>0[1-9]|1[0-2])[\-_. ]?(?P<d>0[1-9]|[12]\d|3[01])"
    rf"|(?P<d2>0?[1-9]|[12]\d|3[01])[\-_.] ?(?P<m2>0?[1-9]|1[0-2])[\-_.] ?(?P<y2>{_Y})"
    rf"|(?P<d3>0?[1-9]|[12]\d|3[01])\.?{_S}(?P<w3>{_M}){_S}(?P<y3>{_Y})){_R}"
)
_MONTH = re.compile(
    rf"{_L}(?:(?P<y>{_Y})[\-_. ]?(?P<m>0[1-9]|1[0-2])|(?P<m2>0[1-9]|1[0-2])[\-_.](?P<y2>{_Y})"
    rf"|(?P<y3>{_Y}){_S}(?P<w3>{_M})|(?P<w4>{_M}){_S}(?P<y4>{_Y})|(?P<w>{_M})){_R}"
)
_QUARTER = re.compile(
    rf"{_L}(?:(?P<y>{_Y}){_S}q(?P<q>[1-4])|q(?P<q2>[1-4]){_S}(?P<y2>{_Y})"
    rf"|(?P<q3>[1-4])\.?{_S}(?:ctvrtleti|kvartal|quarter){_S}(?P<y3>{_Y})){_R}"
)
_YEARS = re.compile(rf"{_L}(?P<y>{_Y})(?:[\-_/](?P<z>{_Y}|\d\d))?{_R}")
_NUMBER = re.compile(r"(?<![\d.])(\d{1,8})(?:\s?-\s?(\d{1,4}))?(?:st|nd|rd|th|[a-d])?(?![^\W_])(?!\.\d)")
_ROMAN = re.compile(r"(?<=[^\W\d_][\s_\-.])([IVX]{1,6})(?![^\W_])")
_ONES = ("I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X")
_ROMANS = {f"{ten}{one}": 10 * t + n for t, ten in enumerate(("", "X")) for n, one in enumerate(_ONES, 1)}
#: What only says which version a file is, at the end of its name: not a part of what it is called.
_VERSION = re.compile(
    r"(?:[\s_\-.]*(?:\(\d{1,3}\)|\(?(?<![^\W_])(?:v|ver|version|verze|rev|revision|revize|draft|koncept|copy|kopie"
    r"|final|finalni|new|old|نسخة|اصدار|النهائية)[\s_\-.]*\d{0,3}(?:\.\d+)*(?![^\W_])\)?))+$"
)
#: Before a number: it counts versions, or a program counted.
_COUNTED = re.compile(
    r"(?:^|[\s_\-.])(?:v|ver|version|verze|rev|revision|revize|draft|koncept|copy|kopie|نسخة|اصدار"
    r"|img|imgp|dsc|dscn|dscf|dji|gopr|gp|mvi|mov|vid|video|pxl|sam|pano|wa|image|images|photo|photos|picture"
    r"|foto|fotka|fotky|obrazek|snimek|صورة|screenshot|screen shot|scan|sken|backup|zaloha|untitled|bez nazvu"
    r"|export|download|page size|size|velikost|room|mistnost|h|x|mp|iso|din)$"
)
#: A folder that holds what was put aside: it can fill a gap, and is no second series.
_ASIDE = re.compile(
    r"(?:^|[\s_\-.(])(?:old|older|archive|archiv|backup|backups|zaloha|zalohy|copy|kopie|stare|starsi|puvodni"
    r"|trash|kos|ارشيف|قديم)(?:$|[\s_\-.)\d])"
)


def _plain(text: str) -> str:
    return " ".join(re.split(r"[\s_\-.,()]+", text)).strip()


def _year(text: str) -> int | None:
    found = re.findall(rf"{_L}{_Y}{_R}", text)
    return int(found[-1]) if found else None


def readings(stem: str, folder: str = "") -> list[_Reading]:
    """Every way to read a name. `folder`: the one it lies in, whose year a month without one belongs to."""
    composed = unicodedata.normalize("NFC", stem)
    text = "".join(fold(c)[:1] or " " for c in composed)  # as long as what is written, so places agree
    if (end := _VERSION.search(text)) is not None:
        text, composed = text[: end.start()], composed[: end.start()]
    out: list[_Reading] = []
    taken: list[tuple[int, int]] = []

    def add(unit: Unit, value: int, m: re.Match[str], until: int = 0) -> None:
        if _COUNTED.search(_plain(text[: m.start()])):
            return
        before, after = text[: m.start()], text[m.end() :]
        shown = _plain(composed[: m.start()]), _plain(composed[m.end() :])
        out.append(_Reading(unit, value, _plain(before), _plain(after), shown, until or value))
        if unit != "number":
            taken.append(m.span())

    for m in _DAY.finditer(text):
        g = m.groupdict()
        month = g["m"] or g["m2"] or MONTHS[re.sub(r"[\s_\-]+", " ", g["w3"])]
        try:
            at = date(int(g["y"] or g["y2"] or g["y3"]), int(month), int(g["d"] or g["d2"] or g["d3"]))
        except ValueError:
            continue
        add("day", at.toordinal(), m)

    def free(m: re.Match[str]) -> bool:
        return all(m.end() <= a or m.start() >= b for a, b in taken)

    for m in filter(free, _QUARTER.finditer(text)):
        g = m.groupdict()
        add("quarter", int(g["y"] or g["y2"] or g["y3"]) * 4 + int(g["q"] or g["q2"] or g["q3"]) - 1, m)
    for m in filter(free, _MONTH.finditer(text)):
        g = m.groupdict()
        word = g["w3"] or g["w4"] or g["w"]
        n = int(g["m"] or g["m2"] or MONTHS[re.sub(r"[\s_\-]+", " ", word)])
        year = int(g["y"] or g["y2"] or g["y3"] or g["y4"] or _year(text) or _year(fold(folder)) or 0)
        add("month", year * 12 + n - 1, m)
    for m in filter(free, _YEARS.finditer(text)):
        year, z = int(m["y"]), m["z"]
        if z and int(z[-2:]) != (year + 1) % 100:
            continue
        add("year", year, m)
    for m in _NUMBER.finditer(text):
        if re.fullmatch(_Y, m[1]) or (_plain(text[: m.start()])[-2:] in (" a", "a") and m[1] in "3456"):
            continue
        first, last = int(m[1]), int(m[2] or 0)
        add("number", first, m, last if first < last <= first + 12 else 0)
    if not any(r.unit == "number" for r in out):
        for m in _ROMAN.finditer(composed):
            if m[1] in _ROMANS:
                add("number", _ROMANS[m[1]], m)
    return out


# --- series ----------------------------------------------------------------------------------------------


@dataclass
class _Member:
    item: Item
    read: _Reading
    place: str


@dataclass
class _Group:
    unit: Unit
    members: list[_Member] = field(default_factory=list)

    @property
    def values(self) -> set[int]:
        return {v for m in self.members for v in range(m.read.value, m.read.until + 1)}


def _stem(path: str, folder: bool) -> str:
    name = path.rpartition("/")[2]
    return name if folder or "." not in name else name.rpartition(".")[0]


def _place(path: str, unit: Unit) -> str:
    """The folder a series lies in, what was put aside with it. One that goes by the calendar runs on through
    a folder for each year."""
    at = "/".join(p for p in fold(path).split("/")[:-1] if not _ASIDE.search(p))
    return at if unit == "number" else re.sub(rf"{_L}{_Y}{_R}", "{y}", at)


def _groups(members: list[_Member]) -> list[_Group]:
    """Names that say the same before the number are one series, whatever follows it (a title); where several
    share a number, what follows tells them apart (electricity, gas)."""
    by: dict[tuple[str, ...], list[_Member]] = defaultdict(list)
    for m in members:
        by[(m.read.unit, m.place, m.read.before, str(m.item.folder))].append(m)
    out: list[_Group] = []
    for same in by.values():
        unit = same[0].read.unit
        names = {(m.read.value, m.read.after) for m in same}
        if len(names) <= 1.2 * len({v for v, _ in names}):
            parts = [same]
        else:
            after: dict[str, list[_Member]] = defaultdict(list)
            for m in same:
                after[m.read.after].append(m)
            parts = list(after.values())
        out += [g for p in parts if len((g := _Group(unit, p)).values) >= LEAST]
    return out


def _real(group: _Group) -> bool:
    """Whether its numbers count something: most between the first and the last are there."""
    have = group.values
    if group.unit == "day":
        return True
    if group.unit == "number":
        many = [m for m in group.members if m.item.picture]
        if len(many) == len(group.members) and min(have) >= 100:  # a camera counts so
            return False
        return len(have) >= GAPS_SHARE * (max(have) - min(have) + 1) or _step(have) > 1
    return True


def _step(have: set[int]) -> int:
    """The one distance between all of them (10, 20, 30); 0 where there is none."""
    row = sorted(have)
    apart = {b - a for a, b in pairwise(row)}
    return apart.pop() if len(apart) == 1 else 0


def _schoolyears(group: _Group) -> None:
    """ "2023-24" reads as a month where the second half may be one ("2011-12"): a row of them that each run
    on into the next year is one of years."""
    if group.unit == "month" and all((v % 12) + 1 == (v // 12 + 1) % 100 for v in group.values):
        group.unit = "year"
        group.members = [
            _Member(m.item, _Reading("year", y := m.read.value // 12, *_words(m.read), y), m.place)
            for m in group.members
        ]


def _words(r: _Reading) -> tuple[str, str, tuple[str, str]]:
    return r.before, r.after, r.shown


def label(unit: Unit, value: int) -> str:
    """A member as it is kept: 7, 2026-11, 2026-Q3, 2025, 2026-11-30; "--11" for a November of no year."""
    if unit == "month":
        return f"{value // 12 or '-'}-{value % 12 + 1:02}"
    if unit == "quarter":
        return f"{value // 4}-Q{value % 4 + 1}"
    return date.fromordinal(value).isoformat() if unit == "day" else str(value)


def _ends(unit: Unit, value: int) -> date | None:
    """The day after a member's time is over."""
    if unit == "month" and value >= 12:
        return date((value + 1) // 12, (value + 1) % 12 + 1, 1)
    if unit == "quarter":
        return date((value + 1) // 4, (value + 1) % 4 * 3 + 1, 1)
    return date(value + 1, 1, 1) if unit == "year" else None


def _gaps(group: _Group, there: set[int]) -> list[int]:
    """What is not there between the first and the last. `there`: what other names of the folder show."""
    have = group.values
    if group.unit == "day" or _step(have) > 1:
        return []
    out = [v for v in range(min(have), max(have)) if v not in have]
    if group.unit == "number" and min(have) == 2 and len(have) >= DUE_LEAST:
        out.insert(0, 1)
    if group.unit == "month":
        out = [v for v in out if not _rests(v, have)]
    out = [v for v in out if v not in there]
    return out if len(out) <= GAPS_SHARE * len(have) else []


def _rests(value: int, have: set[int]) -> bool:
    """Whether this month is there in no year, of two at least: a summer without rehearsals is no gap."""
    same = [v for v in range(min(have) - 11, max(have) + 12) if v % 12 == value % 12]
    inside = [v for v in same if min(have) <= v <= max(have) or v == value]
    return len(inside) > 1 and not have.intersection(inside)


def _due(group: _Group, there: set[int], now: date) -> list[int]:
    """What should have followed the last by now, as long after its time as the latest one ever came."""
    have, last = group.values, max(group.values)
    if len(have) < DUE_LEAST or last - 1 not in have:
        return []
    late = 0
    for m in (m for m in group.members if m.read.until > last - LATE_OF):
        if (over := _ends(group.unit, m.read.until)) is None:
            return []
        late = max(late, (days.day_of(m.item.day) - over).days)
    out: list[int] = []
    while (over := _ends(group.unit, value := last + 1 + len(out))) is not None:
        if over + timedelta(days=late + DUE_DAYS) > now:
            break
        out.append(value)
        if len(out) > DUE_MOST:
            return []
    return [v for v in out if v not in there and not (group.unit == "month" and _rests(v, have))]


def _still(group: _Group, now: float) -> tuple[list[int], str]:
    """The numbers that were left while those before and after them were worked on, and since when."""
    if group.unit != "number":
        return [], ""
    at: dict[int, float] = {}
    for m in group.members:
        for v in range(m.read.value, m.read.until + 1):
            at[v] = max(at.get(v, 0.0), m.item.day)
    far, row = STILL_DAYS * 86400, sorted(at)
    out: set[int] = set()
    for a in range(1, len(row) - 1):
        latest = 0.0
        for b in range(a, min(a + STILL_RUN, len(row) - 1)):
            latest = max(latest, at[row[b]])
            if at[row[a - 1]] < latest + far:
                break
            if at[row[b + 1]] >= latest + far and now - latest >= far:
                out.update(row[a : b + 1])
    if not out or len(out) > GAPS_SHARE * len(at):
        return [], ""
    return sorted(out), days.day_of(max(at[v] for v in out)).isoformat()


def _every(group: _Group) -> int:
    """So many days lie between two of them as a rule; 0 where their days do not say (all copied at once)."""
    if _ends(group.unit, max(group.values)) is not None or group.unit == "month":
        return 0  # one a month says so itself
    if group.unit == "day":
        on = sorted(group.values)
    else:
        on = sorted({days.day_of(m.item.day).toordinal() for m in group.members})
    if len(on) < DUE_LEAST or (group.unit == "number" and len(on) < 0.6 * len(group.values)):
        return 0
    return round(median(b - a for a, b in pairwise(on)))


def _named(group: _Group, shown: Callable[[str, int], str]) -> str:
    """What the series is called: the words around the number that all of them share, else its folder's
    name."""
    alike = len({m.read.after for m in group.members}) == 1
    words = Counter(
        " ".join(filter(None, m.read.shown if alike else m.read.shown[:1])) for m in group.members
    )
    words.pop("", None)
    if not words:
        places = [m.item.path.rpartition("/")[0].rpartition("/")[2] for m in group.members]
        words = Counter(p for p in places if not re.fullmatch(_Y, p))
    name = re.sub(r"[\s_]+", " ", words.most_common(1)[0][0]) if words else ""
    return shown(name[:1].upper() + name[1:], NAME_CHARS)


def found(
    items: Iterable[Item], now: float, whole: bool, shown: Callable[[str, int], str]
) -> list[dict[str, Any]]:
    """The series among these names, the largest first. `whole`: the folder was seen to its end."""
    read: list[_Member] = []
    loose: list[_Member] = []
    for item in items:
        aside = item.loose or any(_ASIDE.search(fold(p)) for p in item.path.split("/")[:-1])
        for r in readings(_stem(item.path, item.folder), item.path.rpartition("/")[0]):
            (loose if aside else read).append(_Member(item, r, _place(item.path, r.unit)))
    groups: list[_Group] = []
    left = read
    while True:
        more = [g for g in _groups(left) if _real(g)]
        if not more:
            break
        # the most of them; of two ways to read the same names, the one that counts and not the one that dates
        best = max(more, key=lambda g: (len({m.item.path for m in g.members}), g.unit == "number"))
        groups.append(best)
        used = {m.item.path for m in best.members}
        left = [m for m in left if m.item.path not in used]
    today = days.day_of(now)
    out: list[dict[str, Any]] = []
    said: list[tuple[str, Unit, set[int]]] = []
    for g in groups:
        _schoolyears(g)
        name, have = _named(g, shown), g.values
        if any(fold(n) == fold(name) and u == g.unit and have <= v for n, u, v in said):  # the same as PDFs
            continue
        said.append((name, g.unit, have))
        before, place = g.members[0].read.before, g.members[0].place
        # what this very series says besides ("July-August"), what is in none, and what was put aside
        own = {m.item.path for m in g.members}
        there = {
            v
            for m in (*(m for m in read if m.item.path in own), *left, *loose)
            if m.read.unit == g.unit
            and (m.item.path in own or m.place == place or (before and m.read.before == before))
            for v in range(m.read.value, m.read.until + 1)
        }
        one: dict[str, Any] = {
            "name": name,
            "unit": g.unit,
            "n": len(have),
            "first": label(g.unit, min(have)),
            "last": label(g.unit, max(have)),
            "day": days.day_of(max(m.item.day for m in g.members if m.read.until == max(have))).isoformat(),
        }
        if every := _every(g):
            one["every"] = every
        if whole and (gaps := _gaps(g, there)):
            one["gaps"] = [label(g.unit, v) for v in gaps]
        if whole and (due := _due(g, there, today)):
            one["due"] = [label(g.unit, v) for v in due]
        still, since = _still(g, now)
        if still:
            one["still"], one["since"] = [label(g.unit, v) for v in still], since
        if g.members[0].item.folder:
            one["folders"] = True
        out.append(one)
    return sorted(out, key=lambda s: -s["n"])[:SERIES_MAX]
