"""Why a project was not read (`athena.portfolio`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "portfolio.reading.need": "Only a project is read, not a need",
    "portfolio.reading.busy": "She is reading it just now",
    "portfolio.reading.nothing": "There is nothing in this project to read yet",
    "portfolio.reading.unreadable": "Her answer could not be used, so nothing here has changed. Try again.",
}
