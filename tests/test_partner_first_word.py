"""What she says first outside any project (ADR NEXT-pa): the day's opening, the few nudges after it, and
the one fact about how long the day has been. The time is pinned, and a model is only asked where a whole
turn is the point."""

from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta, tzinfo
from itertools import product
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.codes import english
from athena.contracts import GoalStatus, SpaceSummary
from athena.openwork import store as openwork
from athena.partner import balance, day, nudges, opening, sight
from athena.report import compute
from athena.usage.params import Params
from partner_kit import Hands, Script, pin, project, say
from records_kit import NEW_YORK, PRAGUE
from routines_kit import host

NOON = datetime(2027, 1, 13, 12, 0, tzinfo=UTC)
TODAY = "2027-01-13"


@pytest.fixture
def at(monkeypatch: pytest.MonkeyPatch, daemon: Daemon) -> Hands:
    """Noon of a Wednesday in UTC, which is the person's zone here, with check-ins on often."""
    monkeypatch.setattr(compute, "ZONE", UTC)
    checkins(daemon, "often")
    return pin(monkeypatch, NOON)


def checkins(daemon: Daemon, how: str) -> None:
    daemon.settings.set_manner({"checkins": how})


def setting(daemon: Daemon, key: str, value: float) -> None:
    Params(daemon.settings).set(key, value)


def last_used(daemon: Daemon, space: str, when: datetime) -> None:
    daemon.store.run(
        "UPDATE spaces SET created = ?, updated = ? WHERE id = ?", (*[clock.iso(when)] * 2, space)
    )


def made(daemon: Daemon, name: str, ago: timedelta = timedelta(0)) -> str:
    """A project last used `ago`."""
    space = project(daemon, name)
    last_used(daemon, space, clock.now() - ago)
    return space


def filed(daemon: Daemon, space: str, ago: timedelta = timedelta(0)) -> str:
    """A card that has waited since `ago`."""
    card = daemon.gate.file(space, "add_app", {"origin": "https://shop.example"}, "Trust shop.example")
    when = clock.iso(clock.now() - ago)
    daemon.store.run("UPDATE cards SET created = ? WHERE id = ?", (when, card["id"]))
    return card["id"]


def found(daemon: Daemon, space: str, n: int) -> None:
    """A schedule's run that found `n` new things just now."""
    now = clock.iso(clock.now() + timedelta(seconds=1))
    daemon.store.run(
        "INSERT INTO routine_runs(id, routine_id, space_id, started, ended, outcome, body)"
        " VALUES (?, 'r', ?, ?, ?, 'ran', ?)",
        (f"run_{space}", space, now, now, json.dumps({"new": n})),
    )


def goals(daemon: Daemon, space: str, *rows: tuple[str, GoalStatus]) -> None:
    used = daemon.store.query("SELECT updated FROM spaces WHERE id = ?", (space,))[0]["updated"]
    listed = [
        {"id": f"g{i}", "priority": "p1", "title": title, "done_when": "it is", "status": status}
        for i, (title, status) in enumerate(rows)
    ]
    openwork.agree(daemon, space, {"priorities": [{"id": "p1", "title": "First"}], "goals": listed})
    daemon.store.run("UPDATE spaces SET updated = ? WHERE id = ?", (used, space))


def wrote(daemon: Daemon, space: str, *times: datetime) -> None:
    """The person wrote there at each of `times`."""
    for when in times:
        turn = daemon.conversation.append(space, "person", "and then")
        daemon.store.run("UPDATE turns SET created = ? WHERE id = ?", (clock.iso(when), turn["id"]))


def lines(daemon: Daemon) -> list[str]:
    """The opening's lines, each checked against its code."""
    answer = opening.open_day(daemon)
    parts = answer["turn"]["parts"]
    assert [p["kind"] for p in parts] == ["opening"]
    said = parts[0]["lines"]  # type: ignore[typeddict-item]
    assert [english(x["line_code"]) for x in said] == [x["line"] for x in said]
    assert answer["turn"]["text"] == "\n".join(x["line"] for x in said)
    return [x["line"] for x in said]


def hers(daemon: Daemon) -> list[str]:
    """What she said outside any project."""
    return [t["text"] for t in daemon.conversation.list("") if t["role"] == "athena"]


def opened(daemon: Daemon, today: str = TODAY, said: int = 0, ago: timedelta = timedelta(days=1)) -> None:
    """The day as it stands once she opened it and spoke first `said` times, the last time `ago`."""
    row = {"days": {today: {"opened": True, "nudges": said}}, "at": clock.iso(clock.now() - ago)}
    daemon.settings.set(day.KEY, json.dumps(row))


def rows(daemon: Daemon) -> set[str]:
    return {r["key"] for r in daemon.store.query("SELECT key FROM settings WHERE key LIKE 'partner%'")}


