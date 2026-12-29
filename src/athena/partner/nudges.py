"""The few times a day she speaks first after the opening: a card that waits, a day on a page,
a project gone quiet.

The routine host asks every 30 seconds. Most of those looks end at one row of `settings` (`day`): she looks
into the projects only when she may speak, and not again for LOOK_EVERY once she found nothing to say.
What the day's opening told of a project is not said of it again that day."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from athena import called, clock
from athena.codes import Said, said
from athena.contracts import NudgePart, NudgeWhy, SpaceSummary
from athena.partner import day, opening, sight
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

#: Held while one tick decides, among the routines' claims: they are the daemon's, so two hosts share them.
CLAIM = "partner:nudge"
#: settings: what she already spoke of, by project: `{cards: [id], silent: when it was last used}`.
TOLD_KEY = "partner_nudged"
LOOK_EVERY = timedelta(minutes=10)
#: The person wrote outside any project this lately: they are talking, and she does not cut in.
TALKING = timedelta(minutes=10)
HOUR = timedelta(hours=1)


@dataclass(frozen=True)
class _Nudge:
    why: NudgeWhy
    space_id: str
    words: Said
    told: dict[str, Any] = field(default_factory=dict)  # what is not said of this project again


def tick(daemon: Daemon) -> bool:
    """One look, from the routine host's tick. True when she said something."""
    if daemon.store.read_only or not daemon.routines.claim(CLAIM):
        return False
    try:
        return _look(daemon)
    finally:
        daemon.routines.release(CLAIM)


def _look(daemon: Daemon) -> bool:
    now = clock.now()
    may = _may(daemon, now)
    if may is None:
        return False
    today, so_far = may
    told, projects = _told(daemon), sight.visible(daemon)
    found = (
        _waiting(daemon, now, projects, told, so_far)
        or _day(daemon, now, projects, told, so_far)
        or _silent(daemon, projects, told, so_far)
    )
    if found is None:
        day.mark(daemon, today, {}, looked=clock.iso(now))
        return False
    _say(daemon, found, told, today, now)
    return True


def _may(daemon: Daemon, now: datetime) -> tuple[str, day.Day] | None:
    """The person's day and what was said on it, when she may speak first now; None when not. The cheapest
    reasons come first, and no project is read."""
    first = day.read(daemon)
    looked = clock.parse_iso(first.get("looked", ""))
    if looked is not None and timedelta(0) <= now - looked < LOOK_EVERY:
        return None
    params = Params(daemon.settings)
    hours, here = day.hours(params), day.now()
    today = hours.day(here)
    said_today = first["days"].get(today, {})
    if not said_today.get("opened") or hours.quiet(here):
        return None
    spoke = clock.parse_iso(first.get("at", ""))
    gap = timedelta(minutes=params.number("partner_nudge_gap_minutes"))
    if spoke is not None and timedelta(0) <= now - spoke < gap:
        return None
    checkins = daemon.settings.manner()["checkins"]
    if checkins == "off":
        return None
    if spoke is not None and spoke > now:  # the clock was set back: the gap runs again from here
        day.mark(daemon, today, {}, at=clock.iso(now))
        return None
    budget = 1 if checkins == "sometimes" else params.number("partner_nudges_a_day")
    if said_today.get("nudges", 0) >= budget or daemon.busy.running("") or _talking(daemon, now):
        return None
    return today, said_today


def _talking(daemon: Daemon, now: datetime) -> bool:
    rows = daemon.store.query(
        "SELECT created FROM turns WHERE space_id = '' AND role = 'person' ORDER BY rowid DESC LIMIT 1"
    )
    wrote = clock.parse_iso(rows[0]["created"]) if rows else None
    return wrote is not None and abs(now - wrote) < TALKING


def _told(daemon: Daemon) -> dict[str, dict[str, Any]]:
    try:
        kept = json.loads(daemon.settings.get(TOLD_KEY) or "{}")
    except ValueError:
        return {}
    return kept if isinstance(kept, dict) else {}


