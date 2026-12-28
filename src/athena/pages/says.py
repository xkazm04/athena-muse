"""What Athena says on a page today, at most three short sentences (surface `page_says`). W1.3 builds it from
the study's `today.md`."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import PageSays
from athena.pages import kept

if TYPE_CHECKING:
    from athena.app import Daemon


def says(daemon: Daemon, space_id: str) -> PageSays:
    """Her words for today; the last ones again while neither the day nor the last change has moved
    (W1.3)."""
    return kept.case()["says"]
