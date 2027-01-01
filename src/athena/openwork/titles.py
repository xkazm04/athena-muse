"""When two goals are the same by their titles."""

from __future__ import annotations

import re
import unicodedata

_LITTLE = frozenset(("a", "an", "the", "of", "to", "for", "in", "on", "and", "with"))


def words(title: str) -> frozenset[str]:
    """A title as it is told from another: its words, whatever their case, order and signs, without the little
    ones."""
    found = re.findall(r"\w+", unicodedata.normalize("NFKC", title).casefold())
    return frozenset(found) - _LITTLE or frozenset(found)
