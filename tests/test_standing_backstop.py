"""LIFECYCLE.md, 5 and 6: the Windows Task Scheduler entry is made only on a yes, follows the schedules and
the night work and goes when there is neither. No test runs `schtasks`: a fake stands in for it."""

from __future__ import annotations

import xml.etree.ElementTree as ET
from pathlib import Path

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.routines.host import Host
from athena.server import create_app
from athena.standing import backstop, schedules
from browser_kit import ORIGIN
from conftest import TOKEN
from standing_kit import Lister, Open, Tasks, road, schedule, static_project

EXE = "C:\\Apps\\Athena & co\\athena-desktop.exe"
NS = {"t": "http://schemas.microsoft.com/windows/2004/02/mit/task"}


@pytest.fixture
def tasks(monkeypatch: pytest.MonkeyPatch) -> Tasks:
    fake = Tasks()
    monkeypatch.setattr(backstop, "RUNNER", fake)
    monkeypatch.setattr(backstop, "PLATFORM", "win32")
    monkeypatch.setenv(backstop.SHELL_ENV, EXE)
    return fake


@pytest.fixture
def at_home(tmp_path: Path) -> Daemon:
    return Daemon.open(tmp_path / "data")


def web(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})


def add(client: TestClient, space: str, **extra: object) -> str:
    made = client.post(f"/spaces/{space}/schedules", json=schedule(ORIGIN, **extra))
    assert made.status_code == 200, made.text
    return str(made.json()["routine"]["id"])


def test_nothing_is_made_before_a_yes(at_home: Daemon, tasks: Tasks) -> None:
    client = web(at_home)
    space = static_project(at_home, ORIGIN)
    add(client, space)
    Host(at_home, Lister).tick()
    assert tasks.calls == []
    assert client.get("/standing").json()["backstop"] == {"available": True, "registered": False}
    said = client.post("/standing/backstop", json={"agree": False}).json()
    assert said["backstop"] == {"available": True, "registered": False, "answer": "no"}
    add(client, space, name="Another")
    assert tasks.calls == []


def test_a_yes_makes_it_and_it_goes_with_the_last_schedule(at_home: Daemon, tasks: Tasks) -> None:
    client = web(at_home)
    space = static_project(at_home, ORIGIN)
    first = add(client, space, at="07:30")
    said = client.post("/standing/backstop", json={"agree": True}).json()
    assert said["backstop"] == {"available": True, "registered": True, "answer": "yes"}
    assert tasks.calls[-1][:3] == ["/Create", "/TN", "Athena\\Schedules"] and tasks.calls[-1][-1] == "/F"
    second = add(client, space, name="Often", every_minutes=45)
    assert tasks.verbs() == ["/Create", "/Create"]  # made again when the times change
    client.delete(f"/routines/{second}")
    client.delete(f"/routines/{first}")
    assert tasks.xml is None and tasks.verbs()[-2:] == ["/Query", "/Delete"]
    assert client.get("/standing").json()["backstop"] == {"available": True, "registered": False}


def test_it_follows_a_pause_and_comes_back(at_home: Daemon, tasks: Tasks) -> None:
    client = web(at_home)
    space = static_project(at_home, ORIGIN)
    routine = add(client, space)
    client.post("/standing/backstop", json={"agree": True})
    client.patch(f"/routines/{routine}", json={"state": "paused"})
    host = Host(at_home, Lister)
    host.tick()
    assert tasks.xml is None
    assert client.get("/standing").json()["backstop"]["answer"] == "yes"  # the schedule is still there
    client.patch(f"/routines/{routine}", json={"state": "on"})
    host.tick()
    assert tasks.xml is not None
    before = len(tasks.calls)
    host.tick()
    assert len(tasks.calls) == before  # nothing changed, nothing run
    host.on_start()
    assert tasks.verbs()[-1] == "/Create"  # made anew at start: it may have been removed by hand


