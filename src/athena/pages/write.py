"""The page written, and mended with small changes. W1.3 builds it, with `DESIGNING.md` as its text."""

from __future__ import annotations

from athena.buildup.trade import Missing
from athena.calls import Call
from athena.contracts import OwnSet, PageFinding, PagePromise, PageRead, PageRecord
from athena.pages import kept
from athena.pages.edits import Applied


def told(
    talk: str, own: OwnSet, promise: PagePromise, records: list[PageRecord], day: str, missing: list[Missing]
) -> str:
    """What the writer is given: the talk, the signed set, all values, today's figures and lists, what is not
    counted, and three records of each kind. Of a record that came from outside only its kind, its key and
    which fields are filled, never a word of it (W1.3)."""
    return talk


def draw(call: Call, given: str) -> str:
    """The page from what `told` gives: one call of `page_model` (surface `page`). Raises EngineError when
    the answer holds no page or more than PAGE_BYTES_MAX (W1.3)."""
    return kept.html()


def mend(
    call: Call,
    html: str,
    own: OwnSet,
    promise: PagePromise,
    found: list[PageFinding],
    read: list[PageRead],
) -> Applied:
    """The same page with what was found put right, in changes `edits` applies all or none of: one call of
    `page_mender` (surface `page_mend`). Whether it stays is the run's to decide, once it was checked
    (W1.3)."""
    return Applied(html, [])
