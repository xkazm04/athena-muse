"""Whether an open-ended project has night work (LIFECYCLE.md, 6): with the window closed it keeps
Athena in the tray, as a schedule does. And what the next night would take of each, for Home. It starts
nothing; which goal a night run would take is asked of the night host's own rule (`athena.runs.night.pick`),
so the two cannot disagree."""

from __future__ import annotations

import logging
from collections import deque
from collections.abc import Callable, Collection
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING

from athena.both.road import charged_elsewhere
from athena.contracts import Roadmap
from athena.openwork import store as openwork
from athena.openwork.store import Adopted
from athena.runs import night as nights
from athena.runs.store import RunTable
from athena.store import readable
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
        and not charged_elsewhere(daemon, space_id)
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
        held = RunTable(daemon.store).held_elsewhere(space_id)
        going = any(g["status"] == "running" and g["id"] not in held for g in road["goals"])
        return going or (starts and _starts_in(daemon, space_id, road))

    return _count(daemon, keeps_on)


@dataclass(frozen=True)
class NightWork:
    """What a night would take of one project."""

    space_id: str
    at: datetime  # when that night began or begins
    goals: list[str]  # their titles, in the order their runs would begin


def _next_night(daemon: Daemon, now: datetime) -> tuple[datetime, int]:
    """When the next night's work begins, and how many runs it has: the night under way while a run is left
    in it and something may still start, else the one after it."""
    params = Params(daemon.settings)
    first, last = int(params.number("night_from_hour")), int(params.number("night_until_hour"))
    most = int(params.number("night_max_runs"))
    here = now.astimezone()
    night = nights.night_of(here, first, last)
    if night is not None and not daemon.runs.over(night):
        left = most - RunTable(daemon.store).on_night(night, spared=most)
        if left > 0:
            return nights.span_of(night, first, last)[0], left
    return nights.span_of(nights.next_after(here, first), first, last)[0], most


def coming(daemon: Daemon, now: datetime) -> list[NightWork]:
    """What the next night would take of each project as this computer stands, by the host's own rules: one
    run goes at a time, the project left longest is first, and the night's number of runs is for all of them
    together. A project it would take nothing of is not in it, nor is one that cannot be read."""
    adopted = openwork.adopted(daemon) if _opens(daemon) else []
    found = [project for project in adopted if not charged_elsewhere(daemon, project.space_id)]
    if not found:
        return []
    at, left = _next_night(daemon, now)
    had = RunTable(daemon.store).had([project.space_id for project in found])
    found.sort(key=lambda project: had[project.space_id].last_started)

    def wanted(project: Adopted) -> tuple[str, list[str]] | None:
        """The titles of the goals it would have worked, were the night for it alone."""
        road, before = project.road, had[project.space_id]
        goals = nights.tonight(road, before.worked, left, before.waiting)["runs"]
        if not goals or daemon.runs.stops(road, project.folder) is not None:
            return None
        titles = {g["id"]: g["title"] for g in road["goals"]}
        return project.space_id, [titles[goal] for goal in goals]

    queue = deque(readable("a project's night work", found, wanted))
    out: dict[str, list[str]] = {}
    while queue and left:
        space_id, goals = queue.popleft()
        out.setdefault(space_id, []).append(goals[0])
        left -= 1
        if goals[1:]:
            queue.append((space_id, goals[1:]))
    return [NightWork(space_id, at, goals) for space_id, goals in out.items()]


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
