"""The day's tidying: when it may begin, how much of it there is, and that it ends the moment the person is
back.

It is a look once a minute while Athena runs anyway: nothing here keeps the computer awake or her open, and no
project is busy meanwhile. What is left when the person comes waits for the next quiet moment of the day, and
what is left when the day's calls are used waits for the next day."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from athena import clock
from athena.calls import call_measured, smaller
from athena.contracts import TIDY_CALLS_A_DAY
from athena.engine import Engine, EngineError, would_run
from athena.engine.cli import CallLimits, call_limits
from athena.keys import KeyStore
from athena.partner import day as days
from athena.tidy import ask, part, words, write
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: Seconds between two looks, and for how long a call may last.
LOOK_S = 60.0
CALL_S = 180.0
#: After a call that failed nothing is asked for so long.
AFTER_FAILURE_S = 3600.0
STATE = "tidy_day"  # settings: {"day", "calls", "done"}

EngineFor = Callable[[str], Engine]


@dataclass
class Went:
    """What one quiet moment came to."""

    calls: int = 0
    lines: int = 0
    dropped: list[str] = field(default_factory=list)
    #: How many facts have words now that they may be asked for with (ADR 0187).
    worded: int = 0
    why: str = ""  # why it ended
    #: Something is left that her engine cannot be asked for now.
    waits: bool = False


def _state(daemon: Daemon, today: str) -> dict[str, Any]:
    try:
        kept = json.loads(daemon.settings.get(STATE) or "{}")
    except ValueError:
        kept = {}
    if not isinstance(kept, dict) or kept.get("day") != today:
        return {"day": today, "calls": 0, "done": False}
    return {"day": today, "calls": int(kept.get("calls", 0)), "done": kept.get("done") is True}


def today(daemon: Daemon) -> str:
    return days.hours(Params(daemon.settings)).day(days.now())


def may_begin(daemon: Daemon) -> bool:
    """A quiet moment of a day whose tidying is not done: the person was not there for some minutes, and no
    model, agent or turn is at work."""
    if daemon.store.read_only or not Params(daemon.settings).on("memory_tidy"):
        return False
    if daemon.renewal.holds() or not daemon.quiet.rested():
        return False
    if daemon.busy.any_running() or daemon.spend.calling():
        return False
    return not daemon.runs.working() and not _state(daemon, today(daemon))["done"]


def _held(daemon: Daemon, space_id: str) -> bool:
    """The plan or the budget this place runs on is used up as far as what can wait may use it (ADR 0072)."""
    engine_id, model = would_run(daemon, KeyStore(daemon.data_dir), space_id)
    return daemon.usage.acting.hold(daemon, engine_id, model) is not None


def _engine(daemon: Daemon, engine_for: EngineFor, space_id: str) -> Engine | None:
    """What she asks for this place; None when it may not or cannot be asked now: only models on this computer
    are allowed and none is there, none is chosen, or the plan or budget is used as far as this may use it."""
    try:
        engine = smaller(engine_for(space_id))
    except EngineError as e:
        log.info("tidying waits in one place: %s", type(e).__name__)
        return None
    return None if engine.simulated or _held(daemon, space_id) else engine


def _others(daemon: Daemon) -> set[part.Place]:
    """The projects another computer of the person is in charge of: she goes over them there, and what that
    leaves to keep comes here (ADR 0206)."""
    rows = daemon.store.query("SELECT space_id FROM both_projects")
    return {part.Place(r["space_id"]) for r in rows if not daemon.both.acts(r["space_id"])}


def go(daemon: Daemon, engine_for: EngineFor, *, calls: int = TIDY_CALLS_A_DAY) -> Went:
    """Goes over what is left, part after part, until the day's calls are used, nothing is left or the person
    is back. EngineError when her engine cannot be asked: the part stays as it was."""
    went, now = Went(), today(daemon)
    skip: set[part.Place] = set()  # where her engine cannot be asked now
    named: set[part.Place] = set()  # whose facts were given words today, or whose engine cannot be asked
    since = part.begun(daemon, clock.now_iso())
    with daemon.quiet.working() as stop:
        while True:
            state = _state(daemon, now)
            if stop.is_set():
                went.why = "the person is there"
                return went
            if state["calls"] >= calls:
                went.why = "the day's calls are used"
                break
            if not Params(daemon.settings).on("memory_tidy"):
                went.why = "switched off"
                return went
            others = _others(daemon)
            taken = part.take(daemon, since, skip | others)
            # what was said since she began comes first, then words for what is kept, then what is older
            wordless = None if taken is not None and taken.fresh else words.due(daemon, skip | named | others)
            if wordless is not None:
                named.add(wordless.place)
                engine = _engine(daemon, engine_for, wordless.place.space_id)
                if engine is None:
                    skip.add(wordless.place)
                    continue
                daemon.settings.set(STATE, json.dumps({**state, "calls": state["calls"] + 1}))
                went.calls += 1
                asked = words.messages(wordless.about, wordless.shown)
                with call_limits(CallLimits(CALL_S, stop)):
                    called = call_measured(daemon, engine, wordless.place.space_id, asked, "tidy")
                if (given := words.read(called.text, wordless.shown)) is None:
                    log.warning("tidying: her words could not be read")
                    continue
                words.put(daemon, wordless, given)
                went.worded += len(given)
                continue
            if taken is None:
                went.why = "nothing is left"
                break
            if not taken.said:  # nothing in it is the person's own
                with daemon.store.tx() as db:
                    part.settle(db, taken.ids)
                continue
            engine = _engine(daemon, engine_for, taken.place.space_id)
            if engine is None:
                skip.add(taken.place)
                continue
            # counted before it is made, so that no fault makes more of them
            daemon.settings.set(STATE, json.dumps({**state, "calls": state["calls"] + 1}))
            went.calls += 1
            with call_limits(CallLimits(CALL_S, stop)):
                called = call_measured(daemon, engine, taken.place.space_id, ask.messages(taken), "tidy")
            answer = ask.read(called.text, taken)
            if answer is None:  # it is not asked again for the same part: what was said stays an exchange
                log.warning("tidying: her answer could not be read")
                answer = ask.Answer()
            done = write.apply(daemon, taken, answer, now)
            went.lines += len(done.lines)
            went.dropped += done.dropped
            if done.lines:
                for space_id in sorted(taken.place.spaces()):
                    daemon.events.publish({"type": "memory_changed", "space_id": space_id})
                    daemon.events.publish({"type": "space_changed", "space_id": space_id})
    state = _state(daemon, now)
    went.waits = bool(skip) and state["calls"] < calls
    if state["calls"] and not went.waits:  # a day with nothing to go over yet is not over
        daemon.settings.set(STATE, json.dumps({**state, "done": True}))
    return went


async def watch(daemon: Daemon, engine_for: EngineFor, every_s: float = LOOK_S) -> None:
    """Looks once a minute until cancelled. A failure waits an hour and never ends the looking."""
    try:
        await asyncio.to_thread(part.begun, daemon, clock.now_iso())
    except Exception as e:
        log.warning("tidying did not note when it began (%s)", type(e).__name__)
    not_before = 0.0
    while True:
        await asyncio.sleep(every_s)
        try:
            if clock.awake_s() < not_before or not await asyncio.to_thread(may_begin, daemon):
                continue
            if (await _whole(daemon, engine_for)).waits:
                not_before = clock.awake_s() + AFTER_FAILURE_S
        except EngineError as e:
            if daemon.quiet.rested():  # a call ended because the person is back is no failure
                log.info("tidying waits: her engine could not be asked (%s)", type(e).__name__)
                not_before = clock.awake_s() + AFTER_FAILURE_S
        except Exception as e:
            log.warning("tidying failed (%s)", type(e).__name__)
            not_before = clock.awake_s() + AFTER_FAILURE_S


async def _whole(daemon: Daemon, engine_for: EngineFor) -> Went:
    """`go` on a thread; when she is closed it is stopped and waited for, so nothing writes after the end."""
    work = asyncio.ensure_future(asyncio.to_thread(go, daemon, engine_for))
    try:
        return await asyncio.shield(work)
    except asyncio.CancelledError:
        daemon.quiet.stir()
        await asyncio.wait([work])
        if not work.cancelled():
            work.exception()
        raise