# --- the day ---------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("quiet", "hour", "is_quiet"),
    [
        *[((21, 8), h, h >= 21 or h < 8) for h in (0, 7, 8, 12, 20, 21, 23)],
        *[((8, 21), h, 8 <= h < 21) for h in (0, 7, 8, 12, 20, 21, 23)],
        *[((9, 9), h, False) for h in (0, 8, 9, 10, 23)],
    ],
)
def test_quiet_hours_across_midnight_and_within_a_day_and_none_when_equal(
    quiet: tuple[int, int], hour: int, is_quiet: bool
) -> None:
    for minute in (0, 59):
        assert day.Hours(*quiet).quiet(datetime(2027, 1, 13, hour, minute, tzinfo=UTC)) is is_quiet


@pytest.mark.parametrize(
    ("quiet_to", "now", "today"),
    [
        (8, datetime(2027, 1, 14, 0, 30), "2027-01-13"),
        (8, datetime(2027, 1, 14, 7, 59), "2027-01-13"),
        (8, datetime(2027, 1, 14, 8, 0), "2027-01-14"),
        (0, datetime(2027, 1, 14, 0, 0), "2027-01-14"),
        (11, datetime(2027, 1, 14, 10, 59), "2027-01-13"),
        (12, datetime(2027, 1, 14, 0, 0), "2027-01-14"),  # quiet until noon or later: the day is the date
        (21, datetime(2027, 1, 14, 0, 30), "2027-01-14"),
    ],
)
def test_a_day_begins_when_the_quiet_hours_end_in_the_morning(
    quiet_to: int, now: datetime, today: str
) -> None:
    assert day.Hours(22, quiet_to).day(now.replace(tzinfo=UTC)) == today


@pytest.mark.parametrize(
    ("zone", "moved", "quiet_to"),
    [
        (PRAGUE, date(2027, 3, 28), 2),  # there is no two o'clock
        (PRAGUE, date(2027, 3, 28), 8),
        (PRAGUE, date(2027, 10, 31), 2),  # there are two
        (PRAGUE, date(2027, 10, 31), 3),
        (NEW_YORK, date(2027, 3, 14), 2),
        (NEW_YORK, date(2027, 11, 7), 1),
        (NEW_YORK, date(2027, 11, 7), 8),
    ],
)
def test_a_day_the_clocks_move_begins_once(
    monkeypatch: pytest.MonkeyPatch, zone: tzinfo, moved: date, quiet_to: int
) -> None:
    monkeypatch.setattr(compute, "ZONE", zone)
    hours = day.Hours(21, quiet_to)
    start = datetime(moved.year, moved.month, moved.day, tzinfo=UTC) - timedelta(hours=12)
    days = [hours.day((start + timedelta(minutes=m)).astimezone(zone)) for m in range(0, 48 * 60, 5)]
    assert days == sorted(days)
    assert moved.isoformat() in days


@pytest.mark.parametrize(
    ("zone", "today", "began"),
    [
        (PRAGUE, "2027-03-27", datetime(2027, 3, 27, 7, tzinfo=UTC)),
        (PRAGUE, "2027-03-28", datetime(2027, 3, 28, 6, tzinfo=UTC)),
        (PRAGUE, "2027-10-31", datetime(2027, 10, 31, 7, tzinfo=UTC)),
        (NEW_YORK, "2027-03-14", datetime(2027, 3, 14, 12, tzinfo=UTC)),
    ],
)
def test_a_day_begins_by_the_persons_clock(
    monkeypatch: pytest.MonkeyPatch, zone: tzinfo, today: str, began: datetime
) -> None:
    monkeypatch.setattr(compute, "ZONE", zone)
    assert day.Hours(21, 8).began(today) == began


def test_a_kept_row_that_does_not_read_is_an_empty_one(daemon: Daemon) -> None:
    for broken in ("{", "[]", '{"days": 3}'):
        daemon.settings.set(day.KEY, broken)
        assert day.read(daemon) == {"days": {}}


def test_the_row_keeps_the_days_last_written_and_always_the_one_just_marked(daemon: Daemon) -> None:
    first = date(2027, 1, 1)
    for n in range(day.DAYS_KEPT + 5):
        day.mark(daemon, (first + timedelta(days=n)).isoformat(), {"opened": True})
    day.mark(daemon, "2026-01-01", {"opened": True})  # a clock set back a year
    kept = list(day.read(daemon)["days"])
    assert len(kept) == day.DAYS_KEPT and kept[-1] == "2026-01-01"
    day.mark(daemon, kept[0], {"nudges": 1})  # written to again, so the next one to go is another
    day.mark(daemon, "2026-01-02", {"opened": True})
    assert day.read(daemon)["days"][kept[0]] == {"opened": True, "nudges": 1}
    assert kept[1] not in day.read(daemon)["days"]


# --- the opening -----------------------------------------------------------------------------------


