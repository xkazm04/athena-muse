"""What the person decided in a project's build-up, as her instructions carry it."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.app import Daemon


def for_turn(daemon: Daemon, space_id: str) -> str | None:
    """The decisions the signed build-up of `space_id` holds, short; None for a project without one."""
    return None
