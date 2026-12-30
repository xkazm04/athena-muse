"""What she does with the projects by herself (ADR 0197): she reads one that was used since she read it and
has been quiet for a while, and she writes the page of the day once the evening is there.

It runs beside the routine host (off in the tests) and looks once a minute; one look reads one project and
writes one page at most. Nothing is done by itself on the scripted engine, on an engine that may not run
(under local-only, one that sends words off this computer), or while a plan or a key is as good as used up
(ADR 0072)."""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, TypedDict

from athena import clock
from athena.codes import said
from athena.contracts import SpaceSummary
from athena.engine import Engine, EngineError
from athena.errors import ApiError
from athena.partner import day
from athena.portfolio import ask, journal, reader, store
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

TICK_S = 60.0
#: What came to nothing is tried again after this long, or once the project was used again.
AGAIN = timedelta(hours=6)
#: settings: how many projects were read on which day, and what came to nothing: `{space_id: [used, when]}`.
KEY = "portfolio_round"
#: In the place of `used`, for a project she is to read again because something of it was forgotten: that is a
#: reason of its own, and is tried whatever came to nothing before.
FORGOTTEN = "forgotten"
#: settings: how far the page of each of the last days is, by the day: a `Page`.
PAGES_KEY = "portfolio_pages"
PAGES_KEPT = 7
#: Held while one look decides and works, among the routines' claims, so two hosts do not do it twice.
CLAIM = "portfolio:round"
_NOTHING = said("portfolio.reading.nothing").code
_MOVED = said("portfolio.journal.erased").code


async def watch(daemon: Daemon) -> None:
    while True:
        try:
            await asyncio.to_thread(tick, daemon)
        except Exception as e:  # the next look tries what is due then
            log.warning("a look at the projects broke (%s)", type(e).__name__)
        await asyncio.sleep(TICK_S)


def tick(daemon: Daemon) -> bool:
    """One look. True when something was read or written."""
    if daemon.store.read_only or daemon.renewal.holds() or not daemon.routines.claim(CLAIM):
        return False
    try:
        now = clock.now()
        wrote = _write(daemon, now)
        return _read(daemon, now) or wrote
    finally:
        daemon.routines.release(CLAIM)


def _kept(daemon: Daemon, key: str) -> dict[str, Any]:
    """One of the two rows; one that does not read is an empty one."""
    try:
        kept = json.loads(daemon.settings.get(key) or "{}")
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
    kept = _kept(daemon, KEY)
    read = int(kept.get("read", 0)) if kept.get("day") == today else 0
    if read >= int(params.number("portfolio_per_day")):
        return False
    tried: dict[str, list[str]] = {
        i: t for i, t in (kept.get("tried") or {}).items() if _lately(t[1], now, AGAIN)
    }
    engines: dict[tuple[str, str], Engine | None] = {}
    for project, used in _due(daemon, now, timedelta(minutes=params.number("portfolio_quiet_min"))):
        space_id = project["id"]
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


def _due(daemon: Daemon, now: datetime, quiet: timedelta) -> list[tuple[SpaceSummary, str]]:
    """The projects to read, each with why: when it was used, the last used first. Before them, and with no
    quiet to wait for, those whose reading went with something the person forgot (FORGOTTEN)."""
    projects = daemon.spaces.list()
    daemon.spaces.stamp_used(projects)
    readings = store.read_at(daemon.store)
    due: list[tuple[SpaceSummary, str]] = []
    for project in projects:
        if project.get("making"):  # an Athena being made is no project yet (ADR 0192)
            continue
        read = readings.get(project["id"], store.ReadAt())
        if read.owed:
            due.append((project, FORGOTTEN))
            continue
        if read.at and not read.made_up and (project.get("phase") == "closed" or read.at >= project["used"]):
            continue
        if not _lately(project["used"], now, quiet):
            due.append((project, project["used"]))
    return sorted(due, key=lambda d: (d[1] == FORGOTTEN, d[0]["used"]), reverse=True)


# --- the page of a day ------------------------------------------------------------------------------


class Page(TypedDict, total=False):
    at: str  # when she sat down to it
    failed: bool  # nothing came of it; without it the day is settled, with a page or with nothing to tell


def _write(daemon: Daemon, now: datetime) -> bool:
    """The page of the last day whose hour has come, once: one the person took away does not come back by
    itself. A computer that slept through the evening has it written when it wakes; an older day is left."""
    if not Params(daemon.settings).on("journal_on"):
        return False
    one = journal.latest(daemon)
    pages: dict[str, Page] = _kept(daemon, PAGES_KEY)
    page = pages.get(one)
    if page is not None and (not page.get("failed") or _lately(page.get("at", ""), now, AGAIN)):
        return False
    since, before = journal.span(daemon, one)
    if (store.written_at(daemon.store, one) or "") >= before:  # the person had it written since
        return False
    if (engine := engine_of(daemon, "")) is None:
        return False

    def note(page: Page) -> None:
        pages[one] = page
        daemon.settings.set(PAGES_KEY, json.dumps(dict(sorted(pages.items())[-PAGES_KEPT:])))

    if not journal.things(daemon, since, before):
        note({"at": clock.iso(now)})
        return False
    note({"at": clock.iso(now), "failed": True})  # before it is done, as a reading is
    try:
        journal.write_one(daemon, one, engine)
    except ApiError as e:
        log.info("the page of a day was not written (%s)", e.error)
        if e.code == _MOVED:  # what was forgotten is not in the next one, so it need not wait
            note({"at": "", "failed": True})
        return False
    note({"at": clock.iso(now)})
    return True
