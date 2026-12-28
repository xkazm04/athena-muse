"""What a project may not read yet, and how a signature for it is asked (ADR NEXT-in)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "reads.unsigned.file": "That file is not in this project, so it was not read. Bring it in first.",
    "reads.unsigned.site": "Nobody has signed that she may read {site} in this project, so it was not read.",
    "reads.unsigned.account": (
        "Nobody has signed that she may read {what} in this project, so it was not read."
    ),
    "reads.unsigned.twin": "This twin was not given {what} in its setup, so it does not read it.",
    "reads.unsigned.picture": (
        "Nobody has agreed yet that pictures here go to {engine}, so none was looked at."
    ),
    "reads.unsigned.project": (
        "That project is closed to this conversation, so nothing in it was read. It is opened on its page."
    ),
    "reads.gone": "You took {what} back from this project, so it is not read any more.",
    "reads.none": "nothing of that name was signed for here",
    "reads.unasked": "there is nothing to sign for that",
    "reads.done": "She may read {what} in this project now.",
    "cards.read.source": "Let her read {what} in this project",
    "cards.read.picture": "Let {engine} look at pictures and scans you bring to this project",
}
