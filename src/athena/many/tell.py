"""What she can say over all of the person's projects at once, when they ask (ADR 0189): which are going on,
where each stands, what is next, and what was done in the last days. Read from the rows, so no model is asked;
only what was done lately is read from the folders, and only from those where something happened."""

from __future__ import annotations

import time
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any

from athena.many import ask, look, stand
from athena.openwork import reader

if TYPE_CHECKING:
    from athena.app import Daemon

#: So many days back at most, so many lines of one project, and so long for all the folders together.
DAYS_MAX = 60
DONE_EACH = 8
FOR_S = 10.0

GROUP = {"going": "going on", "asleep": "asleep", "done": "probably finished"}


def rows(daemon: Daemon) -> dict[str, tuple[Path, dict[str, Any]]]:
    """The projects she looks after, by id."""
    return {space_id: (folder, body) for space_id, folder, body in stand.every(daemon)}


def line(body: dict[str, Any], full: bool) -> str:
    """How one stands. `full` with its next step; what a model said of it says when."""
    said = [GROUP[body["group"]], f"last changed {body['last'][:10]}"]
    if body.get("gone"):
        said.append("its folder is not there now")
    if body["unsaved"]:
        said.append(f"{body['unsaved']} files changed since its last version")
    if body["listed"]:
        said.append(f"{body['listed']} things on its own list")
    if body.get("stands"):
        said.append(f"stands (read {body['read'][:10]}): {body['stands']}")
        if full:
            said.append(f"next: {body.get('next') or 'nothing open'}")
    elif body["state"] == "cannot":
        said.append("she could not read it")
    else:
        said.append("not read yet")
    return "; ".join(said)


def lately(todo: dict[str, tuple[Path, dict[str, Any]]], days: int) -> dict[str, list[str]]:
    """What was done in the last `days` days, by project; the newest first. A folder that is gone, slow or
    unreadable is left out."""
    now = time.time()
    since = datetime.fromtimestamp(now - days * 86_400, UTC).date().isoformat()
    alive = {
        k: folder for k, (folder, body) in todo.items() if not body.get("gone") and body["last"][:10] >= since
    }

    def one(_: str, folder: Path) -> dict[str, Any]:
        done = [f"{day} {reader.redact(words)}" for day, words in ask.lately(folder, now) if day >= since]
        return {"done": done[:DONE_EACH]}

    seen, _late = look.each(alive, one, time.monotonic() + FOR_S)
    return {k: said["done"] for k, said in seen.items() if said and said["done"]}
