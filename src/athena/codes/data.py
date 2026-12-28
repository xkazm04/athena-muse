"""The words of a data folder this Athena does not open: what the window's starting screen says then
(`athena.copies.Unopened`). Each says that nothing was changed, since each is said before anything is."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "data.newer": "This data was last used by a newer Athena (version {version}). Start that one. "
    "Nothing here was changed.",
    "data.newer_copy": "This data was last used by a newer Athena (version {version}). Start that one, or "
    "go back to the copy of {day}: {copy}, in the folder copies beside the data. Nothing here was changed.",
    "data.no_room": "Athena is newer than your data and has to bring it up to date. She makes a copy of it "
    "first, and there is no room for one: it needs {need} MB, and {free} MB are free. Nothing was changed.",
    "data.copy_bad": "Athena is newer than your data and has to bring it up to date. The copy she makes "
    "of it first did not come out right, so she stopped. Nothing was changed.",
    "data.step": "Athena is newer than your data and could not bring it up to date: step {step} did not go "
    "through. Your data is as it was, and the copy made before is {copy}, in the folder copies beside it.",
}
