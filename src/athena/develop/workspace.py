"""Where the develop view reads a project's signed build-up (ADR 0080, ADR 0094).

The build-up engine keeps the workspace spec a signed build-up made, and the build-up itself; this module
only reads them, through two readers the engine hands over with `use`. Until it does, and for a project
that was not built up, both answer None, and the develop view says it reads the project's own history
instead. A reader that refuses (the project has no spec, the engine is not built yet) reads as None: the
view never fails for want of a build-up.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING

from athena.contracts import BuildUp, WorkspaceSpec
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon

WorkspaceReader = Callable[["Daemon", str], WorkspaceSpec | None]
BuildUpReader = Callable[["Daemon", str], BuildUp | None]


@dataclass
class Readers:
    """The build-up engine's readers: a project's workspace spec by project id, a build-up by its id."""

    workspace: WorkspaceReader | None = None
    buildup: BuildUpReader | None = None


READERS = Readers()


def use(workspace: WorkspaceReader | None, buildup: BuildUpReader | None) -> Callable[[], None]:
    """The build-up engine hands over its readers; answers the undo (tests put the last ones back)."""
    before = Readers(READERS.workspace, READERS.buildup)
    READERS.workspace, READERS.buildup = workspace, buildup

    def undo() -> None:
        READERS.workspace, READERS.buildup = before.workspace, before.buildup

    return undo


def spec(daemon: Daemon, space_id: str) -> WorkspaceSpec | None:
    """The workspace spec the project's signed build-up made; None when it has none (or none is served)."""
    reader = READERS.workspace
    if reader is None:
        return None
    try:
        return reader(daemon, space_id)
    except ApiError:
        return None


def buildup(daemon: Daemon, buildup_id: str) -> BuildUp | None:
    """The signed build-up behind a spec, with its plan and answers; None when it cannot be read."""
    reader = READERS.buildup
    if reader is None:
        return None
    try:
        return reader(daemon, buildup_id)
    except ApiError:
        return None
