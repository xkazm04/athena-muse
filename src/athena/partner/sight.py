"""How far she sees into the projects from outside them. Level 0: their names. Level 1: a line each. Level 2:
one project's state. All computed by code, none by a model; what is deeper she asks for (`looks`)."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena.contracts import Focus, SightClosed, SpaceSummary

if TYPE_CHECKING:
    from athena.app import Daemon


def closed(daemon: Daemon, space_id: str) -> SightClosed | None:
    """Why this project is closed to the talk outside it; None while it is open. A need, a closed or an
    unknown project is `off`."""
    return "off"  # WP2


def visible(daemon: Daemon) -> list[SpaceSummary]:
    """The open projects by last use, the ones closed to her included: she may know their names."""
    return []  # WP2


def section(daemon: Daemon, before: Focus | None) -> str:
    """The projects in her instructions: names while the person just talks, a line each across projects,
    and the state of the one the talk is about."""
    return ""  # WP2


def switch(daemon: Daemon, space_id: str, on: Any) -> SpaceSummary:
    """The person opens or closes a project to the talk outside it (SightBody)."""
    return daemon.spaces.get(space_id)  # WP2