@pytest.mark.parametrize("how", ["off", "sometimes", "often"])
def test_she_opens_the_day_at_any_hour_once_and_never_with_check_ins_off(
    daemon: Daemon, at: Hands, how: str
) -> None:
    made(daemon, "Garden")
    checkins(daemon, how)
    for hour, already in product(range(24), (False, True)):
        at.at = datetime(2027, 1, 13, hour, 10, tzinfo=UTC)
        daemon.store.run("DELETE FROM settings WHERE key = ?", (day.KEY,))
        today = day.hours(Params(daemon.settings)).day(day.now())
        if already:
            opened(daemon, today)
        before = len(hers(daemon))
        answer = opening.open_day(daemon)
        speaks = how != "off" and not already
        assert ("turn" in answer) is speaks, (hour, already)
        assert len(hers(daemon)) - before == int(speaks)
        assert opening.said_today(daemon) is (speaks or already)


def test_the_lines_say_what_waits_then_finds_then_a_silence_then_the_next_goal(
    daemon: Daemon, at: Hands
) -> None:
    trip = made(daemon, "Trip", timedelta(minutes=1))
    goals(daemon, trip, ("Book it", "done"), ("Choose a week", "proposed"), ("Ask Ann", "queued"))
    made(daemon, "Attic", timedelta(days=6, hours=5))
    made(daemon, "Boat", timedelta(days=30))
    flat = made(daemon, "Flat", timedelta(hours=2))
    found(daemon, flat, 3)
    shop, garden = made(daemon, "Shop", timedelta(hours=3)), made(daemon, "Garden", timedelta(hours=4))
    filed(daemon, shop)
    for _ in range(2):
        filed(daemon, garden)
    assert lines(daemon) == [
        "Garden: 2 things wait for your signature.",
        "Shop: 1 thing waits for your signature.",
        "Flat: 3 new finds since you looked.",
        "Boat has been quiet for 30 days.",
        'Trip: the next goal is "Choose a week".',
        "I would start with Garden.",
    ]


def test_a_project_has_one_line_and_there_are_six_at_most(daemon: Daemon, at: Hands) -> None:
    for n in range(9):
        space = made(daemon, f"P{n}", timedelta(days=40 + n))
        found(daemon, space, 1)
        for _ in range(9 - n):
            filed(daemon, space)
    said = lines(daemon)
    assert len(said) == 6
    assert [x.split(":")[0] for x in said[:5]] == ["P0", "P1", "P2", "P3", "P4"]
    assert said[5] == "I would start with P0."


def test_a_day_with_nothing_to_say_is_calm(daemon: Daemon, at: Hands) -> None:
    made(daemon, "Garden")
    answer = opening.open_day(daemon)
    said = answer["turn"]["parts"][0]["lines"]  # type: ignore[typeddict-item]
    assert said == [
        {
            "line": "Nothing waits for you today.",
            "line_code": {"code": "partner.opening.calm", "values": {}},
        }
    ]


def test_a_day_is_not_calm_while_something_waits_she_has_no_line_for(daemon: Daemon, at: Hands) -> None:
    made(daemon, "Garden")
    trip = made(daemon, "Trip", timedelta(hours=1))
    promise = {"key": "deposit", "promised_by": "me", "promised_to": "Ann", "what": "the deposit"}
    promise |= {"made_at": "2027-01-02", "due": "2027-01-10", "status": "open", "source": "person"}
    daemon.records.set_kinds(trip, {"kinds": ["commitment"]})
    daemon.records.put(trip, "commitment", promise, "person")
    last_used(daemon, trip, clock.now() - timedelta(hours=1))
    assert lines(daemon) == ["I would start with Trip."]


def test_a_project_closed_to_her_is_told_by_what_waits_there_and_never_by_its_goal(
    daemon: Daemon, at: Hands
) -> None:
    for name, ago in (("Diary", timedelta(0)), ("Will", timedelta(days=20))):
        space = made(daemon, name, ago)
        goals(daemon, space, ("A private goal", "queued"))
        found(daemon, space, 4)
        daemon.spaces.set_partner_sight(space, False)
        if name == "Will":
            filed(daemon, space)
    assert lines(daemon) == ["Will: 1 thing waits for your signature.", "I would start with Will."]
    assert "private" not in json.dumps(daemon.conversation.list(""))


def test_no_project_at_all_says_nothing_and_leaves_the_day_unopened(daemon: Daemon, at: Hands) -> None:
    assert opening.open_day(daemon) == {}
    assert rows(daemon) == set()
    made(daemon, "Garden")
    assert "turn" in opening.open_day(daemon)


def test_the_opening_marks_no_project_as_seen_or_used_and_tells_the_windows_nothing(
    daemon: Daemon, at: Hands, monkeypatch: pytest.MonkeyPatch
) -> None:
    flat = made(daemon, "Flat")
    found(daemon, flat, 2)
    before = [tuple(r) for r in daemon.store.query("SELECT * FROM spaces")]
    told: list[Any] = []
    monkeypatch.setattr(daemon.events, "publish", told.append)
    assert lines(daemon)[0] == "Flat: 2 new finds since you looked."
    assert [tuple(r) for r in daemon.store.query("SELECT * FROM spaces")] == before
    assert told == []


