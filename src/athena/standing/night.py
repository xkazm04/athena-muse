"""Whether an open-ended project has night work (LIFECYCLE.md, 6): with the window closed it keeps
Athena in the tray, as a schedule does. It reads the roadmap as the night host will and starts nothing;
which goal runs, and when, is that host's."""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING

from athena.contracts import Roadmap
from athena.openwork import store as openwork
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)


def waiting_work(road: Roadmap) -> bool:
    """A night run could start on this roadmap: an agent is chosen, the containment can be used, and a
    goal is one she may take under the level agreed. Under `approves` and `written` that is a queued goal;
    under `picks` also a proposed one of the first priority."""
    if not road["agents"] or (road["containment"] == "none" and not road["unsandboxed_agreed"]):
        return False
    goals = road["goals"]
    if any(g["status"] == "queued" for g in goals):
        return True
    if road["autonomy"] != "picks" or not road["priorities"]:
        return False
    first = road["priorities"][0]["id"]
    return any(g["status"] == "proposed" and g["priority"] == first for g in goals)


def projects(daemon: Daemon) -> int:
    """How many open-ended projects keep her on: one with a run going (closing would end it), or one a
    night run could start in."""
    hours = Params(daemon.settings)
    starts = not daemon.settings.local_only() and (
        hours.number("night_from_hour") != hours.number("night_until_hour")  # equal: the night never opens
    )
    found = 0
    for space in daemon.spaces.list():
        space_id = space["id"]
        if not space_id or space.get("life") != "open" or daemon.spaces.phase(space_id) == "closed":
            continue
        try:
            road = openwork.roadmap(daemon, space_id)
            if any(g["status"] == "running" for g in road["goals"]) or (
                starts and openwork.folder_of(daemon, space_id) is not None and waiting_work(road)
            ):
                found += 1
        except Exception as e:  # one unreadable roadmap never quits her while a schedule is on
            log.warning("a project's night work was not read (%s)", type(e).__name__)
    return found
