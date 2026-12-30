"""Everything at one moment, for the page the window opens on (GET /home): what waits on the person, what
happened since they were last here, what is going on, what comes, and the days of every project.

A read and nothing else: it marks nothing as seen and starts nothing. What something is, is asked of the
module that has the say in it (what waits of `pending`, what was found of `standing.since`, the next run of
the routines, the night's work of `standing.night`), in reads whose number does not grow with the projects
(ADR 0061). One row that cannot be read is left out and logged; it never takes the page down."""

from __future__ import annotations

import json
import re
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import TYPE_CHECKING, Any
from weakref import WeakKeyDictionary

from athena import called, clock, pending, spoken
from athena.buildup import behind
from athena.buildup.store import BuildUps, Kept
from athena.busy import Chat
from athena.contracts import (
    HOME_BACK_DAYS,
    HOME_DAYS,
    HOME_MARKS_MAX,
    HOME_NEXT_DAYS,
    HOME_OPTIONS_MAX,
    HOME_REST_MAX,
    HOME_TITLE_MAX,
    HOME_WAITS_MAX,
    Card,
    HomeDays,
    HomeFind,
    HomeMark,
    HomeMarkKind,
    HomeOwed,
    HomeRest,
    HomeView,
    HomeWait,
    HomeWaitKind,
    Receipt,
    RecordItem,
)
from athena.errors import ApiError
from athena.makings import view as making
from athena.makings.store import Makings
from athena.needs import lifecycle
from athena.needs import turn as need_turn
from athena.needs.turn import Panel
from athena.receipts import cut
from athena.report import compute
from athena.routines.store import Marked, Standing
from athena.runs.store import Run, RunTable
from athena.standing import night
from athena.standing import since as changes
from athena.store import Store, readable
from athena.twins.setup import name_of

if TYPE_CHECKING:
    from athena.app import Daemon

#: What is told before what, over all projects. A policy written down and no score: what is late, because
#: somebody may be waiting for it; what may have happened, before it is done twice; what she cannot do
#: without a yes; what she asks; and what stands still until somebody helps.
_URGENCY: tuple[tuple[HomeWaitKind, ...], ...] = (
    ("overdue",),
    ("day",),
    ("unknown",),
    ("draft", "card", "paper"),
    ("ask",),
    ("behind",),
    ("blocked", "failing"),
)
_PLACE = {kind: place for place, kinds in enumerate(_URGENCY) for kind in kinds}
#: So many projects with something behind its day are told one by one, and so many things: more are told as
#: one, to go through them together. Nobody comes back to a wall of what they missed.
BEHIND_LINES = 3
BEHIND_THINGS = 5


@dataclass(frozen=True)
class _Space:
    name: str  # "" for core
    need: bool  # not kept yet
    closed: bool


@dataclass(frozen=True)
class _Look:
    """What every part of the page is read from: one moment, every space, and what runs then."""

    daemon: Daemon
    now: datetime
    since: str  # what `done` goes back to
    chats: list[Chat]
    claims: dict[str, str]  # the routines that run, and since when
    spaces: dict[str, _Space]  # nothing outside them is on the page: a computer's own setup talk is not
    routines: dict[str, tuple[str, str]]  # each one's space and name
    runs: list[Run]  # on goals: all that still go or ended since, the first to begin first
    stand: pending.Everywhere
    them: frozenset[str]  # how a record names the person


