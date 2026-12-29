"""How much she did on her own on each day (GET /alone/days, ADR NEXT-sp): the same things a day's own reading
gives (`alone.done` within `journal.span`), counted and not told. It has no table: what is forgotten or erased
is not counted either. A fact kept outside any project counts for none, whatever project it is about: its
reading does not say which."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from datetime import date, timedelta
from typing import TYPE_CHECKING

from athena import clock
from athena.contracts import AloneCount, AloneDay, AloneDays
from athena.partner import day as days
from athena.portfolio import alone, journal
from athena.report import compute
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

DAYS_LISTED = 366  # days one read answers, at most
#: How far back it is looked at first, in days at least; then so many times as far each time, and after the
#: last of them all there is. Years of what she did are not read for the days asked for.
_FIRST, _FARTHER, _TIMES = 32, 4, 3


def counted(daemon: Daemon, before: str | None = None, limit: int = DAYS_LISTED) -> AloneDays:
    """The days on which something came of what she did, the newest first, those before the day `before` when
    it is given."""
    limit = max(1, min(limit, DAYS_LISTED))
    until = journal.span(daemon, before)[0] if before else alone.EVER[1]
    hours, ends = days.hours(Params(daemon.settings)), journal.evenings(daemon)
    found: list[AloneDay] = []
    since = alone.EVER[1]  # when the day at hand began; the things come the newest first
    here: dict[str, AloneCount] = {}
    for one in _back(daemon, until, limit):
        if one.outcome == "nothing":
            continue
        if not found or one.at < since:
            if (day := _day_of(hours, ends, one.at)) is None:
                continue
            if len(found) == limit:
                return {"days": found, "more": True}
            since, here = ends(_beside(day, -1)), {}
            found.append({"day": day, "projects": []})
        if one.space_id not in here:
            here[one.space_id] = {"space_id": one.space_id} if one.space_id else {}
            found[-1]["projects"].append(here[one.space_id])
        count = here[one.space_id]
        count[one.outcome] = count.get(one.outcome, 0) + 1
    return {"days": found, "more": False}


def _back(daemon: Daemon, until: str, limit: int) -> Iterator[alone.Done]:
    """Everything before `until`, the newest first, read in stretches as it is asked for. `limit` days with
    something on them reach at least as many days back, so the first stretch is no shorter."""
    end = clock.parse_iso(until) or clock.now()
    far = max(_FIRST, limit)
    for _ in range(_TIMES):
        try:
            since = clock.iso(end - timedelta(days=far))
        except OverflowError:
            break
        yield from alone.between(daemon, since, until)
        until, far = since, far * _FARTHER
    yield from alone.between(daemon, "", until)


def _beside(day: str, by: int) -> str:
    return (date.fromisoformat(day) + timedelta(days=by)).isoformat()


def _day_of(hours: days.Hours, ends: Callable[[str], str], at: str) -> str | None:
    """The day whose page tells of a moment; None when a row holds no time."""
    when = clock.parse_iso(at)
    if when is None:
        return None
    day = hours.day(when.astimezone(compute.ZONE))
    return day if at < ends(day) else _beside(day, 1)
