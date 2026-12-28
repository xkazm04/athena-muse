"""A sentence typed under a page: told, wished or asked, one call sorts it out (surface `page_say`). W1.9
builds it."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import PageSaid
from athena.pages import kept

if TYPE_CHECKING:
    from athena.app import Daemon


def say(daemon: Daemon, space_id: str, words: str, about: list[str]) -> PageSaid:
    """What became of the words, while the person waits; `about`: what they had pointed at, "kind:key" or
    the key of a figure or a list. One sentence at a time in a project: 409 while another runs (W1.9)."""
    case = kept.case()
    return {
        "what": "not_done",
        "say": "Nothing was changed.",
        "rows": [],
        "figures": case["figures"],
        "lists": case["lists"],
        "touched": [],
        "removed": [],
        "stands": [],
        "offers": [],
    }
