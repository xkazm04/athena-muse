"""One plain fact a day about how long it has been, for her to say once if it fits. Never a guess."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.app import Daemon


def section(daemon: Daemon) -> str:
    """The fact as a section of her instructions, at most once a day; "" otherwise."""
    return ""  # WP3
