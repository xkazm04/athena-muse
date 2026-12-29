"""Which days on a project's page are the person's to act on, by the rules they signed (ADR 0188). Pure: the
set, its records and a day in, what calls out. Nobody marks a day for this. What a day is stands in the signed
lists and figures, in what is asked once it has passed, and in the day it was written down.

- **It was set ahead.** What was written down on its day or later is a note ("bought on", "born on"). On its
  very day it still calls where something says when it is done, and as the first day of a plan of hers.
- **It is looked at as a day** by a signed rule, where any day of its kind is; a day to do it by always is. Of
  the first and the last day of one stay the first calls.
- **It is open.** The set may name the field that says a thing is done (`done`): then only that one does,
  and what is not done stays open behind its day. Where signed lists say what is still open, it stands on
  one of them. Behind its day it calls only while such a list, a list of what is late, or the question once
  asked (`passed`) still holds it.
- **It is the person's**, where the page says whose: what another one does is theirs.
- **What lay before the page's first day** is neither late nor missed.
- **A day she only drafted is nobody's word.** It calls on that day and the evening before, as hers, and is
  never late, never asked about and never the beginning of a run-up. Once the person moved it or did anything
  in its row, it is theirs (`drafted`).
- **A habit she drafted** is quiet once three of its turns went by and the person did nothing in its row.
- **What comes again** calls where it can be noted as done, and where it is counted from a day the set names
  (`begins`). A timetable calls nobody, but for the person's own turns among several people's."""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Collection, Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta
from types import MappingProxyType
from typing import Any, Literal, NamedTuple

from athena.contracts import PageRecord
from athena.own import rules, uses
from athena.own.rules import Rec

#: A list of what is behind its day or near it ("run out, or ending within 30 days") says how early that is.
#: Longer than this it only lists what is coming.
RUN_UP_MAX = 60
#: So many days it is told that a run-up has begun, for whoever was not here on the first of them.
RUN_UP_STAYS = 3
#: So many turns of a habit she drafted may pass without the person doing anything in it. Then she has asked
#: often enough, and it stands on the page alone until they touch it.
UNTOUCHED_MAX = 3
_LOOKS = ("before", "after", "within_days", "falls_on", "on")
_UNITS = {"days": 1, "weeks": 7, "months": 30}

#: More answers than these are given on the page.
CHOICES_MAX = 3

Says = Literal["done", "later", "yes", "no", "choice"]
How = Literal["today", "tomorrow", "near", "late", "asks"]
#: What is told before what.
ORDER: tuple[How, ...] = ("today", "tomorrow", "near", "asks", "late")


class Call(NamedTuple):
    of: str  # "kind:key"
    how: How
    day: str  # its day; of what was missed the first
    field: str
    hers: bool = False  # she put that day there, and the person has not touched it since
    again: bool = False  # it comes again: what is there once is told before it


#: Of each record ("kind:key") the fields that hold what she only drafted.
Drafts = Mapping[str, Collection[str]]


@dataclass
class _Kind:
    """What the signed rules say of the days of one kind."""

    spec: Mapping[str, Any]
    days: list[str] = field(default_factory=list)  # the fields whose day may call
    rhythms: list[Mapping[str, Any]] = field(default_factory=list)
    open: list[Any] = field(default_factory=list)  # the lists of what is still open
    #: What is still open looks only ahead, and a list beside it shows what comes in any state: the state
    #: is then "somebody drives" and not "done", and the day counts all the same.
    arranged: bool = False
    late: dict[str, list[Any]] = field(default_factory=dict)  # day field -> the lists of what is behind it
    early: dict[str, int] = field(default_factory=dict)  # day field -> so many days before it a run-up begins
    done: str = ""  # the field the set itself names for it


def _many(x: Any) -> list[Any]:
    return x if isinstance(x, list) else [x]


def _flat(where: Any) -> Iterator[dict[str, Any]]:
    """Every condition, also those of which one is enough."""
    for c in where if isinstance(where, list) else []:
        if isinstance(c, dict):
            yield from _flat(c["any"]) if "any" in c else iter((c,))


