"""The computer kept awake while Athena works (ADR 0103): asked once, held only on mains and only while there
is work, let go at once, and what the last night's report says of the time in which nothing could run."""

from __future__ import annotations

import sys
from collections.abc import Callable
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock, power
from athena.app import Daemon
from athena.contracts import AppEvent, NightReport
from athena.engine import EngineError
from athena.routines.host import Host
from athena.runs import night as nights
from athena.standing import night as standing
from athena.standing.awake import Keeper
from athena.usage.readers import Reading, Window
from runs_kit import Kit, git, goal, kit

__all__ = ["kit"]

ASK = power._ask  # the real one, before a test's guard replaces it


def at(hour: int, minute: int = 0, day: int = 3) -> datetime:
    return datetime(2030, 1, day, hour, minute).astimezone()  # this computer's clock, as the night goes by it


class Mains:
    """The computer's power as a test sets it, and what was asked of it."""

    def __init__(self) -> None:
        self.plugged, self.refuses = True, False
        self.held: list[str] = []
        self.told: list[str] = []  # each request taken and ended, in order


@pytest.fixture
def mains(monkeypatch: pytest.MonkeyPatch) -> Mains:
    found = Mains()

    class Request:
        def __init__(self, why: str) -> None:
            if found.refuses:
                raise OSError("refused")
            self._why = why
            found.held.append(why)
            found.told.append("taken")

        def close(self) -> None:
            found.held.remove(self._why)
            found.told.append("ended")

    monkeypatch.setattr(power, "PLATFORM", "win32")
    monkeypatch.setattr(power, "plugged_in", lambda: found.plugged)
    monkeypatch.setattr(power, "Request", Request)
    return found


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