def view(daemon: Daemon, since: str | None = None, seen: str | None = None) -> HomeView:
    asked, last_here = _moment("since", since), _moment("seen", seen)
    # What runs now stands in memory. It is read first: a turn that ends meanwhile is then told twice, as
    # going on and as done, and never not at all.
    chats, claims = daemon.busy.chats(), daemon.routines.claims()
    with daemon.store.still():  # the short reads, all of one moment
        now = clock.now()
        start = clock.iso(_back_to(asked, now))
        routines = daemon.store.query("SELECT id, space_id, name FROM routines")
        look = _Look(
            daemon=daemon,
            now=now,
            since=start,
            chats=chats,
            claims=claims,
            spaces=_spaces(daemon),
            routines={r["id"]: (r["space_id"], r["name"]) for r in routines},
            runs=RunTable(daemon.store).lately(start),
            stand=pending.everywhere(daemon, now, now + timedelta(days=HOME_NEXT_DAYS)),
            them=called.THEM | {daemon.settings.person()["name"].casefold()},
        )
        waits, done, going, coming = _waits(look), _done(look), _going(look), _next(look)
        finds, first = _finds(look), _first(daemon)
    coming += _nights(look)  # it asks the disk whether a run could start, and `days` reads for longer
    out: HomeView = {
        "at": clock.iso(now),
        "since": look.since,
        "waits": _ranked(_told_together(waits))[:HOME_WAITS_MAX],
        "waits_total": len(waits),
        "waits_in": dict(Counter(wait["space_id"] for wait in waits)),
        "finds": finds,
        "done": _listed(done, newest_first=True),
        "done_total": len(done),
        "news": _news(done, last_here),
        "going": sorted(going, key=lambda mark: mark["at"], reverse=True),
        "next": _listed(coming, newest_first=False),
        "next_total": len(coming),
        "days": _days(look),
    }
    if first is not None:
        out["first"] = first
    return out


def _moment(name: str, written: str | None) -> datetime | None:
    if written is None:
        return None
    if (at := clock.parse_iso(written)) is None:
        raise ApiError("bad_request", f"{name} is a time, as ISO 8601 writes it")
    return at


def _back_to(asked: datetime | None, now: datetime) -> datetime:
    """The moment `done` goes back to: as asked, never past now and at most HOME_BACK_DAYS before it; the
    beginning of this day when nothing was asked."""
    if asked is None:
        return compute.day_begins(compute.local_day(now))
    return max(min(asked, now), now - timedelta(days=HOME_BACK_DAYS))


def _spaces(daemon: Daemon) -> dict[str, _Space]:
    """Core and every need and project."""
    out = {"": _Space("", need=False, closed=False)}
    for r in daemon.store.query("SELECT id, name, life, phase FROM spaces"):
        out[r["id"]] = _Space(r["name"], need=r["life"] == "once", closed=r["phase"] == "closed")
    return out


def _first(daemon: Daemon) -> str | None:
    """When the first space or the first turn was made; None while there is neither."""
    rows = daemon.store.query(
        "SELECT MIN(at) AS at FROM (SELECT MIN(created) AS at FROM spaces UNION ALL"
        " SELECT MIN(created) FROM turns)"
    )
    return rows[0]["at"] or None


# --- what waits -------------------------------------------------------------------------------------


def _wait(kind: HomeWaitKind, space_id: str, ref: str, title: str, since: str) -> HomeWait:
    return {
        "kind": kind,
        "space_id": space_id,
        "ref": ref,
        "title": cut(title, HOME_TITLE_MAX),
        "since": since,
    }


def _waits(look: _Look) -> list[HomeWait]:
    """Everything that waits on the person, the most urgent first. What waits, and from when, is `pending`'s
    to say; her open questions join it."""
    out: list[HomeWait] = readable("a waiting card", look.stand.cards, _card)
    out += readable("a build-up", BuildUps(look.daemon.store).ready(), lambda kept: _paper(look, kept))
    out += readable("a receipt", look.stand.unknown, _unknown)
    out += readable("a need's questions", need_turn.panels(look.daemon.store), lambda p: _ask(look, p))
    out += readable("a making", Makings(look.daemon.store).standing(), lambda row: _making(look, row))
    out += readable("a late record", look.stand.records, lambda record: _overdue(look, record))
    out += [_called(line) for line in look.stand.lines]
    out += _routines(look)
    return [wait for wait in out if wait["space_id"] in look.spaces]