def _wheres(rule: Any) -> Iterator[tuple[str, Any]]:
    """(kind, its part) of every part of a rule that picks records."""
    for part in _many(rule):
        if not isinstance(part, dict):
            continue
        for head in ("count", "sum", "from", "own", "falls"):
            if isinstance(part.get(head), str):
                yield part[head].partition(".")[0], part
        for head, x in part.items():
            if head not in ("where", "of") and isinstance(x, dict | list):
                yield from _wheres(x)


def _opens(fields: Mapping[str, Any], c: Mapping[str, Any], dated: Collection[str]) -> bool:
    """Whether a condition keeps what is still open: a yes not said, the state a new one begins in, or the day
    it was done on, still empty, in a list that goes by another day (`dated`)."""
    f = fields.get(str(c.get("field")))
    if f is None:
        return False
    if f["type"] == "day" and c.get("filled") is False:
        return bool(set(dated) - {f["key"]}) and not f["key"].endswith("_by")
    if f["type"] == "yes_no":
        return ("is" in c and c["is"] in (False, "no")) or ("is_not" in c and c["is_not"] in (True, "yes"))
    if f["type"] != "choice" or not f.get("choices"):
        return False
    begins = f.get("start", f["choices"][0])
    return ("is" in c and begins in _many(c["is"])) or ("is_not" in c and begins not in _many(c["is_not"]))


def _read(own: Mapping[str, Any]) -> dict[str, _Kind]:
    out = {k["key"]: _Kind(k) for k in own["kinds"] if not k.get("retired")}
    for k_ in out.values():  # what comes again is never done for good: its rhythm says when it was
        if not any(f["type"] == "rhythm" for f in k_.spec["fields"]):
            k_.done = k_.spec.get("done", "")
    looked: dict[str, set[str]] = {key: set() for key in out}
    ends: dict[str, set[str]] = {key: set() for key in out}

    shut: dict[str, list[bool]] = {key: [] for key in out}  # of each open list, whether it only looks ahead
    shown: set[str] = set()

    def fields(kind: str) -> dict[str, Any]:
        return {f["key"]: f for f in out[kind].spec["fields"]} if kind in out else {}

    def is_day(kind: str, path: Any) -> bool:
        return isinstance(path, str) and fields(kind).get(path, {}).get("type") == "day"

    for x in own["lists"]:
        if "days" in x:
            for held in x["unless"]:
                kind, _, path = str(held["on"]).partition(".")
                if is_day(kind, path):
                    looked[kind].add(path)
            continue
        kind, where = x["kind"], x.get("where") or []
        if kind not in out:
            continue
        k, mine = out[kind], fields(kind)
        asked = [(p, c) for c in _flat(where) if any(a in c for a in _LOOKS) for p in _many(c.get("field"))]
        asked = [(p, c) for p, c in asked if is_day(kind, p)]
        by = [p for o in x.get("order") or [] for p in _many(o["by"] if isinstance(o, dict) else o)]
        by = [p for p in by if is_day(kind, p)]
        looked[kind] |= {p for p, _ in asked} | set(by)
        first = [p for p in dict.fromkeys(p for p, _ in asked)]
        if by and first and by[0] not in first:
            ends[kind] |= set(first)  # it is listed by its first day while its last one is ahead
        elif len(first) > 1 and any("any" in c for c in where):
            ends[kind] |= set(first[1:])
        comes = any(c.get("after") in ("today", "tomorrow") or _ahead(c) for c in _flat(where))
        dated = {p for p, _ in asked} | set(by)
        if any(_opens(mine, c, dated) for c in where if "any" not in c):
            k.open.append(x)
            shut[kind].append(comes)
        elif comes and not _stateful(x)["where"]:
            shown.add(kind)
        for p, c in asked:
            if c.get("before") == "today":
                k.late.setdefault(p, []).append(x)
                near = [int(d["within_days"]) for q, d in asked if q == p and _ahead(d)]
                if near and 1 < max(near) <= RUN_UP_MAX:
                    k.early[p] = max(near) - 1
    for kind, part in (w for f in own["figures"] for w in _wheres(f["rule"])):
        if kind not in out:
            continue
        for c in _flat(part.get("where")):
            if any(a in c for a in _LOOKS):
                looked[kind] |= {p for p in _many(c.get("field")) if is_day(kind, p)}
        for path in (str(part.get("own", "")).partition(".")[2], part.get("on"), part.get("of")):
            if is_day(kind, path):
                looked[kind].add(path)
    for f in own["figures"]:
        _run_ups(f["rule"], out)
    for key, k in out.items():
        k.arranged = key in shown and bool(shut[key]) and all(shut[key])
        beside = {f[b] for f in k.spec["fields"] for b in uses.BESIDE if b in f}
        days = [f["key"] for f in k.spec["fields"] if f["type"] == "day" and f["key"] not in beside]
        days = [d for d in days if not fields(key)[d].get("retired")]
        if "passed" in k.spec:
            looked[key].add(k.spec["passed"]["day"])
        some = [d for d in days if d in looked[key] or (d.endswith("_by") and d not in ends[key])]
        k.days = [d for d in some if d not in ends[key]] if some else days[:1]
        k.rhythms = [f for f in k.spec["fields"] if f["type"] == "rhythm" and not f.get("retired")]
    return out


