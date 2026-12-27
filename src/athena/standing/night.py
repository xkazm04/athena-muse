"""Whether an open-ended project has night work (LIFECYCLE.md, 6): with the window closed it keeps
Athena in the tray, as a schedule does. It starts nothing; which goal a night run would take is asked of
the night host's own rule (`athena.runs.night.pick`), so the two cannot disagree."""

from __future__ import annotations

import logging
from collections.abc import Callable, Collection
from typing import TYPE_CHECKING

from athena.contracts import Roadmap
from athena.openwork import store as openwork
from athena.runs import night as nights
from athena.runs.store import RunTable
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)


def waiting_work(road: Roadmap, worked: Collection[str] = (), waiting: Collection[str] = ()) -> bool:
    """A night run could start on this roadmap: an agent is chosen, the containment can be used, and the
    host would take a goal of it (`worked`: ids of the goals a run has worked already; `waiting`: of those
    whose run waits for the signature)."""
    if not road["agents"] or (road["containment"] == "none" and not road["unsandboxed_agreed"]):
        return False
    return nights.pick(road, worked, waiting) is not None


def open_projects(daemon: Daemon) -> list[str]:
    """The open-ended projects that are not closed: those that may have night work, now or later."""
    rows = daemon.store.query(
        "SELECT id FROM spaces WHERE id != '' AND life = 'open' AND COALESCE(phase, '') != 'closed'"
        " ORDER BY updated DESC, rowid DESC"
    )
    return [r["id"] for r in rows]


def _opens(daemon: Daemon) -> bool:
    """Whether any night's work starts: an agent sends code out, and equal hours never open."""
    hours = Params(daemon.settings)
    return not daemon.settings.local_only() and (
        hours.number("night_from_hour") != hours.number("night_until_hour")
    )


def _starts_in(daemon: Daemon, space_id: str, road: Roadmap) -> bool:
    """A night run could start in this project."""
    return (
        openwork.folder_of(daemon, space_id) is not None
        and waiting_work(road, daemon.runs.worked(space_id), RunTable(daemon.store).waiting(space_id))
        and daemon.runs.containable(road)
    )


def _count(daemon: Daemon, counts: Callable[[str, Roadmap], bool]) -> int:
    """The open-ended projects of which `counts` says yes."""
    found = 0
    for space_id in open_projects(daemon):
        try:
            found += counts(space_id, openwork.roadmap(daemon, space_id))
        except Exception as e:  # one unreadable roadmap never quits her while a schedule is on
            log.warning("a project's night work was not read (%s)", type(e).__name__)
    return found


def projects(daemon: Daemon) -> int:
    """How many open-ended projects keep her on: one with a run going (closing would end it), or one a
    night run could start in."""
    starts = _opens(daemon)

    def keeps_on(space_id: str, road: Roadmap) -> bool:
        going = any(g["status"] == "running" for g in road["goals"])
        return going or (starts and _starts_in(daemon, space_id, road))

    return _count(daemon, keeps_on)


def startable(daemon: Daemon) -> bool:
    """Whether a night run could start in any project as this computer stands: its folder is there, on a
    branch, and so is the agent's program. Without that nothing starts, so nobody stays awake for it. The tray
    is not asked this: she stays, and says in the morning why nothing started."""

    def starts(space_id: str, road: Roadmap) -> bool:
        folder = openwork.folder_of(daemon, space_id)
        if folder is None or not _starts_in(daemon, space_id, road):
            return False
        return daemon.runs.stops(road, folder) is None

    return _opens(daemon) and _count(daemon, starts) > 0