def _called(line: called.Line) -> HomeWait:
    """What a page calls for, told as the first of it."""
    first = line.things[0]
    began = clock.iso(compute.day_begins(date.fromisoformat(first.day)))
    wait = _wait("day", line.space_id, first.ref, first.title, began)
    wait["day"], wait["n"] = first.day, len(line.things)
    if line.when == "behind":
        wait["kind"] = "behind"
        wait["rest"] = [_rest(line, thing) for thing in line.things]
    else:
        wait["when"] = line.when
        if first.hers:
            wait["drafted"] = True
    if line.sealed:
        wait["sealed"], wait["ref"], wait["title"] = True, "", ""
    elif first.answers:
        wait["answers"] = list(first.answers)
    return wait


def _rest(line: called.Line, thing: called.Thing) -> HomeRest:
    if line.sealed:
        return {"space_id": line.space_id, "ref": "", "title": "", "day": thing.day, "sealed": True}
    title = cut(thing.title, HOME_TITLE_MAX)
    out: HomeRest = {"space_id": line.space_id, "ref": thing.ref, "title": title, "day": thing.day}
    if thing.answers:
        out["answers"] = list(thing.answers)
    return out


def _told_together(waits: list[HomeWait]) -> list[HomeWait]:
    """What is behind in one project or a few stands there by itself; much of it is one thing."""
    behind = [wait for wait in waits if wait["kind"] == "behind"]
    rest = [one for wait in behind for one in wait.pop("rest", [])]
    if len(behind) <= BEHIND_LINES and len(rest) <= BEHIND_THINGS:
        return waits
    rest.sort(key=lambda one: one["day"], reverse=True)
    alone = len(behind) == 1
    all_ = _wait("behind", behind[0]["space_id"] if alone else "", "", "", min(w["since"] for w in behind))
    all_["n"], all_["spaces"], all_["day"] = len(rest), len(behind), rest[-1]["day"]
    all_["rest"] = rest[:HOME_REST_MAX]
    return [*(wait for wait in waits if wait["kind"] != "behind"), all_]


def _ranked(waits: list[HomeWait]) -> list[HomeWait]:
    """By `_URGENCY`, and of each of its places what waits longest: the first of each, then the second of
    each. So ten old cards do not hide the one promise that is late, nor three promises a letter to send.
    What is behind on a page has waited already: it stands after every day that is there."""
    before: Counter[int] = Counter()
    days = sum(wait["kind"] == "day" for wait in waits)
    before[_PLACE["behind"]] = max(days - 1, 0)
    turn: list[tuple[int, int, HomeWait]] = []
    for wait in sorted(waits, key=lambda wait: wait["since"]):
        place = _PLACE[wait["kind"]]
        turn.append((before[place], place, wait))
        before[place] += 1
    return [wait for _, _, wait in sorted(turn, key=lambda at: at[:2])]


def _finds(look: _Look) -> list[HomeFind]:
    """What schedules found and nobody has looked at: the number on each project's row."""
    unseen = [found for found in changes.unseen(look.daemon) if found.space_id in look.spaces]
    unseen.sort(key=lambda found: found.at, reverse=True)
    return [{"space_id": found.space_id, "n": found.n, "at": found.at} for found in unseen]


def _card(card: Card) -> HomeWait:
    kind: HomeWaitKind = "draft" if card["action"] in pending.TWIN_CARDS else "card"
    wait = _wait(kind, card["space_id"], card["id"], card["label"], card["created"])
    if "label_code" in card:
        wait["title_code"] = card["label_code"]
    if pending.tried(card["args"]):
        wait["tried"] = True
    return wait


def _paper(look: _Look, kept: Kept) -> HomeWait | None:
    """A talk that is over, once its paper is written. A folder's onboarding stands in its own project."""
    if kept["state"] != "ready" or kept.get("adopts") or kept.get("makes"):
        return None
    if behind.writing(look.daemon, kept):
        return None
    return _wait("paper", kept.get("grows") or "", kept["id"], kept["plan"]["title"], kept["updated"])


def _unknown(receipt: Receipt) -> HomeWait:
    title = receipt["summary"] or receipt["action"]
    return _wait("unknown", receipt["space_id"], receipt["id"], title, receipt["at"])