def _ahead(c: Mapping[str, Any]) -> bool:
    n = c.get("within_days")
    return isinstance(n, int | float) and n > 0


def _run_ups(rule: Any, out: dict[str, _Kind]) -> None:
    """A figure that is a day so long before one of these: "two weeks before the exam"."""
    for part in _many(rule):
        if not isinstance(part, dict):
            continue
        of, by = part.get("later"), part.get("by")
        if isinstance(of, dict) and isinstance(of.get("own"), str) and isinstance(by, int | float) and by < 0:
            kind, _, day = of["own"].partition(".")
            if kind in out:
                out[kind].early[day] = int(-by * _UNITS.get(part.get("unit", "days"), 1))
        for x in part.values():
            if isinstance(x, dict | list):
                _run_ups(x, out)


def _stateful(x: Mapping[str, Any]) -> dict[str, Any]:
    """The list without what it asks of days."""
    where = [c for c in x.get("where") or [] if not any(a in d for d in _flat([c]) for a in _LOOKS)]
    return {"key": f"{x['key']} whatever its day", "kind": x["kind"], "where": where}


def _ordinal(day: str) -> int:
    return date.fromisoformat(day).toordinal()


def _moved(day: str, by: int) -> str:
    return (date.fromisoformat(day) + timedelta(days=by)).isoformat()


