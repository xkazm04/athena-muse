"""Why a project was not read, or the page of a day not written (`athena.portfolio`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "portfolio.reading.need": "Only a project is read, not a need",
    "portfolio.reading.busy": "She is reading it just now",
    "portfolio.reading.nothing": "There is nothing in this project to read yet",
    "portfolio.reading.unreadable": "Her answer could not be used, so nothing here has changed. Try again.",
    "portfolio.journal.nothing": "Nothing happened on that day that she could write about",
    "portfolio.journal.ahead": "That day has not come yet",
    "portfolio.journal.busy": "She is writing a page just now",
    "portfolio.journal.erased": "Something of that day was erased or forgotten while she wrote. Try again.",
    "portfolio.journal.unreadable": "What she wrote could not be used, so the page is as it was. Try again.",
}
