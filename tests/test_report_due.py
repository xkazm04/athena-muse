"""When something is due (ADR NEXT-r): a date with no time holds through the end of the person's own day,
a time that names no zone is theirs too, and days overdue are days of their calendar. Each test sets
the zone itself."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta, tzinfo

import pytest

from athena.report import compute
from athena.report.compute import days_overdue, due_by, overdue
from records_kit import DUBAI, NEW_YORK, PRAGUE


def owed(due: str) -> dict[str, str]:
    return {"status": "open", "due": due}


def utc(*parts: int) -> datetime:
    return datetime(*parts, tzinfo=UTC)  # type: ignore[misc,arg-type]


@pytest.mark.parametrize(
    ("zone", "due", "passes"),
    [
        (PRAGUE, "2027-01-10", utc(2027, 1, 10, 23)),
        (DUBAI, "2027-01-10", utc(2027, 1, 10, 20)),
        (NEW_YORK, "2027-01-10", utc(2027, 1, 11, 5)),
        # the days the clocks move: the day ends an hour earlier in UTC than the one before it did
        (PRAGUE, "2027-03-27", utc(2027, 3, 27, 23)),
        (PRAGUE, "2027-03-28", utc(2027, 3, 28, 22)),
        (PRAGUE, "2027-10-30", utc(2027, 10, 30, 22)),
        (PRAGUE, "2027-10-31", utc(2027, 10, 31, 23)),
        (NEW_YORK, "2027-03-14", utc(2027, 3, 15, 4)),
        (NEW_YORK, "2027-11-07", utc(2027, 11, 8, 5)),
        # a time with no zone is the person's; one that names its zone is that instant
        (PRAGUE, "2027-07-01T18:00", utc(2027, 7, 1, 16)),
        (DUBAI, "2027-07-01 18:00", utc(2027, 7, 1, 14)),
        (NEW_YORK, "2027-07-01T18:00:00Z", utc(2027, 7, 1, 18)),
        (DUBAI, "2027-07-01T18:00:00+02:00", utc(2027, 7, 1, 16)),
    ],
)
def test_the_due_time_passes_in_the_persons_zone(
    monkeypatch: pytest.MonkeyPatch, zone: tzinfo, due: str, passes: datetime
) -> None:
    monkeypatch.setattr(compute, "ZONE", zone)
    assert due_by(due) == passes
    assert not overdue(owed(due), passes - timedelta(seconds=1))
    assert overdue(owed(due), passes)


@pytest.mark.parametrize("zone", [PRAGUE, DUBAI, NEW_YORK])
def test_days_overdue_are_days_of_the_persons_calendar(monkeypatch: pytest.MonkeyPatch, zone: tzinfo) -> None:
    monkeypatch.setattr(compute, "ZONE", zone)

    def at(day: int, hour: int, minute: int = 0) -> datetime:
        return datetime(2027, 3, day, hour, minute, tzinfo=zone).astimezone(UTC)

    # a time: nothing later the same day, one from the next midnight on, however few hours passed
    assert days_overdue(owed("2027-03-13T22:00"), at(13, 23, 59)) == 0
    assert days_overdue(owed("2027-03-13T22:00"), at(14, 0, 1)) == 1
    assert days_overdue(owed("2027-03-13T22:00"), at(29, 0, 1)) == 16  # across a change of clocks
    # a date: not overdue on the day, one on the day after
    assert days_overdue(owed("2027-03-28"), at(28, 23, 59)) is None
    assert days_overdue(owed("2027-03-28"), at(29, 0)) == 1
    assert days_overdue(owed("2027-03-27"), at(29, 0)) == 2


def test_with_no_zone_set_the_computers_is_read(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(compute, "ZONE", None)
    assert due_by("2027-03-10") == datetime(2027, 3, 11).astimezone()
    assert compute.local_day(datetime(2027, 3, 10, 12).astimezone()) == date(2027, 3, 10)


@pytest.mark.parametrize("zone", [None, PRAGUE, NEW_YORK, DUBAI])
def test_the_ends_of_the_calendar_never_overflow(
    monkeypatch: pytest.MonkeyPatch, zone: tzinfo | None
) -> None:
    monkeypatch.setattr(compute, "ZONE", zone)
    now = utc(2027, 1, 1)
    for due in ("0001-01-02", "0001-01-02T00:00:00", "9999-12-30", "9999-12-30T23:00:00"):
        assert due_by(due) is not None
        days_overdue(owed(due), now)
