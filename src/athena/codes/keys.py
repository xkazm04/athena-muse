"""The words about a key that is no key, or that stood where words go (`keydesk/`). None of them quotes
one."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "keys.in_words": (
        "There is a key in what you wrote, so Athena did not take it and kept nothing of it. "
        "Type /key-add in the question box of the main window to give her a key."
    ),
    "keys.empty": "There is no key yet.",
    "keys.spaces": "A key has no spaces in it. Look at what you pasted.",
    "keys.odd": "A key has only plain letters, digits and signs. Look at what you pasted.",
    "keys.long": "That is too long to be a key.",
    "keys.other": "That is a key of {provider}, so it was sent nowhere.",
    "keys.is_admin": "That is an admin key, so it was sent nowhere. Athena thinks on a normal key.",
    "keys.is_model": (
        "That is a normal key, which cannot read what was spent. An admin of the organisation makes an "
        "admin key in the provider's console."
    ),
    "keys.no_report": "Meta has no report of what was spent, so it needs no admin key.",
    "keys.outside": "This key is set outside Athena, as {variable}. Change it there.",
    "keys.gone": "That key is held no more. Paste it once more.",
    "keys.shown": "Opened the field for a key of {provider}",
    "keys.shown.drawing": "Opened the field for a key of {provider} to draw with",
    "keys.shown.admin": "Opened the field for an admin key of {provider}",
}
