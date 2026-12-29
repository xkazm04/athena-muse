"""What the pages of every project call the person for at one moment (ADR 0188): a day that is there, one that
is behind and still open, and from the evening on the day before. `own/calls.py` says which days are the
person's to act on; here all projects are read at once, each told as one thing for a day.

What a project keeps from somebody (`kept_from`) is told without a word of it. What one press answers is
worked out here, as the row the page itself puts: Home, the page and Undo go one way."""

from __future__ import annotations

import json
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import TYPE_CHECKING, Any, Literal
from weakref import WeakKeyDictionary

from athena import clock
from athena.contracts import HomeAnswer, OwnSet, PageRecord, PageRow
from athena.own import kinds, rules, words
from athena.own.calls import Call, How, answers, calls, drafted
from athena.report import compute
from athena.store import Store, readable

if TYPE_CHECKING:
    from athena.app import Daemon

#: From this hour on the next day is told as well: early enough to get something ready, and no sooner.
EVENING_FROM = 17
#: What lies behind longer than this Home does not bring up by itself any more. The page still has it.
BEHIND_DAYS = 28
#: How a page says "the person" where it does not have their name: beside the app's two languages a few more,
#: for a page is written in the language its person speaks.
THEM = frozenset(
    [
        "you",
        "me",
        "i",
        "myself",
        "أنت",
        "أنا",
        "ich",
        "ja",
        "já",
        "moi",
        "yo",
        "eu",
        "io",
        "ik",
        "jag",
        "jeg",
        "minä",
        "én",
        "ben",
        "я",
        "εγώ",
        "אני",
        "私",
        "我",
        "나",
    ]
)

When = Literal["today", "tomorrow", "near", "behind"]


@dataclass(frozen=True)
class Thing:
    """One record that calls."""

    ref: str  # "kind:key"
    title: str  # what it is called, or what is asked of it once its day has passed
    day: str
    how: How
    hers: bool  # she put that day there, and the person has not touched it since
    again: bool  # it comes again
    answers: tuple[HomeAnswer, ...] = ()  # what one press can answer


@dataclass(frozen=True)
class Line:
    """What is told as one: the things of one project for one day, or all that is behind there."""

    space_id: str
    when: When
    things: tuple[Thing, ...]  # what is told first in front
    sealed: bool  # it is kept from somebody: nothing of it is told but that there is something


@dataclass(frozen=True)
class _Found:
    sealed: bool
    things: tuple[Thing, ...]


#: What each project's page called for when it was last read, and what there was of it then. Working out forty
#: pages takes longer than everything else on Home, and they change a few times a day.
_read: WeakKeyDictionary[Store, dict[str, tuple[object, _Found]]] = WeakKeyDictionary()

#: What there is of each page: a row more, fewer or rewritten makes it another.
_THERE = """
SELECT s.space_id, s.rev, p.n AS page, p.promise, r.body AS run,
  (SELECT COUNT(*) || ':' || MAX(rowid) || ':' || TOTAL(length(body)) FROM records
   WHERE space_id = s.space_id AND kind = 'own') AS kept,
  (SELECT made FROM pages WHERE space_id = s.space_id ORDER BY n LIMIT 1) AS began
FROM own_sets s JOIN spaces x ON x.id = s.space_id
LEFT JOIN pages p ON p.space_id = s.space_id AND p.used = 1
LEFT JOIN page_runs r ON r.space_id = s.space_id
WHERE x.phase IS NOT 'closed' AND COALESCE(x.life, '') != 'once' AND (? IS NULL OR s.space_id = ?)
"""


def lines(daemon: Daemon, now: datetime, only: str | None = None) -> list[Line]:
    """Everything that calls at `now`, of every project or of `only`: of each at most what is there today,
    what comes tomorrow and what is behind. A need and a closed project call nobody. What the person set
    themselves stands first, then what comes again, then what she only had in mind."""
    out: list[Line] = []
    evening = _hour(now) >= EVENING_FROM
    for space_id, found in _all(daemon, now, only).items():
        today = told(found.things, "today", "near")
        if today:
            when: When = "today" if today[0].how == "today" else "near"
            out.append(Line(space_id, when, today, found.sealed))
        if evening and (next_ := told_ahead(found.things)):
            out.append(Line(space_id, "tomorrow", next_, found.sealed))
        behind = tuple(t for t in found.things if t.how in ("asks", "late"))
        oldest = (compute.local_day(now) - timedelta(days=BEHIND_DAYS)).isoformat()
        if behind and max(t.day for t in behind) >= oldest:
            out.append(Line(space_id, "behind", behind, found.sealed))
    return sorted(out, key=lambda line: (line.things[0].hers, line.things[0].again))


def tomorrow(daemon: Daemon, now: datetime) -> list[Line]:
    """What has its day tomorrow, while `lines` does not tell it yet."""
    if _hour(now) >= EVENING_FROM:
        return []
    found = _all(daemon, now, None).items()
    return [Line(space_id, "tomorrow", t, f.sealed) for space_id, f in found if (t := told_ahead(f.things))]


