"""Athena writes the page of a day (ADR NEXT-sp). Package W1 fills this in."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import JournalDay
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon


def write_one(daemon: Daemon, day: str) -> JournalDay:
    """Writes the page of `day` out of what was done and said on it, in the place of the one there was."""
    raise ApiError("bad_request", "not built yet")