class _Page:
    def __init__(
        self,
        own: Mapping[str, Any],
        records: Sequence[Rec],
        day: str,
        me: Collection[str],
        began: str,
        drafts: Drafts,
    ) -> None:
        self.own, self.records, self.day, self.began = own, records, day, began
        self.drafts = drafts
        self.me = {name.casefold() for name in me if name}
        self.kinds = _read(own)
        self.titles = {k["key"]: k["title"] for k in own["kinds"]}
        self.echoes = self._echoes()
        self.work: dict[str, rules._Work] = {}
        self.held: dict[tuple[str, str], set[str]] = {}
        self.whose_is: dict[str, bool] = {}

    def _echoes(self) -> set[str]:
        """The fields that hold one and the same day in several kinds: the day of something else, noted beside
        what hangs on it ("for the operation on 9 March")."""
        held: dict[str, dict[str, set[Any]]] = {}
        for kind, k in self.kinds.items():
            for f in (f["key"] for f in k.spec["fields"] if f["type"] == "day"):
                days = {r[f] for r in self.records if r["kind"] == kind and isinstance(r.get(f), str)}
                if days:
                    held.setdefault(f, {})[kind] = days
        return {f for f, by in held.items() if len(by) > 1 and len(set().union(*by.values())) == 1}

    def on(self, x: Mapping[str, Any], day: str) -> set[str]:
        """The keys on that list on that day; none where it cannot be known."""
        found = self.held.get((x["key"], day))
        if found is None:
            work = self.work.setdefault(day, rules._Work(self.own, self.records, day))
            try:
                found = {r["key"] for r in work.rows(x["kind"], x.get("where"))}
            except Exception:  # untold, or no rule at all: it says nothing
                found = set()
            self.held[x["key"], day] = found
        return found

    def is_done(self, k: _Kind, r: Rec, day: str) -> bool:
        said = r.get(k.done) if k.done else None
        return said in (True, "yes") or (isinstance(said, str) and rules.is_day(said) and said <= day)

    def is_open(self, k: _Kind, r: Rec, day: str, day_field: str) -> bool:
        passed = k.spec.get("passed")
        if passed:
            held = r.get(passed["field"])
            start = next((f.get("start") for f in k.spec["fields"] if f["key"] == passed["field"]), None)
            if not rules.empty(held) and held != start:
                return False
        if self.is_done(k, r, day):
            return False
        # where the set says which yes means done, no other one does
        said = [f["key"] for f in k.spec["fields"] if f["type"] == "yes_no" and not k.done]
        said = [f for f in said if r.get(f) in (True, "yes")]
        if any(rules.set_on(r, f) == day for f in said) and rules.set_on(r, day_field) != day:
            return False  # a yes said on the very day is its answer, whatever the lists make of it
        if not k.open or k.arranged:
            return True
        # its state alone: a list of what comes no longer holds it on its day
        lists = [_stateful(x) for x in k.open]
        if any(r["key"] in self.on(x, day) for x in lists):
            return True
        # nobody said yet how it stands: then it is not done either
        return all(rules.empty(r.get(str(c.get("field")))) for x in lists for c in _flat(x["where"]))

    def hers(self, r: Rec, f: str) -> bool:
        return f in self.drafts.get(f"{r['kind']}:{r['key']}", ())

    def whose(self, k: _Kind, r: Rec, day_field: str) -> bool | None:
        """True: the person's own by name. False: another's by name. None: the page does not say. A field says
        whose a thing is only where it is the person's at least once: one that never is says who eats, not
        who cooks. A name she only guessed takes no day from the person that is their own."""
        said: bool | None = None
        for f in k.spec["fields"]:
            if self.hers(r, f["key"]) and not self.hers(r, day_field):
                continue
            if f["type"] not in ("choice", "link") or not self._says_whose(f):
                continue
            value = self._name(f, r)
            if self._is_me(value):
                return True
            if value[:1].isupper():  # "both" and "the lawyer" are nobody else's name
                said = False
        return said

    def _says_whose(self, f: Mapping[str, Any]) -> bool:
        """Whether a field of that name is the person's in any kind."""
        key = f["key"]
        if key not in self.whose_is:
            fields = {
                k["key"]: next((x for x in k["fields"] if x["key"] == key), None) for k in self.own["kinds"]
            }
            named = ((fields.get(r["kind"]), r) for r in self.records)
            self.whose_is[key] = any(g and self._is_me(self._name(g, r)) for g, r in named)
        return self.whose_is[key]

    def _name(self, f: Mapping[str, Any], r: Rec) -> str:
        v = r.get(f["key"])
        if rules.empty(v):
            return ""
        if f["type"] != "link":
            return str(v) if f["type"] == "choice" else ""
        title = self.titles.get(f.get("kind", ""), "")
        them = (x for x in self.records if x["kind"] == f.get("kind") and x["key"] == v)
        return next((str(x.get(title) or x["key"]) for x in them), "")

    def _is_me(self, name: str) -> bool:
        return name.casefold() in self.me or bool(self.me & set(re.findall(r"\w+", name.casefold())))

    def calls(self) -> Iterator[Call]:
        asks = set(rules.passed(self.own, self.records, self.day))
        for r in self.records:
            k = self.kinds.get(r["kind"])
            if k is None or not (k.days or k.rhythms):
                continue
            found = [*self._days(k, r, asks), *self._rhythms(k, r)]
            found = [c for c in found if self.whose(k, r, c.field) is not False]
            if found:
                yield min(found, key=lambda c: (c.hers, ORDER.index(c.how), c.day))

    def _days(self, k: _Kind, r: Rec, asks: Collection[str]) -> Iterator[Call]:
        ref, today, tomorrow = f"{r['kind']}:{r['key']}", self.day, _moved(self.day, 1)
        passed = k.spec.get("passed")
        for f in k.days:
            d = r.get(f)
            if f in self.echoes or not isinstance(d, str) or not rules.is_day(d):
                continue
            by_hand, late, hers = rules.set_on(r, f), k.late.get(f, []), self.hers(r, f)
            answers = bool(k.open or late or passed or k.done)
            if by_hand > d or (by_hand == d and not answers and not self._planned(k, r, f)):
                continue
            if d in (today, tomorrow):
                if self.is_open(k, r, d, f):
                    yield Call(ref, "today" if d == today else "tomorrow", d, f, hers)
            elif hers:
                continue
            elif self.began <= d < today:
                if passed and passed["day"] == f:
                    if ref in asks:
                        yield Call(ref, "asks", d, f)
                elif self.is_done(k, r, today):
                    continue
                elif any(r["key"] in self.on(x, today) for x in (*k.open, *late)) or (
                    k.done and not k.open and not late
                ):
                    yield Call(ref, "late", d, f)
            elif d > tomorrow and f in k.early:
                begins = _moved(d, -k.early[f])
                if by_hand < begins <= today < _moved(begins, RUN_UP_STAYS) and self.is_open(k, r, today, f):
                    yield Call(ref, "near", d, f)

    def _planned(self, k: _Kind, r: Rec, f: str) -> bool:
        """Drafted by her on its own day, in a kind that also holds days to come: the first day of a plan.
        What the person wrote themselves today they know."""
        if not self.hers(r, f):
            return False
        same = (x for x in self.records if x["kind"] == r["kind"])
        return any(rules.is_day(x.get(f)) and rules.set_on(x, f) < x[f] for x in same)

    def _seldom(self, f: Mapping[str, Any], r: Rec) -> bool:
        """Once a week or less: nobody has to hear the evening before of what they do every other day."""
        return not rules.days(f, r, _moved(self.day, 2), _moved(self.day, 7), self.day)

    def _turn(self, beat: rules.Beat, since: str, begin: str) -> str:
        """The first of its turns from the day `begin` on; "" of what comes once."""
        n, turn = 0, since
        while (beat.days or beat.months) and turn < begin:
            n += 1
            turn = _moved(since, n * beat.days) if beat.days else rules.later(since, n * beat.months)
        return turn if turn >= begin else ""

    def _untouched(self, beat: rules.Beat, r: Rec, f: str, turn: str) -> int:
        """How many turns went by since she drafted it, or since there is a page, before the one on `turn`."""
        since = max(rules.set_on(r, f), self.began)
        if beat.once or not since or since >= turn:
            return 0
        n, day = 0, since
        while n < UNTOUCHED_MAX:
            if beat.on or beat.days == 1:
                day = _moved(day, 1)
                falls = beat.days == 1 or rules._weekday(rules._n(day)) in beat.on
            else:  # counted back from the turn that is there now
                day = (
                    _moved(turn, -(n + 1) * beat.days)
                    if beat.days
                    else rules.later(turn, -(n + 1) * beat.months)
                )
                if day <= since:
                    break
                falls = True
            if day >= turn:
                break
            n += falls
        return n

    def _rhythms(self, k: _Kind, r: Rec) -> Iterator[Call]:
        ref, today, tomorrow = f"{r['kind']}:{r['key']}", self.day, _moved(self.day, 1)
        for f in k.rhythms:
            beat, begins = (p := rules._parts(f, r)).b, p.begins
            if beat is None:
                continue
            counted = (
                begins and not beat.on and beat.days != 1
            )  # "every four weeks from the 22nd": no timetable
            if not (f.get("last") or beat.once or counted or self.whose(k, r, f["key"]) is True):
                continue
            # a thing for one day has no rhythm: its day is the one beside it
            drafted_in = f["key"] if f["key"] in r else f.get("next", "")
            hers = self.hers(r, drafted_in)
            stands = rules.stands(f, r, today)
            state = stands["state"]
            if state == "late" and (beat.on or beat.days == 1):
                # what comes on days of the week is not missed: the next one takes its place
                falls = beat.days == 1 or rules._weekday(rules._n(today)) in beat.on
                state = "today" if falls else "moved"
            since = str(stands.get("since", ""))
            turn = ""
            if state == "late" and hers:  # a turn nobody took is over, and the next one is there on its day
                turn = self._turn(beat, since, today)
                state = "today" if turn == today else "moved"
            if hers and state != "late":
                turn_on = today if state == "today" else tomorrow
                if self._untouched(beat, r, drafted_in, turn_on) >= UNTOUCHED_MAX:
                    continue
            if state == "late" and since < self.began:
                since = self._turn(beat, since, self.began)
                state = "late" if since and since < today else "today" if since == today else "moved"
            if state == "late":
                yield Call(ref, "late", since, f["key"], again=True)
            elif state == "today" and self.is_open(k, r, today, f["key"]):
                yield Call(ref, "today", today, f["key"], hers, True)
            elif (
                self._seldom(f, r)
                and (turn == tomorrow or rules.days(f, r, tomorrow, tomorrow, today))
                and self.is_open(k, r, tomorrow, f["key"])
            ):
                yield Call(ref, "tomorrow", tomorrow, f["key"], hers, True)