def _ask(look: _Look, panel: Panel) -> HomeWait | None:
    """Her open questions in one space, told as the first of them. None while she answers there: that
    answer asks anew."""
    asks = [ask for ask in panel.asks if need_turn.is_open(ask)]
    if not asks or any(chat.space_id == panel.space_id for chat in look.chats):
        return None
    wait = _wait("ask", panel.space_id, panel.turn_id, asks[0]["ask"], panel.since)
    wait["n"] = len(asks)
    wait["options"] = [
        {"id": option["id"], "label": cut(option["label"], HOME_TITLE_MAX)}
        for option in asks[0]["options"][:HOME_OPTIONS_MAX]
    ]
    if look.spaces[panel.space_id].need:  # only a need's turn reads the options picked (needs/turn.py)
        wait["ask"] = asks[0]["id"]
    return wait


def _making(look: _Look, row: dict[str, Any]) -> HomeWait | None:
    """An Athena being made that waits on the person: her question there, answered on its own page."""
    asked = making.waiting(look.daemon, row["space_id"], json.loads(row["body"]))
    if asked is None:
        return None
    wait = _wait("ask", row["space_id"], row["space_id"], asked.text, row["updated"])
    wait["title_code"] = asked.code
    return wait


def _overdue(look: _Look, record: RecordItem) -> HomeWait | None:
    body = record["body"]
    due = compute.due_by(str(body.get("due", "")))
    if due is None or not compute.overdue(body, look.now):
        return None
    wait = _wait("overdue", record["space_id"], record["id"], str(body.get("what", "")), clock.iso(due))
    if (day := compute.day_named(str(body["due"]))) is not None:
        wait["day"] = day.isoformat()
    if owed := _owed(look, record):
        wait["owed"] = owed
    return wait


def _owed(look: _Look, record: RecordItem) -> HomeOwed | None:
    """Who waits for whom: a promise that is late says little without it."""
    body, promise = record["body"], record["kind"] == "commitment"
    by, to = (
        str(body.get(field, "")).strip()
        for field in ("promised_by" if promise else "asked_by", "promised_to")
    )
    if not by or (promise and not to):
        return None
    out: HomeOwed = {"by": _named(look, by)}
    if promise:
        out["to"] = _named(look, to)
    return out


def _named(look: _Look, name: str) -> str:
    return "" if name.casefold() in look.them else cut(name, HOME_TITLE_MAX)


def _routines(look: _Look) -> list[HomeWait]:
    """The routines that wait on the person: one that is held, else one whose newest finished run failed."""

    def stands(of: Standing) -> HomeWait | None:
        run = of.blocked or of.failed
        if run is None:
            return None
        kind: HomeWaitKind = "blocked" if of.blocked is not None else "failing"
        wait = _wait(kind, of.space_id, of.routine_id, look.routines[of.routine_id][1], run["started"])
        if of.blocked is not None:
            wait["reason"] = of.blocked["reason"]
        return wait

    return readable("how a routine stands", look.stand.standings, stands)


# --- the line of time -------------------------------------------------------------------------------


def _mark(kind: HomeMarkKind, space_id: str, at: str, title: str) -> HomeMark:
    return {"kind": kind, "space_id": space_id, "at": at, "title": cut(title, HOME_TITLE_MAX)}


def _listed(marks: list[HomeMark], *, newest_first: bool) -> list[HomeMark]:
    """The marks that are listed, in the order of time: all of them while there is room, else each kind in
    its turn, so that twenty schedules do not hide the one event of tomorrow."""
    # what is due on Thursday is due by its end, which is the moment an event of Friday begins
    marks = sorted(marks, key=lambda mark: (mark["at"], mark.get("day", "")), reverse=newest_first)
    of_kind: Counter[HomeMarkKind] = Counter()
    turn: list[tuple[int, int]] = []  # which of its kind each mark is, and its place in time
    for place, mark in enumerate(marks):
        turn.append((of_kind[mark["kind"]], place))
        of_kind[mark["kind"]] += 1
    return [marks[place] for place in sorted(place for _, place in sorted(turn)[:HOME_MARKS_MAX])]


