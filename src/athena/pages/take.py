"""What a page gives to take away: a text, a table, a calendar or a paper, as a file. W1.9 builds it."""

from __future__ import annotations

from hashlib import sha256
from typing import TYPE_CHECKING

from athena.contracts import FileItem, PageTakeBody
from athena.pages import kept

if TYPE_CHECKING:
    from athena.app import Daemon


def take(daemon: Daemon, space_id: str, body: PageTakeBody) -> FileItem:
    """Writes the file into the project's `taken` folder, with the marks the page shows (draft, not checked),
    and answers it (W1.9). Until then nothing is written."""
    data = body["body"].encode()
    return {
        "id": "fil_kept",
        "space_id": space_id,
        "name": body["name"],
        "mime": "text/plain",
        "size": len(data),
        "sha256": sha256(data).hexdigest(),
        "origin": "you",
        "created": kept.case()["began"],
    }