def test_an_erased_project_takes_the_entry_with_it(at_home: Daemon, tasks: Tasks) -> None:
    client = web(at_home)
    space = static_project(at_home, ORIGIN)
    add(client, space)
    client.post("/standing/backstop", json={"agree": True})
    at_home.spaces.erase(space)
    Host(at_home, Lister).tick()
    assert tasks.xml is None and at_home.settings.get(backstop.ANSWER_KEY) == ""


def test_the_entry_starts_the_app_hidden_at_the_times_the_schedules_have(
    at_home: Daemon, tasks: Tasks
) -> None:
    client = web(at_home)
    space = static_project(at_home, ORIGIN)
    add(client, space, at="18:00")
    add(client, space, name="B", at="07:30")
    add(client, space, name="C", every_minutes=45)
    add(client, space, name="D", every_minutes=600)
    client.post("/standing/backstop", json={"agree": True})
    assert tasks.xml is not None
    root = ET.fromstring(tasks.xml.replace('encoding="UTF-16"', 'encoding="UTF-8"').encode())
    starts = [e.text for e in root.findall("t:Triggers/t:CalendarTrigger/t:StartBoundary", NS)]
    assert starts == ["2026-01-01T07:30:00", "2026-01-01T18:00:00"]
    every = [e.text for e in root.findall("t:Triggers/t:TimeTrigger/t:Repetition/t:Interval", NS)]
    assert every == ["PT45M"]
    assert root.findtext("t:Actions/t:Exec/t:Command", namespaces=NS) == EXE
    assert root.findtext("t:Actions/t:Exec/t:Arguments", namespaces=NS) == "--background"
    assert root.findtext("t:Principals/t:Principal/t:RunLevel", namespaces=NS) == "LeastPrivilege"


def starts(tasks: Tasks) -> list[str]:
    """The times of day the entry wakes her."""
    assert tasks.xml is not None
    root = ET.fromstring(tasks.xml.replace('encoding="UTF-16"', 'encoding="UTF-8"').encode())
    found = root.findall("t:Triggers/t:CalendarTrigger/t:StartBoundary", NS)
    return [(e.text or "")[11:16] for e in found]


def test_night_work_alone_is_offered_and_wakes_her_as_the_night_begins(
    at_home: Daemon, tasks: Tasks, monkeypatch: pytest.MonkeyPatch
) -> None:
    client = web(at_home)
    opened = Open(monkeypatch, at_home)
    space = opened.project(at_home, road(("p1", "queued")))
    assert client.get("/standing").json()["night"] == 1 and tasks.calls == []  # nothing before a yes
    said = client.post("/standing/backstop", json={"agree": True}).json()
    assert said["backstop"] == {"available": True, "registered": True, "answer": "yes"}
    assert starts(tasks) == ["22:00"]
    host = Host(at_home, Lister)
    # nothing left to run: the entry goes, and the yes stays with the project
    opened.roads[space] = road(("p1", "done"))
    host.tick()
    assert tasks.xml is None and at_home.settings.get(backstop.ANSWER_KEY) == "yes"
    opened.roads[space] = road(("p1", "queued"))
    at_home.usage.params.set("night_from_hour", 23)
    host.tick()
    assert starts(tasks) == ["23:00"]
    # with no open-ended project and no schedule left, the yes is forgotten too
    at_home.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (space,))
    host.tick()
    assert tasks.xml is None and at_home.settings.get(backstop.ANSWER_KEY) == ""


def test_schedules_and_the_night_share_one_entry(
    at_home: Daemon, tasks: Tasks, monkeypatch: pytest.MonkeyPatch
) -> None:
    client = web(at_home)
    opened = Open(monkeypatch, at_home)
    opened.project(at_home, road(("p1", "queued")))
    routine = add(client, static_project(at_home, ORIGIN), at="07:30")
    client.post("/standing/backstop", json={"agree": True})
    assert starts(tasks) == ["07:30", "22:00"]
    client.delete(f"/routines/{routine}")
    assert starts(tasks) == ["22:00"]
    assert client.get("/standing").json()["backstop"]["answer"] == "yes"


