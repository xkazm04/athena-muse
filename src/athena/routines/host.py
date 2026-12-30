"""The routine host: admission, single flight, catch-up, ceilings, runs (business Phase 2).

It is the daemon's only background host (the Twins poller is folded into it as `twin:<id>` routines).
It ticks every `tick_s` on the event loop and does its work on the thread pool. Each tick first makes
sure every project that keeps records or has a twin has its default routines, then runs each routine
that is on and due: due means a cadence has passed since its last COMPLETED run (ran, partial or
failed), so the first tick after a start runs each overdue routine once and never back-fills the
intervals the daemon was closed for.

In a project that is on several computers of the person only the one in charge runs what is due; Run now
runs on any (ADR 0206).

A closed project's routines never run: a tick passes them by without writing anything, and Run now
is refused (`space_closed`). `run_now` holds the one admission decision for an open project, each
refusal recorded as a skipped run by name:
paused -> `paused`; a run of it already going in this process -> `running`; a chat turn open in its
space -> `live_turn` (it stays due, so the next tick runs it once the turn ends). Then the kind runs
over a RunContext; what it raises becomes the outcome: Skip -> skipped (its reason), Partial and
CeilingReached -> partial, anything else -> failed, each with a plain note. A tick records a skip only
when its reason differs from the last run's or a cadence has passed since it, so a routine skipping
`no_browser` every tick writes it once. A routine the person marked as able to wait is also skipped on a
tick while the plan or the budget its engine runs on is used up (`plan_low`, `budget_reached`, ADR 0072);
a skip is no completion, so it stays due and runs on the first tick with room. The person's Run now is
never held and always records. Every written run is published as the `routine` app event.

It admits when it was asleep (ADR 0051, `athena.wake`). On starting it compares the last heartbeat
with now, and after every wait it compares the wall clock with the steady clock and with the wait it
asked for: a span it could not run in is recorded with the runs each routine missed. Waking, it then
looks again for every signed twin send that went unconfirmed (found in Sent mail, its card ends
approved and nothing is sent again), puts the twins' routines first on the next tick whether due or
not (their missions read their conversations again and settle an unconfirmed send before anything
else), sweeps memory (`sweep`, ADR 0058: what ended while it slept goes now, not at the next hour),
publishes `woke`, and sends each routine that missed runs again as `routine`. Nothing is back-filled:
an overdue routine still runs once.

Every tick also drops the replication conflicts kept for a memory this computer no longer holds
(`forget_conflicts`, ADR 0058), whichever sweep or erase ended it: at start, on the hourly timer
(`server.sweep_memory`), after a retention change or on waking.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, cast

from starlette.concurrency import run_in_threadpool

from athena import clock
from athena.clock import now_iso
from athena.codes import said
from athena.contracts import (
    AsleepSpan,
    AsleepWhy,
    FindsNotice,
    Routine,
    RoutineRun,
    SkipReason,
    UsageHold,
)
from athena.engine import EngineError, would_run
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.memory import Swept, unheld
from athena.partner import nudges
from athena.peer.replicate import conflicts_dir, drop_conflicts
from athena.routines.context import CeilingReached, Failed, Partial, RunContext, Skip
from athena.routines.store import TWIN_PREFIX, forget_kept, new_run
from athena.standing import backstop
from athena.usage.params import Params
from athena.wake import Mark, Wake, missed_by, record

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.engine import Engine

log = logging.getLogger(__name__)

TICK_S = 30.0
NOTE_MAX = 280

SKIP_NOTES: dict[SkipReason, str] = {
    "paused": "It is paused.",
    "running": "It was already running.",
    "live_turn": "A conversation with Athena was open in this project; it runs when that ends.",
    "no_engine": "Athena has no engine to work with.",
}


def _note(*parts: str) -> str:
    text = " ".join(p.strip() for p in parts if p and p.strip())
    return text if len(text) <= NOTE_MAX else text[: NOTE_MAX - 1].rstrip() + "…"


def _parse(at: str) -> datetime:
    return datetime.fromisoformat(at.replace("Z", "+00:00"))


def forget_conflicts(daemon: Daemon) -> int:
    """Drops what replication kept aside for each memory this computer no longer holds (ADR 0058):
    the peer's words go with the id. Answers how many files went."""
    if daemon.data_dir is None:
        return 0
    return drop_conflicts(conflicts_dir(daemon.data_dir), lambda ids: unheld(daemon.store, ids))


