"""What she does with the projects by herself (ADR NEXT-sp): she reads one that was used since she read it and
has been quiet for a while.

It runs beside the routine host (off in the tests) and looks once a minute; one look makes one model call at
most. Nothing is done by itself on the scripted engine, on an engine that may not run (under local-only, one
that sends words off this computer), or while a plan or a key is as good as used up (ADR 0072)."""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from athena import clock
from athena.codes import said
from athena.contracts import SpaceSummary
from athena.engine import Engine, EngineError
from athena.errors import ApiError
from athena.partner import day
from athena.portfolio import ask, reader, store
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

TICK_S = 60.0
#: What came to nothing is tried again after this long, or once the project was used again.
AGAIN = timedelta(hours=6)
#: settings: how many projects were read on which day, and what came to nothing: `{space_id: [used, when]}`.
KEY = "portfolio_round"
#: Held while one look decides and works, among the routines' claims, so two hosts do not do it twice.
CLAIM = "portfolio:round"
_NOTHING = said("portfolio.reading.nothing").code


async def watch(daemon: Daemon) -> None:
    while True:
        try:
            await asyncio.to_thread(tick, daemon)
        except Exception as e:  # the next look tries what is due then
            log.warning("a look at the projects broke (%s)", type(e).__name__)
        await asyncio.sleep(TICK_S)


def tick(daemon: Daemon) -> bool:
    """One look. True when something was read."""
    if daemon.store.read_only or not daemon.routines.claim(CLAIM):
        return False
    try:
        return _read(daemon, clock.now())
    finally:
        daemon.routines.release(CLAIM)


def _kept(daemon: Daemon) -> dict[str, Any]:
    """The row; one that does not read is an empty one."""
    try:
        kept = json.loads(daemon.settings.get(KEY) or "{}")
    except ValueError:
        return {}
    return kept if isinstance(kept, dict) else {}


def _lately(then: str, now: datetime, within: timedelta) -> bool:
    """Whether `then` is less than `within` from now, a clock set back included."""
    when = clock.parse_iso(then)
    return when is not None and abs(now - when) < within


def engine_of(daemon: Daemon, space_id: str) -> Engine | None:
    """The engine she may use there by herself now; None when there is none."""
    try:
        engine = ask.engine_for(daemon, space_id)
        held = engine.id != "scripted" and daemon.usage.acting.hold(daemon, engine.id, engine.model)
    except EngineError:
        return None
    return None if engine.id == "scripted" or held else engine


def _read(daemon: Daemon, now: datetime) -> bool:
    params = Params(daemon.settings)
    if not params.on("portfolio_on"):
        return False
    today = day.hours(params).day(day.now())
    kept = _kept(daemon)
    read = int(kept.get("read", 0)) if kept.get("day") == today else 0
    if read >= int(params.number("portfolio_per_day")):
        return False
    tried: dict[str, list[str]] = {
        i: t for i, t in (kept.get("tried") or {}).items() if _lately(t[1], now, AGAIN)
    }
    engines: dict[tuple[str, str], Engine | None] = {}
    for project in _due(daemon, now, timedelta(minutes=params.number("portfolio_quiet_min"))):
        space_id, used = project["id"], project["used"]
        if tried.get(space_id, [""])[0] == used or daemon.busy.running(space_id):
            continue
        own = (str(project.get("engine", "")), project.get("model", ""))
        if own not in engines:
            engines[own] = engine_of(daemon, space_id)
        engine = engines[own]
        if engine is None:
            continue

        def note(read: int) -> None:
            daemon.settings.set(KEY, json.dumps({"day": today, "read": read, "tried": tried}))

        # Counted before it is done: whatever breaks on the way is not done again a minute later.
        tried[space_id] = [used, clock.iso(now)]
        note(read + 1)
        try:
            reader.read_one(daemon, space_id, engine)
        except ApiError as e:
            if e.code == _NOTHING:  # no model was asked
                note(read)
                continue
            log.info("a project was not read (%s)", e.error)
            return False
        del tried[space_id]
        note(read + 1)
        daemon.events.publish({"type": "space_changed", "space_id": space_id})
        return True
    return False


def _due(daemon: Daemon, now: datetime, quiet: timedelta) -> list[SpaceSummary]:
    """The projects to read, the last used first."""
    projects = daemon.spaces.list()
    daemon.spaces.stamp_used(projects)
    readings = store.read_at(daemon.store)
    due: list[SpaceSummary] = []
    for project in projects:
        at, made_up = readings.get(project["id"], ("", False))
        if at and not made_up and (project.get("phase") == "closed" or at >= project["used"]):
            continue
        if not _lately(project["used"], now, quiet):
            due.append(project)
    return sorted(due, key=lambda p: p["used"], reverse=True)