def test_many_times_of_day_become_one_interval() -> None:
    many = [{"at": f"{h:02d}:{m:02d}", "cadence_s": 86400} for h in range(21) for m in (0, 30)]
    xml = backstop.task_xml("a.exe", many)  # type: ignore[arg-type]
    assert "CalendarTrigger" not in xml and "PT15M" in xml


def test_what_windows_refuses_is_said_and_not_tried_every_tick(at_home: Daemon, tasks: Tasks) -> None:
    client = web(at_home)
    space = static_project(at_home, ORIGIN)
    add(client, space)
    tasks.refuse = True
    said = client.post("/standing/backstop", json={"agree": True}).json()["backstop"]
    assert said["registered"] is False and "Access is denied" in said["problem"]
    assert said["problem_code"]["code"] == "standing.backstop.refused"
    tried = len(tasks.calls)
    Host(at_home, Lister).tick()
    assert len(tasks.calls) == tried


def test_without_the_desktop_app_nothing_is_offered_or_touched(
    at_home: Daemon, tasks: Tasks, monkeypatch: pytest.MonkeyPatch
) -> None:
    client = web(at_home)
    space = static_project(at_home, ORIGIN)
    add(client, space)
    monkeypatch.delenv(backstop.SHELL_ENV)
    assert client.get("/standing").json()["backstop"] == {"available": False, "registered": False}
    refused = client.post("/standing/backstop", json={"agree": True})
    assert refused.status_code == 400 and "not available" in refused.json()["reason"]
    Host(at_home, Lister).tick()
    assert tasks.calls == [] and schedules.held(at_home) == 1


# --- one entry for each copy of Athena (ADR NEXT-wpa) --------------------------------------------------


@pytest.mark.parametrize("identity", [None, "", "ai.athena.meta"])
def test_a_development_copy_keeps_the_name_the_entry_always_had(
    at_home: Daemon, tasks: Tasks, monkeypatch: pytest.MonkeyPatch, identity: str | None
) -> None:
    if identity is not None:
        monkeypatch.setenv("ATHENA_IDENTITY", identity)
    client = web(at_home)
    add(client, static_project(at_home, ORIGIN))
    client.post("/standing/backstop", json={"agree": True})
    assert tasks.calls[-1][:3] == ["/Create", "/TN", "Athena\\Schedules"]


def test_an_installed_copy_has_an_entry_of_its_own(
    at_home: Daemon, tasks: Tasks, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ATHENA_IDENTITY", "ai.athena.desktop")
    client = web(at_home)
    routine = add(client, static_project(at_home, ORIGIN))
    client.post("/standing/backstop", json={"agree": True})
    client.delete(f"/routines/{routine}")
    assert tasks.verbs() == ["/Create", "/Query", "/Delete"]
    assert {c[2] for c in tasks.calls} == {"Athena\\Schedules ai.athena.desktop"}
    assert backstop.task_name("a b\\c&d") == "Athena\\Schedules a-b-c-d"


def test_the_uninstaller_takes_away_only_the_entry_that_starts_its_program(tasks: Tasks) -> None:
    who = "ai.athena.desktop"
    assert backstop.forget(EXE, who) is False  # there is none
    tasks.xml = backstop.task_xml("D:\\Another\\Athena.exe", [])
    assert backstop.forget(EXE, who) is False and tasks.xml is not None
    tasks.xml = backstop.task_xml(EXE, [])
    assert backstop.forget(EXE.upper(), who) is True and tasks.xml is None
    assert {c[2] for c in tasks.calls} == {"Athena\\Schedules ai.athena.desktop"}


def test_a_program_whose_name_the_console_cannot_write_is_still_known(
    tasks: Tasks, monkeypatch: pytest.MonkeyPatch
) -> None:
    # schtasks prints the letters its console lacks as others: the path is compared as it would print it
    monkeypatch.setattr(backstop, "_as_said", lambda text: text.replace("ž", "z").replace("ع", "?"))
    exe = "C:\\Users of ž ع\\Athena.exe"
    tasks.xml = backstop.task_xml(exe, []).replace("ž", "z").replace("ع", "?")
    assert backstop.forget(exe, "ai.athena.desktop") is True and tasks.xml is None
