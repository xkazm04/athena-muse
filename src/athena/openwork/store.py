"""A project's roadmap and folder (LIFECYCLE.md, 6): the one true copy, and the seam agent runs read.

One row per open-ended project: the folder it was adopted from ("" for none) and, as JSON, its priorities
and goals in the person's order, how much she decides at night, the containment, the agents, the setup and
the checks, and whether unsandboxed runs were turned on. A readable copy, `roadmap.md`, is rewritten under
the data folder on every change. Nothing is ever written into the project's own folder.
"""

from __future__ import annotations

import contextlib
import json
import logging
import os
import typing
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any, Literal, cast

from athena.clock import mint, now_iso, parse_iso
from athena.codes import Said, said
from athena.contracts import (
    BothWay,
    CodingAgent,
    Containment,
    Goal,
    GoalStatus,
    NightAutonomy,
    NightGap,
    NightReport,
    Priority,
    Roadmap,
    SecondReader,
)
from athena.errors import ApiError
from athena.openwork import allowed
from athena.openwork.facts import reads_as_run, runs_tests
from athena.runs.store import RunTable
from athena.runs.store import kept as work_kept
from athena.store import readable

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

READABLE = "roadmap.md"
PRIORITY_PREFIX, GOAL_PREFIX = "pri_", "goal_"
#: What one roadmap holds, and how long its words may be (the view's fields cut at the same lengths).
PRIORITIES_MAX = 24
GOALS_MAX = 200
TITLE_MAX = 120
TEXT_MAX = 240  # a why, a done-when
CHECKS_MAX = 12
COMMAND_MAX = 500

AGENTS: tuple[CodingAgent, ...] = typing.get_args(CodingAgent)
STATUSES: tuple[GoalStatus, ...] = typing.get_args(GoalStatus)
AGENT_NAMES = {"claude_code": "Claude Code", "codex": "Codex"}


def empty() -> dict[str, Any]:
    """A roadmap nobody has agreed: nothing runs by itself and no unsandboxed run starts."""
    return {
        "priorities": [],
        "goals": [],
        "autonomy": "written",
        "containment": "none",
        "agents": [],
        "checks": [],
        "setup": [],
        "unsandboxed_agreed": False,
    }


def _row(daemon: Daemon, space_id: str) -> tuple[str, dict[str, Any]] | None:
    rows = daemon.store.query("SELECT folder, body FROM open_projects WHERE space_id = ?", (space_id,))
    return (str(rows[0]["folder"]), json.loads(rows[0]["body"])) if rows else None


def _put(daemon: Daemon, space_id: str, folder: str, body: dict[str, Any]) -> None:
    now = now_iso()
    daemon.store.run(
        "INSERT INTO open_projects(space_id, folder, body, created, updated) VALUES (?,?,?,?,?) "
        "ON CONFLICT(space_id) DO UPDATE SET folder = excluded.folder, body = excluded.body, "
        "updated = excluded.updated",
        (space_id, folder, json.dumps(body, ensure_ascii=False), now, now),
    )


def folder_of(daemon: Daemon, space_id: str) -> Path | None:
    """The folder a project was adopted from; None when it was not."""
    row = _row(daemon, space_id)
    return Path(row[0]) if row is not None and row[0] else None


def with_folder(daemon: Daemon) -> list[str]:
    """The projects adopted from a folder that are not closed, the one last changed first: where a coding
    agent can work. One read, however many projects there are."""
    rows = daemon.store.query(
        "SELECT s.id FROM open_projects p JOIN spaces s ON s.id = p.space_id"
        " WHERE p.folder != '' AND COALESCE(s.phase, '') != 'closed' ORDER BY s.updated DESC, s.rowid DESC"
    )
    return [r["id"] for r in rows]


def project_of(daemon: Daemon, folder: Path) -> str | None:
    """The project already adopted from `folder` (resolved), if one is."""
    for r in daemon.store.query("SELECT space_id, folder FROM open_projects WHERE folder != ''"):
        if os.path.normcase(str(r["folder"])) == os.path.normcase(str(folder)):
            return str(r["space_id"])
    return None


def point_at(daemon: Daemon, space_id: str, folder: Path) -> None:
    """Keeps the folder a project is being adopted from, before its roadmap is agreed."""
    with daemon.store.tx():
        row = _row(daemon, space_id)
        _put(daemon, space_id, str(folder), row[1] if row is not None else empty())


def _view(folder: str, body: dict[str, Any]) -> Roadmap:
    out: dict[str, Any] = {k: body.get(k, v) for k, v in empty().items()}  # an older row has no setup
    out["goals"] = _homed(out["goals"], out["priorities"])
    if body.get("own_tests"):
        out["own_tests"] = True
    if body.get("refills"):
        out["refills"] = True
    if body.get("mends"):
        out["mends"] = True
    if body.get("open_agents"):
        out["open_agents"] = True
    if body.get("second_reader"):
        out["second_reader"] = body["second_reader"]
    if body.get("may_run"):
        out["may_run"] = body["may_run"]
    if folder:
        out["folder"] = folder
    if body.get("simulated"):
        out["simulated"] = True
    return cast("Roadmap", out)


