"""A project's roadmap and folder (LIFECYCLE.md, 6): the seam agent runs read. A stub with its final
signatures: nothing is adopted and no roadmap holds a goal until the package fills it."""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING

from athena.contracts import GoalStatus, Roadmap

if TYPE_CHECKING:
    from athena.app import Daemon


def folder_of(daemon: Daemon, space_id: str) -> Path | None:
    """The folder a project was adopted from; None when it was not."""
    return None


def roadmap(daemon: Daemon, space_id: str) -> Roadmap:
    """The project's roadmap, in the person's order."""
    return {
        "priorities": [],
        "goals": [],
        "autonomy": "written",
        "containment": "none",
        "agents": [],
        "checks": [],
        "unsandboxed_agreed": False,
    }


def set_goal_status(daemon: Daemon, space_id: str, goal_id: str, status: GoalStatus) -> None:
    """Moves one goal, and rewrites the readable copy of the roadmap."""
