"""Pace and forecast of one plan window: pure, so a test pins every time in it.

The use and the time gone are compared as they stood when the program was asked. Set against the clock now, a
reading some minutes old would look slower than it was, by a tenth of a five hour session after half an hour.
What comes out is an estimate from the person's own use so far; nothing here knows what they will do next."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from athena.contracts import UsagePace

#: Two resets this close are one window: Claude Code rounds a reset to the minute or the hour, so the same one
#: is told a little differently from one read to the next.
SAME_RESET = timedelta(minutes=10)
#: Too little of the window is gone to say anything from (the setting `pace_after_pct`).
EARLY = 0.05
#: Recent use says more about the next hours than the whole week does (the setting `pace_recent_h`), once it
#: covers `RECENT_MIN`.
RECENT = timedelta(hours=24)
RECENT_MIN = timedelta(hours=1)


@dataclass(frozen=True)
class Point:
    at: datetime
    used: float


@dataclass(frozen=True)
class Outlook:
    pace: UsagePace = "unknown"
    run_out_at: datetime | None = None
    unused_pct: float | None = None


def same_window(a: datetime | None, b: datetime | None) -> bool:
    if a is None or b is None:
        return a is b
    return abs(a - b) <= SAME_RESET


def elapsed(resets_at: datetime | None, length_s: int | None, at: datetime) -> float | None:
    """How much of the window's time was gone at `at`, 0 to 1; None when its reset or length is not known."""
    if resets_at is None or not length_s:
        return None
    return min(1.0, max(0.0, 1 - (resets_at - at).total_seconds() / length_s))


def compare(used: float, gone: float | None, band: float, early: float = EARLY) -> UsagePace:
    if gone is None or gone < early:
        return "unknown"
    apart = used - gone * 100
    return "ahead" if apart > band else "behind" if apart < -band else "on_pace"


def burn(
    points: Sequence[Point],
    gone: float | None,
    length_s: int | None,
    early: float = EARLY,
    recent: timedelta = RECENT,
) -> float | None:
    """Percent a second. `points` are this window's readings, oldest first, the newest being the use now."""
    if gone is None or gone < early or not length_s or not points:
        return None
    last = points[-1]
    first = last
    for point in reversed(points):
        # The use only falls when the provider gave some back: what came before that says nothing of now.
        if point.used > first.used or last.at - point.at > recent:
            break
        first = point
    span = last.at - first.at
    if span >= RECENT_MIN:
        return (last.used - first.used) / span.total_seconds()
    return last.used / (gone * length_s)


def outlook(
    points: Sequence[Point],
    resets_at: datetime | None,
    length_s: int | None,
    band: float,
    early: float = EARLY,
    recent: timedelta = RECENT,
) -> Outlook:
    """What the newest of `points` says about this window's end."""
    now = points[-1]
    gone = elapsed(resets_at, length_s, now.at)
    pace = compare(now.used, gone, band, early)
    rate = burn(points, gone, length_s, early, recent)
    unused: float | None = None
    out_at = now.at if now.used >= 100 else None
    if rate is not None and resets_at is not None:
        left_s = max(0.0, (resets_at - now.at).total_seconds())
        unused = min(100.0, max(0.0, 100 - now.used - rate * left_s))
        if out_at is None and rate > 0 and (100 - now.used) / rate < left_s:
            out_at = now.at + timedelta(seconds=(100 - now.used) / rate)
    return Outlook(pace, out_at, unused)