def test_half_past_midnight_is_still_yesterday(daemon: Daemon, at: Hands) -> None:
    made(daemon, "Garden")
    assert "turn" in opening.open_day(daemon)
    at.at = datetime(2027, 1, 14, 0, 30, tzinfo=UTC)
    assert opening.open_day(daemon) == {}
    at.at = datetime(2027, 1, 14, 8, 0, tzinfo=UTC)
    assert "turn" in opening.open_day(daemon)


def test_a_clock_set_back_repeats_no_day(daemon: Daemon, at: Hands) -> None:
    made(daemon, "Garden")
    for _ in range(3):
        assert "turn" in opening.open_day(daemon)
        at.later(days=1)
    for _ in range(3):
        at.later(days=-1)
        assert opening.open_day(daemon) == {}
    at.later(days=3)
    assert "turn" in opening.open_day(daemon)


def test_a_clock_that_was_years_ahead_does_not_silence_the_days_after_it_is_right(
    daemon: Daemon, at: Hands
) -> None:
    made(daemon, "Garden")
    at.later(days=1000)
    assert "turn" in opening.open_day(daemon)
    at.at = NOON
    assert "turn" in opening.open_day(daemon)


def test_two_openings_are_four_hours_apart_and_the_day_between_opens_without_a_word(
    daemon: Daemon, at: Hands
) -> None:
    made(daemon, "Garden")
    at.at = datetime(2027, 1, 13, 7, 40, tzinfo=UTC)
    assert "turn" in opening.open_day(daemon)  # still the day before, which nobody had opened
    at.at = datetime(2027, 1, 13, 8, 5, tzinfo=UTC)
    assert opening.said_today(daemon) is False
    assert opening.open_day(daemon) == {}
    assert opening.said_today(daemon) is True and len(hers(daemon)) == 1
    made(daemon, "Boat", timedelta(days=9))
    at.at = datetime(2027, 1, 13, 12, 30, tzinfo=UTC)
    assert opening.open_day(daemon) == {}  # it is opened, however long ago the words were
    assert nudges.tick(daemon) is True  # and she speaks first in it as on any other


@pytest.mark.parametrize(
    ("hour", "minute", "speaks"), [(8, 5, False), (11, 39, False), (11, 40, True), (12, 30, True)]
)
def test_the_first_visit_of_a_day_speaks_once_four_hours_have_passed(
    daemon: Daemon, at: Hands, hour: int, minute: int, speaks: bool
) -> None:
    made(daemon, "Garden")
    at.at = datetime(2027, 1, 13, 7, 40, tzinfo=UTC)
    assert "turn" in opening.open_day(daemon)
    at.at = datetime(2027, 1, 13, hour, minute, tzinfo=UTC)
    assert ("turn" in opening.open_day(daemon)) is speaks
    assert opening.said_today(daemon) is True


def test_an_opening_that_stands_for_the_next_day_is_not_repeated_in_it(daemon: Daemon, at: Hands) -> None:
    made(daemon, "Attic", timedelta(days=9))
    at.at = datetime(2027, 1, 13, 7, 40, tzinfo=UTC)
    assert lines(daemon)[0] == "Attic has been quiet for 8 days."
    at.at = datetime(2027, 1, 13, 8, 5, tzinfo=UTC)
    assert opening.open_day(daemon) == {}
    at.at = datetime(2027, 1, 13, 10, 5, tzinfo=UTC)
    assert nudges.tick(daemon) is False


def test_two_calls_at_once_say_the_opening_once(
    daemon: Daemon, at: Hands, monkeypatch: pytest.MonkeyPatch
) -> None:
    made(daemon, "Garden")
    both, real = threading.Barrier(2, timeout=10), opening._lines

    def together(d: Daemon, projects: list[SpaceSummary]) -> Any:
        both.wait()  # each has found the day unopened by now
        return real(d, projects)

    monkeypatch.setattr(opening, "_lines", together)
    answers: list[Any] = []
    calls = [threading.Thread(target=lambda: answers.append(opening.open_day(daemon))) for _ in range(2)]
    for call in calls:
        call.start()
    for call in calls:
        call.join(20)
    assert sorted(len(a) for a in answers) == [0, 1]
    assert len(hers(daemon)) == 1


def test_a_store_opened_only_to_read_is_never_written(
    daemon: Daemon, at: Hands, monkeypatch: pytest.MonkeyPatch
) -> None:
    made(daemon, "Garden", timedelta(days=9))
    opened(daemon)
    monkeypatch.setattr(daemon.store, "read_only", True)
    assert nudges.tick(daemon) is False
    daemon.settings.set(day.KEY, "{}")
    assert opening.open_day(daemon) == {}


