"""The night window, and which goal of a roadmap is worked next (LIFECYCLE.md, 6)."""

from __future__ import annotations

from collections.abc import Collection
from datetime import datetime, timedelta
from typing import TYPE_CHECKING

from athena.contracts import Goal, Roadmap, Tonight

if TYPE_CHECKING:
    from athena.usage.params import Params


def hours(params: Params) -> tuple[int, int, bool]:
    """The hours the night's work starts and ends at, and whether goals start by day too (`runs_by_day`):
    then the window is always open, and a "night" is the 24 hours from one start to the next (ADR
    0215)."""
    first, last = int(params.number("night_from_hour")), int(params.number("night_until_hour"))
    return first, last, params.on("runs_by_day")


def night_of(now: datetime, start_hour: int, end_hour: int, always: bool = False) -> str | None:
    """The night `now` (local time) falls in, named by the day it began; None outside the window. A window
    whose start is after its end passes midnight; one that starts when it ends is never open."""
    hour = now.hour
    if always:
        return (now.date() - timedelta(days=int(hour < start_hour))).isoformat()
    if start_hour == end_hour:
        return None
    if start_hour < end_hour:
        return now.date().isoformat() if start_hour <= hour < end_hour else None
    if hour >= start_hour:
        return now.date().isoformat()
    if hour < end_hour:
        return (now.date() - timedelta(days=1)).isoformat()
    return None


def latest_night(now: datetime, start_hour: int, end_hour: int, always: bool = False) -> str | None:
    """The night that is under way, or the last one that was, named by the day it began; None when the
    window never opens."""
    if start_hour == end_hour and not always:
        return None
    inside = night_of(now, start_hour, end_hour, always)
    if inside is not None:
        return inside
    began = now.date() if now.hour >= start_hour else now.date() - timedelta(days=1)
    return began.isoformat()


def span_of(night: str, start_hour: int, end_hour: int, always: bool = False) -> tuple[datetime, datetime]:
    """When the night named `night` begins and ends, by this computer's clock."""
    began = datetime.fromisoformat(night).replace(hour=start_hour)
    if always:
        return began.astimezone(), (began + timedelta(days=1)).astimezone()
    ended = began.replace(hour=end_hour) + timedelta(days=int(start_hour >= end_hour))
    return began.astimezone(), ended.astimezone()


def coming(now: datetime, start_hour: int, end_hour: int, within: timedelta) -> str | None:
    """The night that is under way at `now` (local time) or begins `within` that time; None when none does."""
    if start_hour == end_hour:
        return None
    opens = now.replace(hour=start_hour, minute=0, second=0, microsecond=0)
    if opens < now:
        opens += timedelta(days=1)
    soon = opens if opens - now <= within else now
    return night_of(now, start_hour, end_hour) or night_of(soon, start_hour, end_hour)


def next_after(now: datetime, start_hour: int) -> str:
    """The first night to begin after `now` (local time), named by the day it begins."""
    return (now.date() + timedelta(days=int(now.hour >= start_hour))).isoformat()


def ordered(road: Roadmap, status: str) -> list[Goal]:
    """The goals in `status`, in the person's order: by priority, then as listed."""
    rank = {p["id"]: n for n, p in enumerate(road["priorities"])}
    found = [g for g in road["goals"] if g["status"] == status]
    return sorted(found, key=lambda g: rank.get(g["priority"], len(rank)))


def pick(road: Roadmap, worked: Collection[str], waiting: Collection[str] = ()) -> Goal | None:
    """The goal to start by itself: the top queued one. Under `picks` with none queued, the first proposed
    goal of the first priority that no run has worked (`worked`: ids of goals that have one, so a run the
    person stopped or declined is not started again behind their back). A goal whose run still waits for
    the signature (`waiting`) is passed over."""
    queued = [g for g in ordered(road, "queued") if g["id"] not in waiting]
    if queued:
        return queued[0]
    if road["autonomy"] != "picks" or not road["priorities"]:
        return None
    first = road["priorities"][0]["id"]
    return next(
        (g for g in ordered(road, "proposed") if g["priority"] == first and g["id"] not in worked), None
    )


def _taken(road: Roadmap, worked: Collection[str], most: int, waiting: Collection[str]) -> list[str]:
    """What `pick` gives, asked again after each goal it gave has had its run, at most `most` times."""
    goals, done, out = list(road["goals"]), set(worked), list[str]()
    while len(out) < most and (goal := pick({**road, "goals": goals}, done, waiting)) is not None:
        out.append(goal["id"])
        done.add(goal["id"])
        goals = [g for g in goals if g["id"] != goal["id"]]
    return out


def tonight(road: Roadmap, worked: Collection[str], most: int, waiting: Collection[str] = ()) -> Tonight:
    """What the night host would start with the roadmap as it stands (`runs`), by its own rule, and under
    `approves` which proposed goals would fill the rest of a night once the person queued them."""
    runs = _taken(road, worked, most, waiting)
    proposes: list[str] = []
    if road["autonomy"] == "approves":
        asked: list[Goal] = [{**g, "status": "queued"} for g in road["goals"] if g["status"] == "proposed"]
        proposes = _taken({**road, "goals": asked}, worked, most - len(runs), waiting)
    return {"runs": runs, "proposes": proposes}