def _waiting(
    daemon: Daemon,
    now: datetime,
    projects: list[SpaceSummary],
    told: dict[str, dict[str, Any]],
    today: day.Day,
) -> _Nudge | None:
    """The card that has waited longest past partner_waiting_hours and was never spoken of. Her sentence
    names the project and no card, so it speaks for every card that has waited that long there. Where the
    day's opening told that something waits, only a card filed after it counts that day."""
    limit = Params(daemon.settings).number("partner_waiting_hours") * HOUR
    names = {p["id"]: p["name"] for p in projects}
    opened = clock.parse_iso(today.get("said", ""))
    named = {i for i, why in today.get("named", {}).items() if why == "waiting"}
    late = [
        (card, now - filed)
        for card in daemon.gate.list("waiting")
        if card["space_id"] in names
        and (filed := clock.parse_iso(card["created"])) is not None
        and now - filed >= limit
        and not (card["space_id"] in named and opened is not None and filed <= opened)
    ]
    new = [c for c in late if c[0]["id"] not in told.get(c[0]["space_id"], {}).get("cards", [])]
    if not new:
        return None
    card, waited = max(new, key=lambda c: c[1])
    space_id = card["space_id"]
    return _Nudge(
        "waiting",
        space_id,
        said("partner.nudge.waiting", name=names[space_id], n=waited // HOUR),
        {"cards": [c["id"] for c, _ in new if c["space_id"] == space_id]},
    )


def _day(
    daemon: Daemon,
    now: datetime,
    projects: list[SpaceSummary],
    told: dict[str, dict[str, Any]],
    today: day.Day,
) -> _Nudge | None:
    """The first project whose page has something for today, or from the evening on for tomorrow (ADR 0188).
    Her sentence names the project and nothing on its page; each day is spoken of once."""
    names = {p["id"]: p["name"] for p in projects if sight.closed(daemon, p["id"]) is None}
    for line in called.lines(daemon, now):
        if line.space_id not in names or line.when not in ("today", "tomorrow") or line.things[0].hers:
            continue  # she does not speak up for a day that is only her own idea
        its, had = line.things[0].day, told.get(line.space_id, {}).get("day", "")
        if had >= its or (line.when == "today" and today.get("named", {}).get(line.space_id) == "day"):
            continue
        code = "partner.nudge.day" if line.when == "today" else "partner.nudge.tomorrow"
        return _Nudge("day", line.space_id, said(code, name=names[line.space_id]), {"day": its})
    return None


def _silent(
    daemon: Daemon, projects: list[SpaceSummary], told: dict[str, dict[str, Any]], today: day.Day
) -> _Nudge | None:
    """The project silent longest whose silence she did not speak of; it is another one once the project was
    used again. The one the day's opening told of is passed over that day."""
    for p in opening.silent(daemon, projects):
        if today.get("named", {}).get(p["id"]) == "silent":
            continue
        last = opening.used(p)
        if told.get(p["id"], {}).get("silent") != last:
            words = said("partner.nudge.silent", name=p["name"], n=opening.silent_days(p))
            return _Nudge("silent", p["id"], words, {"silent": last})
    return None


def _say(daemon: Daemon, nudge: _Nudge, told: dict[str, dict[str, Any]], today: str, now: datetime) -> None:
    """One turn of hers outside any project, kept with what it spoke of, then told to the windows."""
    part: NudgePart = {
        "kind": "nudge",
        "why": nudge.why,
        "line": nudge.words.text,
        "line_code": nudge.words.code,
        "space_id": nudge.space_id,
        "at_ms": 0,
    }
    had = told.get(nudge.space_id, {})
    told[nudge.space_id] = {**had, **nudge.told}
    if "cards" in nudge.told:
        told[nudge.space_id]["cards"] = [*had.get("cards", []), *nudge.told["cards"]]
    with daemon.store.tx():
        there = {r["id"] for r in daemon.store.query("SELECT id FROM spaces")}  # an erased one's go
        daemon.settings.set(TOLD_KEY, json.dumps({i: kept for i, kept in told.items() if i in there}))
        spoken = day.read(daemon)["days"].get(today, {}).get("nudges", 0) + 1
        day.mark(daemon, today, {"nudges": spoken}, at=clock.iso(now))
        turn = daemon.conversation.append("", "athena", part["line"], parts=[part])
    daemon.events.publish({"type": "partner", "space_id": "", "turn_id": turn["id"], "nudge": part})
