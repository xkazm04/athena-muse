"""The computer kept awake while Athena works (ADR 0103, 0107): asked once, held only on mains and only while
there is work, through a screen that goes dark but not against a hand that puts it to sleep, let go at once,
and what the last night's report says of the time in which nothing could run."""

from __future__ import annotations

import ctypes
import gc
import subprocess
import sys
import threading
import time
import uuid
import weakref
from collections.abc import Callable, Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Literal

import pytest
from starlette.testclient import TestClient

from athena import clock, power
from athena.app import Daemon
from athena.contracts import AppEvent, NightReport
from athena.engine import EngineError
from athena.routines.host import Host
from athena.runs import night as nights
from athena.server import create_app
from athena.standing import awake as keeping
from athena.standing import night as standing
from athena.standing.awake import Keeper
from athena.usage.readers import Reading, Window
from runs_kit import Kit, git, goal, kit

__all__ = ["kit"]

ASK, LISTEN, WRITTEN = (
    power._ask,
    power._listen,
    power._written,
)  # the real ones, before a guard replaces them
TRIES = keeping.DARK_S  # and before a test makes them short


def at(hour: int, minute: int = 0, day: int = 3) -> datetime:
    return datetime(2030, 1, day, hour, minute).astimezone()  # this computer's clock, as the night goes by it


class Mains:
    """The computer's power as a test sets it, and what was asked of it."""

    def __init__(self) -> None:
        self.plugged, self.refuses = True, False
        self.held: list[str] = []
        self.told: list[str] = []  # each request taken and ended, in order
        self.open: list[int] = []  # the requests held, by the order they were taken in
        self.hears: dict[power.Name, Callable[[int], None]] = {}  # who is told of the screen and the lid
        self.lit = self.lid = 1  # as Windows tells it: 1 is on, and open
        #: What its log says of the dark at each reading, the last for good; "closed" when it cannot be read.
        self.wrote: list[power.WhyDark | Literal["closed"] | None] = ["closed"]
        self.asked: list[tuple[datetime, timedelta]] = []  # for which moment, and how near to it
        self.reads, self.may_read = threading.Event(), threading.Event()  # she is reading; it answers
        self.may_read.set()
        self.lid_sleeps = True
        self.keepers: list[Keeper] = []  # ended with the test

    def screen(self, state: int) -> None:
        self.lit = state
        self.hears[power.SCREEN](state)

    def shut(self, state: int = 0) -> None:
        self.lid = state
        self.hears[power.LID](state)


@pytest.fixture
def mains(monkeypatch: pytest.MonkeyPatch) -> Iterator[Mains]:
    found = Mains()

    class Request:
        def __init__(self, why: str) -> None:
            if found.refuses:
                raise OSError("refused")
            self._why, self._n = why, found.told.count("taken") + 1
            found.held.append(why)
            found.open.append(self._n)
            found.told.append("taken")

        def close(self) -> None:
            found.held.remove(self._why)
            found.open.remove(self._n)
            found.told.append("ended")

    class Watch:
        def __init__(self, what: power.Name, heard: Callable[[int], None]) -> None:
            self._what = what
            found.hears[what] = heard
            self._tell(heard)  # Windows begins with how it is

        def _tell(self, heard: Callable[[int], None]) -> None:
            heard(found.lit if self._what == power.SCREEN else found.lid)

        def close(self) -> None:
            """It waits for what it is telling just now, as Windows does."""
            telling = threading.Thread(target=self._tell, args=(found.hears.pop(self._what),), daemon=True)
            telling.start()
            telling.join(10)
            assert not telling.is_alive()

    def why_dark(at: datetime, near: timedelta) -> power.WhyDark | None:
        found.asked.append((at, near))
        found.reads.set()
        assert found.may_read.wait(10)
        says = found.wrote.pop(0) if len(found.wrote) > 1 else found.wrote[0]
        if says == "closed":
            raise OSError("not to be read")
        return says

    monkeypatch.setattr(power, "PLATFORM", "win32")
    monkeypatch.setattr(power, "plugged_in", lambda: found.plugged)
    monkeypatch.setattr(power, "Request", Request)
    monkeypatch.setattr(power, "Watch", Watch)
    monkeypatch.setattr(power, "why_dark", why_dark)
    monkeypatch.setattr(power, "lid_sleeps", lambda: found.lid_sleeps)
    monkeypatch.setattr(keeping, "DARK_S", (0.0, 0.01, 0.02))
    yield found
    found.may_read.set()
    for keeper in found.keepers:
        keeper.close()


@pytest.fixture
def now(monkeypatch: pytest.MonkeyPatch) -> list[datetime]:
    held = [at(12)]
    monkeypatch.setattr(clock, "now", lambda: held[0])
    monkeypatch.setattr(clock, "now_iso", lambda: clock.iso(held[0]))  # when a run ended
    return held


