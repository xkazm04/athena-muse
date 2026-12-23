"""The night window, and which goal of a roadmap is worked next (LIFECYCLE.md, 6)."""

from __future__ import annotations

from collections.abc import Collection
from datetime import datetime, timedelta

from athena.contracts import Goal, Roadmap


def night_of(now: datetime, start_hour: int, end_hour: int) -> str | None:
    """The night `now` (local time) falls in, named by the day it began; None outside the window. A window
    whose start is after its end passes midnight; one that starts when it ends is never open."""
    hour = now.hour
    if start_hour == end_hour:
        return None
    if start_hour < end_hour:
        return now.date().isoformat() if start_hour <= hour < end_hour else None
    if hour >= start_hour:
        return now.date().isoformat()
    if hour < end_hour:
        return (now.date() - timedelta(days=1)).isoformat()
    return None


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
