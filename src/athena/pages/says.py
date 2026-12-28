"""What Athena says on a page today, at most three short sentences (surface `page_says`). W1.3 builds it from
the study's `today.md`."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena import clock
from athena.contracts import PageSays
from athena.own import past

if TYPE_CHECKING:
    from athena.app import Daemon


def says(daemon: Daemon, space_id: str) -> PageSays:
    """Her words for today; the last ones again while neither the day nor the last change has moved
    (W1.3). Until then she has nothing to say."""
    return {"day": past.day_of(clock.now_iso()), "turn": 0, "words": []}