#: How much of an answer is read for how it begins.
_BEGINNING = 2_000
#: Her whole answers to the person in each space since a time: how many, when the newest came, and the words
#: it answers. Not an app's exchange, nor one that was stopped. The `+` here and in SENT keeps SQLite from
#: walking all there is by its space: it takes what came since then, by `turns_created` and `receipts_at`.
ANSWERED = f"""
SELECT a.space_id, a.n, t.created AS at, substr(t.text, 1, {_BEGINNING}) AS answer, q.text FROM (
  SELECT space_id, COUNT(*) AS n, MAX(rowid) AS newest FROM turns
  WHERE created >= ? AND role = 'athena' AND answers IS NOT NULL AND stopped IS NULL AND app IS NULL
  GROUP BY +space_id) a
JOIN turns t ON t.rowid = a.newest LEFT JOIN turns q ON q.id = t.answers
"""
#: What the twin of each project sent by itself since a time; one whose fate nobody knew is sent when it was
#: found to be.
SENT = """
SELECT r.space_id, r.n, r.at, w.sketch FROM (
  SELECT space_id, COUNT(*) AS n, MAX(at) AS at FROM receipts
  WHERE at >= ? AND actor = 'twin' AND outcome = 'ok' AND card_id IS NULL GROUP BY +space_id) r
LEFT JOIN twins w ON w.space_id = r.space_id GROUP BY r.space_id
"""
#: The cards the person signed since a time whose action was done: one that broke waits again, one that runs
#: is not yet.
SIGNED = """
SELECT c.space_id, c.label, c.label_code, c.resolved FROM cards c LEFT JOIN operations o ON o.key = c.id
WHERE c.resolved >= ? AND c.state = 'approved' AND COALESCE(o.state, 'confirmed') = 'confirmed'
  AND CASE WHEN json_valid(c.args) THEN json_extract(c.args, '$.by_word') END IS NULL
"""


def _done(look: _Look) -> list[HomeMark]:
    """What happened since the person was last here, told as one where it would fill the list: a routine's
    finds, a space's answers, a goal's runs, a twin's sends."""
    daemon, out = look.daemon, list[HomeMark]()
    for found in changes.found_since(daemon, look.since):
        mark = _mark("found", found.space_id, found.at, found.name)
        mark["n"] = found.n
        if found.newest:
            mark["came"] = cut(found.newest, HOME_TITLE_MAX)
        out.append(mark)
    for r in daemon.store.query(ANSWERED, (look.since,)):
        space = look.spaces.get(r["space_id"])
        about = space.name if space is not None and space.need else r["text"] or ""
        mark = _mark("answered", r["space_id"], r["at"], about)
        mark["n"] = int(r["n"])
        if came := begins(r["answer"]):
            mark["came"] = came
        out.append(mark)
    out += _worked(look)
    out += readable("a twin's sends", daemon.store.query(SENT, (look.since,)), lambda r: _sent(look, r))
    waiting = {s.routine_id for s in look.stand.standings if s.blocked is not None or s.failed is not None}
    for failed in daemon.routines.failed_since(look.since):
        if failed.routine_id not in waiting:  # it is told where it waits
            out.append(_mark("failed", failed.space_id, clock.iso(failed.at), failed.name))
    out += readable("a signed card", daemon.store.query(SIGNED, (look.since,)), _signed)
    return [mark for mark in out if mark["space_id"] in look.spaces]


#: A block of code, and a line that names what comes after it or lays it out: it says nothing by itself.
_FRAME = re.compile(
    r"```(?s:.*?)(?:```|\Z)|^[ \t]*(?:#{1,6}[ \t].*|\*\*[^*\n]+\*\*:?[ \t]*|\|.*|[-=_*|: \t]{3,})$", re.M
)
#: "Not yet." is an answer and says too little by itself: so much is told, where there is so much.
_ENOUGH = 24


