"""The days of GET /home: how much was done in each project on each day of the person's calendar. What they do
with her counts each time; what goes on without them counts once on each day it did something, so that a
schedule that finds something every hour never hides a day's work."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from athena import clock
from athena.contracts import HOME_DAYS, LabSourceOf, RecordOrigin
from athena.lab.store import Labs
from athena.report import compute
from home_kit import FARES, Home, at_home
from records_kit import NEW_YORK, PRAGUE, Zone
from store_kit import selects

__all__ = ["at_home"]

SITE: RecordOrigin = {"kind": "site", "ref": FARES}


def _days(h: Home, space: str) -> list[list[int]]:
    return h.view()["days"]["spaces"].get(space, [])


def _note(h: Home, space: str, title: str, by: Any = "athena", origin: RecordOrigin | None = None) -> None:
    h.daemon.records.put(space, "note", {"title": title, "text": "x"}, by, origin)


def _step(h: Home, space: str, source: LabSourceOf) -> None:
    n = len(h.daemon.store.query("SELECT 1 FROM lab_rounds WHERE space_id = ?", (space,))) + 1
    r = {"id": f"round_{n}", "n": n, "at": clock.now_iso(), "source": source, "changed": []}
    Labs(h.daemon.store).add_round(space, n, {"round": r})  # type: ignore[typeddict-item]


def test_what_a_person_does_with_her_counts_each_time(at_home: Home) -> None:
    h = at_home
    space = h.project()
    h.said(space, "What is open?")
    assert _days(h, space) == [[0, 2]]  # the question and the answer
    h.said(space, "Who brings it?")
    assert _days(h, space) == [[0, 4]]
    h.worked(space, "g1", "failed")
    assert _days(h, space) == [[0, 5]]
    h.sign(h.card(space, "The brief", "propose_brief", brief="A dinner for nine"))
    assert _days(h, space) == [[0, 6]]
    for source in ("answer", "words", "draft", "page"):  # the last two are hers, on the way there
        _step(h, space, source)
    assert _days(h, space) == [[0, 8]]


def test_what_is_kept_counts_by_the_minute_it_was_kept_in(at_home: Home) -> None:
    h = at_home
    space = h.project()
    for n in range(20):
        _note(h, space, f"Line {n}")
    assert _days(h, space) == [[0, 1]]  # a list of twenty lines is one piece of work
    _note(h, space, "Line 0, corrected", "person")
    assert _days(h, space) == [[0, 2]]  # the person's own line beside it is another
    h.now += timedelta(minutes=1)
    _note(h, space, "One more line")
    assert _days(h, space) == [[0, 3]]


def test_what_goes_on_without_the_person_counts_once_a_day(at_home: Home) -> None:
    h = at_home
    space = h.project()
    begins = h.now.replace(hour=0)
    for hour in range(24):  # a schedule that finds something every hour
        h.now = begins + timedelta(hours=hour, minutes=5)
        _note(h, space, f"Fare {hour}", "routine", SITE)
        h.said(space, f"Question {hour}", app="Claude Code")
        h.receipt(space, "twin")
        h.receipt(space, "routine", "failed")  # what did not go through is no work
    assert _days(h, space) == [[0, 3]]  # its page, the app and the twin
    _note(h, space, "Another page's", "routine", {"kind": "site", "ref": "https://rooms.example"})
    h.said(space, "From another app", app="Codex")
    assert _days(h, space) == [[0, 5]]
    h.said(space, "What is open?")
    assert _days(h, space) == [[0, 7]]


def test_a_look_that_found_nothing_leaves_no_trace(at_home: Home) -> None:
    space = at_home.project()
    routine = at_home.routine(space)
    at_home.ran(routine)
    at_home.ran(routine, "failed")
    assert at_home.view()["days"]["spaces"] == {}


def test_days_are_sparse_and_end_with_today(at_home: Home) -> None:
    h = at_home
    space, still = h.project("Dinners"), h.project("Someday")
    now = h.now
    for ago in (HOME_DAYS, HOME_DAYS - 1, 40, 3, 0):
        h.now = now - timedelta(days=ago)
        h.said(space, "What is open?")
    h.said("", "Good morning")  # core
    days = h.view()["days"]
    assert days["until"] == compute.local_day(now).isoformat()
    assert days["spaces"] == {space: [[HOME_DAYS - 1, 2], [40, 2], [3, 2], [0, 2]], "": [[0, 2]]}
    assert still not in days["spaces"]


@pytest.mark.parametrize("zone", [PRAGUE, NEW_YORK, Zone(14), Zone(-11)])
def test_a_day_is_the_persons_own(at_home: Home, monkeypatch: pytest.MonkeyPatch, zone: Zone) -> None:
    monkeypatch.setattr(compute, "ZONE", zone)
    h = at_home
    space = h.project()
    midnight = datetime(2027, 1, 20, tzinfo=zone).astimezone(UTC)
    for away, words in ((-1, "At 23:59"), (0, "At 0:00"), (1, "At 0:01")):
        h.now = midnight + timedelta(minutes=away)
        h.said(space, words)
    assert _days(h, space) == [[1, 2], [0, 4]]
    assert h.view()["days"]["until"] == "2027-01-20"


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
    minute = timedelta(minutes=1)
    for at, times in ((begins - minute, 1), (begins, 2), (ends - minute, 3), (ends, 4)):
        h.now = at
        for _ in range(times):
            h.said(space, "What is open?")
    h.now = (changes + timedelta(days=3, hours=12)).replace(tzinfo=PRAGUE)
    assert _days(h, space) == [[4, 2], [3, 10], [2, 8]]


def test_first_is_the_oldest_of_all_there_is(at_home: Home) -> None:
    h = at_home
    assert "first" not in h.view()
    with h.ago(days=3) as talked:
        h.said("", "Good morning")
    assert h.view()["first"] == talked
    h.project()  # made a month ago
    assert h.view()["first"] == h.at(days=-30)


def test_the_days_that_are_over_are_counted_once_and_again_when_something_of_them_changed(
    at_home: Home,
) -> None:
    h = at_home
    space, other = h.project(), h.project()
    with h.ago(days=3):
        h.said(space, "What was open?")
        unknown = h.receipt(space, outcome="unknown")
    h.said(space, "What is open?")
    began = _days(h, space)
    assert began == [[3, 2], [0, 2]]

    def counts() -> int:
        with selects(h.daemon.store.db) as seen:
            h.view()
        return sum("COUNT(DISTINCT t.app)" in sql for sql in seen)

    h.said(other, "And here?")
    assert counts() == 1  # today alone
    h.daemon.store.run("UPDATE receipts SET outcome = 'ok' WHERE id = ?", (unknown,))
    assert counts() == 2  # it went through after all
    assert _days(h, space)[0] == [3, 3]
    h.daemon.store.run("DELETE FROM turns WHERE space_id = ? AND role = 'athena'", (space,))
    assert _days(h, space) == [[3, 2], [0, 1]]
    h.now += timedelta(days=1)
    assert _days(h, space) == [[4, 2], [1, 1]]
