"""What work between paired computers says (`athena.swarm.helping`, `athena.peer.work`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {}