def _homed(goals: list[Goal], priorities: list[Priority]) -> list[Goal]:
    """The goals, one whose priority is not there under the last one. Another computer's priority may arrive
    after its goal, or have been removed there while a goal was added to it here: nobody would see the goal,
    and a night would still work it."""
    ids = {p["id"] for p in priorities}
    if not ids or all(g["priority"] in ids for g in goals):
        return goals
    last = priorities[-1]["id"]
    return [g if g["priority"] in ids else {**g, "priority": last} for g in goals]


def roadmap(daemon: Daemon, space_id: str) -> Roadmap:
    """The project's roadmap, in the person's order."""
    row = _row(daemon, space_id)
    return _view(*row) if row is not None else _view("", empty())


@dataclass(frozen=True)
class Adopted:
    """A project, the folder it was adopted from and its roadmap."""

    space_id: str
    folder: Path
    road: Roadmap


def adopted(daemon: Daemon) -> list[Adopted]:
    """Every project adopted from a folder that is not closed, in the order of the project list, in one read.
    One whose roadmap cannot be read is left out and logged."""
    rows = daemon.store.query(
        "SELECT o.space_id, o.folder, o.body FROM open_projects o JOIN spaces s ON s.id = o.space_id"
        " WHERE o.folder != '' AND COALESCE(s.phase, '') != 'closed' ORDER BY s.updated DESC, s.rowid DESC"
    )

    def read(r: Any) -> Adopted:
        folder = str(r["folder"])
        return Adopted(r["space_id"], Path(folder), _view(folder, json.loads(r["body"])))

    return readable("a roadmap", rows, read)


def touch(daemon: Daemon, space_id: str) -> None:
    """The project changed: the window reads its roadmap again."""
    daemon.store.run("UPDATE spaces SET updated = ? WHERE id = ?", (now_iso(), space_id))


def _announce(daemon: Daemon, space_id: str) -> None:
    write_readable(daemon, space_id)
    daemon.events.publish({"type": "space_changed", "space_id": space_id})


def agree(daemon: Daemon, space_id: str, agreed: dict[str, Any]) -> Roadmap:
    """The first roadmap, as the onboarding's signature agreed it: the project is open-ended from now."""
    with daemon.store.tx():
        row = _row(daemon, space_id)
        folder, body = row if row is not None else ("", empty())
        body = {**body, **agreed}
        _put(daemon, space_id, folder, body)
        daemon.store.run("UPDATE spaces SET life = 'open' WHERE id = ?", (space_id,))
        touch(daemon, space_id)
    _announce(daemon, space_id)
    return _view(folder, body)


def name_checks(daemon: Daemon, space_id: str, commands: list[str]) -> None:
    """The project's own tests, by the commands a run passed them with, are its checks from now on: while
    the person had agreed to its tests and to no command by name (ADR 0105). The yes stays beside them, so
    the next agent is told that what it builds needs tests."""
    with daemon.store.tx():
        row = _row(daemon, space_id)
        if row is None or not commands or row[1]["checks"] or not row[1].get("own_tests"):
            return
        _put(daemon, space_id, row[0], {**row[1], "checks": commands[:CHECKS_MAX]})


def drafted(
    daemon: Daemon, space_id: str, priorities: list[Priority], goals: list[Goal], *, simulated: bool
) -> bool:
    """A first roadmap she drafted for a project kept from a need: kept only while the project still has
    no folder and no priority (the person's own comes first). Whether it was kept."""
    with daemon.store.tx():
        daemon.spaces.get(space_id)  # unknown_ref when it was erased meanwhile
        row = _row(daemon, space_id)
        folder, body = row if row is not None else ("", empty())
        if folder or body["priorities"]:
            return False
        body = {**body, "priorities": priorities, "goals": goals}
        if simulated:
            body["simulated"] = True
        _put(daemon, space_id, folder, body)
    return True


def announce(daemon: Daemon, space_id: str) -> None:
    """The project's roadmap, or what is said of it, changed: the window reads it again."""
    with contextlib.suppress(ApiError):  # erased meanwhile: nothing to read again
        touch(daemon, space_id)
        _announce(daemon, space_id)


def new_priority(title: str, why: str = "") -> Priority:
    out: Priority = {"id": mint(PRIORITY_PREFIX), "title": title[:TITLE_MAX]}
    if why:
        out["why"] = why[:TEXT_MAX]
    return out


def new_goal(priority: str, title: str, done_when: str, status: GoalStatus = "proposed") -> Goal:
    return {
        "id": mint(GOAL_PREFIX),
        "priority": priority,
        "title": title[:TITLE_MAX],
        "done_when": done_when[:TEXT_MAX],
        "status": status,
    }


def set_goal_status(
    daemon: Daemon, space_id: str, goal_id: str, status: GoalStatus, continues: str | None = None
) -> None:
    """Moves one goal (`move_goal`), rewrites the readable copy of the roadmap and tells the windows."""
    move_goal(daemon, space_id, goal_id, status, continues)
    _announce(daemon, space_id)


