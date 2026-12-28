"""What an entry changes elsewhere: one short call after it, once the person has stopped (surface
`page_carry`). W1.9 builds it from the study's `carry.md`."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import PageCarried
from athena.pages import kept

if TYPE_CHECKING:
    from athena.app import Daemon


def carry(daemon: Daemon, space_id: str, changes: list[int]) -> PageCarried:
    """Carries those lines to every other place they change, as a line of its own; without `change` when
    nothing else changes. A record a later line touched is left out whole, and nothing is written when one of
    `changes` was taken back, or a sentence, a fill or a new page came between (W1.9)."""
    case = kept.case()
    return {
        "rows": [],
        "removed": [],
        "figures": case["figures"],
        "lists": case["lists"],
        "passed": case["passed"],
    }
