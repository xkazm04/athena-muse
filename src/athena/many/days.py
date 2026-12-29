"""The days somebody worked in a folder (ADR 0189): from its versions, and where it has none from its files.
Days and counts, no words. They are read during the look and when a folder changed, and kept (`many_days`), so
that Home draws a project's hills and the talk answers for a month long ago without opening a folder.

A day counts each minute something was kept in, as the days of every other project do (`HomeDays`): fifty
versions of one second, or a thousand files copied at once, are one piece of work."""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterable, Mapping
from datetime import UTC, date, datetime, timedelta
from typing import TYPE_CHECKING, Any

from athena.report import compute

if TYPE_CHECKING:
    from athena.app import Daemon

#: So far back they are kept.
BACK_DAYS = 5 * 366
#: A month in which something was done on so many days was a busy one.
BUSY_DAYS = 2
#: What comes again rests so many months in a row, in every year.
REST_MONTHS = 3
#: Worked on for so many days since she read it: what she said of it may no longer hold.
MOVED_DAYS = 3

type Days = dict[str, int]


def day_of(at: float) -> date:
    return compute.local_day(datetime.fromtimestamp(at, UTC))


def of(stamps: Iterable[float], now: float) -> Days:
    """How much was done on each day, the oldest first."""
    first = day_of(now) - timedelta(days=BACK_DAYS)
    out: Counter[str] = Counter()
    for minute in {int(min(at, now) // 60) for at in stamps if at > 0}:
        if (day := day_of(minute * 60)) >= first:
            out[day.isoformat()] += 1
    return dict(sorted(out.items()))


def added(all_: Iterable[Mapping[str, int]]) -> Days:
    """The days of a project that lies in several folders."""
    out: Counter[str] = Counter()
    for one in all_:
        out.update(one)
    return dict(sorted(out.items()))


def comes_again(days: Mapping[str, int], now: float) -> int | None:
    """The month (1 to 12) in which a project that rests now comes again: it was busy in the same months of
    two years or more, rested in between, and did not miss the last time. None where its days do not show
    that."""
    months = Counter(day[:7] for day in days)
    years: dict[int, set[str]] = {}
    for month, n in months.items():
        if n >= BUSY_DAYS:
            years.setdefault(int(month[5:]), set()).add(month[:4])
    again = {m for m, seen in years.items() if len(seen) > 1}
    if not again or day_of(now) - date.fromisoformat(max(days)) > timedelta(days=366):
        return None
    touched = {int(month[5:]) for month in months}
    begins = [
        m
        for m in sorted(again)
        if all((m - 1 - k) % 12 + 1 not in touched for k in range(1, REST_MONTHS + 1))
    ]
    if not begins:
        return None
    here = day_of(now).month
    return min(begins, key=lambda m: (m - here) % 12)


def told(days: Mapping[str, int], now: float, group: str) -> dict[str, Any]:
    """What a row says of its days: when the first of them was, and when an asleep one comes again."""
    out: dict[str, Any] = {"began": min(days)} if days else {}
    if group == "asleep" and (month := comes_again(days, now)) is not None:
        out["again"] = month
    return out


# --- kept -----------------------------------------------------------------------------------------------


def keep(daemon: Daemon, space_id: str, days: Mapping[str, int]) -> bool:
    """Puts a project's days in place of the old ones; False when they are the same or the project is gone."""
    with daemon.store.tx() as db:
        if db.execute("SELECT 1 FROM many_projects WHERE space_id = ?", (space_id,)).fetchone() is None:
            return False
        rows = db.execute("SELECT day, n FROM many_days WHERE space_id = ?", (space_id,))
        if {r["day"]: r["n"] for r in rows} == dict(days):
            return False
        db.execute("DELETE FROM many_days WHERE space_id = ?", (space_id,))
        db.executemany(
            "INSERT INTO many_days(space_id, day, n) VALUES (?, ?, ?)",
            [(space_id, day, n) for day, n in days.items()],
        )
    return True
