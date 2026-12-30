"""The words of a twin as its views show them: a mission's script and its note, and why a twin is paused.
A note's sentences are said word for word where they are written (`twins/missions.py`); a note the
model wrote, or one with a name in it, reads as written."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # A twin asked for where nothing is kept yet (`setup.create`).
    "twins.unkept": "This is not kept as a project yet, so it cannot have a twin.",
    # A mission's script (`missions.beats`).
    "twins.beat.write": "Write to {who}",
    "twins.beat.hear": "Hear back from {who}",
    "twins.beat.goal": "Get what the goal asks for",
    "twins.beat.file": "File the outcome to Notion",
    # Why a twin is paused (`rehearse.py`, `retention.py`).
    "twins.paused.you": "You paused it.",
    "twins.paused.closed": "The project is closed.",
    # A mission's note, sentence by sentence.
    "twins.note.unconfirmed": (
        "Gmail did not confirm its message; it may have gone. It looks for it in your Sent mail before it "
        "does anything else here, and never sends it again on its own."
    ),
    "twins.note.resend": (
        "Gmail did not confirm its message, and it is not in your Sent mail yet. It never sends it again on "
        "its own: it waits for your signature."
    ),
    "twins.note.moved": (
        "The conversation moved on while it was writing, so it sent nothing. It answers what was said since "
        "on its next check."
    ),
    "twins.note.found": (
        "Gmail had sent its message after all: it found it in your Sent mail and did not send it again."
    ),
    "twins.note.notion_unconfirmed": "Notion did not confirm it; check the page before you sign again.",
    "twins.note.waits": "It answers when they write next.",
    "twins.note.writing": "It is writing its reply.",
    "twins.note.again": "Its last message was not sent, and the conversation moved on; it writes again.",
    "twins.note.no_notion": "Notion is not connected, so the outcome was not filed.",
    "twins.note.no_page": "No picked Notion page can hold the outcome, so it was not filed.",
    "twins.note.filing": "Filing the outcome waits for your signature.",
    "twins.note.by_hand": "You send it yourself in WhatsApp. Drop in a fresh export when they answer.",
    "twins.note.signed": "You signed its draft; it is sent.",
    "twins.note.declined": "Its last draft was declined.",
}