def move_goal(
    daemon: Daemon, space_id: str, goal_id: str, status: GoalStatus, continues: str | None = None
) -> None:
    """Writes where one goal stands, in the caller's transaction when there is one; the caller calls
    `announce` once that is committed, since neither the file nor a window can be told back. A goal that
    leaves the queue for anything but its run goes on from no earlier one; `continues` names the run a
    queued one goes on from."""
    if status not in STATUSES:
        raise ApiError("bad_request", f"a goal's status is one of {', '.join(STATUSES)}")
    with daemon.store.tx():
        row = _row(daemon, space_id)
        goal = next((g for g in row[1]["goals"] if g["id"] == goal_id), None) if row is not None else None
        if row is None or goal is None:
            raise ApiError("unknown_ref", "there is no such goal in this project")
        goal["status"] = status
        if status not in ("queued", "running"):
            goal.pop("continues", None)
        elif continues is not None:
            goal["continues"] = continues
        _put(daemon, space_id, row[0], row[1])
        touch(daemon, space_id)


def tied(daemon: Daemon) -> list[tuple[str, Roadmap]]:
    """The projects, closed ones too, with a goal that says a run works on it or waits for its signature,
    in one read. One whose roadmap cannot be read is left out and logged."""
    rows = daemon.store.query(
        "SELECT space_id, folder, body FROM open_projects WHERE EXISTS (SELECT 1 FROM"
        " json_each(CASE WHEN json_valid(body) THEN body ELSE '{}' END, '$.goals') g"
        " WHERE json_extract(g.value, '$.status') IN ('running', 'review'))"
    )
    return readable(
        "a roadmap", rows, lambda r: (r["space_id"], _view(str(r["folder"]), json.loads(r["body"])))
    )


# --- the person's standing word that finished work goes in (ADR 0213) ----------------------------------

#: In the row beside the roadmap, so it goes with the project: `since`, `branch`, `push`, `remote`. No part of
#: the roadmap a window or another computer reads or writes: `athena.runs.puts_in` alone does.
_PUTS_IN = "puts_in"
#: Beside it: the commit the folder is being moved to, while it is.
_MOVING = "moving"


def word(daemon: Daemon, space_id: str) -> dict[str, Any] | None:
    row = _row(daemon, space_id)
    return row[1].get(_PUTS_IN) if row is not None else None


def keep_word(daemon: Daemon, space_id: str, given: dict[str, Any] | None) -> None:
    """Writes the word the person gave, or takes it away."""
    _beside(daemon, space_id, _PUTS_IN, given)


def moving(daemon: Daemon, space_id: str) -> str | None:
    row = _row(daemon, space_id)
    return row[1].get(_MOVING) if row is not None else None


def note_moving(daemon: Daemon, space_id: str, sha: str | None) -> None:
    _beside(daemon, space_id, _MOVING, sha)


def _beside(daemon: Daemon, space_id: str, key: str, value: Any) -> None:
    with daemon.store.tx():
        folder, body = _row(daemon, space_id) or ("", empty())
        if body.get(key) == value:
            return
        kept = {k: v for k, v in body.items() if k != key}
        _put(daemon, space_id, folder, kept if value is None else {**kept, key: value})


def with_word(daemon: Daemon) -> list[str]:
    """The projects that are not closed where such a word is given."""
    rows = daemon.store.query(
        "SELECT p.space_id FROM open_projects p JOIN spaces s ON s.id = p.space_id"
        " WHERE COALESCE(s.phase, '') != 'closed' AND json_valid(p.body)"
        f" AND json_extract(p.body, '$.{_PUTS_IN}') IS NOT NULL ORDER BY s.rowid"
    )
    return [r["space_id"] for r in rows]


def half_moved(daemon: Daemon) -> list[str]:
    """The projects whose folder was being moved when a daemon died."""
    rows = daemon.store.query(
        "SELECT space_id FROM open_projects WHERE json_valid(body)"
        f" AND json_extract(body, '$.{_MOVING}') IS NOT NULL"
    )
    return [r["space_id"] for r in rows]


# --- the goals she writes herself (ADR 0216) --------------------------------------------------------

#: In the row beside the roadmap, of this computer alone: how many she wrote today and when she may try again
#: (`openwork/refill.py`), and the goals taken off the list, which she is not to write again.
_REFILL, _GONE = "refill", "goals_gone"
#: Some 80 days of 12 goals: about 80 KB in the row, which is read with the roadmap. What of them a model is
#: told is a smaller share (`refill.GONE_CHARS`); all of them are held against its answer.
GONE_KEPT = 1000


def refilling(daemon: Daemon) -> list[str]:
    """The projects with a folder, not closed, where the person agreed that she writes further goals."""
    rows = daemon.store.query(
        "SELECT p.space_id FROM open_projects p JOIN spaces s ON s.id = p.space_id"
        " WHERE p.folder != '' AND COALESCE(s.phase, '') != 'closed' AND json_valid(p.body)"
        " AND json_extract(p.body, '$.refills') = 1 ORDER BY s.rowid"
    )
    return [r["space_id"] for r in rows]