def begins(answer: str) -> str:
    """How her answer begins, in whole sentences: what is told of it where there is room for one line. As
    what she says aloud it never holds a draft, a quoted message, code, an address or a key. "" where
    nothing of it can be told by itself."""
    told = ""
    lines = _FRAME.sub("", answer).splitlines()
    for sentence in (each for line in lines for each in spoken.sentences(spoken.clean(line))):
        if sentence.endswith(":"):  # it only leads to what follows
            continue
        # a line of a list may end without a stop
        told += f"{' ' if told[-1] in '.!?…' else '; '}{sentence}" if told else sentence
        if len(told) >= _ENOUGH:
            break
    return cut(told, HOME_TITLE_MAX)


def _news(done: list[HomeMark], seen: datetime | None) -> dict[str, int]:
    """How much of what is hers came in each space after the person was last here."""
    if seen is None:
        return {}
    after = clock.iso(seen)
    return dict(Counter(mark["space_id"] for mark in done if mark["kind"] != "signed" and mark["at"] > after))


def _worked(look: _Look) -> list[HomeMark]:
    """The newest run of each goal that came to its end since."""

    def ended(run: Run) -> tuple[tuple[str, str], HomeMark] | None:
        if run.status == "running" or run.body["ended"] < look.since:
            return None
        mark = _run(run, "worked", run.body["ended"])
        mark["how"] = run.status
        return (run.space_id, run.body["goal"]), mark

    return list(dict(readable("an agent run", look.runs, ended)).values())  # a later run is the one kept


def _run(run: Run, kind: HomeMarkKind, at: str) -> HomeMark:
    mark = _mark(kind, run.space_id, at, run.body["title"])
    if run.night:
        mark["night"] = True
    return mark


def _sent(look: _Look, r: Any) -> HomeMark:
    name = name_of(json.loads(r["sketch"])) if r["sketch"] else ""
    space = look.spaces.get(r["space_id"])
    mark = _mark("sent", r["space_id"], r["at"], name or (space.name if space is not None else ""))
    mark["n"] = int(r["n"])
    return mark


def _signed(r: Any) -> HomeMark:
    mark = _mark("signed", r["space_id"], r["resolved"], r["label"])
    if r["label_code"]:
        mark["title_code"] = json.loads(r["label_code"])
    return mark


def _going(look: _Look) -> list[HomeMark]:
    """What runs now, as far as the daemon knows: her answers, the runs on goals, the routines."""
    out: list[HomeMark] = []
    for chat in look.chats:
        space = look.spaces.get(chat.space_id)
        about = space.name if space is not None and space.need else chat.about
        out.append(_mark("answering", chat.space_id, chat.since, about))
    running = [run for run in look.runs if run.status == "running"]
    out += readable("an agent run", running, lambda run: _run(run, "working", run.started))
    for routine_id, began in look.claims.items():
        if routine_id in look.routines:
            space_id, name = look.routines[routine_id]
            out.append(_mark("looking", space_id, began, name))
    return [mark for mark in out if mark["space_id"] in look.spaces]


def _next(look: _Look) -> list[HomeMark]:
    """What comes within HOME_NEXT_DAYS, but for the night's work: the next run of each routine, the events
    and what comes due in the projects that are not closed, and the needs that are forgotten."""
    until = look.now + timedelta(days=HOME_NEXT_DAYS)

    def looks(routine: Marked) -> HomeMark | None:
        if routine.at > until:
            return None
        return _mark("looks", routine.space_id, clock.iso(max(routine.at, look.now)), routine.name)

    coming = look.daemon.routines.coming(look.now, look.claims)
    out = readable("when a routine runs next", coming, looks)
    out += readable("a dated record", look.stand.records, lambda record: _dated(look, record, until))
    out += [_tomorrow(line) for line in called.tomorrow(look.daemon, look.now)]
    for space_id, at in lifecycle.expiries(look.daemon).items():
        if at <= until:
            out.append(_mark("forgets", space_id, clock.iso(max(at, look.now)), look.spaces[space_id].name))
    return out