def test_home_asks_for_the_opening_over_the_wire(daemon: Daemon, client: TestClient, at: Hands) -> None:
    made(daemon, "Garden")
    assert client.get("/partner").json()["opened_today"] is False
    turn = client.post("/partner/opening").json()["turn"]
    assert (turn["space_id"], turn["role"]) == ("", "athena") and "answers" not in turn
    assert client.get("/partner").json()["opened_today"] is True
    assert client.post("/partner/opening").json() == {}


# --- nudges ----------------------------------------------------------------------------------------


@pytest.mark.parametrize("how", ["off", "sometimes", "often"])
@pytest.mark.parametrize("is_open", [True, False])
def test_when_she_may_speak_first(daemon: Daemon, at: Hands, how: str, is_open: bool) -> None:
    """Every hour, count said today and gap: she speaks when all of them allow it, and else says and keeps
    nothing."""
    space = made(daemon, "Garden", timedelta(days=9))
    checkins(daemon, how)
    most = {"off": 0, "sometimes": 1, "often": 3}[how]
    for hour, said, gap in product(range(24), range(5), (0, 60, 119, 120, 600)):
        at.at = datetime(2027, 1, 13, hour, 0, tzinfo=UTC)
        filed(daemon, space, timedelta(hours=5))
        today = day.hours(Params(daemon.settings)).day(day.now())
        opened(daemon, today if is_open else "2027-01-11", said, timedelta(minutes=gap))
        before, kept = len(hers(daemon)), daemon.settings.get(day.KEY)
        may = is_open and 8 <= hour < 21 and said < most and gap >= 120
        assert nudges.tick(daemon) is may, (hour, said, gap)
        assert len(hers(daemon)) - before == int(may)
        if may:
            assert day.read(daemon)["days"][today]["nudges"] == said + 1
        else:
            assert daemon.settings.get(day.KEY) == kept


@pytest.mark.parametrize("quiet", [(8, 21), (9, 9)])
def test_other_quiet_hours_hold_her_too(daemon: Daemon, at: Hands, quiet: tuple[int, int]) -> None:
    space = made(daemon, "Garden")
    setting(daemon, "partner_quiet_from", quiet[0])
    setting(daemon, "partner_quiet_to", quiet[1])
    for hour in range(24):
        at.at = datetime(2027, 1, 13, hour, 0, tzinfo=UTC)
        filed(daemon, space, timedelta(hours=5))
        opened(daemon, day.hours(Params(daemon.settings)).day(day.now()))
        assert nudges.tick(daemon) is (quiet == (9, 9) or not 8 <= hour < 21), hour


