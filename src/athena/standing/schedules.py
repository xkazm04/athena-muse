"""A static project's schedules (LIFECYCLE.md, 5): what a `fetch` routine may be, making one and
taking one away. The page's form and Athena's `schedule_fetch` both come through `plan` and `create`,
so both are held to the same rules.

A schedule reads only a site the project already trusts (ADR 0014: trust comes from a chore's
onboarding); nothing here grants trust."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from athena.browser import sites
from athena.codes import Said, said
from athena.contracts import CADENCE_MIN_S, NAME_MAX, Routine
from athena.errors import ApiError
from athena.routines.store import URL_MAX
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

ASK_MAX = 500  # what to keep, in the person's words
EVERY_MIN = CADENCE_MIN_S // 60
EVERY_MAX = 366 * 24 * 60  # a year: past it the due time leaves what a date can hold
_AT = re.compile(r"(?:[01]\d|2[0-3]):[0-5]\d")


@dataclass(frozen=True)
class Plan:
    """A schedule that may be set, as checked."""

    name: str
    url: str
    ask: str
    cadence_s: int
    at: str | None


def _bad(code: str, **values: Any) -> ApiError:
    return ApiError("bad_request", said(code, **values))


def when_said(cadence_s: int, at: str | None) -> Said:
    """When a schedule runs, as words with their code."""
    return said("standing.when.at", at=at) if at else said("standing.when.every", n=cadence_s // 60)


def _text(body: dict[str, Any], name: str, limit: int) -> str:
    value = body.get(name)
    text = " ".join(value.split()) if isinstance(value, str) else ""
    return text if len(text) <= limit else ""


def of_space(daemon: Daemon, space_id: str) -> list[Routine]:
    return [r for r in daemon.routines.of_space(space_id) if r["kind"] == "fetch"]


def open_project(daemon: Daemon, space_id: str) -> None:
    """ApiError unless the project is one a schedule may be set in: it exists, is open and is not a
    need answered once (nothing runs for one)."""
    if not space_id or not daemon.spaces.exists(space_id):
        raise ApiError("unknown_ref", "no such project")
    daemon.spaces.ensure_open(space_id, "no schedule is set in it")
    if daemon.spaces.get(space_id).get("life") == "once":
        raise _bad("standing.once")


def plan(daemon: Daemon, space_id: str, body: dict[str, Any]) -> Plan:
    """The schedule `body` describes, or ApiError in plain words naming what is wrong."""
    open_project(daemon, space_id)
    name = _text(body, "name", NAME_MAX)
    if not name:
        raise _bad("standing.name", max=NAME_MAX)
    raw = body.get("url")
    raw = raw.strip() if isinstance(raw, str) else ""
    try:
        origin, url = sites.probe_address(raw if len(raw) <= URL_MAX else "")
    except (ApiError, ValueError):
        raise _bad("standing.url", max=URL_MAX) from None
    if not daemon.sites.trusted(space_id, origin):
        raise _bad("standing.site", site=sites.host_of(origin))
    ask = _text(body, "ask", ASK_MAX)
    if not ask:
        raise _bad("standing.ask", max=ASK_MAX)
    every, at = body.get("every_minutes"), body.get("at")
    if (every is None) == (at is None):
        raise _bad("standing.when")
    if every is not None:
        if isinstance(every, bool) or not isinstance(every, int) or not EVERY_MIN <= every <= EVERY_MAX:
            raise _bad("standing.every", least=EVERY_MIN)
        cadence = every * 60
    else:
        if not isinstance(at, str) or not _AT.fullmatch(at):
            raise _bad("standing.at")
        cadence = 24 * 3600
    most = int(Params(daemon.settings).number("schedules_max"))
    have = len(of_space(daemon, space_id))
    if have >= most:
        raise _bad("standing.full", n=have)
    return Plan(name, url, ask, cadence, at if every is None else None)


def create(daemon: Daemon, space_id: str, checked: Plan) -> Routine:
    """Sets a checked schedule. The project starts keeping notes, which is where the finds go."""
    from athena.standing import backstop

    kinds = daemon.records.kinds(space_id)
    if "note" not in kinds:
        daemon.records.set_kinds(space_id, {"kinds": [*kinds, "note"]})
    routine = daemon.routines.add_fetch(
        space_id, checked.name, checked.url, checked.ask, checked.cadence_s, checked.at
    )
    backstop.reconcile(daemon)
    return routine


def find(daemon: Daemon, space_id: str, args: dict[str, Any]) -> Routine | None:
    """The schedule a signed card set, when it is there (ADR 0056: what became of an interrupted run)."""
    for routine in of_space(daemon, space_id):
        if routine["name"] == args.get("name") and routine.get("ask") == args.get("ask"):
            return routine
    return None


def remove(daemon: Daemon, routine_id: str) -> None:
    """Takes a schedule away, and the Task Scheduler entry with the last one that needed it. What it
    found stays."""
    from athena.standing import backstop

    if daemon.routines.get(routine_id)["kind"] != "fetch":
        raise _bad("standing.not_schedule")
    daemon.routines.remove(routine_id)
    backstop.reconcile(daemon)


def active(daemon: Daemon) -> list[Routine]:
    """Every schedule that is on, in a project that is open: what keeps her running with the window
    closed."""
    rows = daemon.store.query(
        "SELECT r.id FROM routines r JOIN spaces s ON s.id = r.space_id"
        " WHERE r.kind = 'fetch' AND r.state = 'on' AND COALESCE(s.phase, '') != 'closed'"
        " ORDER BY r.created, r.rowid"
    )
    return [daemon.routines.get(r["id"]) for r in rows]


def held(daemon: Daemon) -> int:
    """How many schedules there are at all, paused and closed ones too."""
    rows = daemon.store.query("SELECT COUNT(*) AS n FROM routines WHERE kind = 'fetch'")
    return int(rows[0]["n"])
