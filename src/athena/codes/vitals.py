"""Why nothing new begins on this computer now (ADR 0217). A paired computer reads the English."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "vitals.memory": "Waiting for room: memory is {pct}% full (goes on below {back}%).",
    "vitals.begun": (
        "Waiting for room: memory is {pct}% full, and what has just begun still needs about {gb} GB (goes on "
        "when it is known to fit)."
    ),
    "vitals.processors": "Waiting for room: the processors are {pct}% busy (goes on below {back}%).",
    "vitals.battery": (
        "Waiting for room: the battery is at {pct}% (goes on at {back}%, or when the computer is plugged in)."
    ),
    "vitals.disk": "Waiting for room: the disk has {free} MB free (needs {least} MB).",
}