def refill_kept(daemon: Daemon, space_id: str) -> dict[str, Any]:
    row = _row(daemon, space_id)
    return dict(row[1].get(_REFILL) or {}) if row is not None else {}


def keep_refill(daemon: Daemon, space_id: str, kept: dict[str, Any]) -> None:
    with daemon.store.tx():
        if daemon.spaces.exists(space_id):  # erased meanwhile: no row is made for it again
            _beside(daemon, space_id, _REFILL, kept)


def gone(daemon: Daemon, space_id: str) -> list[dict[str, str]]:
    """The goals taken off the list that she is not to write again: `title` and how each stood, the last taken
    off last."""
    row = _row(daemon, space_id)
    return list(row[1].get(_GONE, [])) if row is not None else []


def _note_gone(body: dict[str, Any], goals: list[Goal]) -> None:
    """Remembers goals taken off: all where she may write further ones, else those she wrote, since the
    other computer may be the one that writes next. Past the limit the oldest done ones go first."""
    was = {"done": "done"}
    added = [
        {"title": g["title"], "status": was.get(g["status"], "dropped")}
        for g in goals
        if body.get("refills") or g.get("by_her")
    ]
    if added:
        kept = [*body.get(_GONE, []), *added]
        while len(kept) > GONE_KEPT:
            kept.pop(next((n for n, one in enumerate(kept) if one["status"] == "done"), 0))
        body[_GONE] = kept


def add_goals(
    daemon: Daemon,
    space_id: str,
    goals: list[Goal],
    off: typing.Collection[str] = (),
    *,
    first: bool = False,
) -> None:
    """Puts goals after the ones there are, or before them (`first`), and takes those with the ids `off` from
    the list, in the caller's transaction, which has looked whether they may come and go. The caller calls
    `announce` after it."""
    with daemon.store.tx():
        row = _row(daemon, space_id)
        if row is not None:
            body = dict(row[1])
            _note_gone(body, [g for g in body["goals"] if g["id"] in off])
            stay = [g for g in body["goals"] if g["id"] not in off]
            body["goals"] = [*goals, *stay] if first else [*stay, *goals]
            _put(daemon, space_id, row[0], body)


# --- what came of the last night -----------------------------------------------------------------------

_NIGHT = "last_night"  # in the row beside the roadmap, so it goes with the project


def night_report(daemon: Daemon, space_id: str) -> NightReport | None:
    """The last night that had something to say in this project."""
    row = _row(daemon, space_id)
    report = row[1].get(_NIGHT) if row is not None else None
    if report is None:
        return None
    return cast("NightReport", {k: v for k, v in report.items() if k != "stands"})


def note_night(
    daemon: Daemon,
    space_id: str,
    night: str,
    *,
    run: str | None = None,
    problem: Said | None = None,
    if_silent: bool = False,
    stands: bool = False,
) -> None:
    """Adds to `night`'s one entry: a run the host started, or why one did not start (the latest reason
    stands; a run that starts after all takes it away). `if_silent` adds the reason only to a night that
    has nothing to say yet. `stands`: an agent broke, which stays the night's reason whatever starts or
    is refused after it."""

    def add(report: dict[str, Any]) -> None:
        if if_silent and (report["runs"] or "problem" in report):
            return
        if run is not None:
            report["runs"] = [*report["runs"], run]
            if not report.get("stands"):
                report.pop("problem", None)
                report.pop("problem_code", None)
        if problem is not None and not report.get("stands"):
            report["problem"], report["problem_code"] = problem.text, problem.code
            if stands:
                report["stands"] = True

    _on_night(daemon, space_id, night, add)


def note_gap(
    daemon: Daemon, space_id: str, night: str, gap: NightGap, span: tuple[datetime, datetime]
) -> None:
    """Adds to `night`'s one entry a time in which nothing could run (ADR 0103), and how much of the night,
    from `span[0]` to `span[1]`, such times took altogether."""

    def add(report: dict[str, Any]) -> None:
        report["gaps"] = gaps = [*report.get("gaps", []), gap]
        began, ended = span
        lost = 0.0
        for one in gaps:
            since, until = parse_iso(one["since"]), parse_iso(one["until"])
            assert since is not None and until is not None
            lost += max(0.0, (min(until, ended) - max(since, began)).total_seconds())
        report["lost_min"] = round(lost / 60)
        report["night_min"] = round((ended - began).total_seconds() / 60)

    _on_night(daemon, space_id, night, add)


def _on_night(daemon: Daemon, space_id: str, night: str, add: Callable[[dict[str, Any]], None]) -> None:
    """Changes `night`'s one entry, a new one when the last kept is another night's."""
    with daemon.store.tx():
        if not daemon.spaces.exists(space_id):
            return
        row = _row(daemon, space_id)
        folder, body = row if row is not None else ("", empty())
        had = body.get(_NIGHT)
        new: dict[str, Any] = {"night": night, "runs": []}
        report = dict(had) if had and had["night"] == night else dict(new)
        add(report)
        if report in (had, new):
            return
        _put(daemon, space_id, folder, {**body, _NIGHT: report})
    announce(daemon, space_id)


# --- the person's changes ------------------------------------------------------------------------------


