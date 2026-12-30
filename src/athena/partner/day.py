"""The person's day, for what she says first in it: where a day begins, which hours are quiet, and the one
row of `settings` that keeps what was said on which day (ADR 0119).

A day begins when the quiet hours end, if that is in the morning, else at midnight: at half past midnight
it is still yesterday. The row keeps the last days by their dates, so a clock set back comes to a day it
knows, and nothing of that day is said again."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import TYPE_CHECKING, NotRequired, TypedDict, cast

from athena import clock
from athena.contracts import NudgeWhy
from athena.report import compute
from athena.runs import night
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

KEY = "partner_first"  # settings: a `First`
DAYS_KEPT = 31  # the days last written to, the newest last
NOON = 12


class Day(TypedDict, total=False):
    """What was said on one day; a key is left out while it was not."""

    opened: bool  # the opening, or the one a few hours before that stands for this day too
    said: str  # when that opening was said
    named: dict[str, NudgeWhy]  # what it told of which project, by id, that a nudge would only repeat
    nudges: int  # how many times she spoke first after it
    balance: bool  # how long the day has been


class First(TypedDict):
    days: dict[str, Day]  # by the person's date
    at: NotRequired[str]  # when she last spoke first, the opening included
    looked: NotRequired[str]  # when she last looked for something to say and found nothing


@dataclass(frozen=True)
class Hours:
    """The quiet hours (partner_quiet_from to partner_quiet_to, none when they are equal) and the days they
    part. Every `now` here is the person's local time."""

    quiet_from: int
    quiet_to: int

    @property
    def starts(self) -> int:
        """The hour a day begins at."""
        return self.quiet_to if self.quiet_to < NOON else 0

    def day(self, now: datetime) -> str:
        """The person's day `now` falls in, by its date."""
        return (now.replace(tzinfo=None) - timedelta(hours=self.starts)).date().isoformat()

    def began(self, day: str) -> datetime:
        return _instant(date.fromisoformat(day), self.starts)

    def at(self, day: str, hour: int) -> datetime:
        """When the clock shows `hour` within that day, which may be after midnight."""
        return _instant(date.fromisoformat(day) + timedelta(days=int(hour < self.starts)), hour)

    def quiet(self, now: datetime) -> bool:
        return night.night_of(now, self.quiet_from, self.quiet_to) is not None

    def last_quiet(self, now: datetime) -> tuple[datetime, datetime] | None:
        """When the quiet hours under way, or the last that were, began and end; None when there are none."""
        named = night.latest_night(now, self.quiet_from, self.quiet_to)
        if named is None:
            return None
        began = date.fromisoformat(named)
        ends = began + timedelta(days=int(self.quiet_from >= self.quiet_to))
        return _instant(began, self.quiet_from), _instant(ends, self.quiet_to)


def _instant(day: date, hour: int) -> datetime:
    """That hour of that day where the person is, as the instant it names."""
    written = datetime.combine(day, time(hour))
    here = written.astimezone() if compute.ZONE is None else written.replace(tzinfo=compute.ZONE)
    return here.astimezone(UTC)


def hours(params: Params) -> Hours:
    return Hours(int(params.number("partner_quiet_from")), int(params.number("partner_quiet_to")))


def now() -> datetime:
    """The time where the person is."""
    return clock.now().astimezone(compute.ZONE)


def read(daemon: Daemon) -> First:
    """What was said first, lately. A row that does not read is an empty one."""
    try:
        kept = json.loads(daemon.settings.get(KEY) or "{}")
    except ValueError:
        kept = {}
    if not isinstance(kept, dict) or not isinstance(kept.get("days"), dict):
        return {"days": {}}
    return cast("First", kept)


def mark(daemon: Daemon, day: str, said: Day, **stamps: str) -> None:
    """Adds `said` to what was said on `day`, and sets `at` or `looked`. Reads the row again under the
    lock, so a mark another thread just made stands."""
    with daemon.store.tx():
        first = read(daemon)
        kept = first["days"]
        kept[day] = {**kept.pop(day, {}), **said}
        first["days"] = dict(list(kept.items())[-DAYS_KEPT:])
        daemon.settings.set(KEY, json.dumps({**first, **stamps}))
