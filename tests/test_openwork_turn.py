"""A chat turn in an open-ended project reads its roadmap (LIFECYCLE.md, 6): the person's order and where
each goal stands, so "what should I do next?" is answered from the plan and not from the brief alone (a
real engine, asked so in an adopted project, said it had only the brief and put priority 2 first)."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest

from athena import turn
from athena.app import Daemon
from athena.openwork import store as roadmaps


@pytest.fixture
def daemon(tmp_path: Path) -> Iterator[Daemon]:
    d = Daemon.open(tmp_path / "data")
    yield d
    d.store.close()


def _open(daemon: Daemon, name: str, folder: Path | None) -> str:
    space_id = daemon.spaces.create({"name": name})["id"]
    if folder is not None:
        roadmaps.point_at(daemon, space_id, folder)
    first = roadmaps.new_priority("Safe agent work", "Runs act as the person")
    second = roadmaps.new_priority("Projects from one sentence")
    goals = [
        roadmaps.new_goal(first["id"], "Decide how runs are contained", "A record names one", "queued"),
        roadmaps.new_goal(first["id"], "Detect a changed command", "The next run refuses it", "done"),
        roadmaps.new_goal(second["id"], "Walk the golden paths", "Each path's offer is measured", "dropped"),
    ]
    roadmaps.agree(daemon, space_id, {"priorities": [first, second], "goals": goals})
    return space_id


def _frame(daemon: Daemon, space_id: str) -> str:
    return turn._frame(daemon, space_id, "What should I do next?", [])[0]


def test_a_turn_in_an_open_ended_project_reads_its_roadmap_in_the_persons_order(
    daemon: Daemon, tmp_path: Path
) -> None:
    frame = _frame(daemon, _open(daemon, "athena", tmp_path))
    plan = frame[frame.index("### Roadmap") :]
    assert plan.index("1. Safe agent work: Runs act as the person") < plan.index(
        "2. Projects from one sentence"
    )
    assert "[queued] Decide how runs are contained (done when: A record names one)" in plan
    assert "[done] Detect a changed command" in plan
    assert "Walk the golden paths" not in plan  # dropped goals are not the plan
    assert plan.split("\n")[1].startswith("Agent runs work its goals")


def test_without_a_folder_the_goals_are_the_persons_and_worked_in_chats(daemon: Daemon) -> None:
    plan = _frame(daemon, _open(daemon, "Spanish", None))
    line = plan[plan.index("### Roadmap") :].split("\n")[1]
    assert "no coding agent" in line
    assert "[planned] Decide how runs are contained" in plan


def test_a_project_without_a_roadmap_has_none_in_its_turns(daemon: Daemon, tmp_path: Path) -> None:
    static = daemon.spaces.create({"name": "Flat"})["id"]
    adopting = daemon.spaces.create({"name": "repo"})["id"]
    roadmaps.point_at(daemon, adopting, tmp_path)  # onboarding under way: nothing agreed yet
    assert "### Roadmap" not in _frame(daemon, static)
    assert "### Roadmap" not in _frame(daemon, adopting)