def _tomorrow(line: called.Line) -> HomeMark:
    """What a page calls for on the next day. From the evening on it waits instead."""
    first = line.things[0]
    at = clock.iso(compute.day_begins(date.fromisoformat(first.day)))
    mark = _mark("day", line.space_id, at, "" if line.sealed else first.title)
    mark["day"], mark["n"] = first.day, len(line.things)
    if first.hers:
        mark["drafted"] = True
    if line.sealed:
        mark["sealed"] = True
    else:
        mark["ref"] = first.ref
    return mark


def _dated(look: _Look, record: RecordItem, until: datetime) -> HomeMark | None:
    """An event that begins, or a request or a promise that comes due, by `until`. An event of which only the
    day is known may still begin until that day is over."""
    if look.spaces[record["space_id"]].closed:
        return None
    event, body = record["kind"] == "event", record["body"]
    written = str(body.get("starts_at" if event else "due", ""))
    at = compute.begins_at(written) if event else compute.due_by(written)
    day = compute.day_named(written)
    if at is None or at > until:
        return None
    if at <= look.now and not (event and day == compute.local_day(look.now)):
        return None
    title = str(body.get("title" if event else "what", ""))
    mark = _mark("event" if event else "due", record["space_id"], clock.iso(max(at, look.now)), title)
    if day is not None:
        mark["day"] = day.isoformat()
    if not event and (owed := _owed(look, record)):
        mark["owed"] = owed
    return mark


def _nights(look: _Look) -> list[HomeMark]:
    """The night's work of each project, told as the first goal it would take."""
    out: list[HomeMark] = []
    for work in night.coming(look.daemon, look.now):
        mark = _mark("night", work.space_id, clock.iso(max(work.at, look.now)), work.goals[0])
        mark["n"] = len(work.goals)
        out.append(mark)
    return out


# --- the days ---------------------------------------------------------------------------------------

#: How much was done in each space on each day, by HomeDays' rule. `day`: how many days before the last one
#: each is, and the first moment of it and of the next. Turns: the person's words and her answers, and each
#: connected app once. Records: a minute of each author's, and each page a routine kept from (`origin_ref`)
#: once. What went through (`ok`): each signature, and each other actor once. Then the runs on goals, and the
#: person's own steps in a Think lab.
DAYS = """
WITH day AS (
  SELECT json_extract(value, '$[0]') AS n, json_extract(value, '$[1]') AS begins,
    json_extract(value, '$[2]') AS ends FROM json_each(?))
SELECT space_id, n, SUM(much) AS much FROM (
  SELECT t.space_id, d.n, SUM(t.app IS NULL) + COUNT(DISTINCT t.app) AS much
  FROM day d CROSS JOIN turns t ON t.created >= d.begins AND t.created < d.ends GROUP BY t.space_id, d.n
  UNION ALL
  SELECT r.space_id, d.n,
    COUNT(DISTINCT CASE WHEN r.by != 'routine' THEN r.by || substr(r.created, 1, 16) END)
    + COUNT(DISTINCT CASE WHEN r.by = 'routine' THEN COALESCE(r.origin_ref, '') END)
  FROM day d CROSS JOIN records r ON r.created >= d.begins AND r.created < d.ends GROUP BY r.space_id, d.n
  UNION ALL
  SELECT p.space_id, d.n,
    SUM(p.actor = 'person') + COUNT(DISTINCT CASE WHEN p.actor != 'person' THEN p.actor END)
  FROM day d CROSS JOIN receipts p ON p.at >= d.begins AND p.at < d.ends
  WHERE p.outcome = 'ok' GROUP BY p.space_id, d.n
  UNION ALL
  SELECT s.id, d.n, COUNT(*) FROM spaces s CROSS JOIN day d CROSS JOIN agent_runs a
    ON a.space_id = s.id AND a.started >= d.begins AND a.started < d.ends GROUP BY s.id, d.n
  UNION ALL
  SELECT l.space_id, d.n, COUNT(*) FROM day d CROSS JOIN lab_rounds l
    ON l.created >= d.begins AND l.created < d.ends
  WHERE l.source NOT IN ('draft', 'page') GROUP BY l.space_id, d.n)
GROUP BY space_id, n ORDER BY space_id, n DESC
"""