def test_a_nudge_is_a_turn_of_hers_and_an_event_the_windows_hear(
    daemon: Daemon, at: Hands, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = made(daemon, "Garden", timedelta(days=9))
    opened(daemon)
    told: list[Any] = []
    monkeypatch.setattr(daemon.events, "publish", told.append)
    assert nudges.tick(daemon) is True
    turn = daemon.conversation.list("")[-1]
    part = turn["parts"][0]
    assert part == {
        "kind": "nudge",
        "why": "silent",
        "line": "Garden has been quiet for 9 days. Shall we look at it?",
        "line_code": {"code": "partner.nudge.silent", "values": {"name": "Garden", "n": 9}},
        "space_id": space,
        "at_ms": 0,
    }
    assert turn["text"] == part["line"] and "answers" not in turn
    assert told == [{"type": "partner", "space_id": "", "turn_id": turn["id"], "nudge": part}]


def test_what_waits_comes_first_oldest_first_and_a_card_is_never_said_twice(
    daemon: Daemon, at: Hands
) -> None:
    made(daemon, "Attic", timedelta(days=9))
    shop, garden = made(daemon, "Shop"), made(daemon, "Garden")
    filed(daemon, shop, timedelta(hours=5))
    card = filed(daemon, garden, timedelta(hours=7))
    filed(daemon, garden, timedelta(hours=6))  # the same sentence speaks for it
    filed(daemon, garden, timedelta(hours=1))  # not long enough yet
    opened(daemon)
    setting(daemon, "partner_nudges_a_day", 10)
    said = []
    for _ in range(24 * 4):
        at.later(minutes=15)
        if nudges.tick(daemon):
            said.append(hers(daemon)[-1])
        if len(said) == 1:  # signed, and back with the person: it is still the same card
            daemon.store.run("UPDATE cards SET state = 'approved' WHERE id = ?", (card,))
        if len(said) == 2:
            daemon.store.run("UPDATE cards SET state = 'waiting' WHERE id = ?", (card,))
    assert said == [
        "Garden has waited 7 hours for your signature.",
        "Shop has waited 7 hours for your signature.",
        "Garden has waited 5 hours for your signature.",  # its last card, which had not waited long then
        "Attic has been quiet for 9 days. Shall we look at it?",
    ]


def test_a_silence_is_said_once_until_the_project_was_used_and_fell_silent_again(
    daemon: Daemon, at: Hands
) -> None:
    attic, boat = made(daemon, "Attic", timedelta(days=9)), made(daemon, "Boat", timedelta(days=7))

    def over(days: int) -> list[str]:
        said = []
        for _ in range(days):
            opened(daemon, day.hours(Params(daemon.settings)).day(day.now()))
            for _ in range(4):
                if nudges.tick(daemon):
                    said.append(hers(daemon)[-1].split(" has")[0])
                at.later(hours=2)
            at.later(hours=16)
        return said

    assert over(8) == ["Attic", "Boat"]
    last_used(daemon, boat, clock.now())
    assert over(5) == []
    assert over(2) == ["Boat"]
    daemon.conversation.append(attic, "person", "hello again")  # a word there is a use of it
    assert over(4) == []
    assert over(3) == ["Attic"]


NINE = datetime(2027, 1, 13, 9, 0, tzinfo=UTC)


def test_a_silence_the_opening_told_is_not_said_again_that_day(daemon: Daemon, at: Hands) -> None:
    at.at = NINE
    attic = made(daemon, "Attic", timedelta(days=9))
    assert lines(daemon) == ["Attic has been quiet for 9 days.", "I would start with Attic."]
    for _ in range(5):  # 11:00 to 19:00
        at.later(hours=2)
        assert nudges.tick(daemon) is False
    at.at = NINE + timedelta(days=1)
    filed(daemon, attic)  # so the next opening tells something else of it
    assert lines(daemon)[0] == "Attic: 1 thing waits for your signature."
    at.later(hours=2)
    assert nudges.tick(daemon) is True
    assert hers(daemon)[-1] == "Attic has been quiet for 10 days. Shall we look at it?"


def test_a_silence_the_opening_did_not_tell_may_be_said_that_day(daemon: Daemon, at: Hands) -> None:
    at.at = NINE
    made(daemon, "Attic", timedelta(days=9))
    made(daemon, "Boat", timedelta(days=7))
    assert lines(daemon)[0] == "Attic has been quiet for 9 days."
    at.later(hours=2)
    assert nudges.tick(daemon) is True
    assert hers(daemon)[-1] == "Boat has been quiet for 7 days. Shall we look at it?"


def test_of_a_project_the_opening_told_waits_only_a_later_card_counts_that_day(
    daemon: Daemon, at: Hands
) -> None:
    at.at = NINE
    garden = made(daemon, "Garden")
    filed(daemon, garden, timedelta(hours=5))
    assert lines(daemon)[0] == "Garden: 1 thing waits for your signature."
    at.later(hours=1)
    filed(daemon, garden)
    at.later(hours=1)  # 11:00: the first card is told, the second has not waited long
    assert nudges.tick(daemon) is False
    at.later(hours=3)
    assert nudges.tick(daemon) is True
    assert hers(daemon)[-1] == "Garden has waited 4 hours for your signature."
    at.later(hours=2)
    assert nudges.tick(daemon) is False


def test_a_project_the_opening_had_no_room_for_may_be_spoken_of_that_day(daemon: Daemon, at: Hands) -> None:
    at.at = NINE
    for n in range(opening.LINES_MAX):
        space = made(daemon, f"P{n}")
        for _ in range(9 - n):
            filed(daemon, space, timedelta(hours=5))
    assert "P5" not in "".join(lines(daemon))
    at.later(hours=2)
    assert nudges.tick(daemon) is True
    assert hers(daemon)[-1] == "P5 has waited 7 hours for your signature."


def test_only_open_projects_are_spoken_of_and_a_closed_one_only_by_what_waits(
    daemon: Daemon, at: Hands
) -> None:
    long = timedelta(days=30)
    diary, done, gone, need = (made(daemon, name, long) for name in ("Diary", "Done", "Gone", "Need"))
    daemon.spaces.set_partner_sight(diary, False)
    daemon.store.run("UPDATE spaces SET phase = 'delivered' WHERE id = ?", (done,))
    daemon.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (gone,))
    daemon.store.run("UPDATE spaces SET life = 'once' WHERE id = ?", (need,))
    for space in (gone, need, ""):
        filed(daemon, space, timedelta(hours=50))
    opened(daemon)
    assert nudges.tick(daemon) is False
    filed(daemon, diary, timedelta(hours=5))
    at.later(minutes=10)
    assert nudges.tick(daemon) is True
    assert hers(daemon) == ["Diary has waited 5 hours for your signature."]


def test_she_does_not_cut_in_while_the_person_talks_with_her(daemon: Daemon, at: Hands) -> None:
    made(daemon, "Garden", timedelta(days=9))
    opened(daemon)
    with daemon.busy.turn(""):
        assert nudges.tick(daemon) is False
    wrote(daemon, "", clock.now() - timedelta(minutes=9, seconds=59))
    assert nudges.tick(daemon) is False
    at.later(seconds=1)
    assert nudges.tick(daemon) is True


