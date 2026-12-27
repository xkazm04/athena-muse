"""`begin`: she offers to begin something new, a one-off page or a project. It shows a button only."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena.browser.actions import Dispatched

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.memory import Source

NAMES: frozenset[str] = frozenset({"begin"})


def offered(daemon: Daemon) -> list[dict[str, Any]]:
    return []  # WP2


def act(daemon: Daemon, args: dict[str, Any], source: Source) -> Dispatched:
    """Answers with one `begin` event among its events."""
    return Dispatched("That action is not offered here.", refused=True)  # WP2
