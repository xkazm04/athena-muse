"""How she talks outside any project: company when the person just talks, a partner across the projects."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import Focus

if TYPE_CHECKING:
    from athena.app import Daemon


def section(daemon: Daemon, before: Focus | None) -> str:
    """The section of her instructions, given what the talk was about until now."""
    return ""  # WP1
