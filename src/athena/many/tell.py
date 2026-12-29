"""What she can say over all of the person's projects at once, when they ask (ADR 0189): which are going on,
where each stands, what is next, and what was done in the last days. Read from the rows, so no model is asked;
only what was done lately is read from the folders, and only from those where something happened."""

from __future__ import annotations

import time
from calendar import month_name
from datetime import date, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Any

from athena.many import ask, inventory, look, stand
from athena.openwork import reader

if TYPE_CHECKING:
    from athena.app import Daemon

#: So many days back at most, so many lines of one project, and so long for all the folders together.
DAYS_MAX = 366
DONE_EACH = 8
FOR_S = 10.0
FOUND_EACH = 8

GROUP = {"going": "going on", "asleep": "asleep", "done": "probably finished"}


def rows(daemon: Daemon) -> dict[str, tuple[Path, dict[str, Any]]]:
    """The projects she looks after, by id."""
    return {space_id: (folder, body) for space_id, folder, body in stand.every(daemon)}


def line(body: dict[str, Any], full: bool) -> str:
    """How one stands. `full` with its next step; what a model said of it says when."""
    said = [GROUP[body["group"]], f"last changed {body['last'][:10]}"]
    if body["group"] == "asleep" and "again" in body:
        said.append(f"comes again in {month_name[body['again']]}: it was busy then in other years too")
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


def found(daemon: Daemon, going: set[str]) -> dict[str, list[str]]:
    """What the names and documents of the folders show (ADR 0191), by project: of one that is not going on
    less, so that the lively ones keep the room."""
    rows = inventory.every(daemon).items()
    return {k: inventory.lines(v)[: FOUND_EACH if k in going else 2] for k, v in rows}


def span_of(args: dict[str, Any], today: date) -> tuple[date, date] | str | None:
    """The days she asks about, from `days` back or from `since` to `until`; why not, when they are none."""
    n = args.get("days")
    if isinstance(n, int) and not isinstance(n, bool) and n > 0:
        return today - timedelta(days=min(n, DAYS_MAX) - 1), today
    if not args.get("since"):
        return None
    try:
        first = date.fromisoformat(str(args["since"]))
        last = min(date.fromisoformat(str(args.get("until") or today)), today)
    except ValueError:
        return "Give `since` and `until` as days, such as 2026-10-01."
    if first > last:
        return "`since` lies after `until`, or after today."
    return max(first, last - timedelta(days=DAYS_MAX - 1)), last


def lately(todo: dict[str, Path], first: date, last: date) -> dict[str, list[str]]:
    """What was done in these folders from `first` to `last`, by project, the newest first. A folder that is
    gone, slow or unreadable is left out."""
    now = time.time()

    def one(_: str, folder: Path) -> dict[str, Any]:
        rows = ask.lately(folder, now, first.isoformat(), last.isoformat())
        return {"done": [f"{day} {reader.redact(words)}" for day, words in rows[:DONE_EACH]]}

    seen, _late = look.each(todo, one, time.monotonic() + FOR_S)
    return {k: said["done"] for k, said in seen.items() if said and said["done"]}
