"""The words of sharing with other people (`athena.people`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "people.unopened": "Sharing is off: the key others know this Athena by is here, but it opens only on the "
    "computer and in the account it was made in. It was kept as it is, and no new one was made.",
}
