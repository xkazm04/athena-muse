"""A project's blueprint tiles, which a report part may fill (golden-walks "Figures in panels").

A project built up from one sentence stands in Use as the blueprint the person signed; each of its tiles
waits for its first reading until a part of the report fills it by naming the tile's id. These are the
tiles that door accepts, read from the workspace the signature kept; a project that was not built up has
none, and a part that names a tile there is refused."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import BlueprintPart

if TYPE_CHECKING:
    from athena.app import Daemon


def of(daemon: Daemon, space_id: str) -> list[BlueprintPart] | None:
    """The project's blueprint tiles in the blueprint's order; None when it was not built up."""
    from athena.buildup import session  # the build-up reads the report lazily too; no cycle at import

    spec = session.store(daemon).workspace(space_id)
    if spec is None:
        return None
    return [p for p in spec["blueprint"]["parts"] if p["role"] == "tile"]


def ids(daemon: Daemon, space_id: str) -> list[str] | None:
    """The ids of the project's blueprint tiles; None when it was not built up."""
    found = of(daemon, space_id)
    return None if found is None else [p["id"] for p in found]
