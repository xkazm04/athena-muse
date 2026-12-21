"""Pace and forecast (ADR 0071), with every time pinned."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from athena.usage.pace import Outlook, Point, burn, compare, elapsed, outlook, same_window

WEEK = 7 * 86400
RESET = datetime(2026, 12, 27, 16, 0, tzinfo=UTC)
START = RESET - timedelta(days=7)
HOUR = timedelta(hours=1)
BAND = 10.0


def at(share: float) -> datetime:
    """The moment this share of the week was gone."""
    return START + timedelta(seconds=WEEK * share)


def look(used: float, share: float, *earlier: Point) -> Outlook:
    return outlook([*earlier, Point(at(share), used)], RESET, WEEK, BAND)


def test_elapsed_stays_between_none_and_all_of_it() -> None:
    assert elapsed(RESET, WEEK, at(0.25)) == pytest.approx(0.25)
    assert elapsed(RESET, WEEK, START - HOUR) == 0 and elapsed(RESET, WEEK, RESET + HOUR) == 1
    assert elapsed(None, WEEK, START) is None and elapsed(RESET, None, START) is None


def test_pace_is_the_use_against_the_time_gone() -> None:
    assert compare(61, 0.5, BAND) == "ahead" and compare(39, 0.5, BAND) == "behind"
    assert compare(60, 0.5, BAND) == compare(40, 0.5, BAND) == "on_pace"
    assert compare(55, 0.5, 4) == "ahead"  # the band is the person's to set
    assert compare(90, 0.049, BAND) == compare(90, None, BAND) == "unknown"


def test_with_one_reading_the_whole_window_so_far_tells() -> None:
    half = look(60, 0.5)
    # 60 in half the week: the other 40 last a third of it.
    assert half.run_out_at is not None
    assert abs(half.run_out_at - at(0.5 + 0.5 * 40 / 60)) < timedelta(seconds=1)
    assert half.unused_pct == 0
    slow = look(20, 0.5)
    assert slow.run_out_at is None and slow.unused_pct == pytest.approx(60)
    assert look(0, 0.5) == Outlook("behind", None, 100)


def test_the_last_day_tells_more_once_it_spans_an_hour() -> None:
    now = at(0.5)
    # 10 in the last 5 hours: the 50 left are gone in 25.
    fast = look(50, 0.5, Point(now - 5 * HOUR, 40))
    assert fast.run_out_at == now + 25 * HOUR and fast.pace == "on_pace"
    # Nothing in that time: half is left over.
    assert look(50, 0.5, Point(now - 5 * HOUR, 50)).unused_pct == 50
    # Half an hour is too short to go by, and a day and a half ago too long.
    assert look(50, 0.5, Point(now - HOUR / 2, 20)) == look(50, 0.5)
    assert look(50, 0.5, Point(now - 36 * HOUR, 49)) == look(50, 0.5)


def test_use_the_provider_gave_back_is_not_a_burn() -> None:
    now = at(0.5)
    points = [Point(now - 6 * HOUR, 80), Point(now - 4 * HOUR, 10), Point(now, 30)]
    assert burn(points, 0.5, WEEK) == pytest.approx(20 / (4 * 3600))


def test_too_early_says_nothing() -> None:
    assert look(4, 0.04, Point(at(0.04) - 2 * HOUR, 0)) == Outlook()
    assert outlook([Point(at(0.5), 50)], None, WEEK, BAND) == Outlook()


def test_all_used_ran_out_when_it_was_read() -> None:
    assert look(100, 0.5).run_out_at == at(0.5)
    assert look(100, 0.01) == Outlook("unknown", at(0.01), None)


def test_resets_ten_minutes_apart_are_one_window() -> None:
    assert same_window(RESET, RESET + timedelta(minutes=10))
    assert not same_window(RESET, RESET + timedelta(minutes=11))
    assert same_window(None, None) and not same_window(None, RESET)
