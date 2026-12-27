"""The few times a day she speaks first after the opening: a project gone quiet, a card that waits."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.app import Daemon


def tick(daemon: Daemon) -> bool:
    """One look, from the routine host's tick. True when she said something."""
    return False  # WP3
