"""Small changes to a page's code, as she writes them: a mend and a wish go in by the same two functions.
W1.3 builds it."""

from __future__ import annotations

from dataclasses import dataclass
from typing import NamedTuple


class Edit(NamedTuple):
    old: str
    new: str


@dataclass(frozen=True)
class Applied:
    html: str
    #: Why nothing was changed, a line for each edit that does not fit; empty when all of them are in.
    bad: list[str]


def parsed(answer: str) -> list[Edit]:
    """The changes in her answer, each between FIND and END (`<<<<<<< FIND`, `=======`, `>>>>>>> END`)
    (W1.3)."""
    return []


def applied(html: str, edits: list[Edit]) -> Applied:
    """All of them or none: each old text stands in the code exactly once (W1.3)."""
    return Applied(html, [])
