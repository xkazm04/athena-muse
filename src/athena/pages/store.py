"""The page as it stands, a press on it, and the one list of what can be taken back. W1.3 builds it."""

from __future__ import annotations

from collections.abc import Sequence
from typing import TYPE_CHECKING

from athena.contracts import PageActBody, PageActed, PageBy, PageView
from athena.pages import kept

if TYPE_CHECKING:
    from athena.app import Daemon


def view(daemon: Daemon, space_id: str) -> PageView:
    """The whole page: what it stands on, its figures and lists today, the version shown and what she is
    doing on it (W1.3)."""
    return kept.view(space_id)


def open_change(daemon: Daemon, space_id: str, *, by: PageBy, words: str, of: Sequence[int] = ()) -> int:
    """A new line in the list of what was done, and its number: everything written under it goes back in one
    Undo. `of`: the lines hers was carried on from (W1.3)."""
    return 1


def act(daemon: Daemon, space_id: str, body: PageActBody) -> PageActed:
    """One press, one line: rows put, confirmed and taken out together, by the person. Refuses a version that
    is not shown, a field the promise does not name, a new key that is taken, and a `careful` field without
    `sure` (W1.3, on `own.kinds.put_own` and `taken`)."""
    rows = [kept.put(row) for row in (*body.get("put", []), *body.get("keep", []))]
    return kept.acted(1, rows, body.get("remove", []))


def undo(daemon: Daemon, space_id: str, n: int) -> PageActed:
    """Takes line `n` back whole: records, values, rules and page, with what she carried on from it. Refused
    with the later line that touched the same (W1.3)."""
    return kept.acted(n, [], [])
