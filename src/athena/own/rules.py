"""The rules of a project's own page, head by head as in `pages/frame/rules.js`: its figures, lists and
rhythms on a day. The two give the same JSON for the same set, records and day (`tests/test_own_rules.py`
holds them together): what is changed here is changed there in the same commit.

It reads no clock, touches nothing and keeps nothing. A record here is a `Rec`: its fields beside its kind and
key, `assumed`, `asked`, `source` (`day` and `turn` of its last change; `hers`, the fields that are still
Athena's alone) and `was`, made of a `PageRecord` by `of_row`. Where JavaScript says undefined, a key is left
out or a value is None."""

from __future__ import annotations

import json
import math
import re
from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from datetime import date
from functools import cmp_to_key, lru_cache
from typing import Any, NamedTuple, NoReturn

Rec = dict[str, Any]
Rule = Any

DAY = re.compile(r"[1-9]\d{3}-\d{2}-\d{2}", re.ASCII)
EPOCH = date(1970, 1, 1).toordinal()
WEEK = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")  # as `date.weekday` counts them
OPS = ("plus", "minus", "times", "divide")
#: What a condition may ask of a field.
ASKS = ("is", "is_not", "filled", "before", "after", "within_days", "falls_on", "on", "over", "under")
UNREAD = "it cannot be read"
NAN = float("nan")
#: How many days one rhythm is followed at most.
STEPS = 4000
#: What stands in a record beside its own fields.
BESIDES = ("kind", "key", "assumed", "asked", "source", "was")


class Unread(Exception):
    """A rule that cannot be read, in words of ours."""


class Untold(Exception):
    """A condition leans on something nobody has told: what it picks is not known, and never "none"."""


def _wrong(words: str) -> NoReturn:
    raise Unread(words)


# --- values as JavaScript reads them ------------------------------------------------------------------


def empty(v: Any) -> bool:
    return v is None or v == "" or v == []


def number_text(v: float) -> str:
    """A number as JavaScript writes it: "3" for 3.0, "0.00001", "1e+21"."""
    x = float(v)
    if math.isnan(x):
        return "NaN"
    if math.isinf(x):
        return "Infinity" if x > 0 else "-Infinity"
    if x == int(x) and abs(x) < 2**53:
        return str(int(x))
    sign, (mantissa, _, power) = "-" if x < 0 else "", repr(abs(x)).partition("e")
    whole, _, part = mantissa.partition(".")
    part = "" if part == "0" else part
    digits = (whole + part).lstrip("0")
    point = len(whole) + int(power or 0) - (len(whole + part) - len((whole + part).lstrip("0")))
    digits = digits.rstrip("0")
    if 0 < point <= 21:
        said = digits.ljust(point, "0")
        said = said[:point] + ("." + said[point:] if len(said) > point else "")
    elif -6 < point <= 0:
        said = "0." + "0" * -point + digits
    else:
        e = point - 1
        said = digits[0] + ("." + digits[1:] if len(digits) > 1 else "") + f"e{'+' if e > 0 else '-'}{abs(e)}"
    return sign + said


def text(v: Any) -> str:
    """`String(v)`."""
    if isinstance(v, str):
        return v
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, int | float):
        return number_text(v)
    if isinstance(v, list):
        return ",".join("" if x is None else text(x) for x in v)
    return "undefined" if v is None else "[object Object]"


_NUMBER = re.compile(r"[+-]?(?:(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|Infinity)", re.ASCII)


def number(v: Any) -> float:
    """`Number(v)`; NaN where that is no number."""
    if isinstance(v, bool):
        return 1.0 if v else 0.0
    if isinstance(v, int | float):
        return float(v)
    if isinstance(v, str):
        s = v.strip()
        if not s:
            return 0.0
        if _NUMBER.fullmatch(s):
            return float(s)
        if re.fullmatch(r"0(?:[xX][0-9a-fA-F]+|[oO][0-7]+|[bB][01]+)", s):
            return float(int(s, 0))
        return NAN
    return number(text(v)) if isinstance(v, list) else NAN


def _told(v: Any) -> float:
    if type(v) is int or type(v) is float:
        return float(v)
    return NAN if empty(v) else number(v)


def plain(v: Any) -> Any:
    """A number worked out, as it is kept: whole where it is whole."""
    return int(v) if isinstance(v, float) and v.is_integer() and abs(v) < 2**53 else v


def _before(a: Any, b: Any) -> bool:
    """`String(a) < String(b)`, by the letters' sixteen-bit units as JavaScript does."""
    p, q = text(a), text(b)
    if p.isascii() and q.isascii():
        return p < q
    return p.encode("utf-16-be", "surrogatepass") < q.encode("utf-16-be", "surrogatepass")


def _is(a: Any, b: Any) -> bool:
    """`a === b`."""
    if isinstance(a, list | dict) or isinstance(b, list | dict):
        return a is b
    return isinstance(a, bool) == isinstance(b, bool) and bool(a == b)


def _numeric(v: Any) -> bool:
    return isinstance(v, int | float) and not isinstance(v, bool)


def _yes(v: Any) -> bool:
    """`!!v`."""
    return isinstance(v, list | dict) or bool(v)


def same(a: Any, b: Any) -> bool:
    if isinstance(a, str) and isinstance(b, str) and (a == b or a[:1].isalpha()):
        return a == b  # what begins with a letter is no number either
    if isinstance(a, list):
        return any(same(x, b) for x in a)
    if isinstance(b, bool):
        return (a == "yes") == b if isinstance(a, str) else _yes(a) == b
    if ("" if a is None else text(a)) == ("" if b is None else text(b)):
        return True
    if empty(a) or empty(b):
        return False
    x = number(a)
    return math.isfinite(x) and x == number(b)


def _all(v: Any) -> list[Any]:
    """`[].concat(v)`."""
    return v if isinstance(v, list) else [v]


# --- days -----------------------------------------------------------------------------------------------


@lru_cache(maxsize=20_000)
def _day(s: str) -> int | None:
    if not DAY.fullmatch(s):
        return None
    y, m, d = int(s[:4]), int(s[5:7]), int(s[8:])
    if not 1 <= m <= 12 or not 1 <= d <= 31:
        return None
    return date(y, m, 1).toordinal() - EPOCH + d - 1


def day0(v: Any) -> int | None:
    """The day's place since 1970; None where it says no day."""
    return _day(v if isinstance(v, str) and len(v) == 10 else text(v)[:10])


@lru_cache(maxsize=20_000)
def iso(n: float) -> str:
    whole = math.floor(math.trunc(n * 86_400_000) / 86_400_000)
    return date.fromordinal(whole + EPOCH).isoformat()


def is_day(v: Any) -> bool:
    """A day there is: not the 30th of February, and not the year 202, which is a slip of the hand."""
    if not isinstance(v, str):
        return False
    n = _day(v)
    return n is not None and iso(n) == v


def _n(v: Any) -> int:
    n = day0(v)
    return n if n is not None else _wrong(UNREAD)


def _weekday(n: int) -> str:
    return WEEK[(n + 3) % 7]


