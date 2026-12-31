"""The days something was done in each project (`home.worked`), which the talk answers from: what counts as
something, and that a day is one of the person's calendar."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest

from athena import clock, home
from athena.contracts import LabSourceOf, RecordOrigin
from athena.lab.store import Labs
from athena.report import compute
from home_kit import FARES, Home, at_home
from records_kit import NEW_YORK, PRAGUE, Zone

__all__ = ["at_home"]

SITE: RecordOrigin = {"kind": "site", "ref": FARES}


BACK = 84


def _all(h: Home) -> dict[str, list[int]]:
    """By project, how many days ago something was done, the longest ago first."""
    last = compute.local_day(h.now)
    done = home.worked(h.daemon, last - timedelta(days=BACK - 1), last)
    return {space: [(last - date.fromisoformat(day)).days for day in days] for space, days in done.items()}


def _days(h: Home, space: str) -> list[int]:
    return _all(h).get(space, [])


def _note(h: Home, space: str, title: str, by: Any = "athena", origin: RecordOrigin | None = None) -> None:
    h.daemon.records.put(space, "note", {"title": title, "text": "x"}, by, origin)


def _step(h: Home, space: str, source: LabSourceOf) -> None:
    n = len(h.daemon.store.query("SELECT 1 FROM lab_rounds WHERE space_id = ?", (space,))) + 1
    r = {"id": f"round_{n}", "n": n, "at": clock.now_iso(), "source": source, "changed": []}
    Labs(h.daemon.store).add_round(space, n, {"round": r})  # type: ignore[typeddict-item]


def test_what_is_said_kept_run_signed_and_sent_is_something(at_home: Home) -> None:
    h = at_home
    said, asked, kept, found, ran, signed, sent, thought = (h.project() for _ in range(8))
    h.said(said, "What is open?")
    h.said(asked, "What is open?", app="Claude Code")
    _note(h, kept, "One line")
    _note(h, found, "A fare", "routine", SITE)
    h.worked(ran, "g1", "failed")
    h.sign(h.card(signed, "The brief", "propose_brief", brief="A dinner for nine"))
    h.receipt(sent, "twin")
    _step(h, thought, "answer")
    assert _all(h) == {space: [0] for space in (said, asked, kept, found, ran, signed, sent, thought)}


def test_what_did_not_go_through_and_what_she_drafts_is_none(at_home: Home) -> None:
    failed, drafted = at_home.project(), at_home.project()
    at_home.receipt(failed, "routine", "failed")
    for source in ("draft", "page"):  # hers, on the way to a step of the person's
        _step(at_home, drafted, source)
    assert _all(at_home) == {}


def test_a_look_that_found_nothing_leaves_no_trace(at_home: Home) -> None:
    space = at_home.project()
    routine = at_home.routine(space)
    at_home.ran(routine)
    at_home.ran(routine, "failed")
    assert _all(at_home) == {}


def test_days_are_sparse_and_end_with_today(at_home: Home) -> None:
    h = at_home
    space, still = h.project("Dinners"), h.project("Someday")
    now = h.now
    for ago in (BACK, BACK - 1, 40, 3, 0):
        h.now = now - timedelta(days=ago)
        h.said(space, "What is open?")
    h.said("", "Good morning")  # core
    assert _all(h) == {space: [BACK - 1, 40, 3, 0], "": [0]} and still not in _all(h)


@pytest.mark.parametrize("zone", [PRAGUE, NEW_YORK, Zone(14), Zone(-11)])
def test_a_day_is_the_persons_own(at_home: Home, monkeypatch: pytest.MonkeyPatch, zone: Zone) -> None:
    monkeypatch.setattr(compute, "ZONE", zone)
    h = at_home
    space = h.project()
    midnight = datetime(2027, 1, 20, tzinfo=zone).astimezone(UTC)
    h.now = midnight - timedelta(minutes=1)
    h.said(space, "At 23:59")
    h.now = midnight
    assert _days(h, space) == [1]
    h.said(space, "At 0:00")
    assert _days(h, space) == [1, 0]


@pytest.mark.parametrize(
    ("changes", "hours"),
    [(datetime(2027, 3, 28), 23), (datetime(2027, 10, 31), 25)],
    ids=["clocks go forward", "clocks go back"],
)
def test_the_day_the_clocks_change_is_as_long_as_it_is(
    at_home: Home, monkeypatch: pytest.MonkeyPatch, changes: datetime, hours: int
) -> None:
    """Counted in days of 24 hours from today, what was said near midnight would fall on the wrong day."""
    monkeypatch.setattr(compute, "ZONE", PRAGUE)
    h = at_home
    space = h.project()
    begins = changes.replace(tzinfo=PRAGUE).astimezone(UTC)
    ends = (changes + timedelta(days=1)).replace(tzinfo=PRAGUE).astimezone(UTC)
    assert ends - begins == timedelta(hours=hours)
    minute, long_after = timedelta(minutes=1), (changes + timedelta(days=3, hours=12)).replace(tzinfo=PRAGUE)
    for at, there in ((ends, [2]), (begins, [3, 2]), (ends - minute, [3, 2]), (begins - minute, [4, 3, 2])):
        h.now = at
        h.said(space, "What is open?")
        h.now = long_after
        assert _days(h, space) == there
