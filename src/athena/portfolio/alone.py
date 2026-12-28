"""What she did without being asked at that moment, read out of what each part of her keeps (ADR NEXT-sp):
it has no table of its own. Package W1 fills this in."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import AloneList

if TYPE_CHECKING:
    from athena.app import Daemon

ALONE_LISTED = 100  # things one read answers, at most


def done(daemon: Daemon, before: str | None = None, limit: int = ALONE_LISTED) -> AloneList:
    return {"items": [], "more": False}
