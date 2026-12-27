"""What the tests of settings share: hearing what the windows are told."""

from __future__ import annotations

from typing import Any

from athena.app import Daemon


def heard(daemon: Daemon) -> list[dict[str, Any]]:
    """Every event published from here on, kept in a list."""
    seen: list[dict[str, Any]] = []
    original = daemon.events.publish

    def keep(event: dict[str, Any]) -> None:
        seen.append(event)
        original(event)

    daemon.events.publish = keep  # type: ignore[method-assign]
    return seen