def _bad(reason: str) -> ApiError:
    return ApiError("bad_request", reason)


def _words(value: Any, where: str, n: int, *, required: bool = True) -> str:
    if value is None and not required:
        return ""
    if not isinstance(value, str):
        raise _bad(f"{where} must be text")
    text = " ".join(value.split())
    if (required and not text) or len(text) > n:
        raise _bad(f"{where} is {1 if required else 0} to {n} characters")
    return text


def _items(value: Any, where: str, n: int) -> list[dict[str, Any]]:
    if not isinstance(value, list) or not all(isinstance(x, dict) for x in value) or len(value) > n:
        raise _bad(f"{where} is a list of at most {n}")
    return value


def _known(item: dict[str, Any], had: typing.Collection[str], seen: set[str]) -> str:
    """The id an item of a list keeps: "" for a new one, else one the roadmap holds, once."""
    given = item.get("id")
    if given == "" or given is None:
        return ""
    if not isinstance(given, str) or given not in had or given in seen:
        raise ApiError("bad_request", said("openwork.roadmap.stale"))
    seen.add(given)
    return given


def _priorities(value: Any, had: list[Priority]) -> list[Priority]:
    known = {p["id"] for p in had}
    seen: set[str] = set()
    out: list[Priority] = []
    for item in _items(value, "priorities", PRIORITIES_MAX):
        pid = _known(item, known, seen) or mint(PRIORITY_PREFIX)
        made: Priority = {"id": pid, "title": _words(item.get("title"), "a priority's title", TITLE_MAX)}
        if why := _words(item.get("why"), "a priority's why", TEXT_MAX, required=False):
            made["why"] = why
        out.append(made)
    return out


def _goals(
    value: Any,
    had: list[Goal],
    waiting: typing.Collection[str],
    work: typing.Mapping[str, str],
    away: typing.Mapping[str, str],
) -> list[Goal]:
    """`work`: for each goal, the run whose work it may go on from. `away`: for each goal that a run on
    another computer of the person holds, what that computer is called."""
    known = {g["id"]: g["status"] for g in had}
    went_on = {g["id"]: g["continues"] for g in had if "continues" in g}
    hers = {g["id"]: (g["title"], g["done_when"]) for g in had if g.get("by_her")}
    mending = {g["id"]: g["mends"] for g in had if "mends" in g}
    seen: set[str] = set()
    out: list[Goal] = []
    for item in _items(value, "goals", GOALS_MAX):
        gid = _known(item, known, seen)
        status = item.get("status")
        if status not in STATUSES:
            raise _bad(f"a goal's status is one of {', '.join(STATUSES)}")
        was = known[gid] if gid else None
        if status != was and gid in away:
            raise ApiError("bad_request", said("both.goal_elsewhere", device=away[gid]))
        # only a run starts or ends a goal it is working on
        if status != was and "running" in (status, was):
            raise ApiError("bad_request", said("openwork.roadmap.running"))
        # a run that waits for the signature moves its goal when the card is signed or declined
        if status != was and gid in waiting:
            raise ApiError("bad_request", said("openwork.roadmap.review"))
        out.append(
            {
                "id": gid or mint(GOAL_PREFIX),
                "priority": _words(item.get("priority"), "a goal's priority", 40),
                "title": _words(item.get("title"), "a goal's title", TITLE_MAX),
                "done_when": _words(item.get("done_when"), "a goal's done-when", TEXT_MAX),
                "status": cast("GoalStatus", status),
            }
        )
        if hers.get(gid) == (out[-1]["title"], out[-1]["done_when"]):  # one the person words anew is theirs
            out[-1]["by_her"] = True
        if gid in mending:
            out[-1]["mends"] = mending[gid]
        # kept only while it is queued for it or worked; a new one only for work there is
        given = item.get("continues")
        if status == "running" and gid in went_on:
            out[-1]["continues"] = went_on[gid]
        elif status == "queued" and given:
            if not isinstance(given, str) or given not in (went_on.get(gid), work.get(gid)):
                raise ApiError("bad_request", said("openwork.roadmap.no_work"))
            out[-1]["continues"] = given
    for gone in (g["id"] for g in had if g["id"] in away and g["id"] not in seen):
        raise ApiError("bad_request", said("both.goal_elsewhere", device=away[gone]))
    if any(g["status"] == "running" and g["id"] not in seen for g in had):
        raise ApiError("bad_request", said("openwork.roadmap.running"))
    if any(g["id"] in waiting and g["id"] not in seen for g in had):
        raise ApiError("bad_request", said("openwork.roadmap.review"))
    return out


def _one(value: Any, allowed: tuple[str, ...], where: str) -> str:
    if value not in allowed:
        raise _bad(f"{where} is one of {', '.join(allowed)}")
    return cast("str", value)


def _reader(value: Any) -> SecondReader:
    from athena.spaces import model_word  # here: spaces is built on the store, which this module serves

    if not isinstance(value, dict) or set(value) - {"agent", "model"} or value.get("agent") not in AGENTS:
        raise _bad(f"second_reader names an agent, {' or '.join(AGENTS)}, and may name its model")
    out: SecondReader = {"agent": value["agent"]}
    if model := model_word(value.get("model", "")):
        out["model"] = model
    return out