def sweep(daemon: Daemon) -> Swept:
    """The memory sweep and what goes with it (ADR 0039, ADR 0058): deleted memories past their undo
    window and exchanges past retention, the log emptied after, then the conflicts kept for them."""
    swept = daemon.memory.sweep()
    forget_conflicts(daemon)
    return swept


class Host:
    def __init__(
        self,
        daemon: Daemon,
        engine: Callable[[], Engine],
        tick_s: float = TICK_S,
        *,
        engine_for: Callable[[str], Engine] | None = None,
        wake: Wake | None = None,
    ) -> None:
        """`engine_for` builds the engine for a routine's project, its own when it has one (ADR 0032
        as amended); without it every routine runs on `engine`. `wake` holds the clocks and the
        heartbeat it is found asleep by (ADR 0051); a test passes pinned ones."""
        self._daemon = daemon
        self._engine = engine
        self._engine_for = engine_for
        self._tick_s = tick_s
        self.wake = wake if wake is not None else Wake(daemon.store)
        self._settled: dict[str, tuple[Any, ...]] = {}  # what each project's defaults were last set by
        self._first: list[str] = []  # routines the next tick runs first, due or not (after waking)
        self._stop: asyncio.Event | None = None
        self._task: asyncio.Task[None] | None = None

    def start(self) -> None:
        """Tick on the running event loop. On the first tick a routine whose last completed run is older
        than its cadence runs once (catch-up, never back-fill)."""
        self._stop = asyncio.Event()
        self._task = asyncio.get_running_loop().create_task(self._loop())

    async def stop(self) -> None:
        if self._stop is not None:
            self._stop.set()
        if self._task is not None:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
        with contextlib.suppress(Exception):  # the last heartbeat: it stopped here, now (ADR 0051)
            await run_in_threadpool(self.wake.beat)

    async def _loop(self) -> None:
        assert self._stop is not None
        try:
            await run_in_threadpool(self.on_start)
        except Exception as e:  # a failed look back never stops the checks
            log.warning("the time asleep was not looked at (%s)", type(e).__name__)
        while not self._stop.is_set():
            mark, began = self.wake.mark(), clock.awake_s()  # a sleep in the middle of a long tick counts too
            try:
                await run_in_threadpool(self.tick)
            except Exception as e:  # the loop outlives any one tick
                log.warning("a routine tick failed (%s)", type(e).__name__)
            worked = clock.awake_s() - began
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(self._stop.wait(), timeout=self._tick_s)
            try:
                await run_in_threadpool(self.after_wait, mark, worked)
            except Exception as e:
                log.warning("the time asleep was not looked at (%s)", type(e).__name__)

    # --- asleep (ADR 0051) ----------------------------------------------------------------------------

    def on_start(self) -> AsleepSpan | None:
        """On starting: the span since the last heartbeat, when there is one, and what waking does."""
        found = self.wake.started()
        self._backstop(again=True)
        if self._daemon.renewal.came_from():
            return None  # she renewed herself: what is overdue runs once now, and nobody is told of a gap
        return self.woke(*found, "stopped") if found is not None else None

    def after_wait(self, mark: Mark, worked_s: float = 0.0) -> AsleepSpan | None:
        """After a tick that began at `mark` and worked `worked_s`, and the wait behind it: the span the
        computer slept through, when it did."""
        found = self.wake.after(mark, worked_s + self._tick_s)
        return self.woke(*found, "slept") if found is not None else None

    def woke(self, since: datetime, until: datetime, why: AsleepWhy) -> AsleepSpan:
        """Records the span and reconciles: unconfirmed signed sends are looked for in Sent mail, memory
        is swept, the twins' routines (on, in open projects) run first on the next tick, the windows
        hear `woke`, and each routine that missed runs is sent again with what it missed."""
        from athena.twins import missions

        daemon = self._daemon
        span = record(daemon, since, until, why)
        try:
            daemon.runs.woke(since, until, why)  # the last night's report says what it lost (ADR 0103)
        except Exception as e:
            log.warning("a night's report was not told of the sleep (%s)", type(e).__name__)
        try:
            missions.recheck_all(daemon)
        except Exception as e:  # the routines still run first
            log.warning("unconfirmed sends were not looked for again (%s)", type(e).__name__)
        try:
            sweep(daemon)
        except Exception as e:  # the hourly timer tries again
            log.warning("memory was not swept on waking (%s)", type(e).__name__)
        first: list[str] = []
        for routine_id in daemon.routines.ids():
            if not routine_id.startswith(TWIN_PREFIX):
                continue
            with contextlib.suppress(ApiError):
                routine = daemon.routines.get(routine_id)
                if routine["state"] == "on" and daemon.spaces.phase(routine["space_id"]) != "closed":
                    first.append(routine_id)
        self._first = first
        daemon.events.publish({"type": "woke", "asleep": span})
        for routine_id in missed_by(daemon.store, span["id"]):
            with contextlib.suppress(ApiError):
                daemon.routines.publish(daemon.routines.get(routine_id))
        return span

    # --- a tick ---------------------------------------------------------------------------------------

    def tick(self) -> list[RoutineRun]:
        """One pass: the conflicts of memories gone, the defaults of every project with work, then every
        routine that is on and due. Answers the runs it wrote."""
        try:
            forget_conflicts(self._daemon)
        except Exception as e:  # the next tick tries again
            log.warning("replication conflicts were not looked at (%s)", type(e).__name__)
        try:
            nudges.tick(self._daemon)
        except Exception as e:  # the next tick tries again
            log.warning("nothing was said first (%s)", type(e).__name__)
        routines = self._daemon.routines
        with_work = routines.spaces_with_work()  # a closed project gets no new routines
        self._settled = {k: v for k, v in self._settled.items() if k in with_work}
        for space_id, stands in with_work.items():
            if self._settled.get(space_id) == stands:
                continue  # nothing its defaults go by has changed since they were set
            try:
                routines.set_defaults(space_id)
                self._settled[space_id] = stands
            except Exception as e:  # one project never stops the others
                log.warning("the routines of a project were not set up (%s)", type(e).__name__)
        wrote: list[RoutineRun] = []
        if self._daemon.renewal.holds():
            self._backstop()
            return wrote  # she is about to start again: what is due runs then
        first, self._first = self._first, []  # after waking: the twins' checks, due or not
        for routine_id in [*first, *(r for r in routines.on_ids() if r not in first)]:
            try:
                if routine_id not in first and not routines.due(routine_id):
                    continue
                run, written = self._run(routine_id, quiet=True)
            except ApiError:  # gone between the list and the run
                continue
            if written:
                wrote.append(run)
        self._backstop()  # a schedule paused, a project closed or erased reaches the task entry
        return wrote

    def _backstop(self, *, again: bool = False) -> None:
        try:
            backstop.reconcile(self._daemon, again=again)
        except Exception as e:  # the next tick tries again
            log.warning("the schedules' task entry was not looked at (%s)", type(e).__name__)

    def run_now(self, routine_id: str) -> RoutineRun:
        """Admit and run one routine now (the person's Run now, or a tick). Admission is the one
        decision: paused, already running, a chat turn live in its space -> a recorded skip."""
        return self._run(routine_id, quiet=False)[0]

    # --- one run --------------------------------------------------------------------------------------

    def _run(self, routine_id: str, *, quiet: bool) -> tuple[RoutineRun, bool]:
        routines = self._daemon.routines
        routine = routines.get(routine_id)
        run = new_run(routine_id)
        if quiet and not self._daemon.both.acts(routine["space_id"]):
            return run, False  # another computer of the person's is in charge there (ADR 0206)
        if self._daemon.spaces.phase(routine["space_id"]) == "closed":
            if quiet:  # a tick passes a closed project by and writes nothing
                return run, False
            self._daemon.spaces.ensure_open(routine["space_id"], "its routines do not run")
        if routine["state"] == "paused":
            return self._skipped(routine, run, "paused", "", quiet)
        if not routines.claim(routine_id):
            return self._skipped(routine, run, "running", "", quiet)
        try:
            if self._daemon.busy.live(routine["space_id"]):
                return self._skipped(routine, run, "live_turn", "", quiet)
            held = self._held(routine) if quiet else None  # the person's Run now is never held
            if held is not None:
                return self._skipped(routine, run, held["reason"], held["words"], quiet)
            ctx = RunContext(self._daemon, routine["space_id"], routine, engine_of=self._engine_of(routine))
            self._work(routine, ctx, run)
            return self._finish(routine, run, quiet)
        finally:
            routines.release(routine_id)

    def _held(self, routine: Routine) -> UsageHold | None:
        """Why a routine that can wait should wait now (ADR 0072). Not being able to tell never stops it."""
        if not routine["can_wait"]:
            return None
        try:
            keys = KeyStore(self._daemon.data_dir)
            engine_id, model = would_run(self._daemon, keys, routine["space_id"])
            return self._daemon.usage.acting.hold(self._daemon, engine_id, model)
        except Exception as e:
            log.warning("whether a routine should wait was not decided (%s)", type(e).__name__)
            return None

    def _engine_of(self, routine: Routine) -> Callable[[], Engine]:
        if self._engine_for is None:
            return self._engine
        engine_for, space_id = self._engine_for, routine["space_id"]
        return lambda: engine_for(space_id)

    def _work(self, routine: Routine, ctx: RunContext, run: RoutineRun) -> None:
        from athena.routines import kinds, twin

        try:
            # Whatever it sends without a card keeps a receipt as the routine's (ADR 0041); a twin's
            # missions say `twin` inside it. The records it keeps tell the windows once, at the end.
            with (
                self._daemon.receipts.acting("routine", routine["space_id"]),
                self._daemon.records.batch(),
            ):
                if routine["kind"] == "twin":
                    twin.run(ctx)
                else:
                    kinds.RUN[routine["kind"]](ctx)
            run["outcome"] = "ran"
            note = ctx.note
        except Skip as e:
            run["outcome"] = "skipped"
            run["reason"] = e.reason
            note = _note(ctx.note, e.note or SKIP_NOTES.get(e.reason, ""))
        except (Partial, CeilingReached) as e:
            run["outcome"] = "partial"
            note = _note(ctx.note, str(e))
        except Failed as e:
            run["outcome"] = "failed"
            note = _note(ctx.note, str(e))
            ctx.extra.setdefault("run", {}).update(e.keep)
            if e.code is not None:
                run["note_code"] = e.code.code
        except (ApiError, EngineError) as e:
            run["outcome"] = "failed"
            note = _note(ctx.note, e.reason)
        except Exception as e:
            log.warning("routine %s failed (%s)", routine["id"], type(e).__name__)
            run["outcome"] = "failed"
            note = _note(ctx.note, f"It stopped on an unexpected error ({type(e).__name__}).")
        run["ended"] = now_iso()
        cast("dict[str, Any]", run).update(ctx.extra.get("run", {}))  # what the next run reads
        run["found"] = ctx.found
        run["kept"] = ctx.kept
        run["cards"] = ctx.cards
        if ctx.of is not None:
            run["of"] = ctx.of
        if ctx.spent_usd is not None:
            run["spent_usd"] = round(ctx.spent_usd, 6)
        if note:
            run["note"] = _note(note)

    def _skipped(
        self, routine: Routine, run: RoutineRun, reason: SkipReason, note: str, quiet: bool
    ) -> tuple[RoutineRun, bool]:
        run["outcome"] = "skipped"
        run["reason"] = reason
        run["ended"] = run["started"]
        run["note"] = note or SKIP_NOTES.get(reason, "")
        if not run["note"]:
            del run["note"]
        return self._finish(routine, run, quiet)

    def _finish(self, routine: Routine, run: RoutineRun, quiet: bool) -> tuple[RoutineRun, bool]:
        """Writes the run and publishes the routine, unless a tick's skip repeats the last one."""
        routines = self._daemon.routines
        if quiet and run["outcome"] == "skipped" and self._repeats(routine, run):
            return run, False
        kept = cast("dict[str, Any]", run)
        if not quiet:
            kept["asked"] = True  # so it is not told as something she did on her own (`portfolio.alone`)
        news = int(kept.get("new", 0)) + int(kept.get("changed", 0))
        written = routines.write_run(run)
        forget_kept(run)
        if not written:
            return run, False
        with contextlib.suppress(ApiError):
            routines.publish(routines.get(routine["id"]), self._notice(routine, news))
        if news:  # the project's row counts them, told of or not
            self._daemon.events.publish({"type": "space_changed", "space_id": routine["space_id"]})
        return run, True

    def _notice(self, routine: Routine, news: int) -> FindsNotice | None:
        """What the run found, to be told once: none when it found nothing, or the person turned it off.
        Only the schedule's own name and a number, never a page's words."""
        if not news or not Params(self._daemon.settings).on("notify_finds"):
            return None
        words = said("standing.finds.notice", name=routine["name"], n=news)
        return {
            "space_id": routine["space_id"],
            "name": routine["name"],
            "n": news,
            "words": words.text,
            "words_code": words.code,
        }

    def _repeats(self, routine: Routine, run: RoutineRun) -> bool:
        last = self._daemon.routines.last(routine["id"])
        if last is None or last["outcome"] != "skipped" or last.get("reason") != run.get("reason"):
            return False
        since = clock.now() - _parse(last["started"])
        return since < timedelta(seconds=routine["cadence_s"])
