"""The words of a routine's run, as the project's Routines drawer shows its note: why a run was skipped
(`routines/host.py`), said word for word where it is written. A note a routine's own kind writes reads as
written."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "routines.skip.paused": "It is paused.",
    "routines.skip.running": "It was already running.",
    "routines.skip.live_turn": "A conversation with Athena was open in this project; it runs when that ends.",
    "routines.skip.no_engine": "Athena has no engine to work with.",
    "routines.fetch.capped": "Only the first ones were kept; the limit for one run is a setting.",
    "routines.fetch.no_notes": "This project keeps no notes any more, so nothing was kept.",
    "routines.fetch.untrusted": "This project does not trust that site, so nothing was read.",
    "routines.fetch.moved": "The page moved from {was} to {to}, so nothing was read there.",
    "routines.fetch.blind": (
        "This may have stopped working: it used to list items and the last {n} runs saw none."
    ),
    "routines.fetch.cut": "Part of this page was not read, so something on it may be missing.",
}
