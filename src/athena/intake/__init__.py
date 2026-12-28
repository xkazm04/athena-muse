"""A whole file the person brought, read into the project. W1.8 builds it."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import FileItem

if TYPE_CHECKING:
    from athena.app import Daemon


def begin(daemon: Daemon, space_id: str, item: FileItem) -> FileItem:
    """Begins to read a file that has just been kept and answers it at once with `reading`; what could not be
    read stands in `unread` (W1.8). Until then it waits."""
    return {**item, "reading": "waiting"}
