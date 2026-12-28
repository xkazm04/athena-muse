"""The second reader: whether the person said what stands as said by them. W1.7 builds it from the study's
`witness.md`."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

from athena.calls import Call
from athena.contracts import OwnSet, PageRecord


@dataclass(frozen=True)
class Claim:
    record: str  # "kind:key"
    field: str
    says: Any
    why: str
    #: `loose`: the field becomes a draft; `wrong` and `harm`: it goes back to its `start`, or is emptied.
    weight: Literal["harm", "wrong", "loose"]


def read(call: Call, talk: str, own: OwnSet, records: list[PageRecord], day: str) -> list[Claim]:
    """What stands there as told and was not: one call of the reader (surface `fill_read`), made while the
    page is drawn (W1.7)."""
    return []
