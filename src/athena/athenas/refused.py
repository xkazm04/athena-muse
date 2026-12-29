"""The one way a package is turned away: a sentence of `codes/athenas.py`, said to the person as it is."""

from __future__ import annotations

from athena.codes import said
from athena.contracts import PhraseValue
from athena.errors import ApiError


class Refused(ApiError):
    """What was read is not taken. `kind` is the end of its code: which rule it broke."""

    def __init__(self, kind: str, /, status: int | None = None, **values: PhraseValue) -> None:
        super().__init__("bad_request", said(f"athenas.refused.{kind}", **values), status=status)
        self.kind = kind


MB = 1_000_000


def too_big(most: int) -> Refused:
    return Refused("big", 413, most=most // MB)