def drafted(records: Sequence[PageRecord]) -> dict[str, frozenset[str]]:
    """Of each record the fields that are still hers alone."""
    found = {f"{r['kind']}:{r['key']}": rules.drafted(r) for r in records}
    return {ref: frozenset(fields) for ref, fields in found.items() if fields}


def calls(
    own: Mapping[str, Any],
    records: Sequence[Rec],
    day: str,
    me: Collection[str] = (),
    began: str = "",
    drafts: Drafts = MappingProxyType({}),
) -> list[Call]:
    """What calls the person on that day, each record once, what is told first in front. `me`: what the person
    is called on their page. `began`: the day of its first page. `drafts`: what is hers alone (`drafted`)."""
    many = Counter(r["kind"] for r in records)

    def first(call: Call) -> tuple[int, int, bool, bool, int]:
        kind = call.of.partition(":")[0]
        # of what is behind its day the newest: it is the likeliest to matter still
        late = -_ordinal(call.day) if call.how == "late" else 0
        # of one day what is there once before what comes again, and the one exam before its forty hours
        return ORDER.index(call.how), late, call.hers, call.again, many[kind]

    return sorted(_Page(own, records, day, me, began, drafts).calls(), key=first)


def answers(own: Mapping[str, Any], r: Rec, call: Call, day: str, next_: str) -> list[tuple[Says, str, Any]]:
    """What one press answers, each as the field it fills and with what. Nothing before the day is there, and
    nothing where a press would have to guess: a yes that means something else, or a field that keeps somebody
    safe."""
    spec = next(k for k in own["kinds"] if k["key"] == r["kind"])
    fields = {f["key"]: f for f in spec["fields"] if not f.get("careful") and not f.get("retired")}
    called = fields.get(call.field)
    if call.how in ("tomorrow", "near") or called is None:
        return []
    if called["type"] == "rhythm":
        out: list[tuple[Says, str, Any]] = []
        if called.get("last") in fields:
            out.append(("done", called["last"], day))
        if called.get("next") in fields:
            out.append(("later", called["next"], next_))
        return out
    if (done := _read(own)[r["kind"]].done) in fields and call.how != "asks":
        return [("done", done, True if fields[done]["type"] == "yes_no" else day)]
    if "passed" in spec:
        field = spec["passed"]["field"]
        return _came_of(fields[field]) if call.how == "asks" and field in fields else []
    field = _done_by(_read(own)[r["kind"]], fields)
    return [("done", field, True)] if field else []


def _came_of(f: Mapping[str, Any]) -> list[tuple[Says, str, Any]]:
    if f["type"] == "yes_no":
        return [("yes", f["key"], True), ("no", f["key"], False)]
    some = [c for c in f.get("choices") or [] if c != f.get("start")] if f["type"] == "choice" else []
    return [("choice", f["key"], c) for c in some] if len(some) <= CHOICES_MAX else []


def _done_by(k: _Kind, fields: Mapping[str, Any]) -> str | None:
    """The one yes that takes a record off every list of what is open; None where one asks more."""
    said: set[str] = set()
    for x in k.open:
        states = _stateful(x)["where"]
        if len(states) != 1 or "any" in states[0] or not isinstance(states[0].get("field"), str):
            return None
        said.add(states[0]["field"])
    field = said.pop() if len(said) == 1 and not k.arranged else ""
    return field if field in fields and fields[field]["type"] == "yes_no" else None
