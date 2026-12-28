"""The strict reader: what would mislead on the five days a page was lived with, from its words alone. W1.3
builds it from the study's `read.md`."""

from __future__ import annotations

from athena.calls import Call
from athena.contracts import OwnSet, PageLived, PagePromise, PageRead
from athena.pages.live import Entry


def read(
    call: Call, talk: str, own: OwnSet, promise: PagePromise, lived: list[PageLived], entries: list[Entry]
) -> list[PageRead]:
    """At most eight things that would mislead, the worst first: one call of the reader (surface `page_read`,
    or `page_reread` on a later day) (W1.3)."""
    return []