@pytest.fixture
def awake(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    """The clock that stands still while the computer sleeps, moved by hand."""
    held = [1000.0]
    monkeypatch.setattr(clock, "awake_s", lambda: held[0])
    return held


def agree(kit: Kit, answer: str = "yes") -> None:
    kit.daemon.usage.params.set("keep_awake", answer)


def look(kit: Kit, now: list[datetime], when: datetime) -> bool:
    """The night host's minute at `when`: it starts what it may, then the computer is held or let go.
    Answers whether it is held while what was started still works."""
    now[0] = when
    kit.daemon.runs.tick(when)
    kit.daemon.awake.look(kit.daemon)
    return kit.daemon.awake.held()


def watching(kit: Kit, now: list[datetime], mains: Mains, answer: str = "yes") -> Keeper:
    """A night in which she holds the computer, with a keeper that hears of this test's screen and lid."""
    kit.daemon.awake.close()  # the one from before the test had them
    agree(kit, answer)
    kit.daemon.awake = keeper = Keeper()
    mains.keepers.append(keeper)
    keeper.start(kit.daemon)
    keeper.watch(kit.daemon)
    assert look(kit, now, at(21)) is (answer == "yes")
    return keeper


def settled() -> None:
    """What the dark set going is over."""
    for thread in threading.enumerate():
        if thread.name == "awake-dark":
            thread.join(10)
            assert not thread.is_alive()


def put_to_sleep(kit: Kit, now: list[datetime], mains: Mains) -> Keeper:
    """The same night, and then somebody put the computer to sleep."""
    keeper = watching(kit, now, mains)
    mains.wrote = [None, "sleep"]  # it is written a moment later
    mains.screen(0)
    settled()
    assert not keeper.held() and mains.open == []
    return keeper


def lasting(kit: Kit) -> list[threading.Timer]:
    """What waits to see whether a light lasts, the oldest first."""
    timers = [t for t in threading.enumerate() if isinstance(t, threading.Timer)]
    return [t for t in timers if t.name == "awake-back" and t.args[0] is kit.daemon]


def lasted(light: threading.Timer) -> None:
    """Its time is over."""
    light.function(*light.args)


def ended(kit: Kit) -> None:
    for live in list(kit.daemon.runs._live.values()):
        assert live.thread is not None
        live.thread.join(60)


# --- the clocks and the request ----------------------------------------------------------------------


def test_time_asleep_is_what_the_wall_clock_has_more_than_the_time_awake(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    wall, awake = [at(1)], [100.0]
    monkeypatch.setattr(clock, "now", lambda: wall[0])
    monkeypatch.setattr(clock, "awake_s", lambda: awake[0])
    then = clock.moment()
    wall[0] += timedelta(hours=2)
    awake[0] += 60
    assert clock.asleep_since(then) == 7200 - 60
    wall[0] = at(0)  # set back by hand
    assert clock.asleep_since(then) == 0


@pytest.mark.parametrize(
    ("line", "battery", "mains_"),
    [(1, 9, True), (0, 1, False), (255, 255, False), (255, 128, True), (0, 2, False)],
)
def test_what_windows_says_of_the_mains(line: int, battery: int, mains_: bool) -> None:
    assert power.on_mains(line, battery) is mains_


@pytest.mark.skipif(sys.platform != "win32", reason="the request is Windows' own")
def test_windows_takes_the_request_and_lets_it_go(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(power, "_ask", ASK)
    held = power.Request("Athena's own test, over at once")
    held.close()
    held.close()  # once more does nothing
    assert power.plugged_in() in (True, False)


def test_elsewhere_there_is_no_request(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(power, "PLATFORM", "linux")
    assert not power.available()


# --- the night that is coming -------------------------------------------------------------------------


def test_the_night_under_way_or_soon() -> None:
    four = timedelta(hours=4)
    assert nights.coming(at(17, 59), 22, 7, four) is None
    assert nights.coming(at(18), 22, 7, four) == "2030-01-03"
    assert nights.coming(at(23), 22, 7, four) == "2030-01-03"
    assert nights.coming(at(6, 59, 4), 22, 7, four) == "2030-01-03"
    assert nights.coming(at(7, 0, 4), 22, 7, four) is None
    assert nights.coming(at(22), 1, 3, four) == "2030-01-04"  # a night after midnight is that day's
    assert nights.coming(at(23, 30), 1, 3, timedelta()) is None
    assert nights.coming(at(23), 22, 22, four) is None


def test_when_a_night_begins_and_ends() -> None:
    assert nights.span_of("2030-01-03", 22, 7) == (at(22), at(7, 0, 4))
    assert nights.span_of("2030-01-03", 1, 5) == (at(1), at(5))


# --- when it is held ------------------------------------------------------------------------------------


def test_nothing_is_held_before_a_yes(kit: Kit, now: list[datetime], mains: Mains) -> None:
    assert not look(kit, now, at(23))
    ended(kit)
    agree(kit, "no")
    assert not look(kit, now, at(23, 5)) and mains.held == []


def test_a_run_by_day_is_held_until_it_ends(kit: Kit, now: list[datetime], mains: Mains) -> None:
    agree(kit)
    assert not look(kit, now, at(12))  # queued, and the night is far
    kit.fakes.set("claude_code", hang=str(kit.fakes.folder / "pids"))
    run = kit.daemon.runs.begin(kit.space)
    assert look(kit, now, at(12, 1)) and mains.held == ["Athena is working on a project"]
    kit.daemon.runs.stop(run["id"])
    assert not look(kit, now, at(12, 2)) and mains.held == []


def test_a_night_is_held_from_before_it_begins_until_nothing_more_starts(
    kit: Kit, now: list[datetime], mains: Mains
) -> None:
    agree(kit)
    kit.road["goals"] = [goal("a", "First"), goal("b", "Second"), goal("c", "Third")]
    kit.daemon.usage.params.set("night_max_runs", 2)
    assert not look(kit, now, at(17, 59))
    assert look(kit, now, at(18))  # she may leave the computer from here on
    for minute in (0, 10):
        assert look(kit, now, at(22, minute))
        ended(kit)
        kit.daemon.awake.look(kit.daemon)
        assert kit.daemon.awake.held()  # between two runs the computer would be asleep at once
    assert not look(kit, now, at(22, 20))  # the night's two runs are used
    assert not look(kit, now, at(6, 0, 4))


def test_a_night_with_nothing_to_start_is_not_held(kit: Kit, now: list[datetime], mains: Mains) -> None:
    agree(kit)
    kit.road["goals"] = [goal("a", "First", status="proposed")]
    assert not look(kit, now, at(21)) and not look(kit, now, at(23))


@pytest.mark.parametrize("wrong", ["no program", "no folder", "no branch"])
def test_a_night_that_cannot_start_as_things_stand_is_not_held(
    kit: Kit, now: list[datetime], mains: Mains, wrong: str
) -> None:
    agree(kit)
    assert look(kit, now, at(21))
    if wrong == "no program":
        kit.fakes.missing.add("claude_code")
    elif wrong == "no folder":
        kit.work.folders[kit.space] = kit.repo / "unplugged"
    else:
        git(kit.repo, "checkout", "-q", "--detach")
    assert not look(kit, now, at(21, 1))
    assert standing.projects(kit.daemon) == 1  # she stays in the tray, and says in the morning why


def test_on_battery_the_computer_sleeps_as_it_does(kit: Kit, now: list[datetime], mains: Mains) -> None:
    agree(kit)
    mains.plugged = False
    assert not look(kit, now, at(21))
    mains.plugged = True
    assert look(kit, now, at(21, 1))
    mains.plugged = False  # the plug is pulled
    assert not look(kit, now, at(21, 2)) and mains.held == []


def test_a_change_of_mind_counts_at_once_wherever_it_is_made(
    kit: Kit, now: list[datetime], mains: Mains
) -> None:
    agree(kit)
    assert look(kit, now, at(21))
    agree(kit, "no")
    kit.daemon.usage.changed()  # what the settings route and a chat turn publish after a change
    assert mains.held == []
    agree(kit)
    kit.daemon.usage.changed()
    assert mains.held


def test_closing_lets_the_computer_go(kit: Kit, now: list[datetime], mains: Mains) -> None:
    agree(kit)
    assert look(kit, now, at(21))
    kit.daemon.awake.close()
    assert mains.held == []


def test_a_computer_that_refuses_is_not_said_to_be_held(kit: Kit, now: list[datetime], mains: Mains) -> None:
    agree(kit)
    mains.refuses = True
    assert not look(kit, now, at(21))
    mains.refuses = False
    assert look(kit, now, at(21, 1))


@pytest.mark.parametrize("asleep_s", [8, 3600])
def test_a_request_that_went_through_a_sleep_counts_for_nothing_until_it_is_taken_anew(
    kit: Kit, now: list[datetime], awake: list[float], mains: Mains, asleep_s: int
) -> None:
    agree(kit)
    assert look(kit, now, at(21))
    now[0] += timedelta(seconds=30 + asleep_s)  # the lid was closed: Windows dropped the request
    awake[0] += 30
    assert not kit.daemon.awake.held()  # so the window never says that it is held
    kit.daemon.awake.look(kit.daemon)
    assert kit.daemon.awake.held() and mains.told == ["taken", "taken", "ended"]


def test_a_held_request_is_taken_anew_every_few_minutes(
    kit: Kit, now: list[datetime], awake: list[float], mains: Mains
) -> None:
    agree(kit)
    assert look(kit, now, at(21))
    for minute in (1, 2):
        awake[0] += 60
        assert look(kit, now, at(21, minute)) and mains.told == ["taken"]
    awake[0] += 60
    assert look(kit, now, at(21, 3))
    assert mains.told == ["taken", "taken", "ended"]  # the new one first, so there is no gap


def test_a_request_that_cannot_be_taken_anew_is_not_said_to_be_held(
    kit: Kit, now: list[datetime], awake: list[float], mains: Mains
) -> None:
    agree(kit)
    assert look(kit, now, at(21))
    mains.refuses = True
    assert not look(kit, now, at(22, 5)) and mains.held == []
    mains.refuses = False
    assert look(kit, now, at(22, 6))


def test_the_windows_hear_every_change_and_nothing_else(
    kit: Kit, now: list[datetime], awake: list[float], mains: Mains
) -> None:
    told: list[AppEvent] = []
    kit.daemon.events.listen(told.append)

    def heard() -> int:
        """How often the windows were told since they were last asked."""
        n = sum(e["type"] == "standing_changed" for e in told)
        told.clear()
        return n

    look(kit, now, at(12))
    heard()  # a test has its own mains only since the daemon started
    look(kit, now, at(12, 1))
    assert heard() == 0
    agree(kit)
    kit.daemon.usage.changed()  # the answer, given in a chat
    assert heard() == 1
    assert look(kit, now, at(21)) and heard() == 1  # held
    awake[0] += 60
    assert look(kit, now, at(21, 1)) and heard() == 0
    assert look(kit, now, at(21, 30)) and heard() == 1  # it slept: one that asked meanwhile was told no
    mains.plugged = False
    assert not look(kit, now, at(21, 31)) and heard() == 1  # the plug, and with it the request


@pytest.mark.parametrize(("change", "times"), [("nothing", 0), ("the plug", 1), ("the answer", 1)])
def test_the_first_look_tells_the_windows_what_changed_since_the_start(
    kit: Kit, now: list[datetime], mains: Mains, change: str, times: int
) -> None:
    keeper = Keeper()
    keeper.start(kit.daemon)
    told: list[AppEvent] = []
    kit.daemon.events.listen(told.append)
    if change == "the plug":
        mains.plugged = False
    elif change == "the answer":
        agree(kit)
    for _ in range(2):
        keeper.look(kit.daemon)
    assert [e["type"] for e in told] == ["standing_changed"] * times


@pytest.mark.parametrize(("opens", "held"), [(at(3, 0, 4), True), (at(9, 0, 4), False), (None, False)])
def test_a_plan_with_no_room_is_waited_for_only_when_it_has_some_again_tonight(
    kit: Kit,
    now: list[datetime],
    mains: Mains,
    monkeypatch: pytest.MonkeyPatch,
    opens: datetime | None,
    held: bool,
) -> None:
    agree(kit)
    full = Reading((Window("session", "Session", 95.0, 5 * 3600, opens),))
    monkeypatch.setattr(kit.daemon.runs._readings, "_read", lambda *_: full)
    assert look(kit, now, at(23)) is held


@pytest.mark.parametrize("near", ["switch", "pause"])
def test_with_two_agents_the_plan_that_has_room_first_is_waited_for(
    kit: Kit, now: list[datetime], mains: Mains, monkeypatch: pytest.MonkeyPatch, near: str
) -> None:
    agree(kit)
    kit.daemon.usage.params.set("limit_near", near)
    kit.road["agents"] = ["claude_code", "codex"]
    opens = {"claude_code": at(9, 0, 4), "codex": at(3, 0, 4)}
    monkeypatch.setattr(
        kit.daemon.runs._readings,
        "_read",
        lambda _, agent, __: Reading((Window("session", "Session", 95.0, 5 * 3600, opens[agent]),)),
    )
    assert look(kit, now, at(23)) is (near == "switch")  # else only the first one's plan counts


# --- the screen and the lid (ADR 0107) --------------------------------------------------------------------


@pytest.mark.parametrize("first", [None, "closed"])
@pytest.mark.parametrize("meant", ["program", "screen", None])
def test_when_the_screen_goes_dark_the_request_is_taken_anew(
    kit: Kit,
    now: list[datetime],
    mains: Mains,
    meant: power.WhyDark | None,
    first: Literal["closed"] | None,
) -> None:
    keeper = watching(kit, now, mains)
    mains.wrote = [first, meant]  # at the first reading it is not written yet, or cannot be read
    mains.may_read.clear()
    mains.screen(0)
    assert mains.open == [1, 2]  # before anything is read: there are only seconds
    mains.may_read.set()
    settled()
    last = 2 + len(keeping.DARK_S)  # Windows may drop them until the computer really sleeps
    assert keeper.held() and mains.told.count("taken") == last and mains.open == [last]
    assert mains.asked[0] == (at(21), timedelta(seconds=3))
    assert look(kit, now, at(21, 1))


def test_the_tries_go_on_until_the_computer_would_sleep() -> None:
    # from a program's dark to the sleep it was 1.4 to 5.4 seconds (four times, ADR 0107)
    assert TRIES[0] < 1.4 and TRIES[-1] > 5.4 and list(TRIES) == sorted(TRIES)


def test_a_dark_told_twice_is_one(kit: Kit, now: list[datetime], mains: Mains) -> None:
    keeper = watching(kit, now, mains)
    mains.wrote = ["program"]
    mains.screen(0)
    settled()
    before = list(mains.told)
    mains.wrote = ["else"]
    mains.screen(0)
    settled()
    assert keeper.held() and mains.told == before


def test_whoever_puts_the_computer_to_sleep_is_obeyed_until_they_are_back(
    kit: Kit, now: list[datetime], mains: Mains
) -> None:
    keeper = put_to_sleep(kit, now, mains)
    for minute in (1, 40):  # it wakes by itself for a moment, and there is work
        assert not look(kit, now, at(22, minute)) and mains.open == []
    mains.screen(1)
    assert not look(kit, now, at(23)) and mains.open == []  # that may be the plug
    [light] = lasting(kit)
    assert 26 < light.interval < 31  # longer than a light for a notice, shorter than one nobody signs in to
    mains.screen(2)  # dimmed: the same light still
    assert lasting(kit) == [light]
    lasted(light)
    assert keeper.held()  # at once: the next look may come when the screen is dark again
    mains.wrote = ["screen"]
    mains.screen(0)  # they opened the lid for the night and left
    settled()
    assert keeper.held() and look(kit, now, at(23, 1))


def test_the_windows_hear_that_it_is_held_again_after_a_hand(
    kit: Kit, now: list[datetime], mains: Mains
) -> None:
    put_to_sleep(kit, now, mains)
    told: list[AppEvent] = []
    kit.daemon.events.listen(told.append)
    mains.screen(1)  # no look came in between, but a window may have asked, and was told no
    lasted(lasting(kit)[-1])
    assert kit.daemon.awake.held() and [e["type"] for e in told] == ["standing_changed"]


def test_a_light_that_does_not_last_brings_nobody_back(kit: Kit, now: list[datetime], mains: Mains) -> None:
    keeper = put_to_sleep(kit, now, mains)
    mains.wrote = ["screen"]
    mains.screen(1)  # for the plug, some seconds long
    mains.screen(0)
    settled()
    [first] = lasting(kit)
    lasted(first)
    assert not keeper.held() and not look(kit, now, at(22)) and mains.open == []
    mains.screen(1)
    lasted(first)  # its time ends in a later light, which has only begun
    assert not keeper.held()
    lasted(lasting(kit)[-1])
    assert keeper.held()


@pytest.mark.parametrize("change", ["a no", "the plug", "the lid"])
def test_what_lets_go_in_the_first_seconds_of_a_dark_leaves_no_request_open(
    kit: Kit, now: list[datetime], mains: Mains, change: str
) -> None:
    keeper = watching(kit, now, mains)
    mains.wrote = ["program"]
    mains.may_read.clear()
    mains.screen(0)
    assert mains.open == [1, 2]
    if change == "a no":
        agree(kit, "no")
        kit.daemon.usage.changed()
    elif change == "the plug":
        mains.plugged = False
        keeper.look(kit.daemon)
    else:
        mains.shut()
    assert mains.open == []  # the one from before the dark too
    mains.may_read.set()
    settled()
    assert mains.open == [] and not keeper.held()


@pytest.mark.parametrize("says", ["else", "closed"])
def test_a_dark_that_says_nothing_leaves_it_to_windows(
    kit: Kit, now: list[datetime], mains: Mains, says: Literal["else", "closed"]
) -> None:
    keeper = watching(kit, now, mains)
    mains.wrote = [says]
    mains.screen(0)
    settled()
    assert keeper.held() and mains.open == [1]  # the one from before the dark, which Windows may have dropped


def test_a_start_in_the_dark_with_the_lid_shut_is_nobodys_act(
    kit: Kit, now: list[datetime], mains: Mains
) -> None:
    mains.lit = mains.lid = 0  # she is started by the computer's own schedule, or again after a crash
    mains.wrote = [None]
    keeper = watching(kit, now, mains)
    settled()
    assert keeper.held() and look(kit, now, at(21, 1))


def test_a_request_refused_in_the_dark_is_not_said_to_be_held(
    kit: Kit, now: list[datetime], mains: Mains
) -> None:
    keeper = watching(kit, now, mains)
    mains.refuses, mains.wrote = True, ["program"]
    mains.screen(0)
    settled()
    assert not keeper.held() and mains.open == []
    mains.refuses = False
    assert look(kit, now, at(21, 1))


def test_a_request_refused_once_in_the_dark_is_asked_for_again(
    kit: Kit, now: list[datetime], mains: Mains
) -> None:
    keeper = watching(kit, now, mains)
    mains.refuses, mains.wrote = True, ["program"]
    mains.may_read.clear()
    mains.screen(0)
    assert mains.open == [1] and not keeper.held()
    mains.refuses = False
    mains.may_read.set()
    settled()
    assert keeper.held() and mains.open == [mains.told.count("taken")]


def test_a_screen_that_is_back_at_once_ends_the_asking(kit: Kit, now: list[datetime], mains: Mains) -> None:
    keeper = watching(kit, now, mains)
    mains.wrote = ["sleep"]
    mains.may_read.clear()
    mains.screen(0)
    assert mains.reads.wait(10)
    mains.screen(1)  # a key was touched
    mains.may_read.set()
    settled()
    assert keeper.held() and mains.open == [2]
    assert lasting(kit) == []  # nobody had put it to sleep, so nobody has to be back


def test_each_dark_has_a_meaning_of_its_own(kit: Kit, now: list[datetime], mains: Mains) -> None:
    keeper = watching(kit, now, mains)
    mains.wrote = ["program"]
    mains.screen(0)
    settled()
    mains.screen(1)
    assert keeper.held()
    mains.wrote = ["sleep"]
    mains.screen(0)
    settled()
    assert not keeper.held() and mains.open == []


@pytest.mark.parametrize(
    ("first", "dark", "lid_sleeps", "held"),
    [
        (1, True, True, False),
        (1, True, False, True),  # set to do nothing
        (0, True, True, True),  # it was shut from the start, beside a second screen
        (1, False, True, True),  # the dark comes after it, and tells
    ],
)
def test_a_lid_shut_over_a_dark_screen_is_a_wish_to_sleep(
    kit: Kit, now: list[datetime], mains: Mains, first: int, dark: bool, lid_sleeps: bool, held: bool
) -> None:
    mains.lid, mains.lid_sleeps, mains.wrote = first, lid_sleeps, ["program"]
    keeper = watching(kit, now, mains)
    if dark:
        mains.screen(0)
        settled()
    mains.shut()
    assert keeper.held() is held and mains.open == ([] if not held else [mains.told.count("taken")])
    mains.shut(1)  # opened again: with the screen dark still, nobody is back
    assert look(kit, now, at(21, 1)) is held


@pytest.mark.parametrize("answer", ["no", "ask"])
def test_without_a_yes_a_dark_screen_is_let_be(
    kit: Kit, now: list[datetime], mains: Mains, answer: str
) -> None:
    keeper = watching(kit, now, mains, answer)
    mains.wrote = ["sleep", "program"]
    mains.screen(0)
    mains.shut()
    settled()
    assert mains.told == [] and mains.wrote == ["sleep", "program"]  # nothing is taken and nothing read
    agree(kit)
    assert look(kit, now, at(21, 1)) and keeper.held()


def test_the_dark_waits_for_no_look(
    kit: Kit, now: list[datetime], mains: Mains, monkeypatch: pytest.MonkeyPatch
) -> None:
    watching(kit, now, mains)
    mains.wrote = ["program"]
    looking, go_on = threading.Event(), threading.Event()

    def slow(_daemon: Daemon) -> bool:
        looking.set()
        return go_on.wait(10)

    monkeypatch.setattr(keeping, "wanted", slow)
    one = threading.Thread(target=kit.daemon.awake.look, args=(kit.daemon,))
    one.start()
    assert looking.wait(10)
    began = time.monotonic()
    mains.screen(0)
    assert time.monotonic() - began < 5 and mains.told.count("taken") > 1
    settled()
    go_on.set()
    one.join(10)
    assert kit.daemon.awake.held()


def test_closing_ends_what_she_hears_and_holds_nothing_after_it(
    kit: Kit, now: list[datetime], mains: Mains, monkeypatch: pytest.MonkeyPatch
) -> None:
    keeper = watching(kit, now, mains)
    monkeypatch.setattr(keeping, "DARK_S", (0.0, 60.0))
    mains.wrote = [None]
    mains.screen(0)
    keeper.close()
    settled()  # at once, not after the minute
    keeper.look(kit.daemon)
    assert mains.open == [] and mains.hears == {}


def test_after_the_end_nobody_is_waited_for(
    kit: Kit, now: list[datetime], mains: Mains, monkeypatch: pytest.MonkeyPatch
) -> None:
    keeper = put_to_sleep(kit, now, mains)
    mains.screen(1)
    keeper.close()
    asked: list[Daemon] = []
    monkeypatch.setattr(keeping, "wanted", asked.append)
    [light] = lasting(kit)
    assert light.daemon  # the end of the program does not wait for it
    lasted(light)
    assert asked == []  # what she would look at is closed by then


def test_only_the_service_that_runs_hears_of_the_screen(
    mains: Mains, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    # a chore's test run opens one like this for itself: Windows would call into it when it is long gone
    assert mains.hears == {}
    monkeypatch.setenv("ATHENA_TWIN_POLL", "3600")
    with TestClient(create_app(daemon, token="t")):
        assert set(mains.hears) == {power.SCREEN, power.LID}
    assert mains.hears == {}


def test_a_computer_that_does_not_tell_of_its_screen_is_held_as_before(
    kit: Kit, now: list[datetime], mains: Mains, monkeypatch: pytest.MonkeyPatch
) -> None:
    def refuses(*_: object) -> None:
        raise OSError("not on this one")

    monkeypatch.setattr(power, "Watch", refuses)
    assert watching(kit, now, mains).held()


# --- what Windows writes of it ------------------------------------------------------------------------------


def written(*events: tuple[str, int]) -> str:
    """Windows' log of going to Modern Standby, as far as it is read: the time, to the second's fraction, and
    the reason."""
    return "".join(
        f"<Event><System><EventID>506</EventID><TimeCreated SystemTime='2030-01-03T{when}Z'/></System>"
        "<EventData><Data Name='LidOpenState'>true</Data>"
        f"<Data Name='Reason'>{why}</Data></EventData></Event>"
        for when, why in events
    )


DARK = datetime(2030, 1, 3, 5, 6, 34, 577000, UTC)


@pytest.mark.parametrize(
    ("events", "meant"),
    [
        ([], None),
        ([("05:06:34.5773124", 3)], "program"),
        ([("05:06:34.5773124", 12)], "screen"),
        ([("05:06:34.5773124", 15)], "sleep"),
        ([("05:06:34.5773124", 1)], "sleep"),
        ([("05:06:34.5773124", 11)], "sleep"),
        ([("05:06:34.5773124", 23)], "else"),
        ([("05:06:34.5773124", 58)], "else"),  # one Windows did not have yet
        ([("05:06:33.9000000", 12), ("05:06:34.5773124", 3)], "program"),  # the nearest
        ([("05:06:33.1000000", 15), ("05:06:34.5773124", 28)], "sleep"),  # a hand's, wherever it stands
        ([("05:06:34.5773124", 16777220)], None),  # up for a moment, and back
    ],
)
def test_what_windows_wrote_says_what_the_dark_meant(
    monkeypatch: pytest.MonkeyPatch, events: list[tuple[str, int]], meant: power.WhyDark | None
) -> None:
    asked: list[datetime] = []

    def log(since: datetime, until: datetime) -> str:
        asked.extend((since, until))
        return written(*events)

    monkeypatch.setattr(power, "_written", log)
    monkeypatch.setattr(power, "_sleeps", lambda _: True)
    assert power.why_dark(DARK, timedelta(seconds=3)) == meant
    assert asked == [DARK - timedelta(seconds=3), DARK + timedelta(seconds=3)]


@pytest.mark.parametrize("reason", [1, 14, 15])
def test_a_button_or_a_lid_set_to_something_else_is_no_wish_to_sleep(
    monkeypatch: pytest.MonkeyPatch, reason: int
) -> None:
    monkeypatch.setattr(power, "_written", lambda *_: written(("05:06:34.5773124", reason)))
    monkeypatch.setattr(power, "_sleeps", lambda _: False)
    assert power.why_dark(DARK, timedelta(seconds=3)) == "screen"


def test_every_reason_windows_has_is_known_or_nobodys(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(power, "_sleeps", lambda _: True)
    known: dict[power.WhyDark, list[int]] = {
        "sleep": [
            1,
            7,
            11,
            14,
            15,
        ],  # the power button, Sleep in a menu (two ways), the sleep button, the lid
        "program": [3],
        "screen": [5, 12, 21, 28, 52],  # lit up for the plug and off again (two), nobody there (three)
        "else": [0, 2, 6, 23, 53, 55, 58],
    }
    for meant, reasons in known.items():
        assert {reason: power._meant(reason) for reason in reasons} == dict.fromkeys(reasons, meant)


@pytest.mark.parametrize(
    ("name", "written_as"),
    [
        (power.SCREEN, "6fe69556-704a-47a0-8f24-c28d936fda47"),  # GUID_CONSOLE_DISPLAY_STATE
        (power.LID, "ba3e0f4d-b817-4094-a2d1-d56379e6a0f3"),  # GUID_LIDSWITCH_STATE_CHANGE
        (power._BUTTONS, "4f971e89-eebd-4455-a8de-9e59040e7347"),  # SUB_BUTTONS, as powercfg lists them
        (power._SHUT, "5ca83367-6e45-459f-a27b-476b1d01c936"),  # LIDACTION
        (power._POWER, "7648efa3-dd9c-4e3e-b566-50f929386280"),  # PBUTTONACTION
        (power._SLEEP, "96996bc0-ad50-47ec-923b-6f41874dd9eb"),  # SBUTTONACTION
    ],
)
def test_the_names_are_those_of_windows(name: power.Name, written_as: str) -> None:
    assert bytes(power._guid(name)) == uuid.UUID(written_as).bytes_le


on_windows = pytest.mark.skipif(sys.platform != "win32", reason="these calls are Windows' own")


def instead_of_windows(monkeypatch: pytest.MonkeyPatch, library: object) -> None:
    real = ctypes.WinDLL
    monkeypatch.setattr(ctypes, "WinDLL", lambda name: library if name == "powrprof" else real(name))


@on_windows
@pytest.mark.parametrize(("reason", "act"), [(1, power._POWER), (14, power._SLEEP), (15, power._SHUT)])
@pytest.mark.parametrize("plugged", [True, False])
@pytest.mark.parametrize(
    ("set_to", "meant"),
    [(0, "screen"), (1, "sleep"), (2, "sleep"), (3, "sleep"), (4, "screen"), (None, "sleep")],
)
def test_what_the_lid_or_a_button_is_set_to_is_read_as_the_computer_runs_now(
    monkeypatch: pytest.MonkeyPatch,
    reason: int,
    act: power.Name,
    plugged: bool,
    set_to: int | None,
    meant: power.WhyDark,
) -> None:
    class Settings:
        """Only the one that counts is set so, and the others the other way."""

        def PowerGetActiveScheme(self, _root: None, scheme: Any) -> int:
            return 0

        def _read(self, on_mains: bool, group: Any, setting: Any, value: Any) -> int:
            asked = bytes(group._obj) + bytes(setting._obj)
            this = asked == bytes(power._guid(power._BUTTONS)) + bytes(power._guid(act))
            if this and on_mains is plugged:
                value._obj.value = set_to or 0
                return 0 if set_to is not None else 2  # not to be read: taken for a yes
            value._obj.value = 1 if meant == "screen" else 0
            return 0

        def PowerReadACValueIndex(self, _root: None, _scheme: Any, *which: Any) -> int:
            return self._read(True, *which)

        def PowerReadDCValueIndex(self, _root: None, _scheme: Any, *which: Any) -> int:
            return self._read(False, *which)

    instead_of_windows(monkeypatch, Settings())
    monkeypatch.setattr(power, "plugged_in", lambda: plugged)
    monkeypatch.setattr(power, "_written", lambda *_: written(("05:06:34.5773124", reason)))
    assert power.why_dark(DARK, timedelta(seconds=3)) == meant


@on_windows
def test_the_log_is_asked_for_the_seconds_around_the_dark(monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[tuple[list[str], dict[str, Any]]] = []
    answers: list[int | Exception] = [0, 5, subprocess.TimeoutExpired("wevtutil", 5)]

    def run(args: list[str], **how: Any) -> Any:
        asked.append((args, how))
        code = answers.pop(0)
        if isinstance(code, Exception):
            raise code
        return subprocess.CompletedProcess(args, code, written(("05:06:34.5773124", 3)).encode(), b"")

    monkeypatch.setattr(power, "_written", WRITTEN)
    monkeypatch.setattr(subprocess, "run", run)
    assert power.why_dark(DARK, timedelta(seconds=3)) == "program"
    [(args, how)] = asked
    program, command, log, query = args[:4]
    assert Path(program).is_file() and Path(program).name == "wevtutil.exe"
    assert (command, log) == ("qe", "System")
    for part in (
        "@Name='Microsoft-Windows-Kernel-Power'",
        "EventID=506 ",
        "@SystemTime>='2030-01-03T05:06:31.577Z'",
        "@SystemTime<='2030-01-03T05:06:37.577Z'",
    ):
        assert part in query
    assert how["timeout"] <= 5  # in the dark there are only seconds
    for _ in range(2):  # it refuses, or takes too long
        with pytest.raises(OSError):
            power.why_dark(DARK, timedelta(seconds=3))


class Notifications:
    """Windows keeps only the address of what it is to call."""

    def __init__(self) -> None:
        self.kept: dict[int, int] = {}
        self.refuses = False

    def PowerSettingRegisterNotification(self, _what: Any, _how: int, asked: Any, handle: Any) -> int:
        handle._obj.value = 7
        self.kept[7] = asked._obj.Callback
        return 0

    def PowerSettingUnregisterNotification(self, handle: Any) -> int:
        if self.refuses:
            return 6
        del self.kept[handle.value]
        return 0

    def tell(self, state: int) -> int:
        how = ctypes.WINFUNCTYPE(ctypes.c_uint32, ctypes.c_void_p, ctypes.c_uint32, ctypes.c_void_p)
        told = power._Told(power._guid(power.SCREEN), 4, state)
        return how(self.kept[7])(None, 0x8013, ctypes.addressof(told))


@pytest.fixture
def windows(monkeypatch: pytest.MonkeyPatch) -> Notifications:
    library = Notifications()
    instead_of_windows(monkeypatch, library)
    monkeypatch.setattr(power, "_listen", LISTEN)
    monkeypatch.setattr(power, "_CALLED", {})
    return library


@on_windows
def test_an_error_in_what_is_heard_goes_into_the_log_not_into_windows(
    windows: Notifications, caplog: pytest.LogCaptureFixture
) -> None:
    def fails(_state: int) -> None:
        raise ValueError("not this one")

    watch = power.Watch(power.SCREEN, fails)
    assert windows.tell(0) == 0 and "was not taken in (ValueError)" in caplog.text
    watch.close()


@on_windows
def test_what_windows_calls_into_lives_until_it_is_ended(windows: Notifications) -> None:
    class Hears:
        def __call__(self, state: int) -> None:
            heard.append(state)

    heard: list[int] = []
    hears = Hears()
    alive = weakref.ref(hears)
    watch = power.Watch(power.SCREEN, hears)
    ends = watch._end
    del watch, hears  # nobody keeps it, and nobody ended it
    gc.collect()
    assert alive() is not None
    assert windows.tell(0) == 0 and heard == [0]
    assert ends is not None
    windows.refuses = True
    ends()
    gc.collect()
    assert alive() is not None  # it may still be called
    windows.refuses = False
    ends()
    del ends
    gc.collect()
    assert windows.kept == {} and alive() is None


@pytest.mark.skipif(sys.platform != "win32", reason="the screen, the lid and the log are Windows' own")
def test_windows_tells_of_its_screen_and_its_log_can_be_read(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(power, "_listen", LISTEN)
    monkeypatch.setattr(power, "_written", WRITTEN)
    told, heard = list[int](), threading.Event()

    def hear(state: int) -> None:
        told.append(state)
        heard.set()

    watch = power.Watch(power.SCREEN, hear)
    assert heard.wait(10) and told[0] in (0, 1, 2)
    watch.close()
    watch.close()  # once more does nothing
    assert power.why_dark(datetime(2001, 1, 1, tzinfo=UTC), timedelta(seconds=3)) is None  # before this log
    assert power.lid_sleeps() in (True, False)


# --- the routes -----------------------------------------------------------------------------------------


def test_the_answer_is_asked_for_and_kept(client: TestClient, daemon: Daemon, mains: Mains) -> None:
    assert client.get("/standing").json()["awake"] == {"available": True, "plugged": True, "held": False}
    said = client.post("/standing/awake", json={"agree": True}).json()["awake"]
    assert said["answer"] == "yes" and daemon.usage.params.get("keep_awake") == "yes"
    assert client.post("/standing/awake", json={"agree": False}).json()["awake"]["answer"] == "no"
    assert client.post("/standing/awake", json={"agree": "yes"}).status_code == 400


def test_a_computer_that_cannot_be_asked_says_so(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(power, "PLATFORM", "darwin")
    assert client.get("/standing").json()["awake"]["available"] is False
    refused = client.post("/standing/awake", json={"agree": True})
    assert refused.status_code == 400 and "cannot keep this computer awake" in refused.json()["reason"]


# --- what the morning says -------------------------------------------------------------------------------


def slept(kit: Kit, now: list[datetime], since: datetime, until: datetime, why: Any = "slept") -> None:
    now[0] = until
    kit.daemon.runs.woke(since, until, why)


def told(kit: Kit, space: str | None = None) -> NightReport:
    return kit.daemon.runs.view(space or kit.space)["last_night"]


def test_a_night_the_computer_slept_through_says_how_long_it_was(
    kit: Kit, now: list[datetime], mains: Mains
) -> None:
    kit.road["goals"].append(goal("g2", "The next one"))
    look(kit, now, at(23))
    ended(kit)
    slept(kit, now, at(4, 58, 4), at(7, 33, 4))
    report = told(kit)
    assert len(report["runs"]) == 1
    assert report["gaps"] == [
        {"since": clock.iso(at(4, 58, 4)), "until": clock.iso(at(7, 33, 4)), "why": "slept"}
    ]
    assert (report["lost_min"], report["night_min"]) == (122, 540)  # what fell after seven is not the night's


@pytest.mark.parametrize(
    ("plugged", "answer", "why"), [(True, "yes", "kept"), (False, "yes", "battery"), (True, "no", "slept")]
)
def test_the_report_says_what_let_it_sleep(
    kit: Kit, now: list[datetime], mains: Mains, plugged: bool, answer: str, why: str
) -> None:
    agree(kit, answer)
    mains.plugged = plugged
    look(kit, now, at(21, 59))
    mains.plugged = not plugged  # what is so after waking says nothing of the night
    look(kit, now, at(7, 0, 4))
    slept(kit, now, at(22), at(7, 0, 4))
    assert [gap["why"] for gap in told(kit)["gaps"]] == [why]


def minutes(kit: Kit, now: list[datetime], awake: list[float], n: int) -> None:
    """She looks once in each, and the computer is awake. The wall clock is set right a little each time."""
    for _ in range(n):
        now[0] += timedelta(seconds=60.02)
        awake[0] += 60
        kit.daemon.awake.look(kit.daemon)


@pytest.mark.parametrize(
    ("meant", "after_min", "why"),
    [
        ("program", 0, "screen"),
        ("program", 10, "kept"),  # it slept ten minutes after that: this is not why
        ("screen", 0, "kept"),
        ("else", 0, "kept"),
        ("sleep", 0, "put"),
        ("sleep", 10, "put"),  # it had woken by itself for a while
    ],
)
def test_the_report_says_what_the_dark_before_a_sleep_meant(
    kit: Kit,
    now: list[datetime],
    awake: list[float],
    mains: Mains,
    meant: power.WhyDark,
    after_min: int,
    why: str,
) -> None:
    keeper = watching(kit, now, mains)
    now[0] = at(22)
    mains.wrote = [meant]
    mains.screen(0)
    settled()
    minutes(kit, now, awake, after_min)
    fell = now[0]
    now[0] = at(6, 0, 4)
    mains.screen(1)
    keeper.look(kit.daemon)  # how it stands after waking says nothing of the night
    slept(kit, now, fell, at(6, 0, 4))
    assert [gap["why"] for gap in told(kit)["gaps"]] == [why]


@pytest.mark.parametrize(("meant", "why"), [("program", "screen"), ("sleep", "put")])
def test_a_cause_read_only_after_the_sleep_counts_for_it(
    kit: Kit, now: list[datetime], awake: list[float], mains: Mains, meant: power.WhyDark, why: str
) -> None:
    watching(kit, now, mains)
    now[0] = at(22)
    mains.wrote = [meant]
    mains.may_read.clear()
    mains.screen(0)
    assert mains.reads.wait(10)
    now[0] = at(6, 0, 4)  # it fell asleep before she had read it
    mains.may_read.set()
    settled()
    slept(kit, now, at(22), at(6, 0, 4))
    assert [gap["why"] for gap in told(kit)["gaps"]] == [why]


def test_a_long_task_around_the_sleep_hides_nothing(
    kit: Kit, now: list[datetime], awake: list[float], mains: Mains
) -> None:
    """The routine host asks when its round is over, and a routine may work for hours in it."""
    keeper = watching(kit, now, mains)
    now[0] = at(22)
    mains.plugged = False
    keeper.look(kit.daemon)
    mains.plugged = True
    minutes(kit, now, awake, 5)
    mains.wrote = ["program"]
    mains.screen(0)
    settled()
    now[0] = at(2, 0, 4)
    mains.screen(1)
    minutes(kit, now, awake, 120)
    slept(kit, now, at(22), now[0])
    assert [gap["why"] for gap in told(kit)["gaps"]] == ["screen"]


def test_a_night_nobody_was_there_for_is_told_where_work_waited(
    kit: Kit, now: list[datetime], mains: Mains
) -> None:
    idle = kit.project("Nothing queued", goals=[goal("z", "Later", status="proposed")])
    slept(kit, now, at(20), at(8, 0, 4), "stopped")
    report = told(kit)
    assert report["runs"] == [] and "problem" not in report
    assert [gap["why"] for gap in report["gaps"]] == ["stopped"]
    assert report["lost_min"] == report["night_min"] == 540
    assert "last_night" not in kit.daemon.runs.view(idle)


@pytest.mark.parametrize("left", ["nothing", "past the night's number", "no program", "no room till morning"])
def test_a_sleep_that_took_no_work_is_not_blamed(
    kit: Kit, now: list[datetime], mains: Mains, monkeypatch: pytest.MonkeyPatch, left: str
) -> None:
    kit.daemon.usage.params.set("night_max_runs", 1 if left == "past the night's number" else 2)
    if left != "nothing":
        kit.road["goals"].append(goal("g2", "The next one"))
    if left == "no room till morning":
        full = Reading((Window("session", "Session", 95.0, 5 * 3600, at(9, 0, 4)),))
        monkeypatch.setattr(kit.daemon.runs._readings, "_read", lambda *_: full)
    look(kit, now, at(23))
    ended(kit)
    if left == "nothing":
        look(kit, now, at(23, 30))  # there is no more for her tonight
    elif left == "no program":
        kit.fakes.missing.add("claude_code")
    slept(kit, now, at(2, 0, 4), at(6, 0, 4))
    assert "gaps" not in told(kit) and len(told(kit)["runs"]) == (left != "no room till morning")


@pytest.mark.parametrize("how", ["going", "closed"])
def test_a_run_the_sleep_or_the_closing_broke_off_was_work(
    kit: Kit, now: list[datetime], mains: Mains, tmp_path: Path, how: str
) -> None:
    kit.daemon.usage.params.set("night_max_runs", 1)  # nothing more would start: this run is all there is
    kit.fakes.set("claude_code", files={}, hang=str(tmp_path / "pids"))
    look(kit, now, at(23))
    if how == "closed":
        now[0] = at(0, 0, 4) - timedelta(seconds=5)  # it is written down before her last sign of life
        kit.daemon.runs.shutdown()
        slept(kit, now, at(0, 0, 4), at(6, 0, 4), "stopped")
    else:
        slept(kit, now, at(0, 0, 4), at(6, 0, 4))
        kit.daemon.runs.shutdown()
    assert told(kit)["lost_min"] == 360


def test_two_sleeps_add_up_and_a_nap_or_a_day_says_nothing(
    kit: Kit, now: list[datetime], mains: Mains
) -> None:
    slept(kit, now, at(12), at(13))
    slept(kit, now, at(21, 50), at(22, 4))  # four minutes of the night
    assert "last_night" not in kit.daemon.runs.view(kit.space)
    slept(kit, now, at(23), at(0, 0, 4))
    slept(kit, now, at(2, 0, 4), at(2, 30, 4))
    report = told(kit)
    assert (len(report["gaps"]), report["lost_min"]) == (2, 90)
    now[0] = at(22, 1, 4)  # the next night has begun
    assert "last_night" not in kit.daemon.runs.view(kit.space)


def test_waking_tells_the_runs(kit: Kit, now: list[datetime], mains: Mains) -> None:
    def no_engine() -> Any:
        raise EngineError("none in this test")

    make: Callable[[], Any] = no_engine
    now[0] = at(7, 33, 4)
    Host(kit.daemon, make).woke(at(4, 58, 4), at(7, 33, 4), "slept")
    assert told(kit)["lost_min"] == 122
