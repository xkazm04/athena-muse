"""Codes every area uses: a span of time, a day, words joined, and the counts a sentence holds inside it."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # Sentences said one after another, and items joined into one line.
    "common.sentences": "{sentences}",
    "common.list": "{items}",
    "common.day": "{day}",
    # Data (a name, the build-up's own line) in a list whose other items are hers: it reads as it is.
    "common.text": "{text}",
    # How long, in the unit that reads best (develop/words.py `span`).
    "span.under_minute": "under a minute",
    "span.minutes": ("{n} minute", "{n} minutes"),
    "span.hours": ("{n} hour", "{n} hours"),
    "span.days": ("{n} day", "{n} days"),
    # A count of something inside a longer sentence.
    "count.access": ("{n} access", "{n} accesses"),
    "count.call": ("{n} call", "{n} calls"),
    "count.decision": ("{n} decision", "{n} decisions"),
    "count.fact": ("{n} fact", "{n} facts"),
    "count.kind": ("{n} kind", "{n} kinds"),
    "count.receipt": ("{n} receipt", "{n} receipts"),
    "count.signature": ("{n} signature", "{n} signatures"),
    "count.source": ("{n} source", "{n} sources"),
}
