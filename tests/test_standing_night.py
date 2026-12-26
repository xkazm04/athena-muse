"""LIFECYCLE.md, 5 and 6: an open-ended project with night work keeps Athena in the tray, as a schedule
does. The roadmap and the adopted folder are the `openwork` package's; here they are faked at its two
calls, and the project's life at the list that carries it."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import Roadmap
from athena.openwork import store as openwork
from athena.runs.store import Run, RunTable
from athena.standing import night
from standing_kit import kept_project


def road(*goals: tuple[str, str], **over: Any) -> Roadmap:
    """A roadmap whose goals are (priority, status), with two priorities, an agent and the consent."""
    out: dict[str, Any] = {
        "priorities": [{"id": "p1", "title": "First"}, {"id": "p2", "title": "Second"}],
        "goals": [
            {"id": f"g{n}", "priority": p, "title": "G", "done_when": "done", "status": s}
            for n, (p, s) in enumerate(goals)
        ],
        "autonomy": "written",
        "containment": "none",
        "agents": ["claude_code"],
        "checks": [],
        "unsandboxed_agreed": True,
    }
    return out | over  # type: ignore[return-value]


@pytest.mark.parametrize(
    ("given", "can"),
    [
        (road(("p1", "queued")), True),
        (road(("p2", "queued"), autonomy="approves"), True),
        (road(("p1", "proposed")), False),  # written: only what the person queued
        (road(("p1", "proposed"), autonomy="approves"), False),  # it waits for their yes
        (road(("p1", "proposed"), autonomy="picks"), True),
        (road(("p2", "proposed"), autonomy="picks"), False),  # not of the first priority
        (road(("p1", "done"), ("p1", "review"), ("p1", "failed"), autonomy="picks"), False),
        (road(("p1", "queued"), agents=[]), False),
        (road(("p1", "queued"), unsandboxed_agreed=False), False),
        (road(("p1", "queued"), unsandboxed_agreed=False, containment="sandbox"), True),
    ],
)
def test_what_a_night_run_could_start_on(given: Roadmap, can: bool) -> None:
    assert night.waiting_work(given) is can


class Open:
    """Open-ended projects as `openwork` will answer for them."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, daemon: Daemon) -> None:
        self.roads: dict[str, Roadmap] = {}
        self.folders: dict[str, Path] = {}
        real = daemon.spaces.list

        def listed() -> Any:
            return [dict(s, life="open") if s["id"] in self.roads else s for s in real()]

        monkeypatch.setattr(daemon.spaces, "list", listed)
        monkeypatch.setattr(openwork, "roadmap", lambda _, space: self.roads[space])
        monkeypatch.setattr(openwork, "folder_of", lambda _, space: self.folders.get(space))

    def project(self, daemon: Daemon, given: Roadmap, *, folder: bool = True) -> str:
        space = kept_project(daemon, "A repository")
        self.roads[space] = given
        if folder:
            self.folders[space] = Path("repo")
        return space


def test_an_open_project_with_night_work_is_counted_and_said(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    kept_project(daemon)  # static: no roadmap is asked for
    opened = Open(monkeypatch, daemon)
    assert night.projects(daemon) == 0
    space = opened.project(daemon, road(("p1", "queued")))
    opened.project(daemon, road(("p1", "done")))
    opened.project(daemon, road(("p1", "queued")), folder=False)  # never adopted: no run starts
    said = client.get("/standing").json()
    assert said.pop("awake")["held"] is False  # nobody has said she may (test_awake.py)
    assert said == {"active": 0, "night": 1, "backstop": {"available": False, "registered": False}}
    daemon.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (space,))
    assert night.projects(daemon) == 0


def test_where_no_run_would_start_she_is_not_kept_on_unless_one_is_going(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    opened = Open(monkeypatch, daemon)
    space = opened.project(daemon, road(("p1", "queued")))
    daemon.usage.params.set("night_until_hour", 22)  # starts when it ends: the night never opens
    assert night.projects(daemon) == 0
    daemon.usage.params.set("night_until_hour", 7)
    monkeypatch.setattr(daemon.settings, "local_only", lambda: True)  # no agent may run
    assert night.projects(daemon) == 0
    opened.roads[space] = road(("p1", "running"), agents=[])
    assert night.projects(daemon) == 1  # closing would end the run


def test_the_tray_stays_only_for_a_goal_the_night_host_would_take(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    opened = Open(monkeypatch, daemon)
    space = opened.project(daemon, road(("p1", "proposed"), autonomy="picks"))
    assert night.projects(daemon) == 1
    # a run has worked that goal already (stopped or declined): the host will not take it again
    worked = Run("agrun_1", space, "stopped", "2026-12-20T23:00:00Z", None, body={"goal": "g0"}, place={})
    RunTable(daemon.store).insert(worked)
    assert night.projects(daemon) == 0
    # one whose run waits for the signature is passed over too, even queued again
    opened.roads[space] = road(("p1", "queued"))
    assert night.projects(daemon) == 1
    held = Run("agrun_2", space, "review", "2026-12-21T23:00:00Z", None, body={"goal": "g0"}, place={})
    RunTable(daemon.store).insert(held)
    assert night.projects(daemon) == 0
    daemon.store.run("DELETE FROM agent_runs WHERE id = 'agrun_2'")
    # in a sandbox the host cannot start Claude Code, which has none; Codex it can
    opened.roads[space] = road(("p1", "queued"), containment="sandbox")
    assert night.projects(daemon) == 0
    opened.roads[space]["agents"] = ["claude_code", "codex"]
    assert night.projects(daemon) == 1


def test_a_roadmap_that_cannot_be_read_does_not_stop_the_answer(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    opened = Open(monkeypatch, daemon)
    space = opened.project(daemon, road(("p1", "queued")))
    opened.project(daemon, road(("p1", "queued")))
    del opened.roads[space]["agents"]
    assert client.get("/standing").json()["night"] == 1
