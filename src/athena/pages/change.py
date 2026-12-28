"""A sentence typed under a page: told, wished or asked, one call sorts it out (surface `page_say`). W1.9
builds it."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import PageSaid
from athena.own import kinds
from athena.pages import store

if TYPE_CHECKING:
    from athena.app import Daemon


def say(daemon: Daemon, space_id: str, words: str, about: list[str]) -> PageSaid:
    """What became of the words, while the person waits; `about`: what they had pointed at, "kind:key" or
    the key of a figure or a list. One sentence at a time in a project: 409 while another runs (W1.9)."""
    own = kinds.of(daemon, space_id)
    now = store.counted(own, kinds.records(daemon, space_id))
    return {
        "what": "not_done",
        "say": "Nothing was changed.",
        "rows": [],
        "figures": now.figures,
        "lists": now.lists,
        "touched": [],
        "removed": [],
        "stands": [],
        "offers": [],
    }