def there(daemon: Daemon, space_id: str, ref: str) -> bool:
    """Whether the project's page still holds that record ("kind:key"), so that it can be opened at it."""
    kind = ref.partition(":")[0]
    found = kinds.several(daemon, [space_id]).get(space_id)
    if found is None or not any(k["key"] == kind and not k.get("retired") for k in found[0]["kinds"]):
        return False
    shown = daemon.store.query("SELECT promise FROM pages WHERE space_id = ? AND used = 1", (space_id,))
    if shown and kind not in json.loads(shown[0]["promise"])["reads"]:
        return False
    return any(f"{r['kind']}:{r['key']}" == ref for r in found[1])


def told_ahead(found: Iterable[Thing]) -> tuple[Thing, ...]:
    """The things of tomorrow. Several that are only hers are not told before their day."""
    ahead = told(found, "tomorrow")
    return ahead if len(ahead) == 1 or not (ahead and ahead[0].hers) else ()


def told(found: Iterable[Thing], *how: How) -> tuple[Thing, ...]:
    """The things of one day. What she only drafted steps aside while something of the person's own is there,
    so that no number counts both."""
    things = tuple(t for t in found if t.how in how)
    return tuple(t for t in things if not t.hers) or things


def _hour(now: datetime) -> int:
    return now.astimezone(compute.ZONE).hour


def _all(daemon: Daemon, now: datetime, only: str | None) -> dict[str, _Found]:
    day, me = compute.local_day(now).isoformat(), them(daemon)
    kept = _read.setdefault(daemon.store, {})

    def stands(r: Any) -> tuple[str, tuple[object, bool, str]]:
        promise = r["promise"] or (_drafted(r["run"]))
        made = clock.parse_iso(r["began"] or "")
        began = compute.local_day(made).isoformat() if made else ""
        stamp = (r["rev"], r["page"], promise, r["kept"], day, me, began)
        return r["space_id"], (stamp, _sealed(promise, day), began)

    with daemon.store.still():
        rows = daemon.store.query(_THERE, (only, only))
        there = dict(readable("what a page keeps", rows, stands))
        new = [i for i, (stamp, _, _) in there.items() if i not in kept or kept[i][0] != stamp]
        read = kinds.several(daemon, new)

    def worked_out(space_id: str) -> None:
        stamp, sealed, began = there[space_id]
        found = things(*read[space_id], day, me, began)
        kept[space_id] = (stamp, _Found(sealed, tuple(found)))

    readable("what a page calls for", read, worked_out)
    if only is None:
        for gone in set(kept) - set(there):
            kept.pop(gone, None)
    return {i: kept[i][1] for i in there if i in kept and kept[i][0] == there[i][0]}


def _drafted(run: str | None) -> str:
    """The promise of the page that is being written: who must not know stands before there is a page."""
    return json.dumps(json.loads(run).get("promise") or {}) if run else ""


def them(daemon: Daemon) -> frozenset[str]:
    """What the person is called on their pages."""
    return THEM | {name for name in (daemon.settings.person()["name"].casefold(),) if name}


def _sealed(promise: str, day: str) -> bool:
    """Whether something on the page is kept from somebody on that day."""
    held: Mapping[str, Any] = json.loads(promise) if promise else {}
    return any("until" not in one or day < one["until"] for one in held.get("kept_from") or [])


def things(own: OwnSet, records: list[PageRecord], day: str, me: Iterable[str], began: str) -> list[Thing]:
    """What the page of one project calls for on that day, for Home and for the corner over the page alike."""
    recs = [rules.of_row(r) for r in records]
    found = calls(own, recs, day, frozenset(me), began, drafted(records))
    if not found:
        return []
    names = words._named(own, records)
    by = {f"{r['kind']}:{r['key']}": r for r in recs}
    kind_of = {k["key"]: k for k in own["kinds"]}
    asks = {k["key"]: k["passed"]["asks"] for k in own["kinds"] if "passed" in k}
    out = []
    for call in found:
        kind = call.of.partition(":")[0]
        said = by[call.of].get(kind_of[kind]["title"])
        # one that has no name, or only its day for one, is called what it is
        title = kind_of[kind]["name"] if rules.empty(said) or rules.is_day(said) else names[call.of]
        if call.how == "asks":
            title = asks[kind].replace("{title}", title)
        press = _answers(own, by[call.of], call, day)
        out.append(Thing(call.of, title, call.day, call.how, call.hers, call.again, press))
    return out


def _answers(own: OwnSet, record: dict[str, Any], call: Call, day: str) -> tuple[HomeAnswer, ...]:
    """What one press answers, as the rows it puts."""
    next_ = (date.fromisoformat(day) + timedelta(days=1)).isoformat()
    out: list[HomeAnswer] = []
    for says, field, value in answers(own, record, call, day, next_):
        row: PageRow = {"kind": record["kind"], "key": record["key"], "fields": {field: value}}
        answer: HomeAnswer = {"says": says, "row": row}
        if says == "choice":
            answer["label"] = str(value)
        out.append(answer)
    return tuple(out)