def later(d: str, months: float) -> str:
    y, m, day = (int(x) for x in d.split("-"))
    t = m - 1 + months
    after = math.trunc(t + 1)
    last = date(y + after // 12, after % 12 + 1, 1).toordinal() - 1
    at = math.trunc(t)
    first = date(y + at // 12, at % 12 + 1, 1).toordinal()
    return date.fromordinal(first + min(day, date.fromordinal(last).day) - 1).isoformat()


def _moved(d: Any, by: float, unit: str) -> str | None:
    """A day that hangs on another one; None when that is no day any more ("in 900000 weeks")."""
    if not is_day(d) or not math.isfinite(by):
        return None
    try:
        out = later(d, by) if unit == "months" else iso(_n(d) + by * (7 if unit == "weeks" else 1))
    except (ValueError, OverflowError):
        return None
    return out if is_day(out) else None


# --- rhythms ---------------------------------------------------------------------------------------------


class Beat(NamedTuple):
    """What a rhythm says: once, on days of the week, or every so many days or months."""

    days: int = 0
    months: int = 0
    on: frozenset[str] = frozenset()
    once: bool = False


_EVERY = re.compile(r"every (?:(\d+) )?(day|week|month|year)s?", re.ASCII)


@lru_cache(maxsize=2_000)
def _beat(w: str) -> Beat | None:
    if w == "once":
        return Beat(once=True)
    if w in ("every day", "daily"):
        return Beat(days=1)
    if m := _EVERY.fullmatch(w):
        n, unit = int(m[1] or 1), m[2]
        if not 0 < n * {"day": 1, "week": 7, "month": 30, "year": 365}[unit] <= 36_500:
            return None
        if unit in ("day", "week"):
            return Beat(days=n * (7 if unit == "week" else 1))
        return Beat(months=n * (12 if unit == "year" else 1))
    on = [x[:3] for x in re.split(r"[\s,]+", w) if x]
    return Beat(on=frozenset(on)) if on and all(x in WEEK for x in on) else None


def beat(v: Any) -> Beat | None:
    """ "every day", "mon thu", "every 14 days", "every 2 weeks", "every month", "once"; None: it is none."""
    return _beat(("" if v is None else text(v)).strip().lower())


def weekly(v: Any, day: str) -> bool | None:
    """Whether what comes every day or on days of the week falls on that day; None: it comes otherwise."""
    b = beat(v)
    if b is None or not (b.on or b.days == 1):
        return None
    return b.days == 1 or _weekday(_n(day)) in b.on


class Parts(NamedTuple):
    b: Beat | None
    last: Any
    until: Any
    fixed: Any
    paused: bool
    begins: Any = None  # the day of its first turn, while none is noted as done


def _parts(f: Mapping[str, Any], r: Rec) -> Parts:
    """What a rhythm and the fields beside it say. A day set by hand with no rhythm at all is a thing for that
    one day."""

    def beside(k: str) -> Any:
        v = r.get(f[k]) if f.get(k) else None
        return None if empty(v) else v

    fixed, paused, says = beside("next"), beside("paused"), r.get(f["key"])
    b = beat(says) or (Beat(once=True) if empty(says) and fixed is not None else None)
    last = beside("last")
    begins = beside("begins") if last is None else None
    return Parts(b, last, beside("until"), fixed, paused is True or paused == "yes", begins)


def set_on(r: Rec, f: str) -> str:
    """The day somebody wrote down what stands in the field now."""
    day = str((r.get("source") or {}).get("day") or "")[:10]
    for was in reversed(r.get("was") or []):
        if was["fields"].get(f) != r.get(f):
            break
        day = str(was["day"])[:10]
    return day


def drafted(row: Mapping[str, Any]) -> list[str]:
    """The fields of a `PageRecord` that are still Athena's alone. A field she guessed is the person's from
    when they did something in that row while it stood there: who ticks one thing of it has seen the rest."""
    if not row.get("guessed"):
        return []
    now, sources = row["fields"], row.get("sources") or {}
    theirs = [g for g in now if sources.get(g, row["source"])["origin"] == "person"]
    return [
        f
        for f in row["guessed"]
        if f in now
        and not any(
            was["fields"].get(f) == now[f] and was["fields"].get(g) != now[g]
            for was in row.get("was") or []
            for g in theirs
        )
    ]


def _hers(r: Rec) -> Any:
    return (r.get("source") or {}).get("hers") or ()


def idea(r: Rec, f: str) -> bool:
    """Whether the day in that field is only an idea of hers: it was set for a day to come and nothing in the
    row was said or done since. Such a day passes, and nothing was missed. What she wrote down of a day that
    was behind her already happened on it."""
    v: Any = r.get(f)
    if f not in _hers(r) or not is_day(v):
        return False
    by = set_on(r, f)
    if by > v:
        return False
    return not any(
        g not in BESIDES
        and g != f
        and by < (on := set_on(r, g))
        and (x is True or x == "yes" or (is_day(x) and str(x) <= on))
        for g, x in r.items()
    )


def _first_told(r: Rec) -> Any:
    was = r.get("was")
    return (was and was[0].get("day")) or (r.get("source") or {}).get("day") or None


def _swapped(f: Mapping[str, Any], r: Rec, p: Parts) -> str | None:
    """The regular day a day set by hand takes the place of: the one that was next when it was set."""
    b, fixed = p.b, p.fixed
    if b is None or not fixed or b.once:
        return None
    before = None
    if f.get("last"):
        held = [x.get(f["last"]) for x in (r, *(w["fields"] for w in r.get("was") or []))]
        before = max((d for d in held if not empty(d) and d < fixed), default=None)
    if b.on:
        told = (r.get("source") or {}).get("day")
        d = _n(before) + 1 if before else _n(told if told and told < fixed else fixed)
        for n in range(d, d + 7):
            if _weekday(n) in b.on:
                return None if iso(n) == fixed else iso(n)
        return None
    if not before:
        return None
    regular = iso(_n(before) + b.days) if b.days else later(before, b.months)
    return regular if regular != fixed else None


def _from(b: Beat, first: str, day: str) -> str:
    """The first turn on that day or after it, counted from the turn `first`."""
    turn, n = first, 0
    while turn < day:
        n += 1
        turn = iso(_n(first) + n * b.days) if b.days else later(first, n * b.months)
    return turn


def _falls(f: Mapping[str, Any], r: Rec, today: str) -> Iterator[str]:
    """The days a rhythm falls on, from the first that is not done. What is missed counts until it is done;
    but a turn of a rhythm she only drafted is over when it is past, and the next one is there on its day."""
    p = _parts(f, r)
    b, last, fixed = p.b, p.last, p.fixed
    if b is None or p.paused:
        return
    end = _n(p.until) if p.until else math.inf
    if b.once:  # done early is done
        if fixed and not last and _n(fixed) <= end:
            yield fixed
        return
    first = None
    # where nothing can be ticked, a day set by hand is over when it is past
    stays = fixed and (fixed >= today or (f.get("last") and not idea(r, f["next"])))
    if stays and not (last and fixed <= last):
        first = fixed
    # Never noted, where it could be: it counts from the day after it was told, and on the day itself from
    # that day. What was never told to begin is not late.
    hers = f["key"] in _hers(r) or bool(p.begins and f["begins"] in _hers(r))
    told = _first_told(r) if f.get("last") and not last else None
    start = iso(_n(told) + 1) if told and told < today else today
    if p.begins and (b.on or b.days == 1):
        start = max(start, p.begins)
    if b.on:
        skip = _swapped(f, r, p)
        d = _n(first) if first else _n(last) + 1 if last else _n(start)
        if first:
            if d <= end and not (hers and first < today):
                yield iso(d)
            d += 1
        if hers:
            d = max(d, _n(today))
        for n in range(d, d + STEPS):
            if n > end:
                return
            if _weekday(n) in b.on and iso(n) != skip:
                yield iso(n)
        return
    if not first:
        if last:
            first = iso(_n(last) + b.days) if b.days else later(last, b.months)
        elif p.begins and b.days != 1:
            first = _from(b, p.begins, start)
        else:
            first = start if b.days == 1 else None
    if first and hers and first < today:
        first = _from(b, first, today)
    if not first or _n(first) > end:
        return
    yield first
    # what was missed is done today at the earliest, and the next one counts from there
    begins = today if first < today else first
    for n in range(1, STEPS):
        d_ = iso(_n(begins) + n * b.days) if b.days else later(begins, n * b.months)
        if _n(d_) > end:
            return
        yield d_


def days(f: Mapping[str, Any], r: Rec, begin: str, to: str, today: str) -> list[str]:
    """What falls between two days. What was missed before today stands on today, once; but what comes on days
    of the week and was never once noted is ticked by nobody, and stands on its own days only."""
    out: dict[str, None] = {}
    p = _parts(f, r)
    on = p.b.on if p.b else frozenset()
    # a day set by hand on one of its own days is where it begins; on another day it is a move, and stands
    unticked = bool(on) and not p.last and (not p.fixed or _weekday(_n(p.fixed)) in on)
    for d in _falls(f, r, today):
        if unticked and d < today:
            continue
        stands_on = today if d < today else d
        if stands_on > to:
            break
        if stands_on >= begin:
            out[stands_on] = None
    return list(out)


def next_day(f: Mapping[str, Any], r: Rec, today: str) -> str | None:
    """The day it is due next, or was due when it was missed."""
    return next(_falls(f, r, today), None)


def stands(f: Mapping[str, Any], r: Rec, today: str) -> dict[str, Any]:
    """How something that comes again stands today, in parts, for every place that says so."""
    p = _parts(f, r)
    b, last, until = p.b, p.last, p.until
    if p.paused:
        return {"state": "away"}
    if b is None:
        return {"state": "open"}
    d, on = next_day(f, r, today), ({"on": today} if last == today else {})
    if not d:
        if last and (b.once or (until and until <= last)):
            return {"state": "done", "on": last}
        return {"state": "over", "day": until} if until and until < today else {"state": "open", **on}
    if d < today and b.once and idea(r, f["next"]):
        return {"state": "open", "idea": d}
    if d < today:
        begun, to, missed = _n(d), _n(today), 0
        if b.once:
            missed = 1
        elif b.on:
            missed = sum(1 for x in range(begun, to) if x == begun or _weekday(x) in b.on)
        elif b.days:
            missed = (to - 1 - begun) // b.days + 1
        else:
            x = d
            while x < today:
                missed += 1
                x = later(d, missed * b.months)
        return {"state": "late", "since": d, "missed": missed}
    instead = _swapped(f, r, p) if d == p.fixed else None
    state = "today" if d == today else "moved" if instead else "coming"
    return {"state": state, "day": d, **({"instead": instead} if instead else {}), **on}


# --- figures and lists -----------------------------------------------------------------------------------


class Cell(NamedTuple):
    """One worked out number: what it is, the records behind it, how many of them say nothing."""

    v: Any
    rs: list[Rec]
    missing: int = 0
    why: str | None = None
    parts: list[Any] | None = None
    told: dict[str, Any] | None = None


class Worked(NamedTuple):
    each: str | None
    values: dict[str, Cell]


Test = Callable[[Rec], bool]
Get = Callable[[Rec], Any]


def _looks_ahead(w: Mapping[str, Any]) -> bool:
    n = w.get("within_days")
    return "after" in w or "falls_on" in w or (isinstance(n, int | float) and n > 0)


def _single(v: Any, rs: list[Rec] | None = None, why: str | None = None) -> Worked:
    return Worked(None, {"": Cell(v, rs or [], 0, why)})


def _whole(d: Any, key: str) -> Any:
    v = d.get(key)
    return v if v else None


class _Work:
    """A set, its records and a day, worked out once: records lie by kind, and a condition is asked of all the
    records of a kind together, so that forty figures over the same ones ask it once."""

    def __init__(
        self, own: Mapping[str, Any], records: Sequence[Rec], today: str, day: str | None = None
    ) -> None:
        self.own, self.records, self.today, self.day = own, records, today, day
        self.kinds: dict[str, Any] = {k.get("key"): k for k in own.get("kinds") or []}
        self.fields: dict[str, dict[str, Any]] = {}
        for key, k in self.kinds.items():
            named = self.fields[key] = {}
            for f in k["fields"]:
                named.setdefault(f["key"], f)
        self.rows_of: dict[str, list[Rec]] = {}
        for r in records:
            self.rows_of.setdefault(r["kind"], []).append(r)
        self.lists: dict[str, Any] = {}
        for x in own.get("lists") or []:
            self.lists.setdefault(x["key"], x)
        self.rules = {f["key"]: f for f in own.get("figures") or []}
        self.values: dict[str, Any] = {}
        for x in own.get("values") or []:
            self.values.setdefault(x["key"], x)
        self._found: dict[tuple[str | None, str], dict[Any, Rec]] = {}
        self._gets: dict[tuple[str, str], Get] = {}
        self._tests: dict[tuple[str, str], Test] = {}
        self._masks: dict[tuple[str, str], list[bool]] = {}
        self._listed: dict[str, list[Any]] = {}
        self._done: dict[str, Worked] = {}

    # --- records and paths

    def of(self, kind: str) -> list[Rec]:
        return self.rows_of.get(kind, [])

    def field(self, kind: Any, f: str) -> Any:
        return self.fields.get(kind, {}).get(f)

    def need(self, kind: Any, path: Any) -> str:
        """The path, read: each step is a field there is, each but the last a link."""
        parts = text(path).split(".")
        if len(parts) > 1 and parts[0] == kind and not self.field(kind, kind):
            parts = parts[1:]  # "purchase.bike" of a purchase is its bike
        at = kind
        for i, p in enumerate(parts):
            if p == "key":
                continue
            f = self.field(at, p)
            if not f:
                _wrong(f'"{at}" has no field "{p}"' if at in self.kinds else f'no kind "{at}"')
            if i < len(parts) - 1:
                if not f.get("kind"):
                    _wrong(f'"{at}.{p}" is no link')
                at = f["kind"]
        return ".".join(parts)

    def find(self, kind: str | None, by: str, x: Any) -> Rec | None:
        """The first record that has this key, or this name: people link by the name too."""
        held = self._found.get((kind, by))
        if held is None:
            held = self._found[kind, by] = {}
            for r in self.records if kind is None else self.of(kind):
                v = r.get(by)
                if not isinstance(v, list | dict):
                    held.setdefault((type(v) is bool, v), r)
        return None if isinstance(x, list | dict) else held.get((type(x) is bool, x))

    def targets(self, r: Rec, f: str) -> list[Rec]:
        """Every record a link field points to: none, one, or several."""
        v = r.get(f)
        if empty(v):
            return []
        kind = (self.field(r["kind"], f) or {}).get("kind") or None
        title = (self.kinds.get(kind) or {}).get("title") if kind else None
        out = []
        for one in _all(v):
            x = self.find(kind, "key", text(one)) or (self.find(kind, title, one) if title else None)
            if x is not None:
                out.append(x)
        return out

    def end(self, r: Rec, path: str) -> tuple[Rec, Any] | None:
        """The record at the end of a path and the field it ends in."""
        *links, last = path.split(".")
        for p in links:
            found = self.targets(r, p)
            if not found:
                return None
            r = found[0]
        return r, self.field(r["kind"], last)

    def getter(self, kind: str, path: str) -> Get:
        """What reads the path (already `need`ed) in a record of the kind."""
        get = self._gets.get((kind, path))
        if get is None:
            get = self._gets[kind, path] = self._reads(kind, path)
        return get

    def _reads(self, kind: str, path: str) -> Get:
        today = self.today
        if "." not in path:
            f = None if path == "key" else self.field(kind, path)
            if f and f["type"] == "rhythm":
                return lambda r: next_day(f, r, today)
            return lambda r: r.get(path)

        def followed(r: Rec) -> Any:
            found = self.end(r, path)
            if found is None:
                return None
            x, f = found
            return next_day(f, x, today) if f and f["type"] == "rhythm" else x.get(path.rpartition(".")[2])

        return followed

    def ways(self, kind: str, said: Any) -> list[str]:
        """The paths a condition or an order names: one, or several of one type, of which the first that holds
        something counts: when it is promised again, else when it was promised."""
        if not isinstance(said, list):
            return [self.need(kind, said)]
        if len(said) < 2 or not all(isinstance(p, str) and p for p in said):
            _wrong("the first filled of several fields names two or more")
        paths = [self.need(kind, p) for p in said]
        types = {self.typed(kind, p) for p in paths}
        if len(types) > 1 or types & {"rhythm", "key"}:
            _wrong(f'"{text(said)}" are not fields of one type, or they come again')
        return paths

    def typed(self, kind: str, path: str) -> str:
        """The type of the field a path ends in; "key" for a key."""
        *links, last = path.split(".")
        at: Any = kind
        for p in links:
            at = (self.field(at, p) or {}).get("kind")
        return "key" if last == "key" else str((self.field(at, last) or {}).get("type"))

    def first_of(self, kind: str, paths: list[str]) -> Get:
        gets = [self.getter(kind, p) for p in paths]
        if len(gets) == 1:
            return gets[0]
        return lambda r: next((v for get in gets if not empty(v := get(r))), None)

    # --- conditions

    def of_day(self, kind: str, v: Any) -> Get | None:
        """The day in another field of the same record: `{"field": "promised"}` or of several."""
        if not (isinstance(v, dict) and _whole(v, "field")):
            return None
        paths = self.ways(kind, v["field"])
        if any(self.typed(kind, p) not in ("day", "rhythm") for p in paths):
            _wrong(f'"{text(v["field"])}" is no day')
        return self.first_of(kind, paths)

    def limit(self, x: Any) -> Any:
        """A number, or the one told as a value of the project; None while nobody has told it."""
        if not (isinstance(x, dict) and _whole(x, "value")):
            return x
        v = (self.find("value", "key", x["value"]) or {}).get("value")
        return None if empty(v) else number(v)

    def alimit(self, x: Any) -> bool:
        if _numeric(x):
            return True
        if not (isinstance(x, dict) and _whole(x, "value")):
            return False
        d = self.values.get(x["value"]) if isinstance(x["value"], str) else None
        if d is None:
            _wrong(f'no value "{text(x["value"])}"')
        return d["type"] in ("number", "money")

    def aday(self, v: Any) -> bool:
        if v in ("today", "tomorrow", "day") or is_day(v):
            return True
        if not isinstance(v, dict):
            return False
        if _whole(v, "value"):
            return v["value"] in self.values or _wrong(f'no value "{v["value"]}"')
        if _whole(v, "figure"):
            self.when(v)
            return True
        return False

    def when(self, v: Any) -> Any:
        if v == "today":
            return self.today
        if v == "day":
            return self.day or self.today
        if v == "tomorrow":
            return iso(_n(self.today) + 1)
        if isinstance(v, dict) and _whole(v, "value"):
            return (self.find("value", "key", v["value"]) or {}).get("value")
        if isinstance(v, dict) and _whole(v, "figure"):
            f = self.named(v["figure"], [])
            if f.each:
                _wrong(f'"{v["figure"]}" is not one day')
            return f.values[""].v
        return v

    def test(self, kind: str, w: Any, beside: bool = False) -> Test:
        """A condition, read before a record is: one that says nothing is found while there are none yet, not
        on the day of the first. `beside`: another one that looks ahead is enough as well, so it does not say
        that a day was missed."""
        if not isinstance(w, dict):
            _wrong("a condition names a field")
        said = (kind, repr(w) + " beside" * beside)
        held = self._tests.get(said)
        if held is None:
            read = self._any(kind, w) if _whole(w, "any") else self._read(kind, w)
            if not beside and not _whole(w, "any") and self._behind_today(w.get("before")):
                read = self._missed(kind, w, read)
            held = self._tests[said] = read
        return held

    def _behind_today(self, x: Any) -> bool:
        return x == "today" or (x == "day" and (self.day or self.today) == self.today)

    def _missed(self, kind: str, w: dict[str, Any], read: Test) -> Test:
        """What is behind today was missed or is over: neither is true of a day that is only her idea."""
        paths = self.ways(kind, w["field"])
        gets = [(p, self.getter(kind, p)) for p in paths]

        def holds(r: Rec) -> bool:
            if not read(r):
                return False
            path = next(p for p, get in gets if not empty(get(r)))
            x, f = self.end(r, path) or (r, None)
            name = path.rpartition(".")[2]
            return not idea(x, f.get("next", "") if f and f["type"] == "rhythm" else name)

        return holds

    def _any(self, kind: str, w: dict[str, Any]) -> Test:
        if not isinstance(w["any"], list):
            _wrong('"any" is a list of conditions')
        ahead = any(isinstance(x, dict) and _looks_ahead(x) for x in w["any"])
        tests = [self.test(kind, x, ahead) for x in w["any"]]
        return lambda r: any(t(r) for t in tests)

    def _read(self, kind: str, w: dict[str, Any]) -> Test:
        name = w.get("field")
        if empty(name):
            _wrong("a condition names a field")
        paths = self.ways(kind, name)
        type_ = self.typed(kind, paths[0])
        rhythm = type_ == "rhythm"
        asks = [k for k in ASKS if k in w]
        if len(asks) != 1:
            _wrong("unknown condition " + json.dumps(w, ensure_ascii=False, separators=(",", ":")))
        [ask] = asks
        x = w[ask]
        if ask == "falls_on" and not rhythm:
            _wrong(f'"{text(name)}" is no rhythm')
        if ask == "on" and not self.is_days(x):
            _wrong(f'"{text(x)}" is no list of days')
        other = self.of_day(kind, x) if ask in ("before", "after") else None
        if other and type_ not in ("day", "rhythm"):
            _wrong(f'"{text(name)}" is no day')
        if ask in ("falls_on", "before", "after") and not other and not self.aday(x):
            _wrong(f'"{ask}" takes a day')
        if not (self.alimit(x) if ask in ("over", "under") else ask != "within_days" or _numeric(x)):
            _wrong(f'"{ask}" takes a number')
        if ask == "filled" and not isinstance(x, bool):
            _wrong('"filled" is true or false')
        if other:
            return self._than(self.first_of(kind, paths), ask, other)
        return self._asks(kind, paths, ask, x, rhythm)

    @staticmethod
    def _than(get: Get, ask: str, other: Get) -> Test:
        """A day against another day of the same record; while one of the two is empty, neither is said."""

        def holds(r: Rec) -> bool:
            v, than = get(r), other(r)
            if empty(v) or empty(than):
                return False
            return _before(v, than) if ask == "before" else _before(than, v)

        return holds

    def _asks(self, kind: str, paths: list[str], ask: str, x: Any, rhythm: bool) -> Test:
        path, get, today = paths[0], self.first_of(kind, paths), self.today
        if ask in ("is", "is_not"):
            wanted, yes = _all(x), ask == "is"
            if len(wanted) == 1:
                [one] = wanted
                return lambda r: same(get(r), one) is yes
            return lambda r: any(same(get(r), one) for one in wanted) is yes
        if ask == "filled":
            return lambda r: empty(get(r)) != bool(x)
        if ask in ("before", "after"):
            than = self.when(x)
            if empty(than):
                return lambda r: False
            if ask == "before":
                return lambda r: not empty(v := get(r)) and _before(v, than)
            return lambda r: not empty(v := get(r)) and _before(than, v)
        if ask in ("over", "under"):
            most = self.limit(x)
            if most is None:
                return lambda r: False
            if ask == "over":
                return lambda r: not empty(v := get(r)) and number(v) > most
            return lambda r: not empty(v := get(r)) and number(v) < most
        if ask == "falls_on":
            on = self.when(x)
            return lambda r: not empty(on) and self.falls_in(r, path, on, on)
        if ask == "on":
            return self._on(path, get, x, rhythm)
        if rhythm:
            to = iso(_n(today) + x - 1) if x > 0 else today
            return lambda r: x > 0 and self.falls_in(r, path, today, to)
        now = _n(today)

        def within(r: Rec) -> bool:
            v = get(r)
            n = None if empty(v) else day0(v)
            if n is None:
                return False
            return bool(0 <= n - now < x if x >= 0 else x < n - now <= 0)  # -7: today and the six before it

        return within

    def falls_in(self, r: Rec, path: str, begin: str, to: str) -> bool:
        found = self.end(r, path)
        return found is not None and bool(days(found[1], found[0], begin, to, self.today))

    def _on(self, path: str, get: Get, key: str, rhythm: bool) -> Test:
        """On a day of a signed list of days: wood to carry on a day when nobody comes."""

        def on(r: Rec) -> bool:
            held = self.listed(key)
            if not held:
                return False
            if rhythm:
                found = self.end(r, path)
                if found is None:
                    return False
                return any(d in held for d in days(found[1], found[0], held[0], held[-1], self.today))
            v = get(r)
            return not empty(v) and text(v)[:10] in held

        return on

    def tests(self, kind: str, where: Any) -> list[Test]:
        if where is None:
            return []
        if not isinstance(where, list):
            _wrong('"where" is a list of conditions')
        read = [self.test(kind, w) for w in where]
        self.leans(where)
        return read

    def leans(self, where: list[Any]) -> None:
        """Raises `Untold` where a condition leans on a value nobody has told or a day not known yet."""
        for w in where:
            if _whole(w, "any"):
                self.leans(w["any"])
            for x in (w[ask] for ask in ("before", "after", "falls_on", "over", "under") if ask in w):
                if not isinstance(x, dict) or _whole(x, "field"):
                    continue
                if _whole(x, "value"):
                    if empty((self.find("value", "key", x["value"]) or {}).get("value")):
                        spec = self.values[x["value"]]
                        raise Untold(f"{spec.get('label') or spec['key']} is not told yet")
                elif empty((day := self.named(x["figure"], []).values[""]).v):
                    raise Untold(day.why or "a part of it is not known")

    def rows(self, kind: Any, where: Any) -> list[Rec]:
        if kind not in self.kinds:
            _wrong(f'no kind "{text(kind)}"')
        tests, rows = self.tests(kind, where), self.of(kind)
        kept: list[bool] | None = None
        for w, holds in zip(where or [], tests, strict=True):
            said = (kind, repr(w))
            mask = self._masks.get(said)
            if mask is None:
                mask = self._masks[said] = [holds(r) for r in rows]
            kept = mask if kept is None else [a and b for a, b in zip(kept, mask, strict=True)]
        return list(rows) if kept is None else [r for r, yes in zip(rows, kept, strict=True) if yes]

    # --- rules

    def named(self, key: str, path: list[str]) -> Worked:
        if key in self._done:
            return self._done[key]
        f = self.rules.get(key)
        if not f:
            _wrong(f'no figure "{key}"')
        if key in path:
            _wrong(f'"{key}" stands on itself')
        try:
            out = self.ruled(f.get("rule") or {"none": "it has no rule"}, [*path, key])
        except Untold as e:
            out = _single(None, [], str(e))
        self._done[key] = out
        return out

    def part(self, p: Any, path: list[str]) -> Worked:
        if _numeric(p):
            return _single(p)
        return self.named(p, path) if isinstance(p, str) else self.ruled(p, path)

    def grouped(self, kind: str, rows: list[Rec], each: Any, f: Callable[[list[Rec]], Cell]) -> Worked:
        if not each:
            return Worked(None, {"": f(rows)})
        parts = self.need(kind, each).split(".")
        owner: Any = kind
        for p in parts:
            owner = (self.field(owner, p) or {}).get("kind")
        if not owner:
            _wrong(f'"{kind}.{each}" is no link')
        held: dict[str, list[Rec]] = {x["key"]: [] for x in self.of(owner)}
        for row in rows:
            ends = [row]
            for p in parts:
                ends = [t for x in ends for t in self.targets(x, p)]
            for e in {id(x): x for x in ends}.values():
                if e["key"] in held:
                    held[e["key"]].append(row)
        return Worked(owner, {k: f(rs) for k, rs in held.items()})

    def product(self, gets: list[Get], r: Rec) -> float:
        out = 1.0
        for get in gets:
            out *= _told(get(r))
        return out

    def ruled(self, r: Rule, path: list[str]) -> Worked:
        if not isinstance(r, dict):
            _wrong(UNREAD)
        for head, work in HEADS:
            if head in r:
                return work(self, r, path)
        return self._op(r, path)

    def _none(self, r: Rule, path: list[str]) -> Worked:
        return _single(None, [], r["none"])

    def _list(self, r: Rule, path: list[str]) -> Worked:
        held = self.listed(r["list"])
        return _single(len(held), [] if self.is_days(r["list"]) else held)

    def _first(self, r: Rule, path: list[str]) -> Worked:
        if not self.is_days(r["first"]):
            _wrong(f'"{text(r["first"])}" is no list of days')
        held = self.listed(r["first"])
        return _single(held[0]) if held else _single(None, [], "there is none")

    def _falls(self, r: Rule, path: list[str]) -> Worked:
        k, _, rest = r["falls"].partition(".")
        f = self.field(k, rest)
        if not f or f["type"] != "rhythm":
            _wrong(f'"{r["falls"]}" is no rhythm')
        today = self.today
        to = iso(_n(today) + (r.get("within_days") or 7) - 1)

        def unknown(x: Rec) -> bool:
            return (
                not empty(x.get(f["key"]))
                and not next_day(f, x, today)
                and not _parts(f, x).paused
                and not (f.get("until") and _yes(x.get(f["until"])))
            )

        def cell(rs: list[Rec]) -> Cell:
            n = 0
            for x in rs:
                n += len(days(f, x, today, to, today))
            return Cell(n, rs, sum(1 for x in rs if unknown(x)))

        return self.grouped(k, self.rows(k, r.get("where")), r.get("each"), cell)

    def _count(self, r: Rule, path: list[str]) -> Worked:
        rows = self.rows(r["count"], r.get("where"))
        return self.grouped(r["count"], rows, r.get("each"), lambda rs: Cell(len(rs), rs))

    def _sum(self, r: Rule, path: list[str]) -> Worked:
        kind = r["sum"]
        gets = [self.getter(kind, self.need(kind, q)) for q in _all(r.get("of"))]

        def cell(rs: list[Rec]) -> Cell:
            n, missing, parts = 0.0, 0, []
            for x in rs:
                m = self.product(gets, x)
                if math.isfinite(m):
                    n += m
                    parts.append(plain(m))
                else:
                    missing += 1
            none = bool(rs) and missing == len(rs)
            why = "nothing of it is known yet" if none else None
            return Cell(None if none else plain(n), rs, missing, why, parts if rs and not missing else None)

        return self.grouped(kind, self.rows(kind, r.get("where")), r.get("each"), cell)

    def _pick(self, r: Rule, path: list[str]) -> Worked:
        kind = r.get("from")
        by = self.need(kind, r.get("of"))
        get, take = (
            self.getter(kind, by),
            self.getter(kind, self.need(kind, r["take"]) if r.get("take") else by),
        )

        def order(a: Rec, b: Rec) -> int:
            p, q = get(a), get(b)
            if _numeric(p) and _numeric(q):
                return int(p > q) - int(p < q)
            return -1 if _before(p, q) else 1

        def cell(rs: list[Rec]) -> Cell:
            if not rs:
                return Cell(None, [], 0, "there is none")
            ordered = sorted(rs, key=cmp_to_key(order))
            x = ordered[0] if r["pick"] == "least" else ordered[-1]
            v = take(x)
            return Cell(None, [x], 0, "not told yet") if empty(v) else Cell(v, [x])

        rows = [x for x in self.rows(kind, r.get("where")) if not empty(get(x))]
        return self.grouped(kind, rows, r.get("each"), cell)

    def _value(self, r: Rule, path: list[str]) -> Worked:
        if r["value"] not in self.values:
            _wrong(f'no value "{text(r["value"])}"')
        x = self.find("value", "key", r["value"])
        if x is None or empty(x.get("value")):
            return _single(None, [], "not told yet")
        return _single(x["value"], [x])

    def _total(self, r: Rule, path: list[str]) -> Worked:
        """A total as it was told, and what came to it in single entries since that day."""
        if r["told"] not in self.values:
            _wrong(f'no value "{text(r["told"])}"')
        s = r.get("since") or {}
        kind = s.get("count") or s.get("sum")
        if not kind or kind not in self.kinds:
            _wrong('"since" is a count or a sum of one kind')
        if s.get("each"):
            _wrong('a told total is one number, without "each"')
        tests = self.tests(kind, s.get("where"))
        on = self.getter(kind, self.need(kind, s["on"])) if s.get("on") else None
        gets = [self.getter(kind, self.need(kind, q)) for q in _all(s.get("of"))] if s.get("sum") else []
        x = self.find("value", "key", r["told"])
        if x is None or empty(x.get("value")):
            return _single(None, [], "not told yet")
        source = x.get("source") or {}
        day, turn = str(source.get("day") or "")[:10], source.get("turn") or 0
        told = _told(x["value"])
        moved, parts, since, missing = [x], [plain(told)], 0.0, 0

        def after(d: Any, n: Any) -> bool:
            """Whether something was written after the total was told: on a later day, or later that day."""
            at = d or ""
            return bool(at > day or (at == day and (n or 0) > turn))

        def weight(y: Rec) -> float:
            if not all(t(y) for t in tests):
                return 0.0
            return 1.0 if s.get("count") else self.product(gets, y)

        for y in self.of(kind):
            src = y.get("source") or {}
            if on is not None:
                v = on(y)
                if empty(v) or not after(text(v)[:10], src.get("turn")):
                    continue
                n = weight(y)
                if math.isnan(n):
                    missing += 1
                    moved.append(y)
                    continue
            else:
                # Without a day of its own it counts what has become of it: as it stands now, less as it stood
                # on the day of the total, or as it was first written down. What was there when the total was
                # told belongs to it, and so does one whose state nobody had known before: it is only named.
                was = y.get("was") or []
                if not was or not after(src.get("day"), src.get("turn")):
                    continue
                held = next((w for w in reversed(was) if not after(w.get("day"), w.get("turn"))), was[0])
                base = {**held["fields"], "kind": y["kind"], "key": y["key"]}
                if s.get("count") and any(
                    ("is" in w or "is_not" in w)
                    and empty(self.first_of(kind, self.ways(kind, w.get("field")))(base))
                    for w in s.get("where") or []
                ):
                    continue
                now, then = weight(y), weight(base)
                n = (0.0 if math.isnan(now) else now) - (0.0 if math.isnan(then) else then)
            if n:
                since += n
                moved.append(y)
                parts.append(plain(n))
        cell = Cell(
            plain(told + since),
            moved,
            missing,
            parts=None if missing else parts,
            told={"told": x["value"], "day": day, "since": plain(since)},
        )
        return Worked(None, {"": cell})

    def _own(self, r: Rule, path: list[str]) -> Worked:
        k, _, rest = r["own"].partition(".")
        if k not in self.kinds:
            _wrong(f'no kind "{k}"')
        self.need(k, rest)
        get = self.getter(k, rest)
        out: dict[str, Cell] = {}
        for x in self.rows(k, r.get("where")):
            v = get(x)
            out[x["key"]] = Cell(None, [x], 0, "not told yet") if empty(v) else Cell(v, [x])
        return Worked(k, out)

    def _days_to(self, r: Rule, path: list[str]) -> Worked:
        a = self.part(r["days_to"], path)
        now = _n(self.today)
        return Worked(
            a.each,
            {
                k: Cell(_n(x.v) - now, x.rs) if is_day(x.v) else Cell(None, x.rs, 0, x.why or "no day yet")
                for k, x in a.values.items()
            },
        )

    def _later(self, r: Rule, path: list[str]) -> Worked:
        """A day that hangs on another day: six weeks after the operation."""
        a, by = self.part(r["later"], path), r.get("by")
        if isinstance(by, str):
            _wrong('"by" is one number')
        n = self.part(by, path) if isinstance(by, dict) else _single(by)
        unit = r.get("unit") or "days"
        if n.each:
            _wrong('"by" is one number')
        if unit not in ("days", "weeks", "months"):
            _wrong(f'"{text(unit)}" is no unit of time')
        k = n.values[""]
        out: dict[str, Cell] = {}
        for key, x in a.values.items():
            d = _moved(x.v, _told(k.v), unit)
            out[key] = Cell(d, [*x.rs, *k.rs], 0, None if d else x.why or k.why or "no day yet")
        return Worked(a.each, out)

    def _op(self, r: Rule, path: list[str]) -> Worked:
        op = next((k for k in OPS if k in r), None)
        if op is None:
            said = json.dumps(r, ensure_ascii=False, separators=(",", ":"))
            _wrong("unknown rule " + said[:120])
        if not isinstance(r[op], list) or not r[op]:
            _wrong(f'"{op}" takes a list of figures')
        taken = [self.part(p, path) for p in r[op]]
        each = next((p.each for p in taken if p.each), None)
        if any(p.each and p.each != each for p in taken):
            _wrong("it takes figures of different kinds together")
        every = [p for p in taken if p.each]
        keys = [k for k in every[0].values if all(k in p.values for p in every)] if each else [""]
        out: dict[str, Cell] = {}
        for k in keys:
            xs = [p.values[k if p.each else ""] for p in taken]
            out[k] = _combined(op, r.get("round"), xs)
        return Worked(each, out)

    # --- lists

    def is_days(self, key: Any) -> bool:
        return isinstance(key, str) and bool((self.lists.get(key) or {}).get("days"))

    def listed(self, key: Any) -> list[Any]:
        """A signed list: which records, and in which order; of a list of days, the days."""
        if key not in self._listed:
            x = self.lists.get(key)
            if not x:
                _wrong(f'no list "{text(key)}"')
            self._listed[key] = self.free(x) if x.get("days") else self.ordered(x)
        return self._listed[key]

    def free(self, x: Any) -> list[str]:
        """The days nothing stands on: those among the next ones the list looks at that no record of `unless`
        holds, by its day or by its rhythm."""
        b, today = beat(x["days"]), self.today
        if b is None or not (b.on or b.days == 1):
            _wrong(f'"{text(x["days"])}" says no days of the week')
        n = int(x.get("within_days") or 7)
        begin = _n(today)
        to, held = iso(begin + n - 1), set()
        if not isinstance(x.get("unless"), list):
            _wrong('a list of days says in "unless" what holds a day')
        for u in x["unless"]:
            k, _, rest = text(u.get("on")).partition(".")
            if k not in self.kinds:
                _wrong(f'no kind "{k}"')
            path = self.need(k, rest)
            for r in self.rows(k, u.get("where")):
                found = self.end(r, path)
                if found is None:
                    continue
                e, f = found
                v = e.get(f["key"]) if f else None
                if not f or f["type"] != "rhythm":
                    if not empty(v):
                        held.add(text(v)[:10])
                    continue
                # a visit every Monday that nobody ticked holds its Mondays, not the Tuesday after; one that
                # was done today holds today
                c, last = beat(v), f.get("last") or "last~"
                done = e.get(f["last"]) if f.get("last") else None
                if c and c.on and not (done and done >= today):
                    e = {**e, last: iso(begin - 1)}
                if done and text(done)[:10] == today:
                    held.add(today)
                held.update(days({**f, "last": last}, e, today, to, today))
        days_ = (d for d in range(begin, begin + n) if b.days == 1 or _weekday(d) in b.on)
        return [d for d in map(iso, days_) if d not in held]

    def ordered(self, x: Any) -> list[Rec]:
        kind = x.get("kind")
        by = [{"by": o} if isinstance(o, str) else o for o in _all(x.get("order") or [])]
        rows = self.rows(kind, x.get("where"))
        ranks = [self.rank(kind, o) for o in by]
        made = [(r, i, [rank(r) for rank in ranks]) for i, r in enumerate(rows)]

        def order(a: tuple[Rec, int, list[Any]], b: tuple[Rec, int, list[Any]]) -> int:
            for i, o in enumerate(by):
                p, q = a[2][i], b[2][i]
                if _is(p, q):
                    continue
                if empty(p):
                    return 1
                if empty(q):
                    return -1
                c = (p > q) - (p < q) if _numeric(p) and _numeric(q) else -1 if _before(p, q) else 1
                if c:
                    return -c if o.get("down") else c
            return a[1] - b[1]

        return [r for r, _, _ in sorted(made, key=cmp_to_key(order))] if by else rows

    def rank(self, kind: str, o: Any) -> Get:
        paths = self.ways(kind, o.get("by"))
        path, get, first = paths[0], self.first_of(kind, paths), o.get("first")
        if first:

            def among(r: Rec) -> int:
                v = get(r)
                return next((i for i, x in enumerate(first) if same(v, x)), len(first))

            return among

        def of(r: Rec) -> Any:
            v, found = get(r), self.end(r, path)
            f = found[1] if found else None
            if f and f["type"] == "choice":
                choices = f.get("choices") or []
                return next((i for i, x in enumerate(choices) if _is(x, v)), -1)
            return v

        return of

    # --- every figure

    def every(self) -> dict[str, dict[str, Any]]:
        out: dict[str, dict[str, Any]] = {}
        for f in self.own.get("figures") or []:
            key = f["key"]
            none = {"id": key, "key": key, "each": None, "of": None}
            bare = {**none, "missing": 0, "assumed": 0, "records": []}
            try:
                w = self.named(key, [])
            except Unread as e:
                out[key] = {**bare, "why": "it cannot be worked out", "error": str(e)}
                continue
            except Exception:  # what a rule says instead of a rule can be anything
                out[key] = {**bare, "why": "it cannot be worked out", "error": UNREAD}
                continue
            for k, x in w.values.items():
                rs = list({id(r): r for r in x.rs}.values())
                one: dict[str, Any] = {
                    "id": f"{key}:{k}" if k else key,
                    "key": key,
                    "each": w.each,
                    "of": k or None,
                    **({} if x.v is None else {"value": x.v}),
                    **(x.told or {}),
                    "missing": x.missing,
                    "assumed": sum(1 for r in rs if r.get("assumed")),
                    "records": [f"{r['kind']}:{r['key']}" for r in rs],
                    **({"parts": x.parts} if x.parts else {}),
                    **({"why": x.why} if x.why else {}),
                }
                out[one["id"]] = one
            if not w.values:
                out[key] = {**bare, "why": "there is none"}
        return out


#: Which head of a rule is read first, when it has more than one.
HEADS: tuple[tuple[str, Callable[[_Work, Rule, list[str]], Worked]], ...] = (
    ("none", _Work._none),
    ("list", _Work._list),
    ("first", _Work._first),
    ("falls", _Work._falls),
    ("count", _Work._count),
    ("sum", _Work._sum),
    ("pick", _Work._pick),
    ("value", _Work._value),
    ("told", _Work._total),
    ("own", _Work._own),
    ("days_to", _Work._days_to),
    ("later", _Work._later),
)


def _combined(op: str, rounded: Any, xs: list[Cell]) -> Cell:
    """Figures taken together from left to right."""
    v = [_told(x.v) for x in xs]
    n = v[0]
    for b in v[1:]:
        if op == "plus":
            n += b
        elif op == "minus":
            n -= b
        elif op == "times":
            n *= b
        else:
            n = n / b if b and not math.isnan(b) else NAN
    if rounded and math.isfinite(n):
        if rounded == "up":
            n = float(math.ceil(n - 1e-9))
        elif rounded == "down":
            n = float(math.floor(n + 1e-9))
        else:  # a half goes up, which Python's own `round` does not
            low = math.floor(n)
            n = float(low + 1 if n - low >= 0.5 else low)
    rs = [r for x in xs for r in x.rs]
    missing = sum(x.missing for x in xs)
    if math.isfinite(n):
        return Cell(plain(n), rs, missing)
    if op == "divide" and all(math.isfinite(x) for x in v):
        return Cell(None, rs, missing, "it would be divided by nothing")
    why = next((x.why for x in xs if empty(x.v)), None)
    return Cell(None, rs, missing, why or "a part of it is not known")


def figures(own: Mapping[str, Any], records: Sequence[Rec], today: str) -> dict[str, dict[str, Any]]:
    """Every figure by its id: the key, or "key:record" where the rule makes one for each record."""
    return _Work(own, records, today).every()


def shown(
    own: Mapping[str, Any], records: Sequence[Rec], today: str, key: str, day: str | None = None
) -> Any:
    """Who or what is on a list, in its order; of a list of days, the days. Empty where it is not known
    (`unsure`). Raises `Unread`."""
    try:
        return _Work(own, records, today, day).listed(key)
    except Untold:
        return []


def unsure(own: Mapping[str, Any], records: Sequence[Rec], today: str) -> dict[str, str]:
    """The lists that are empty because something is not told yet, and what."""
    work = _Work(own, records, today)
    out: dict[str, str] = {}
    for key in work.lists:
        try:
            work.listed(key)
        except Untold as e:
            out[key] = str(e)
        except Exception:  # what a rule says instead of a rule can be anything
            continue
    return out


def lists(own: Mapping[str, Any], records: Sequence[Rec], today: str) -> dict[str, list[Any]]:
    """Every list today: records, or days; nothing on one that cannot be read."""
    work = _Work(own, records, today)
    out: dict[str, list[Any]] = {}
    for key in work.lists:
        try:
            out[key] = work.listed(key)
        except Exception:  # what a rule says instead of a rule can be anything
            out[key] = []
    return out


# --- what a record holds ---------------------------------------------------------------------------------


_TIME = re.compile(r"(?:[01]?\d|2[0-3]):[0-5]\d", re.ASCII)
_FITS: dict[str, Callable[[Any], bool]] = {
    "words": lambda v: isinstance(v, str),
    "number": _numeric,
    "money": _numeric,
    "day": is_day,
    "month": lambda v: isinstance(v, str) and is_day(v + "-01"),
    "time": lambda v: bool(_TIME.fullmatch(text(v))),
    "yes_no": lambda v: isinstance(v, bool) or v in ("yes", "no"),
    "numbers": lambda v: isinstance(v, list) and all(x is None or _numeric(x) for x in v),
    "file": lambda v: isinstance(v, str),
    "rhythm": lambda v: beat(v) is not None,
}


def json_text(v: Any) -> str:
    """`JSON.stringify(v)`."""
    if _numeric(v):
        return number_text(v)
    if isinstance(v, list):
        return "[" + ",".join(json_text(x) for x in v) + "]"
    if isinstance(v, dict):
        return "{" + ",".join(f"{json_text(k)}:{json_text(x)}" for k, x in v.items()) + "}"
    return json.dumps(v, ensure_ascii=False)


def misfit(f: Mapping[str, Any], v: Any, keys: Iterable[str]) -> list[str]:
    """What is wrong with a value in this field; `keys`: "kind:key" of every record there is."""
    if empty(v):
        return []
    kind = f["type"]
    if kind == "choice":
        choices = f.get("choices") or []
        if any(_is(x, v) for x in choices):
            return []
        return [f'"{text(v)[:40]}" is no choice ({", ".join(choices)})']
    if kind in ("link", "links"):
        to = f.get("kind")
        return [f'there is no {to} "{text(x)[:40]}"' for x in _all(v) if to and f"{to}:{text(x)}" not in keys]
    fits = _FITS.get(kind)
    return [f"{json_text(v)[:40]} is no {kind}"] if fits and not fits(v) else []


#: What stands in a `Rec` beside its fields.


def losses(own: Mapping[str, Any], records: Sequence[Rec]) -> list[dict[str, str]]:
    """What stands in a record and its kind does not allow: `of` "kind:key", `field`, `says`."""
    kinds = {k.get("key"): k for k in own.get("kinds") or []}
    values = {v["key"]: v for v in reversed(own.get("values") or [])}
    keys = {f"{r['kind']}:{r['key']}" for r in records}
    out: list[dict[str, str]] = []

    def bad(r: Rec, field: str, says: str) -> None:
        out.append({"of": f"{r['kind']}:{r['key']}", "field": field, "says": says})

    def fit(r: Rec, f: Mapping[str, Any], v: Any, name: str) -> None:
        for says in misfit(f, v, keys):
            bad(r, name, f'{r["kind"]} "{r["key"]}", {name}: {says}')

    for r in records:
        if r["kind"] == "value":
            d = values.get(r["key"])
            if d is None:
                bad(r, "", f'there is no value "{r["key"]}"')
            else:
                fit(r, d, r.get("value"), "value")
            continue
        k = kinds.get(r["kind"])
        if k is None:
            bad(r, "", f'there is no kind "{r["kind"]}"')
            continue
        fields = {f["key"]: f for f in reversed(k["fields"])}
        for name, v in r.items():
            if name in BESIDES:
                continue
            if name not in fields:
                bad(r, name, f'{r["kind"]} has no field "{name}"')
            else:
                fit(r, fields[name], v, name)
    return out


def passed(own: Mapping[str, Any], records: Sequence[Rec], today: str) -> list[str]:
    """Asked about once: its day is behind it, and what the answer changes is empty or as it began."""
    out: list[str] = []
    for k in own.get("kinds") or []:
        p, fields = k.get("passed"), k.get("fields") or []
        f = next((x for x in fields if x["key"] == p["field"]), None) if p else None
        if not f or k.get("retired") or any(x["type"] == "rhythm" for x in fields):
            continue
        for r in records:
            if r["kind"] != k.get("key"):
                continue
            if p["day"] in _hers(r):
                continue  # nobody was going to do anything on it
            v, held = r.get(p["day"]), r.get(f["key"])
            d = "" if empty(v) else text(v)[:10]
            if not d or d >= today or (r.get("asked") and r["asked"] >= d):
                continue
            if empty(held) or (not empty(f.get("start")) and _is(held, f["start"])):
                out.append(f"{r['kind']}:{r['key']}")
    return out


def worded(states: Mapping[str, str] | None, value: Any) -> dict[str, Any] | None:
    """Which sentence of `states` says how a figure stands (`words`), and the number for its {n} (`n`),
    without its minus where the sentence is for less than none."""
    if not states:
        return None
    if empty(value):
        return {"words": states["unknown"]} if states.get("unknown") else None
    if _numeric(value) and value == 0 and states.get("zero"):
        return {"words": states["zero"], "n": 0}
    if _numeric(value) and value < 0 and states.get("under"):
        return {"words": states["under"], "n": -value}
    return {"words": states["known"], "n": value}


def of_row(row: Mapping[str, Any]) -> Rec:
    """A `PageRecord` as the rules read it."""
    source: dict[str, Any] = {"from": row["source"]["origin"], "day": row["changed"], "turn": row["turn"]}
    if hers := drafted(row):
        source["hers"] = hers
    out: Rec = {**row["fields"], "kind": row["kind"], "key": row["key"]}
    if row.get("guessed"):
        out["assumed"] = True
    if row.get("asked"):
        out["asked"] = row["asked"]
    out["source"] = source
    if row.get("was"):
        out["was"] = row["was"]
    return out