def _commands(value: Any, where: str) -> list[str]:
    if not isinstance(value, list) or len(value) > CHECKS_MAX:
        raise _bad(f"{where} is a list of at most {CHECKS_MAX} commands")
    out: list[str] = []
    for item in value:
        if not isinstance(item, str) or not item.strip() or len(item) > COMMAND_MAX or "\n" in item.strip():
            raise _bad(f"each of {where} is one command of 1 to {COMMAND_MAX} characters")
        if not reads_as_run(item.strip()):
            raise _bad(f"each of {where} is written without hidden or reordering characters")
        out.append(item.strip())
    return list(dict.fromkeys(out))


def change(daemon: Daemon, space_id: str, body: dict[str, Any]) -> Roadmap:
    """The person's change: an omitted part stays, a list given replaces the list."""
    daemon.spaces.get(space_id)  # unknown_ref for a project that is not there
    daemon.spaces.ensure_open(space_id, "nothing starts in it")
    unknown = set(body) - {
        *empty(),
        "own_tests",
        "open_agents",
        "refills",
        "mends",
        "second_reader",
        "may_run",
    }
    if unknown:
        raise _bad(f"a roadmap has no {str(sorted(unknown)[0])[:40]}")
    with daemon.store.tx():
        row = _row(daemon, space_id)
        folder, kept = row if row is not None else ("", empty())
        strays = {g["id"] for g in kept["goals"]} - {
            g["id"] for g in kept["goals"] if g["priority"] in {p["id"] for p in kept["priorities"]}
        }
        if "priorities" in body:
            kept["priorities"] = _priorities(body["priorities"], kept["priorities"])
        if "goals" in body:
            table = RunTable(daemon.store)
            work = work_kept(table.of_space(space_id))
            held = table.held_elsewhere(space_id)
            away = {goal: daemon.both.name_of(device) for goal, device in held.items()}
            before = kept["goals"]
            kept["goals"] = _goals(body["goals"], before, table.waiting(space_id), work, away)
            stay = {g["id"] for g in kept["goals"]}
            _note_gone(kept, [g for g in before if g["id"] not in stay])
        if strays and ("priorities" in body or "goals" in body):  # settled with the person's own change
            homed = {g["id"]: g for g in _homed(kept["goals"], kept["priorities"])}
            kept["goals"] = [homed[g["id"]] if g["id"] in strays else g for g in kept["goals"]]
        ids = {p["id"] for p in kept["priorities"]}
        if any(g["priority"] not in ids and g["id"] not in strays for g in kept["goals"]):
            raise ApiError("bad_request", said("openwork.roadmap.orphan"))
        if "autonomy" in body:
            kept["autonomy"] = _one(body["autonomy"], typing.get_args(NightAutonomy), "autonomy")
        if "containment" in body:
            kept["containment"] = _one(body["containment"], typing.get_args(Containment), "containment")
        if "agents" in body:
            agents = body["agents"]
            if not isinstance(agents, list) or any(a not in AGENTS for a in agents):
                raise _bad(f"agents is a list of {', '.join(AGENTS)}, preferred first")
            kept["agents"] = list(dict.fromkeys(agents))
        # commands: only this route, the signature and `name_checks` write them
        had = bool(kept["checks"])
        for part in ("checks", "setup"):
            if part in body:
                kept[part] = _commands(body[part], part)
        if "may_run" in body:
            kept["may_run"] = allowed.checked(body["may_run"])
        for part in ("unsandboxed_agreed", "own_tests", "open_agents", "mends"):
            if part in body:
                if not isinstance(body[part], bool):
                    raise _bad(f"{part} is true or false")
                kept[part] = body[part]
        if "refills" in body:
            if not isinstance(body["refills"], bool):
                raise _bad("refills is true or false")
            if not body["refills"]:
                kept.pop("refills", None)
            elif not kept.get("refills"):  # given anew: she looks at once, and the day's number stands
                kept["refills"] = True
                kept[_REFILL] = {k: v for k, v in kept.get(_REFILL, {}).items() if k in ("day", "wrote")}
        if "second_reader" in body:
            if body["second_reader"] is None:
                kept.pop("second_reader", None)
            else:
                kept["second_reader"] = _reader(body["second_reader"])
        # Commands that are none of its tests stand in for them, and so does none once the last is taken away.
        asked = body.get("own_tests") and not kept["checks"]
        if (had or kept["checks"]) and not asked and not any(map(runs_tests, kept["checks"])):
            kept.pop("own_tests", None)
        _put(daemon, space_id, folder, kept)
        touch(daemon, space_id)
    _announce(daemon, space_id)
    return _view(folder, kept)


# --- on several computers of one person (ADR 0206) ---------------------------------------------------

_BEGAN = "began"  # in the row beside the roadmap: the first commit of the project's folder


def began_with(daemon: Daemon, space_id: str, repo: str) -> None:
    """Keeps by which first commit the project's folder is known on another computer."""
    with daemon.store.tx():
        folder, body = _row(daemon, space_id) or ("", empty())
        if body.get(_BEGAN) != repo:
            _put(daemon, space_id, folder, {**body, _BEGAN: repo})