def test_waking_after_days_says_one_thing(daemon: Daemon, at: Hands) -> None:
    for n in range(5):
        filed(daemon, made(daemon, f"P{n}", timedelta(days=9)), timedelta(hours=5))
    opened(daemon)
    at.later(days=3)
    opened(daemon, "2027-01-16", 0, timedelta(hours=3))
    assert [nudges.tick(daemon) for _ in range(20)].count(True) == 1


def test_a_clock_set_back_keeps_the_gap_and_the_days_count(daemon: Daemon, at: Hands) -> None:
    for n in range(5):
        made(daemon, f"P{n}", timedelta(days=20 + n))
    opened(daemon)
    assert nudges.tick(daemon) is True
    at.later(hours=-3)
    assert nudges.tick(daemon) is False  # the gap runs again from here
    at.later(minutes=119)
    assert nudges.tick(daemon) is False
    at.later(minutes=1)
    assert nudges.tick(daemon) is True
    assert day.read(daemon)["days"][TODAY]["nudges"] == 2


def test_a_second_host_never_looks_while_one_does(
    daemon: Daemon, at: Hands, monkeypatch: pytest.MonkeyPatch
) -> None:
    """links/routes.py builds a host of its own on the same daemon, for the routines an app may run."""
    made(daemon, "Garden", timedelta(days=9))
    opened(daemon)
    real, inside = sight.visible, []

    def visible(d: Daemon) -> list[SpaceSummary]:
        if not inside:
            inside.append(None)
            inside.append(nudges.tick(d))
        return real(d)

    monkeypatch.setattr(sight, "visible", visible)
    host(daemon).tick()
    assert inside == [None, False]
    host(daemon).tick()
    assert len(hers(daemon)) == 1


def test_an_erased_project_leaves_nothing_in_what_was_said(daemon: Daemon, at: Hands) -> None:
    garden, attic = made(daemon, "Garden", timedelta(days=9)), made(daemon, "Attic", timedelta(days=8))
    opened(daemon)
    assert nudges.tick(daemon) is True
    daemon.spaces.erase(garden)
    at.later(hours=2)
    assert nudges.tick(daemon) is True
    assert list(nudges._told(daemon)) == [attic]


def test_an_idle_tick_reads_a_few_rows_and_no_project(
    daemon: Daemon, at: Hands, monkeypatch: pytest.MonkeyPatch
) -> None:
    made(daemon, "Garden")
    asked: list[str] = []
    real = daemon.store.query

    def query(sql: str, params: tuple[Any, ...] = ()) -> Any:
        asked.append(sql)
        return real(sql, params)

    monkeypatch.setattr(daemon.store, "query", query)

    def reads() -> int:
        asked.clear()
        assert nudges.tick(daemon) is False
        assert all("FROM settings" in sql or "FROM turns" in sql for sql in asked)
        return len(asked)

    assert reads() == 3  # the day was not opened
    opened(daemon, ago=timedelta(minutes=5))
    assert reads() == 4  # she spoke a while ago
    opened(daemon, said=3)
    assert reads() == 9  # the day's count is used up
    opened(daemon)
    wrote(daemon, "", clock.now())
    assert reads() == 10  # the person is talking with her
    daemon.store.run("DELETE FROM turns")
    assert nudges.tick(daemon) is False  # she looked, and found nothing
    at.later(minutes=9)
    assert reads() == 1  # and does not look again yet
    at.at = datetime(2027, 1, 13, 22, 0, tzinfo=UTC)
    assert reads() == 3  # quiet hours


def test_with_check_ins_off_there_is_nothing_at_all(daemon: Daemon, at: Hands) -> None:
    checkins(daemon, "off")
    garden = made(daemon, "Garden", timedelta(days=9))
    filed(daemon, garden, timedelta(hours=9))
    wrote(daemon, garden, *every(15, NOON - timedelta(hours=12), NOON))
    setting(daemon, "partner_balance_hours", 1)
    for _ in range(48):
        assert opening.open_day(daemon) == {}
        assert nudges.tick(daemon) is False
        assert balance.section(daemon) == ""
        at.later(hours=1)
    assert rows(daemon) == set() and hers(daemon) == []


# --- how long the day has been ---------------------------------------------------------------------


def every(minutes: int, start: datetime, end: datetime) -> Iterator[datetime]:
    while start <= end:
        yield start
        start += timedelta(minutes=minutes)


def of(d: int, hour: float) -> datetime:
    return datetime(2027, 1, d, tzinfo=UTC) + timedelta(hours=hour)


