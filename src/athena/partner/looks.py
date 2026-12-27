"""`look_into` and `search_projects`: what she reads of a project from outside it, when she asks for it."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena.browser.actions import Dispatched

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.memory import Source

NAMES: frozenset[str] = frozenset({"look_into", "search_projects"})


def offered(daemon: Daemon) -> list[dict[str, Any]]:
    return []  # WP2


def act(daemon: Daemon, name: str, args: dict[str, Any], source: Source) -> Dispatched:
    return Dispatched("That action is not offered here.", refused=True)  # WP2
