"""What a routine remembers about a thing without keeping it: a digest and a stamp in `standing_found`.

The table holds no words (export leaves it out for that reason, and erasing a project erases it). A
schedule marks what it has found, the inbox what it need not open again or still owes, the watch
whose page it has read and in what order.
"""

from __future__ import annotations

import hashlib
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.app import Daemon


def digest_of(*parts: str) -> str:
    return hashlib.sha256("\0".join(parts).encode("utf-8")).hexdigest()


def stamps(daemon: Daemon, space: str) -> dict[str, str]:
    """Every digest the project keeps, with its stamp."""
    rows = daemon.store.query("SELECT digest, created FROM standing_found WHERE space_id = ?", (space,))
    return {r["digest"]: r["created"] for r in rows}


def seen(daemon: Daemon, space: str, digest: str) -> bool:
    sql = "SELECT 1 FROM standing_found WHERE space_id = ? AND digest = ?"
    return bool(daemon.store.query(sql, (space, digest)))


def mark(daemon: Daemon, space: str, digest: str, stamp: str) -> None:
    daemon.store.run(
        "INSERT OR REPLACE INTO standing_found(space_id, digest, created) VALUES (?,?,?)",
        (space, digest, stamp),
    )


def drop(daemon: Daemon, space: str, digest: str) -> None:
    daemon.store.run("DELETE FROM standing_found WHERE space_id = ? AND digest = ?", (space, digest))