#: What there is of the days that are over: how much `DAYS` counts, and which rows. It is read from the same
#: indexes and no row is made of it, so it costs a small part of what counting the days again does.
OVER = """
SELECT COUNT(*) AS n, TOTAL(rowid) AS sum FROM turns WHERE created >= ?1 AND created < ?2
UNION ALL SELECT COUNT(*), TOTAL(rowid) FROM records WHERE created >= ?1 AND created < ?2
UNION ALL SELECT COUNT(*), TOTAL(rowid) FROM receipts WHERE at >= ?1 AND at < ?2 AND outcome = 'ok'
UNION ALL SELECT COUNT(*), TOTAL(rowid) FROM agent_runs WHERE started >= ?1 AND started < ?2
UNION ALL SELECT COUNT(*), TOTAL(rowid) FROM lab_rounds WHERE created >= ?1 AND created < ?2
  AND source NOT IN ('draft', 'page')
"""

type _Counted = list[tuple[str, int, int]]  # the space, how many days before the last one, how much
#: The days that were over when they were last counted, for each store, and what there was of them then.
_over: WeakKeyDictionary[Store, tuple[object, _Counted]] = WeakKeyDictionary()


def _count(store: Store, days: list[list[int | str]]) -> _Counted:
    return [(r["space_id"], int(r["n"]), int(r["much"])) for r in store.query(DAYS, (json.dumps(days),))]


def _days_over(store: Store, days: list[list[int | str]]) -> _Counted:
    """The days before the last one. Nothing is done on them any more, so they are counted again only when
    the day turned, or something of them went, came from elsewhere, or went through after all."""
    first, end = str(days[-1][1]), str(days[0][2])
    there = (first, end, [tuple(r) for r in store.query(OVER, (first, end))])
    kept = _over.get(store)
    if kept is None or kept[0] != there:
        kept = _over[store] = (there, _count(store, days))
    return kept[1]


def _spans(first: date, last: date) -> list[list[int | str]]:
    """The days from `last` back to `first`, as `DAYS` reads them."""
    begins = [compute.day_begins(last - timedelta(days=n)) for n in range((last - first).days + 1)]
    ends = [compute.day_begins(last + timedelta(days=1)), *begins]
    return [[n, clock.iso(a), clock.iso(b)] for n, (a, b) in enumerate(zip(begins, ends, strict=False))]


def _folders(store: Store, first: date, last: date) -> _Counted:
    """What was done in the folders she looks after (ADR 0189), as it was kept: none is opened."""
    rows = store.query(
        "SELECT space_id, day, n FROM many_days WHERE day >= ? AND day <= ? ORDER BY day",
        (first.isoformat(), last.isoformat()),
    )
    return [(r["space_id"], (last - date.fromisoformat(r["day"])).days, int(r["n"])) for r in rows]


def _days(look: _Look) -> HomeDays:
    last = compute.local_day(look.now)
    first = last - timedelta(days=HOME_DAYS - 1)
    days = _spans(first, last)
    much: dict[str, Counter[int]] = {}
    store = look.daemon.store
    for space_id, n, m in (
        _days_over(store, days[1:]) + _count(store, days[:1]) + _folders(store, first, last)
    ):
        if space_id in look.spaces:
            much.setdefault(space_id, Counter())[n] += m
    spaces = {s: [[n, of[n]] for n in sorted(of, reverse=True)] for s, of in much.items()}  # the oldest first
    return {"until": last.isoformat(), "spaces": spaces}


def worked(daemon: Daemon, first: date, last: date) -> dict[str, list[str]]:
    """On which days something was done in each project, from `first` to `last`, by the rule of `HomeDays`."""
    out: dict[str, set[str]] = {}
    for space_id, n, _ in _count(daemon.store, _spans(first, last)) + _folders(daemon.store, first, last):
        out.setdefault(space_id, set()).add((last - timedelta(days=n)).isoformat())
    return {space_id: sorted(days) for space_id, days in out.items()}