def began(daemon: Daemon, space_id: str) -> str | None:
    row = _row(daemon, space_id)
    found = row[1].get(_BEGAN) if row is not None else None
    return found if isinstance(found, str) else None


Shelf = Literal["priorities", "goals"]
SHELVES: tuple[Shelf, ...] = ("priorities", "goals")
#: In the row beside the roadmap: the ids of each list in the order the computers last agreed on.
_ORDER = "order_agreed"


def listed(daemon: Daemon, space_id: str, shelf: Shelf) -> list[dict[str, Any]]:
    """The priorities or the goals as they are kept."""
    row = _row(daemon, space_id)
    return list(row[1].get(shelf, [])) if row is not None else []


def _in_order(agreed: list[str], ids: typing.Iterable[str]) -> list[str]:
    """These ids as the order puts them; those it does not name after them, by id."""
    rank = {i: n for n, i in enumerate(agreed)}
    return sorted(ids, key=lambda i: (rank.get(i, len(rank)), i))


def order_of(body: dict[str, Any], shelf: Shelf) -> list[str]:
    """The order that stands: the one agreed while the list is in it, else the list's own, which the person
    made since. Empty while goals arrive whose order is not here yet: they are by id, and nobody put them
    so."""
    agreed: list[str] | None = body.get(_ORDER, {}).get(shelf)
    ids = [item["id"] for item in body.get(shelf, [])]
    return agreed if agreed is not None and ids == _in_order(agreed, ids) else ids


def order(daemon: Daemon, space_id: str, shelf: Shelf, *, agree: bool = False) -> list[str]:
    """`order_of` for a project. `agree`: it is told to the other computers now, so a goal added after it is
    one more behind it and no other order."""
    row = _row(daemon, space_id)
    if row is None:
        return []
    ids = order_of(row[1], shelf)
    if agree and ids and ids != row[1].get(_ORDER, {}).get(shelf):
        _put(daemon, space_id, row[0], {**row[1], _ORDER: {**row[1].get(_ORDER, {}), shelf: ids}})
    return ids


def _shelve(body: dict[str, Any], shelf: Shelf, agreed: list[str], items: dict[str, Any]) -> dict[str, Any]:
    return {
        **body,
        shelf: [items[i] for i in _in_order(agreed, items)],
        _ORDER: {**body.get(_ORDER, {}), shelf: agreed},
    }


def put_listed(
    daemon: Daemon, space_id: str, shelf: Shelf, item_id: str, item: Priority | Goal | None
) -> None:
    """Puts one priority or goal of another computer's in the place of the one here, or takes it out (None),
    where the order that stands has it."""
    with daemon.store.tx():
        folder, body = _row(daemon, space_id) or ("", empty())
        items: dict[str, Any] = {one["id"]: one for one in body.get(shelf, [])}
        if item is not None:
            items[item_id] = item
        elif (taken := items.pop(item_id, None)) is None:
            return
        elif shelf == "goals":
            _note_gone(body, [taken])
        _put(daemon, space_id, folder, _shelve(body, shelf, order_of(body, shelf), items))
        touch(daemon, space_id)


def agree_order(daemon: Daemon, space_id: str, shelf: Shelf, ids: list[str]) -> None:
    """The order as another computer has it; empty: by id."""
    with daemon.store.tx():
        folder, body = _row(daemon, space_id) or ("", empty())
        items = {one["id"]: one for one in body.get(shelf, [])}
        _put(daemon, space_id, folder, _shelve(body, shelf, ids, items))
        touch(daemon, space_id)


def way(daemon: Daemon, space_id: str) -> BothWay:
    """How runs work in the project here, for a person on another computer to read."""
    road = roadmap(daemon, space_id)
    out: BothWay = {
        "autonomy": road["autonomy"],
        "containment": road["containment"],
        "agents": road["agents"],
        "checks": road["checks"],
        "setup": road["setup"],
    }
    if "may_run" in road:
        out["may_run"] = road["may_run"]
    return out


def way_of(raw: Any) -> BothWay | None:
    """The same as another computer sent it, held to what the person's own change is held to. None when it
    does not pass; of what an agent may run besides, what does not is left out and never shown."""
    if not isinstance(raw, dict) or not isinstance(raw.get("agents"), list):
        return None
    try:
        agents = [_one(a, AGENTS, "agents") for a in raw["agents"][: len(AGENTS)]]
        found: dict[str, Any] = {
            "autonomy": _one(raw.get("autonomy"), typing.get_args(NightAutonomy), "autonomy"),
            "containment": _one(raw.get("containment"), typing.get_args(Containment), "containment"),
            "agents": list(dict.fromkeys(agents)),
            "checks": _commands(raw.get("checks"), "checks"),
            "setup": _commands(raw.get("setup"), "setup"),
        }
    except ApiError:
        return None
    if may_run := allowed.standing(raw.get("may_run")):
        found["may_run"] = may_run
    return cast("BothWay", found)


