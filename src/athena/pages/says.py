"""What Athena says on a page today, at most three short sentences (surface `page_says`). W1.3 builds it from
the study's `today.md`."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import PageLine, PageSays
from athena.pages import kept

if TYPE_CHECKING:
    from athena.app import Daemon


def says(daemon: Daemon, space_id: str) -> PageSays:
    """Her words for today; the last ones again while neither the day nor the last change has moved
    (W1.3)."""
    return kept.case()["says"]


def lines(daemon: Daemon, space_id: str) -> list[PageLine]:
    """Her words about a month, a card or a fact (`athena.says`), as they were last written (W1.3)."""
    return kept.case().get("lines", [])
