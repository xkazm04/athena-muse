"""What somebody who does this for a living would ask first: one call of the reader behind the talk (surface
`trade`). W1.6 builds it from the study's `before.md`."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.calls import Call


class Missing(TypedDict):
    """Something not known yet that would change an answer of the page."""

    what: str
    changes: str
    #: `ask`: one of at most `trade_asks` questions; `guess`: a draft marked with where it is usual; `say`:
    #: nobody can know it yet, so the page says that it is not counted (`PagePromise.open`).
    then: Literal["ask", "guess", "say"]
    ask: NotRequired[str]
    options: NotRequired[list[str]]
    guess: NotRequired[str]
    usual: NotRequired[str]


def missing(call: Call, talk: str, day: str) -> list[Missing]:
    """At most five things, the one that changes most first; never a guess about health, rights or a number of
    the law (W1.6)."""
    return []
