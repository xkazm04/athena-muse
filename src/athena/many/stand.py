"""The projects she looks after (ADR 0189): one row for each, with the folder it stands for, what code saw of
it last, and where it stands as a model told it once.

Such a project has no roadmap and no life of its own: nothing that runs, works or wakes looks at this table,
so none of it can begin anything in the folder. When the person first wants work done there, the questions of
`buildup/adopt.py` are asked in this same project."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

from athena.clock import now_iso
from athena.contracts import SpaceLooked

if TYPE_CHECKING:
    from athena.app import Daemon

Body = dict[str, Any]

#: What code sees of a folder, as `look.describe` says it.
SEEN = (
    "last",
    "unsaved",
    "listed",
    "line",
    "made_of",
    "newest",
    "versions",
    "gone",
    "began",
    "again",
    "moved",
    "notes",
)
#: What the window is told of one.
TOLD = (*SEEN, "group", "by", "state", "stands", "next", "read", "simulated", "reason")


def shown(folder: str, raw: str) -> SpaceLooked:
    """A row as the window reads it."""
    body = json.loads(raw)
    return cast("SpaceLooked", {"folder": folder, **{k: body[k] for k in TOLD if k in body}})


def add(daemon: Daemon, space_id: str, folder: Path, body: Body) -> None:
    daemon.store.run(
        "INSERT INTO many_projects(space_id, folder, body, updated) VALUES (?, ?, ?, ?)",
        (space_id, str(folder), json.dumps(body, ensure_ascii=False), now_iso()),
    )


def every(daemon: Daemon) -> list[tuple[str, Path, Body]]:
    """All of them, the one where something happened last first."""
    rows = daemon.store.query("SELECT space_id, folder, body FROM many_projects")
    out = [(str(r["space_id"]), Path(r["folder"]), json.loads(r["body"])) for r in rows]
    return sorted(out, key=lambda x: str(x[2]["last"]), reverse=True)


def one(daemon: Daemon, space_id: str) -> tuple[Path, Body] | None:
    rows = daemon.store.query("SELECT folder, body FROM many_projects WHERE space_id = ?", (space_id,))
    return (Path(rows[0]["folder"]), json.loads(rows[0]["body"])) if rows else None


def change(daemon: Daemon, space_id: str, what: Body, drop: tuple[str, ...] = ()) -> bool:
    """Writes `what` over the row as it stands now, and takes `drop` out of it; False when nothing changed or
    the project is gone, which it may be while a model thought."""
    with daemon.store.tx() as db:
        row = db.execute("SELECT body FROM many_projects WHERE space_id = ?", (space_id,)).fetchone()
        if row is None:
            return False
        was = json.loads(row["body"])
        now = {k: v for k, v in was.items() if k not in drop} | what
        if now == was:
            return False
        db.execute(
            "UPDATE many_projects SET body = ?, updated = ? WHERE space_id = ?",
            (json.dumps(now, ensure_ascii=False), now_iso(), space_id),
        )
    return True


def of_folder(daemon: Daemon, folder: Path) -> str | None:
    """The project that looks after this folder (resolved), if one does."""
    want = os.path.normcase(str(folder))
    for r in daemon.store.query("SELECT space_id, folder FROM many_projects"):
        if os.path.normcase(str(r["folder"])) == want:
            return str(r["space_id"])
    return None
