"""The words of a page's character (ADR NEXT-a, lumen.md): why a character sent for a need or a project
is refused (`spaces.character_of`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "character.not_one": "A page's character is its preset, its six axes and a hue.",
    "character.extra": "A page's character has no {key}.",
    "character.preset": "There is no preset “{preset}”; the presets are {presets}.",
    "character.axis": "A page's {axis} is one of {values}, not “{value}”.",
    "character.hue": "A page's hue is a whole number from 0 to {most}.",
    "character.why": "Athena's reason for a page's character is one sentence of at most {most} characters.",
    "character.palette": "A page's palette is one of {palettes}, not “{palette}”.",
}
