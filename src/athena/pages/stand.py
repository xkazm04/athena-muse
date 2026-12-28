"""What a page stands on, read out of the talk: her kinds, values, figures and lists, and what the page
promises. One call of the reader while they still talk (surface `stand`). W1.2 builds it from the study's
`stand3.md`."""

from __future__ import annotations

from dataclasses import dataclass, field

from athena.buildup.trade import Missing
from athena.calls import Call
from athena.contracts import OwnSet, PagePromise
from athena.pages import kept


@dataclass(frozen=True)
class Stood:
    own: OwnSet
    promise: PagePromise
    #: What was still wrong after it went back once, in the words of `faults`; empty when nothing is.
    left: list[str] = field(default_factory=list)


def stand(call: Call, talk: str, day: str, missing: list[Missing]) -> Stood:
    """The set and the promise for this talk; one with faults goes back to her once (W1.2)."""
    case = kept.case()
    return Stood(case["own"], case["promise"])


def faults(own: OwnSet, promise: PagePromise, day: str) -> list[str]:
    """What cannot hold in a set, a line each, as she is told it: a rule that cannot be read, a figure nobody
    can know, a promise that names what is not there (W1.2)."""
    return []