@pytest.mark.parametrize(
    ("spans", "now", "said"),
    [
        ([(of(13, 9), of(13, 17))], of(13, 17), "17:00, and the person has been here for about 8 hours"),
        ([(of(13, 9), of(13, 16.75))], of(13, 16.75), None),  # not that long yet
        # one break: the parts add up, the break does not
        ([(of(13, 8), of(13, 12)), (of(13, 14), of(13, 18))], of(13, 18), "18:00, and"),
        ([(of(13, 8), of(13, 12)), (of(13, 14), of(13, 17))], of(13, 17), None),
        # quiet hours after an active evening
        ([(of(13, 20), of(14, 0.75))], of(14, 0.75), "00:45, and the person has been here for about 5 hours"),
        ([(of(13, 16), of(14, 0.75))], of(14, 0.75), "00:45, and the person has been here for about 9 hours"),
        ([(of(13, 20.25), of(13, 21.25))], of(13, 21.25), "about 1 hour today"),
        ([(of(13, 20.5), of(13, 21.25))], of(13, 21.25), None),  # hardly an evening
        ([(of(13, 9), of(13, 15)), (of(13, 22), of(13, 22.25))], of(13, 22.25), None),  # a quiet evening
        ([(of(13, 19), of(13, 20.75))], of(13, 20.75), None),  # an active one, before the quiet hours
        # up again before they end: the day before is over, however long it was
        ([(of(13, 9), of(13, 22)), (of(14, 6), of(14, 6))], of(14, 6), None),
        ([(of(13, 9), of(13, 22)), (of(14, 5), of(14, 7))], of(14, 7), None),
        ([(of(14, 5), of(14, 7))], of(14, 7), None),
        # what was before the day began is not counted
        ([(of(13, 4), of(13, 13))], of(13, 13), None),
    ],
)
def test_when_the_length_of_the_day_is_worth_saying(
    daemon: Daemon,
    at: Hands,
    spans: list[tuple[datetime, datetime]],
    now: datetime,
    said: str | None,
) -> None:
    where = ["", made(daemon, "Garden"), made(daemon, "Shop")]
    at.at = now
    for n, when in enumerate(w for span in spans for w in every(15, *span)):
        wrote(daemon, where[n % 3], when)  # the person moves between projects
    section = balance.section(daemon)
    if said is None:
        assert section == "" and rows(daemon) == set()
    else:
        assert said in section and "never press" in section


def test_messages_further_apart_than_half_an_hour_are_not_time_spent_here() -> None:
    assert balance.active(list(every(30, of(13, 9), of(13, 12)))) == timedelta(hours=3)
    assert balance.active(list(every(31, of(13, 9), of(13, 12)))) == timedelta(0)
    assert balance.active([]) == timedelta(0)


def test_without_quiet_hours_only_a_long_day_is_said(daemon: Daemon, at: Hands) -> None:
    setting(daemon, "partner_quiet_from", 8)
    at.at = of(14, 0.75)
    wrote(daemon, "", *every(15, of(13, 20), at.at))
    assert balance.section(daemon) == ""


def test_hers_and_an_apps_words_are_not_the_persons_time(daemon: Daemon, at: Hands) -> None:
    wrote(daemon, "", *every(15, of(13, 8), of(13, 12)))
    daemon.store.run("UPDATE turns SET role = CASE WHEN rowid % 2 THEN 'athena' ELSE 'app' END")
    setting(daemon, "partner_balance_hours", 1)
    assert balance.section(daemon) == ""


def test_the_setting_says_how_long_and_zero_is_never(daemon: Daemon, at: Hands) -> None:
    wrote(daemon, "", *every(15, of(13, 9), of(13, 12)))
    setting(daemon, "partner_balance_hours", 0)
    assert balance.section(daemon) == ""
    setting(daemon, "partner_balance_hours", 3)
    assert "about 3 hours" in balance.section(daemon)


def test_a_turn_is_told_once_a_day_and_never_the_time_elsewhere(daemon: Daemon, at: Hands) -> None:
    setting(daemon, "partner_balance_hours", 3)
    wrote(daemon, made(daemon, "Garden"), *every(15, of(13, 9), of(13, 11.75)))
    engine = Script()
    say(daemon, engine, "one more thing")
    say(daemon, engine, "and another")
    assert "It is 12:00, and the person has been here for about 3 hours today." in engine.system(0)
    assert "12:00" not in engine.system(1) and "How long the day" not in engine.system(1)
    at.later(days=1)
    wrote(daemon, "", *every(15, of(14, 9), of(14, 11.75)))
    say(daemon, engine, "a new day")
    assert "about 3 hours today" in engine.system(2)


def test_of_two_turns_at_once_one_is_told(daemon: Daemon, at: Hands, monkeypatch: pytest.MonkeyPatch) -> None:
    setting(daemon, "partner_balance_hours", 3)
    wrote(daemon, "", *every(15, of(13, 9), of(13, 12)))
    both, real = threading.Barrier(2, timeout=10), balance.been_here

    def together(*args: Any) -> Any:
        both.wait()
        return real(*args)

    monkeypatch.setattr(balance, "been_here", together)
    sections: list[str] = []
    turns = [threading.Thread(target=lambda: sections.append(balance.section(daemon))) for _ in range(2)]
    for turn in turns:
        turn.start()
    for turn in turns:
        turn.join(20)
    assert sorted(bool(s) for s in sections) == [False, True]
