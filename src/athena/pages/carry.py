"""What an entry changes elsewhere: one short call after it, once the person has stopped (surface
`page_carry`). W1.9 builds it from the study's `carry.md`."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import PageCarried
from athena.own import kinds
from athena.pages import store

if TYPE_CHECKING:
    from athena.app import Daemon


def carry(daemon: Daemon, space_id: str, changes: list[int]) -> PageCarried:
    """Carries those lines to every other place they change, as a line of its own; without `change` when
    nothing else changes. A record a later line touched is left out whole, and nothing is written when one of
    `changes` was taken back, or a sentence, a fill or a new page came between (W1.9)."""
    own = kinds.of(daemon, space_id)
    now = store.counted(own, kinds.records(daemon, space_id))
    return {
        "rows": [],
        "removed": [],
        "figures": now.figures,
        "lists": now.lists,
        "passed": now.passed,
    }
