"""A whole file the person brought, read into the project (docs/features/files.md).

The program that reads one file imports this package too, so nothing is loaded here before it is asked for.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.contracts import FileItem


def begin(daemon: Daemon, space_id: str, item: FileItem) -> FileItem:
    """Begins to read a file that has just been kept and answers it at once with `reading`; what could not be
    read stands in `unread` once it was."""
    from athena.intake import reading

    return reading.begin(daemon, space_id, item)
