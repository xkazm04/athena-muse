"""One plain fact a day about how long it has been, for her to say once if it fits. Never a guess."""

from __future__ import annotations

from datetime import datetime, timedelta
from itertools import pairwise
from typing import TYPE_CHECKING

from athena import clock
from athena.partner import day
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

HOUR = timedelta(hours=1)
#: Between two messages no further apart than this the person was here.
HERE = timedelta(minutes=30)
#: This long away inside the quiet hours is the night's sleep: what came before it was the day before.
SLEEP = timedelta(hours=4)
#: The evening begins this long before the quiet hours. It was an active one when the person was here for
#: ACTIVE since: less is no whole hour to speak of.
EVENING = timedelta(hours=4)
ACTIVE = HOUR

#: When the person wrote today, anywhere. Turns are stored as they come, so it reads back from the newest to
#: the first one from before today, never the whole table.
TODAYS = (
    "SELECT created FROM turns WHERE role = 'person' AND rowid > COALESCE("
    "(SELECT rowid FROM turns WHERE created < ? ORDER BY rowid DESC LIMIT 1), 0)"
    " AND created >= ? AND created <= ? ORDER BY created"
)
FACT = (
    "## How long the day has been\n"
    "It is {time}, and the person has been here for about {hours} today. You may say this once, lightly, if "
    "it fits what they are talking about; never say how they must feel, never press."
)


def section(daemon: Daemon) -> str:
    """The fact as a section of her instructions, at most once a day; "" otherwise. The day is marked as it
    is given: a turn that fails after that loses it, since hearing it twice is worse than not at all."""
    params = Params(daemon.settings)
    long = params.number("partner_balance_hours")
    if long <= 0 or daemon.settings.manner()["checkins"] == "off":
        return ""
    hours, now = day.hours(params), day.now()
    today = hours.day(now)
    if _given(daemon, today):
        return ""
    began = clock.iso(hours.began(today))
    rows = daemon.store.query(TODAYS, (began, began, clock.iso(now)))
    wrote = [at for r in rows if (at := clock.parse_iso(r["created"])) is not None]
    spent = been_here(wrote, now, hours, long * HOUR)
    if spent is None:
        return ""
    with daemon.store.tx():  # of two turns at once, one is given it
        if _given(daemon, today):
            return ""
        day.mark(daemon, today, {"balance": True})
    n = max(1, round(spent / HOUR))
    return FACT.format(time=now.strftime("%H:%M"), hours=f"{n} hour{'s' if n != 1 else ''}")


def _given(daemon: Daemon, today: str) -> bool:
    return bool(day.read(daemon)["days"].get(today, {}).get("balance"))


def active(wrote: list[datetime]) -> timedelta:
    """The time between messages that followed each other, without the longer pauses."""
    gaps = (after - before for before, after in pairwise(wrote))
    return sum((gap for gap in gaps if gap <= HERE), timedelta(0))


def been_here(wrote: list[datetime], now: datetime, hours: day.Hours, long: timedelta) -> timedelta | None:
    """How long the person has been here today, when that is worth saying: `long` or more, or a while into
    the quiet hours after an active evening. None otherwise. `wrote`: when they wrote today, in order."""
    quiet, evening = hours.last_quiet(now), hours.quiet(now)
    if quiet is not None:
        began, ended = quiet
        for i in reversed(range(len(wrote))):
            before = max(wrote[i - 1], began) if i else began
            if min(wrote[i], ended) - before >= SLEEP:
                wrote, evening = wrote[i:], False
                break
    spent = active(wrote)
    if spent >= long:
        return spent
    if quiet is not None and evening and active([at for at in wrote if at >= quiet[0] - EVENING]) >= ACTIVE:
        return spent
    return None