def agree_way(daemon: Daemon, space_id: str, agreed: BothWay) -> None:
    """The person read on this computer how the project is worked on the other one and agreed to it here. What
    runs without a sandbox is asked for here by itself."""
    with daemon.store.tx():
        folder, body = _row(daemon, space_id) or ("", empty())
        kept = {k: v for k, v in body.items() if k not in ("open_agents", "may_run")}
        _put(daemon, space_id, folder, {**kept, **agreed, "unsandboxed_agreed": False})


# --- what a chat turn in the project reads --------------------------------------------------------------


def for_turn(daemon: Daemon, space_id: str) -> str | None:
    """The roadmap as a chat turn in the project reads it: the person's order and where each goal stands.
    None until a roadmap has a priority. A dropped goal is not the plan; a goal of a project without a
    folder is the person's, planned rather than queued for a run."""
    row = _row(daemon, space_id)
    if row is None or not row[1].get("priorities"):
        return None
    folder, body = row[0], _view(*row)
    lines = [
        "### Roadmap (the person's order: first is most important)",
        "Agent runs work its goals in a copy of the project's folder, one goal per run."
        if folder
        else "It has no folder: the person works its goals, and you with them in these chats; no coding "
        "agent does. A planned goal is one the person means to work on today or tonight.",
        "Say a goal is done only once it is: when the person says it is finished, or this chat shows its "
        "done-when met, record it with goal_done, and say it is done only once goal_done recorded it.",
    ]
    for n, p in enumerate(body["priorities"], 1):
        lines.append(f"{n}. {p['title']}" + (f": {p['why']}" if p.get("why") else ""))
        for g in body["goals"]:
            if g["priority"] == p["id"] and g["status"] != "dropped":
                status = "planned" if g["status"] == "queued" and not folder else g["status"]
                lines.append(f"   - [{status}] {g['title']} (done when: {g['done_when']})")
    return "\n".join(lines)


# --- the readable copy ---------------------------------------------------------------------------------


def readable_path(data_dir: Path | None, space_id: str) -> Path | None:
    return data_dir / "spaces" / space_id / READABLE if data_dir is not None and space_id else None


def markdown(name: str, plan: Roadmap) -> str:
    """The roadmap as a person reads it. Pure."""
    night = {
        "picks": "she picks goals from the top and runs them",
        "approves": "she proposes tonight's goals and waits",
        "written": "she runs only what you queued",
    }
    if plan["containment"] == "sandbox":
        held = "a sandbox"
        if plan.get("open_agents"):
            held += (
                "; an agent that none here can hold works without one, and can do anything you can, "
                "approving its own work included (you turned this on)"
            )
    elif plan["unsandboxed_agreed"]:
        held = (
            "none: a run is you on this computer and can do anything you can, approving its own work "
            "included (you turned this on)"
        )
    else:
        held = "none, and unsandboxed runs are not turned on: no run starts"
    agents = ", ".join(AGENT_NAMES[a] for a in plan["agents"]) or "none chosen"
    lines = [
        f"# {name}: roadmap",
        "",
        "Athena's copy, rewritten on every change; change the roadmap in the app. Nothing is written into "
        "the project's folder.",
    ]
    if plan.get("simulated"):
        lines += ["", "Simulated: the scripted engine wrote its priorities and goals."]
    lines += ["", f"- At night: {night[plan['autonomy']]}", f"- Containment: {held}", f"- Agents: {agents}"]
    if plan.get("refills"):
        lines.append("- Further goals: she writes some herself when few are left (you turned this on)")
    if plan.get("mends"):
        lines.append("- What a second reader holds: she has it mended herself (you turned this on)")
    lines.append("- Setup, before each run:" if plan["setup"] else "- Setup: none")
    lines += [f"  - `{c}`" for c in plan["setup"]]
    none = "the project's own tests, once it has some" if plan.get("own_tests") else "none agreed"
    lines.append("- Checks:" if plan["checks"] else f"- Checks: {none}")
    lines += [f"  - `{c}`" for c in plan["checks"]]
    if may_run := plan.get("may_run"):
        lines.append("- Agents may run these too (Athena never does):")
        lines += [f"  - `{one['command']}`{allowed.how(one)}" for one in may_run]
    for i, p in enumerate(plan["priorities"], 1):
        lines += ["", f"## {i}. {p['title']}"]
        if p.get("why"):
            lines.append(p["why"])
        for g in (g for g in plan["goals"] if g["priority"] == p["id"]):
            box = "x" if g["status"] == "done" else " "
            lines += [f"- [{box}] {g['title']} ({g['status']})", f"      Done when: {g['done_when']}"]
    return "\n".join(lines) + "\n"


def write_readable(daemon: Daemon, space_id: str) -> None:
    """Rewrites `roadmap.md`. A disk that refuses is logged: the roadmap itself is already kept."""
    path = readable_path(daemon.data_dir, space_id)
    if path is None:
        return
    text = markdown(daemon.spaces.get(space_id)["name"], roadmap(daemon, space_id))
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        part.write_text(text, encoding="utf-8", newline="\n")
        os.replace(part, path)
    except OSError as e:
        log.warning("the readable roadmap of %s was not written: %s", space_id, e)
