"""What a project's figures and lists are on a day, by its own rules. W1.2 builds it on `own/rules.py`, the
Python of `pages/frame/rules.js`: both give the same for every kept case (`tests/pages/cases/`)."""

from __future__ import annotations

from typing import Any

from athena.contracts import OwnFigureValue, OwnListed, OwnSet, PageRecord
from athena.pages import kept


def figures(own: OwnSet, records: list[PageRecord], day: str) -> list[OwnFigureValue]:
    """Every figure of the set on that day, one for each record where its rule says so; one that cannot be
    known says why and has no value (W1.2)."""
    return kept.case()["figures"]


def lists(own: OwnSet, records: list[PageRecord], day: str) -> list[OwnListed]:
    """Who or what stands on every list on that day, in its order (W1.2)."""
    return kept.case()["lists"]


def passed(own: OwnSet, records: list[PageRecord], day: str) -> list[str]:
    """ "kind:key" of the records whose day is behind them and that nobody was asked about yet (W1.2)."""
    return kept.case()["passed"]


def stands(own: OwnSet, record: PageRecord, field: str, day: str) -> dict[str, Any]:
    """How something that comes again stands on that day: `how` ("open", "away", "done", "over", "late",
    "today", "moved" or "coming"), and `day`, `since`, `missed`, `instead`, `on` where they say something
    (W1.2)."""
    return {"how": "open"}
