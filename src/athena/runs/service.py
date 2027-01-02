"""A run: one goal of a roadmap, worked by the person's coding agent in a working copy of its own, checked,
committed on a branch of its own and reported (LIFECYCLE.md, 6). The merge is a card the person signs, or one
that goes in on their standing word (`athena.runs.puts_in`), which alone may also send it somewhere.

One run at a time in a project, and in as many projects at once as the person set (`runs_at_once`, ADR
0215). Starts, merges and the writing down of an end take turns over all of them (`_starting`); what an
agent and the checks do goes on side by side. A run does not hold `busy`: the person goes on working
meanwhile."""

from __future__ import annotations

import asyncio
import contextlib
import itertools
import json
import logging
import os
import re
import sqlite3
import sys
import threading
import time
from collections.abc import Callable, Iterable, Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Literal, cast

from athena import clock
from athena.admission import admit, admitted
from athena.both.road import charged_elsewhere
from athena.codes import Said, said
from athena.contracts import (
    ASLEEP_MIN_S,
    AgentRun,
    AgentRuns,
    AppEvent,
    AsleepWhy,
    Card,
    CodingAgent,
    ElsewhereRun,
    Goal,
    GoalStatus,
    NightGap,
    NightGapWhy,
    Phrase,
    Roadmap,
    RunCheck,
    RunWay,
)
from athena.engine import DEFAULT_MODELS, EngineError, engine_model
from athena.engine.cli import CallLimits, call_limits
from athena.errors import ApiError
from athena.gate import SetAside
from athena.openwork import store as openwork
from athena.openwork import versions
from athena.openwork.facts import is_test, own_tests
from athena.runs import box, guard, line, mending, output, reading, together, yours
from athena.runs import night as nights
from athena.runs.agents import Agent, Job, Result, Session, default_agents, run_env
from athena.runs.brief import branch_name, brief, sent_back
from athena.runs.git import GIT_TIMEOUT_S, Copy, Git, GitError, Lines, LinkedFolder, delete_tree
from athena.runs.limits import PlanReadings
from athena.runs.process import Program, watched
from athena.runs.puts_in import PutsInHost, local_day
from athena.runs.store import AGENT_BROKE, Run, RunTable, kept
from athena.usage.accounts import account_at
from athena.usage.readers import LocalOnly

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: How often the night host looks for something to start.
NIGHT_TICK_S = 60.0
#: How long a Stop waits for the run to be written down before it answers.
STOP_WAIT_S = 30.0
#: No two agents begin by themselves within this time, while the first still works: so long it takes until
#: the readings show it at all. What it will take beyond that `athena.vitals.room` reckons.
START_APART_S = 60.0
#: By day too, how long after an agent broke it is tried again: the "night" it broke in lasts a day then.
BROKE_RESTS_S = 60 * 60
#: More than this asleep while something worked is the computer's sleep, not a clock that was set.
SLEPT_S = 60.0
#: How many of the test files a run deleted are named on it.
TESTS_GONE_MAX = 20
#: How many of the person's lines a piece built on their version no longer holds are named on it.
YOURS_GONE_MAX, LINE_SHOWN = 5, 200
#: How much of the commit Athena made is shown: git's own short length.
COMMIT_CHARS = 7
#: The second working copy of a run, beside its own: the commit the run started from, for its checks.
LOOK_SUFFIX = ".base"
#: The copy a signature checks in: the branch's tip with the run merged into it, and its scratch folder.
MERGED_SUFFIX, MERGED_SCRATCH = ".merged", ".merged-scratch"
#: Beside a run's copy while anything of it runs: what the person's repository was (`athena.runs.guard`),
#: and, after a restart, the files that had been added or changed since.
KEPT_SUFFIX, MOVED_SUFFIX = ".kept.json", ".moved"
#: A model's name as it may be handed to a program (on Windows one may be a `.cmd` shim).
_MODEL = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:/\[\]-]*")
#: The ends nobody asked for: the computer slept, or Athena closed.
_CUT_OFF = frozenset({"runs.slept", "runs.stopped_closing"})
#: The ends from outside that keep what the agent had changed; a project closed or erased does not.
_KEEPS = _CUT_OFF | {"runs.stopped", "runs.renewed"}
#: What a run says of the version of its work that stands: put back when a mend of it came to nothing.
_OF_THE_WORK = ("checks", "changed", "tests_gone", "committed")
#: A failure that says the run's work is not to be built on.
_NOT_KEPT = frozenset(
    {
        "runs.again",
        "runs.base_declined",
        "runs.left_branch",
        "runs.linked",
        "runs.moved_branch",
        "runs.not_restored",
    }
)


#: The two lists of commands a roadmap has.
_Part = Literal["setup", "checks"]


class LimitReached(ApiError):
    """A run not started because the plan is past the person's line; `opens`: when it has room again, where
    that is known."""

    def __init__(self, reason: Said, opens: datetime | None = None) -> None:
        super().__init__("engine_unavailable", reason)
        self.opens = opens


@dataclass(frozen=True)
class PlanUse:
    """How much of an agent's plan is used, and the person's line. `used`: None when it is not known, which
    holds nothing back; `opens`: when a plan past the line has room again, where that is known."""

    used: float | None
    line: float
    opens: datetime | None = None

    @property
    def past(self) -> bool:
        return self.used is not None and self.used >= self.line


@dataclass(frozen=True)
class _Chosen:
    agent: Agent
    program: list[str]
    model: str
    open: bool = False  # no sandbox here can hold it, and the person let it work without one all the same


@dataclass(frozen=True)
class _Owed:
    """A run that begins as soon as there is room, by day too: one a renewal stopped (`run`), or a piece she
    builds again on the person's word."""

    space_id: str
    goal: str
    night: str | None = None
    run: str = ""


@dataclass(frozen=True)
class _Checked:
    """A merged result that was checked: the branch's tip it was made of, and the first check that does
    not pass on that tip alone either ("" when all passed)."""

    tip: str
    already: str


@dataclass(frozen=True)
class _Ran:
    """One command's end: whether it passed, what ended it (None: itself), the end of what it printed when
    it did not pass, and whether it says that a test ran when it did (None: it says neither)."""

    ok: bool
    why: str | None = None  # "stopped" or "timeout"
    printed: str = ""
    started: bool = True
    tests: bool | None = None
    failed: list[str] | None = None  # what it says has failed, by name


@dataclass
class _Live:
    """A run being worked now."""

    space_id: str
    stop: threading.Event = field(default_factory=threading.Event)
    why: str = ""  # the code of why it was ended from outside
    judged: bool = False  # its checks have failed it: a Stop now only ends the second look
    program: Program | None = None
    thread: threading.Thread | None = None
    done: threading.Event | None = None  # a merge's checks: set when they are over, on a caller's thread
    account: Path | None = None  # the Claude account's folder it works on; None is the computer's own
    began: float = field(default_factory=lambda: clock.awake_s())

    def end(self, why: str) -> None:
        self.why = self.why or why
        self.stop.set()
        if self.program is not None:
            self.program.kill()


_Which = Callable[[_Live], bool]


class Runs:
    def __init__(self, agents: dict[CodingAgent, Agent] | None = None) -> None:
        self.agents = agents or default_agents()
        self._daemon: Daemon | None = None
        self._readings = PlanReadings()
        self._starting = threading.RLock()  # one start at a time, and one merge (not its checks)
        self._lock = threading.Lock()  # guards _live
        self._guards = guard.Guards()
        self._live: dict[str, _Live] = {}
        self._checking: dict[str, _Live] = {}  # signed merges whose checks run now, by run
        self.putting = PutsInHost(self)  # finished work that goes in by the person's standing word
        self._over: str | None = None  # the night in which nothing more starts by itself, as last seen
        self._owed: list[_Owed] = []  # guarded by _starting
        self._held_told: dict[str, str] = {}  # the night in which a project was told that it waits for room
        self._closing = False
        self._closes_as = "runs.stopped_closing"

    # --- the daemon's life ----------------------------------------------------------------------------

    def bind(self, daemon: Daemon) -> None:
        self._daemon = daemon

    def start(self) -> None:
        """Hears the daemon's cards decided and settles what a closed app left of its runs."""
        self._need().events.listen(self._heard)
        self._need().gate.give_way = self.putting.give_way
        self._reconcile()
        self.putting.kick()

    def shutdown(self) -> None:
        """Ends every run at once and waits until each is written down."""
        self._closing = True
        self.putting.close()
        self._end(lambda live: True, "runs.stopped_closing")
        self.putting.wait(STOP_WAIT_S)

    def renew(self) -> None:
        """She starts again as a newer Athena (ADR 0212): as `shutdown`, but each goal waits in the queue
        and goes on from what was done."""
        self._closes_as = "runs.renewed"
        self._closing = True
        self.putting.close()
        self._end(lambda live: True, "runs.renewed")

    def go_on(self) -> Said | None:
        """After a renewal: what it stopped begins again, by day too, each once: the first now, the others one
        after the other as there is room (`tick`). Answers why one could not; its goal stays queued."""
        with self._starting:
            self._owed += [
                _Owed(run.space_id, run.body["goal"], run.night, run.id)
                for run in self._table().with_status("stopped")
                if run.body.get("reason_code", {}).get("code") == "runs.renewed"
                and not run.place.get("went_on")
            ]
            could_not = self._begin_owed()[1]
        return said("renewal.run_waits", why=could_not[-1][1].code) if could_not else None

    def _begin_owed(self) -> tuple[AgentRun | None, list[tuple[str, Said]]]:
        """Begins the first run that is owed and still wanted, when there is room. Answers it, and the
        projects in which one could not begin, each with why: that one is not tried again."""
        could_not: list[tuple[str, Said]] = []
        with self._starting:
            while self._owed and self.full() is None and self._not_yet() is None:
                one = self._owed.pop(0)
                try:
                    if not self._still_owed(one):
                        continue  # the person has moved it since
                    night = nights.night_of(clock.now().astimezone(), *self._hours())
                    by = one.night if one.night == night else None
                    return self.begin(one.space_id, one.goal, night=by), could_not
                except ApiError as e:
                    could_not.append((one.space_id, Said(e.reason, e.code) if e.code else _broke()))
                except Exception as e:
                    log.warning("a run did not go on (%s)", type(e).__name__)
                    could_not.append((one.space_id, _broke()))
        return None, could_not

    def _still_owed(self, one: _Owed) -> bool:
        if one.run:
            run = self._table().get(one.run)
            if run is None:
                return False
            run.place["went_on"] = "1"  # before it is tried: a start that breaks her is not tried for ever
            self._table().save(run)
        elif not self._need().spaces.exists(one.space_id):
            return False
        road = openwork.roadmap(self._need(), one.space_id)
        goal = next((g for g in road["goals"] if g["id"] == one.goal), None)
        if goal is None or goal["status"] != "queued":
            return False
        last = next(r for r in self._table().of_space(one.space_id) if r.body["goal"] == one.goal)
        return not one.run or last.id == one.run

    # --- several projects at once (ADR 0215) -------------------------------------------------------

    def _at_once(self) -> int:
        return int(self._need().usage.params.number("runs_at_once"))

    def _lives(self) -> list[_Live]:
        with self._lock:
            return list(self._live.values())

    def _at_work(self) -> list[str]:
        """The projects an agent works in now, a swarm's among them while it works."""
        swarm = self._need().swarms.at_work()
        return list(dict.fromkeys([live.space_id for live in self._lives()] + ([swarm] if swarm else [])))

    def full(self, but: str = "") -> Said | None:
        """Why no further project may work now: as many do as the person set. `but`: one that does not
        count."""
        daemon, most = self._need(), self._at_once()
        others = [space_id for space_id in self._at_work() if space_id != but]
        if len(others) < most:
            return None
        names: list[str | Phrase] = [
            daemon.spaces.get(one)["name"] for one in others if daemon.spaces.exists(one)
        ]
        return said("runs.full", n=most, projects=names)

    def _apart(self) -> bool:
        """An agent began just now and still works: what it takes is not to be seen yet."""
        return any(clock.awake_s() - live.began < START_APART_S for live in self._lives())

    def _not_yet(self) -> Said | None:
        """Why nothing begins by itself at this moment."""
        return said("runs.apart") if self._apart() else self._need().room.held()

    async def watch(self) -> None:
        """The night host: looks every minute for a goal to start, then whether the computer is to stay
        awake for it (ADR 0103). A computer that has just woken gets a minute to find its network."""
        while True:
            before = clock.moment()
            await asyncio.sleep(NIGHT_TICK_S)
            if clock.asleep_since(before) > SLEPT_S:
                continue
            for look in (self.tick, self._look_awake, self.putting.kick, self._look_further):
                try:
                    await asyncio.to_thread(look)
                except Exception as e:
                    log.warning("the night host could not look (%s)", type(e).__name__)

    def _look_awake(self) -> None:
        self._need().awake.look(self._need())

    def _look_further(self) -> None:
        """Whether a project's goals run out and she is to write further ones (ADR 0216)."""
        from athena.openwork import refill  # imported here: it reaches the engine, which imports the app

        if not self._closing:
            refill.look(self._need())

    def working(self, space_id: str | None = None) -> bool:
        """Whether a run, or the checks of a signed merge, are going now, or a piece is being put in: in any
        project, or in that one."""
        with self._lock:
            going = [live.space_id for live in (*self._live.values(), *self._checking.values())]
        if space_id is None:
            return bool(going) or self.putting.busy
        return space_id in going or self.putting.busy_in(space_id)

    def owes(self) -> bool:
        """Whether a run waits only for room to begin."""
        return bool(self._owed)

    def over(self, night: str) -> bool:
        """Whether the last look of `night` found nothing that can still start in it by itself."""
        return self._over == night

    # --- the person's folder, for its versions --------------------------------------------------------

    def folder(self, space_id: str) -> tuple[Git, Path]:
        """Git, and the top of a project's folder with its own settings as they were: for reading."""
        daemon = self._need()
        daemon.spaces.get(space_id)  # unknown_ref for a project that is not there
        at = openwork.folder_of(daemon, space_id)
        if at is None:
            raise ApiError("bad_request", said("runs.not_adopted"))
        if not at.is_dir():
            raise ApiError("bad_request", said("runs.merge_no_folder"))
        git = self._git()
        try:
            top = git.top(at)
            self._guards.settle(git, top)
        except GitError:
            raise ApiError("bad_request", said("runs.no_repo")) from None
        return git, top

    @contextlib.contextmanager
    def at_folder(self, space_id: str) -> Iterator[tuple[Git, Path]]:
        """`folder`, held: no run starts and no piece goes in meanwhile."""
        with self._starting:
            yield self.folder(space_id)

    # --- what the routes ask --------------------------------------------------------------------------

    def settle(self, top: Path) -> None:
        """Before Athena's git works in a repository for a swarm: what a run at work there wrote into its
        settings is put back first."""
        self._guards.settle(self._git(), top)

    def view(self, space_id: str) -> AgentRuns:
        daemon = self._need()
        if not daemon.spaces.exists(space_id):
            raise ApiError("unknown_ref", "no such project")
        runs = self._table().of_space(space_id)
        plan = openwork.roadmap(daemon, space_id) if runs else None
        listed = {g["id"] for g in plan["goals"]} if plan else set()
        out: AgentRuns = {"runs": [run.wire(listed) for run in runs]}
        keeping = set(kept(runs).values())
        unasked = openwork.word(daemon, space_id) is None
        for one, run in zip(out["runs"], runs, strict=True):
            if one["id"] in keeping:
                one["kept"] = True
            if unasked and "sent" not in run.place and "waits" in one:
                del one["waits"], one["waits_code"]
            if plan is not None and yours.needs_you(run, plan, not unasked):
                one["needs_you"] = True
        elsewhere: list[ElsewhereRun] = [
            {
                "device": r["device"],
                "device_name": daemon.both.name_of(r["device"]),
                "run": json.loads(r["body"]),
            }
            for r in self._table().elsewhere(space_id)
        ]
        if elsewhere:
            out["elsewhere"] = elsewhere
        params = daemon.usage.params
        folder = openwork.folder_of(daemon, space_id)
        if folder is not None:
            road = openwork.roadmap(daemon, space_id)
            if road["priorities"]:
                # the host passes over a closed one, and one another computer is in charge of
                passed = daemon.spaces.phase(space_id) == "closed" or not daemon.both.acts(space_id)
                most = 0 if passed else int(params.number("night_max_runs"))
                waiting = self._table().waiting(space_id)
                tonight = nights.tonight(road, self.worked(space_id), most, waiting)
                if (tonight["runs"] or tonight["proposes"]) and (why := self.stops(road, folder)):
                    tonight["problem"], tonight["problem_code"] = why.text, why.code
                out["tonight"] = tonight
        report = openwork.night_report(daemon, space_id)
        latest = nights.latest_night(clock.now().astimezone(), *self._hours())
        # kept until the next night begins: what an earlier one came to is no longer news
        if report is not None and (latest is None or report["night"] >= latest):
            out["last_night"] = report
        return out

    def begin(self, space_id: str, goal_id: str | None = None, *, night: str | None = None) -> AgentRun:
        """Starts a run of `goal_id`, or of the top queued goal. Raises ApiError with why none starts. How
        much room this computer has is not asked here: a person who presses decides, and what begins by
        itself has asked before."""
        daemon = self._need()
        with self._starting:
            if self._closing:
                raise ApiError("space_busy", said("runs.closing"))
            admit(daemon, space_id, "no agent runs in it")
            if daemon.settings.local_only():
                raise ApiError("engine_unavailable", said("runs.local_only"))
            if daemon.data_dir is None:
                raise ApiError("bad_request", said("runs.no_folder"))
            if any(live.space_id == space_id for live in self._lives()):
                raise ApiError("space_busy", said("runs.busy"))
            if daemon.swarms.holds(space_id) or (self._at_once() == 1 and daemon.swarms.going()):
                raise ApiError("space_busy", said("runs.swarm_works"))
            if (why_full := self.full(space_id)) is not None:
                raise ApiError("space_busy", why_full)
            folder = openwork.folder_of(daemon, space_id)
            if folder is None:
                raise ApiError("bad_request", said("runs.not_adopted"))
            if not folder.is_dir():
                raise ApiError("bad_request", said("runs.merge_no_folder"))
            road = openwork.roadmap(daemon, space_id)
            sandboxed = road["containment"] == "sandbox"
            if not sandboxed and not road["unsandboxed_agreed"]:
                raise ApiError("bad_request", said("runs.not_agreed"))
            if (device := self._table().held_elsewhere(space_id).get(goal_id or "")) is not None:
                raise ApiError("bad_request", said("both.goal_elsewhere", device=daemon.both.name_of(device)))
            waiting = self._table().waiting(space_id)
            goal = _goal(road, goal_id, waiting)
            priority = next((p for p in road["priorities"] if p["id"] == goal["priority"]), None)
            git = self._git()
            try:
                top, base, base_branch = git.where(folder)
            except GitError:
                raise ApiError("bad_request", said("runs.no_repo")) from None
            if base_branch is None:
                raise ApiError("bad_request", said("runs.detached"))
            chosen = self._choose(road, goal, space_id, sandboxed, night=night)
            sandboxed = sandboxed and not chosen.open
            if self.putting.before_begin(space_id, git, top, base_branch):
                base = git.head(top)[0]

            run_id = clock.mint("agrun_")
            work = daemon.data_dir.resolve() / "spaces" / space_id / "work"
            boxed = sandboxed and sys.platform == "win32"
            if boxed:  # where every other place is closed to it before it is used (`athena.runs.box`)
                slot = box.claim(daemon.data_dir, top)
                if slot is None:
                    raise ApiError("space_busy", said("sandbox.full"))
                work = slot
            branch = branch_name(goal["title"], run_id)
            wanted = goal.get("continues")
            earlier = self._table().get(wanted) if wanted else None
            if earlier is not None and (earlier.space_id, earlier.body["goal"]) != (space_id, goal["id"]):
                earlier = None
            from_sha = earlier.place.get("head", "") if earlier is not None else ""
            mine = self._mine(space_id, goal["id"], str(top))
            run = Run(
                run_id,
                space_id,
                "running",
                clock.now_iso(),
                night,
                body={
                    "goal": goal["id"],
                    "title": goal["title"],
                    "agent": chosen.agent.id,
                    "sandboxed": sandboxed,
                    "branch": branch,
                    "checks": [],
                    **({"setup": []} if road["setup"] else {}),
                    **({"continues": wanted} if wanted else {}),
                },
                place={
                    "repo": str(top),
                    "work": str(work / run_id),
                    "base": base,
                    "base_branch": base_branch,
                    "done_when": goal["done_when"],
                    "was": goal["status"],
                    **({"mine": mine} if mine else {}),
                    **({"open": "1"} if chosen.open else {}),
                    **({"mends": goal["mends"]} if "mends" in goal else {}),
                },
            )
            remarks = mending.told(self._table(), goal)
            if remarks:
                run.place["told"] = remarks  # for who reads the work
            yours: list[Lines] = []
            try:
                self._guards.settle(git, top)
                if wanted and not (from_sha and git.has(top, from_sha)):
                    return self._no_going_on(run, earlier, said("runs.continue_gone"))
                # from the branch with every finished run that waits for the signature: the work before it
                before = self._line(space_id, top, base_branch)
                unproven = self._unproven(git, before, _checked(road), base)
                if earlier is None:
                    start = line.start(git, top, base, before, unproven)
                    at = start.at
                else:
                    message = f"Merge {base_branch} into {branch}"
                    found = self._going_on(git, top, earlier, base, before, unproven, message)
                    if found is None:
                        why = said("runs.continue_conflict")
                        return self._no_going_on(run, None, why)
                    start, at = found
                    run.place["start"] = at  # "it changed nothing" is measured from here
                _stands_on(run, start)
                if mine:
                    held = json.loads(mine)
                    yours = versions.theirs(git, top, held["since"], base, held["paths"])
                    run.body["yours"] = [one.path for one in yours]
                if start.without:
                    run.body["left_out"] = [one.id for one in start.without]
                copy = git.add_copy(top, work / run_id, branch, at)
                run.place["gitdir"] = str(copy.gitdir)
            except GitError as e:
                self._drop_copy(run)
                raise ApiError("bad_request", said("runs.no_copy", why=str(e))) from None
            try:
                with daemon.store.tx():
                    openwork.move_goal(daemon, space_id, goal["id"], "running")
                    self._table().insert(run)
            except Exception:
                self._drop_copy(run)
                raise
            cwd = _inside(copy, top, folder)
            checks, setup, own = tuple(road["checks"]), tuple(road["setup"]), _own_tests(road)
            if own:  # what the work it starts from names already
                checks = tuple(own_tests(cwd))
            may_run = tuple(road.get("may_run", ()))
            job = Job(
                brief=brief(
                    goal,
                    priority,
                    checks,
                    setup,
                    earlier.wire() if earlier else None,
                    waiting=[one.body["title"] for one in reversed(start.on)],
                    own_tests="open" if own else "named" if road.get("own_tests") else None,
                    yours=yours,
                    remarks=remarks,
                    may_run=may_run,
                ),
                checks=checks,
                may_run=may_run,
                setup=setup,
                sandboxed=sandboxed,
                model=chosen.model,
                cwd=cwd,
                scratch=work / f"{run_id}.scratch",
                account=daemon.usage.accounts.folder() if chosen.agent.id == "claude_code" else None,
                own_tests=own,
                place=_place(daemon.data_dir, work, top) if boxed else None,
            )
            live = _Live(space_id, account=job.account)
            live.thread = threading.Thread(
                target=self._work, args=(live, run, chosen, job, copy), name="agent-run", daemon=True
            )
            answer = run.wire()  # before the thread writes on
            with self._lock:  # begun with it: whoever ends it waits for its thread
                self._live[run_id] = live
                live.thread.start()
            self._readings.forget(chosen.agent.id)
            if self._closing:  # since the look above, which whoever ends all the others did not see
                live.end(self._closes_as)
            elif not admitted(daemon, space_id):
                live.end("runs.stopped_closed")
        openwork.announce(daemon, space_id)
        return answer

    def _mine(self, space_id: str, goal: str, repo: str) -> str:
        """What the last run of a goal met of the person's own and was left out for, as `_again` kept it:
        the next one builds on their version. "" when it met nothing, or its work is in."""
        last = next((r for r in self._table().of_space(space_id) if r.body["goal"] == goal), None)
        if last is None or last.status == "done" or last.place["repo"] != repo:
            return ""
        return last.place.get("mine", "")

    def _going_on(
        self,
        git: Git,
        top: Path,
        earlier: Run,
        tip: str,
        before: list[Run],
        unproven: frozenset[str],
        message: str,
    ) -> tuple[line.Start, str] | None:
        """Where a run that goes on from earlier work starts, and the commit that holds both: with all the
        work that waits, else with only what the earlier run itself stood on. None when neither goes
        together with it."""
        own = earlier.body.get("builds_on", [])
        others = frozenset(run.id for run in before if run.id not in own)
        head, base = earlier.place["head"], earlier.place["base"]
        for skip in dict.fromkeys((unproven, others)):
            start = line.start(git, top, tip, before, skip)
            if git.holds(top, start.at, base):
                at = git.joined(top, start.at, head, message, both=True)
            else:  # it stood on work that is not in here: what it changed itself, and nothing of that
                tree, there = line.alone(git, top, earlier, start.at)
                if there:
                    at = start.at
                else:
                    at = git.commit_of(top, tree, [start.at], self._message(earlier)) if tree else None
            if at is not None:
                return start, at
        return None

    def _no_going_on(self, run: Run, gone: Run | None, reason: Said) -> AgentRun:
        """A run that was to go on from earlier work and cannot: written down as failed, no agent started,
        and its goal failed, so it can be started over. `gone`: the earlier run whose commit is not there."""
        run.status = "failed"
        run.body["ended"] = clock.now_iso()
        _why(run, reason)
        with self._need().store.tx():
            if gone is not None and gone.place.pop("kept", ""):
                self._table().save(gone)
            self._table().insert(run)
            self._goal(run, "failed")
        self._free(run)
        openwork.announce(self._need(), run.space_id)
        return run.wire()

    def stop(self, run_id: str) -> AgentRun:
        """Ends a run at once; one that has ended already is answered as it is."""
        self._need()
        if self._table().get(run_id) is None:
            raise ApiError("unknown_ref", "no such run")
        self.putting.stopped(run_id)
        self._end(
            lambda live: live is self._live.get(run_id) or live is self._checking.get(run_id), "runs.stopped"
        )
        run = self._table().get(run_id)
        if run is None:
            raise ApiError("unknown_ref", "no such run")
        return run.wire()

    def wait(self, run_id: str, timeout: float = STOP_WAIT_S) -> None:
        """Waits for a run to be written down."""
        with self._lock:
            live = self._live.get(run_id)
        if live is not None and live.thread is not None:
            live.thread.join(timeout)

    def worked(self, space_id: str) -> set[str]:
        """The goals of a project some run has worked, here or on another computer of the person, so none is
        taken by itself again."""
        own = {run.body["goal"] for run in self._table().of_space(space_id) if not run.blameless}
        return own | self._table().worked_elsewhere(space_id)

    def containable(self, road: Roadmap) -> bool:
        """An agent of the roadmap's can work contained as it asks (`begin` refuses one that cannot)."""
        return any(
            (agent := self.agents.get(name)) is not None and _refusal(road, agent) is None
            for name in road["agents"]
        )

    # --- for a swarm (docs/concepts/swarms) -----------------------------------------------------------

    def git(self) -> Git:
        return self._git()

    def start_of(self, git: Git, top: Path, space_id: str) -> tuple[str, line.Start]:
        """The branch checked out, and where work starts now: that branch with every finished run that waits
        for the signature, as `begin` starts one. Asked inside `at_folder`."""
        at, branch = git.head(top)
        if branch is None:
            raise ApiError("bad_request", said("runs.detached"))
        before = self._line(space_id, top, branch)
        unproven = self._unproven(git, before, _checked(openwork.roadmap(self._need(), space_id)), at)
        return branch, line.start(git, top, at, before, unproven)

    def plan_use(self, agent: CodingAgent, space_id: str, *, again: bool = True) -> PlanUse:
        """What is used of a contained agent's plan, read now (`again` False: a reading some minutes old will
        do). Raises with why that agent cannot work here."""
        daemon, refused = self._need(), list[Said | str]()
        chosen = next(self._able([agent], space_id, True, refused, {}), None)
        if chosen is None:
            raise ApiError("engine_unavailable", refused[0] if refused else said("runs.no_agent"))
        used = self._readings.used(daemon, agent, chosen.program[0], chosen.model, night=not again)
        stop = daemon.usage.params.number("limit_stop_pct")
        return PlanUse(used, stop, self._readings.opens(agent, chosen.model, stop))

    def hand_over(
        self, runs: list[Run], writing: Callable[[], contextlib.AbstractContextManager[None]]
    ) -> None:
        """Chapters of a swarm, the first one first, as finished runs that wait for the signature, each on
        the one before it. `writing` is the transaction that ends the swarm: the rows are written in it, so
        they are there once or not at all. What was declined meanwhile is taken out from under them."""
        daemon, git = self._need(), self._git()
        with self._starting:
            top = Path(runs[0].place["repo"])
            for run in runs:  # before the rows: a row whose branch is not there would be of no use
                git.move_branch(top, run.body["branch"], run.place["head"])
                _count(git, run, top, run.place["base"], run.place["head"])
            try:
                with writing():
                    for run in runs:
                        self._table().insert(run)
                    self._goal(runs[-1], "review")
            except BaseException:
                for run in runs:
                    git.drop_branch(top, run.body["branch"], run.place["head"])
                raise
            for run in runs:
                self._file_card(run)
            for gone in reversed(self._missing(git, runs[0])):
                self._take_out(gone)
        openwork.announce(daemon, runs[0].space_id)

    # --- the night host -------------------------------------------------------------------------------

    def tick(self, now: datetime | None = None) -> AgentRun | None:
        """Starts one run when `now` is in the night window (by day too, where the person set that), the
        night's limits allow, fewer projects work than may at once, and this computer has room: one at a
        look, so that what it takes is seen before the next. A project whose roadmap holds something for the
        night is told what was started, or why nothing was."""
        daemon = self._daemon
        if daemon is None or self._closing or daemon.renewal.holds():
            return None
        if self._owed:
            owed, could_not = self._begin_owed()
            for space_id, why in could_not:
                named = nights.latest_night((now or clock.now()).astimezone(), *self._hours())
                if named is not None and why.code["code"] != "runs.busy":  # busy passes by itself
                    self._tell(space_id, named, why)
            if owed is not None or self._owed:
                return owed
        hours = self._hours()
        night = nights.night_of((now or clock.now()).astimezone(), *hours)
        if night is None or (self._at_once() == 1 and daemon.swarms.going()):
            return None
        if self.full() is not None or self._apart():
            return None
        table = self._table()
        most = int(daemon.usage.params.number("night_max_runs"))
        local = daemon.settings.local_only()
        held: Said | None = None  # why no project gets a run now
        if local:
            held = said("runs.local_only")
        elif table.on_night(night, spared=most) >= most:
            always = hours[2]
            held = said("runs.day_used", n=most, hour=f"{hours[0]:02d}:00") if always else None
            held = held or said("runs.night_used", n=most)
        at_work = self._at_work()
        later = bool(at_work)  # something is held back by what passes before the night does
        no_room: Said | None = None
        asked = False  # the room is asked once, when there is something to begin
        # the longest left waits no longer
        for space_id in sorted(openwork.with_folder(daemon), key=table.last_started):
            if space_id in at_work or daemon.swarms.holds(space_id):
                continue
            if not daemon.both.acts(space_id):  # another computer's, which says what there is to say
                continue
            try:
                road = openwork.roadmap(daemon, space_id)
                goal = nights.pick(road, self.worked(space_id), table.waiting(space_id))
                if goal is None:
                    continue
                if held is not None:
                    # that the night's runs went elsewhere does not write over a reason of its own
                    openwork.note_night(daemon, space_id, night, problem=held, if_silent=not local)
                    continue
                if not asked:
                    asked, no_room = True, daemon.room.held()
                    if no_room is not None:
                        later = True
                        self._tell_room(space_id, night, no_room)
                        continue
                if no_room is not None:  # nor would it be its turn: only one with nothing else to say says it
                    openwork.note_night(daemon, space_id, night, problem=no_room, if_silent=True)
                    continue
                run = self.begin(space_id, goal["id"], night=night)
                self._over = None
                self._held_told.pop(space_id, None)
                openwork.note_night(daemon, space_id, night, run=run["id"])
                return run
            except ApiError as e:
                log.info("no night run in a project: %s", e.code["code"] if e.code else e.error)
                if e.error == "space_busy":  # busy passes by itself
                    later = True
                    continue
                if isinstance(e, LimitReached) and e.opens is not None:
                    later = later or e.opens < nights.span_of(night, *hours)[1]
                self._tell(space_id, night, Said(e.reason, e.code) if e.code else said("runs.night_broke"))
            except Exception as e:
                log.warning("a night run did not start (%s)", type(e).__name__)
                self._tell(space_id, night, said("runs.night_broke"))
        self._over = None if later else night
        return None

    def _hours(self) -> tuple[int, int, bool]:
        """The hours the night's work starts and ends at, and whether it goes on by day too."""
        return nights.hours(self._need().usage.params)

    def _tell_room(self, space_id: str, night: str, why: Said) -> None:
        """Once for a start that is held back, whatever the readings say at the next look."""
        if self._held_told.get(space_id) != night:
            self._tell(space_id, night, why)
            self._held_told[space_id] = night

    def woke(self, since: datetime, until: datetime, why: AsleepWhy) -> None:
        """The computer slept, or Athena was not running, from `since` to `until`: the last night's report
        of each project it took work from says how much of the night that was (ADR 0103). Asked on waking,
        so the roadmaps stand as they did before."""
        daemon = self._need()
        night = nights.latest_night(until.astimezone(), *self._hours())
        if night is None:
            return
        began, ended = nights.span_of(night, *self._hours())
        lost = min(until, ended) - max(since, began)
        if lost.total_seconds() < ASLEEP_MIN_S:
            return
        cause: NightGapWhy = daemon.awake.slept_why() if why == "slept" else why
        gap: NightGap = {"since": clock.iso(since), "until": clock.iso(until), "why": cause}
        most = int(daemon.usage.params.number("night_max_runs"))
        # whether another run could start: the last look before it said so, and the night's number is not used
        more = not self.over(night) and self._table().on_night(night, spared=most) < most
        for space_id in openwork.with_folder(daemon):
            if charged_elsewhere(daemon, space_id):
                continue
            try:
                folder = openwork.folder_of(daemon, space_id)
                if folder is None:
                    continue
                if self._broke_off(space_id, since) or (more and self._could_start(space_id, folder)):
                    openwork.note_gap(daemon, space_id, night, gap, (began, ended))
            except Exception as e:  # the other projects are told all the same
                log.warning("a night's gap was not kept (%s)", type(e).__name__)

    def _broke_off(self, space_id: str, since: datetime) -> bool:
        """Whether a run of a project was going at `since`, when the computer fell asleep or Athena closed:
        it goes on, or that ended it. Closing writes it down some seconds before her last sign of life."""
        for run in self._table().of_space(space_id):
            ended = clock.parse_iso(run.body.get("ended", ""))
            if ended is None or (
                run.body.get("reason_code", {}).get("code") in _CUT_OFF
                and ended >= since - timedelta(seconds=SLEPT_S)
            ):
                return True
        return False

    def _could_start(self, space_id: str, folder: Path) -> bool:
        """Whether the night host would find a goal in a project, and nothing here that stops it."""
        road = openwork.roadmap(self._need(), space_id)
        goal = nights.pick(road, self.worked(space_id), self._table().waiting(space_id))
        return goal is not None and self.stops(road, folder) is None

    def _tell(self, space_id: str, night: str, why: Said) -> None:
        self._held_told.pop(space_id, None)
        try:
            openwork.note_night(self._need(), space_id, night, problem=why)
        except Exception as e:  # what broke the run may break the note: the host goes on
            log.warning("a night's reason was not kept (%s)", type(e).__name__)

    # --- the merge card -------------------------------------------------------------------------------

    def merge(self, card: Card) -> str:
        """Runs a signed `run_merge` card: merges only a clean checkout of the branch the run started
        from; raises with why otherwise, and the branch is left as it is. A branch that moved on since the
        run started is first checked with the run merged into it, which takes minutes and holds nothing
        else up. One put in on the person's standing word goes the same way (`PutsInHost.merge`)."""
        if (word := card["args"].get("by_word")) is not None:
            return self.putting.merge(card, word)
        if (told := self.putting.sign(card)) is not None:
            return told
        said_, tip = self._merge(card, None)
        if tip is None:
            return said_
        already = self._check_merged(str(card["args"]["run"]), tip)
        return self._merge(card, _Checked(tip, already))[0]

    def _merge(self, card: Card, checked: _Checked | None) -> tuple[str, str | None]:
        """What the signature came to and None, or ("", the branch's tip) when the merged result has to
        be checked first. `checked`: it was, on that tip, which must still be the tip."""
        word: str | None = card["args"].get("by_word")
        with self._starting:
            run = self._table().get(str(card["args"].get("run", "")))
            if run is not None and run.status == "done":
                return said("runs.merged_before").text, None
            if run is None or run.status != "review" or run.space_id != card["space_id"]:
                raise SetAside(said("runs.merge_no_run").text)
            if run.body.get("card", card["id"]) != card["id"]:  # its work has moved since this card
                raise SetAside(said("runs.merge_renewed").text)
            if checked is not None:  # minutes passed: the app may be closing, or the project closed
                if self._closing:
                    raise ApiError("bad_request", said("runs.merged_stopped"))
                self._need().spaces.ensure_open(run.space_id, "nothing signed in it runs")
            git = self._git()
            top, head, wanted = Path(run.place["repo"]), run.place["head"], run.place["base_branch"]
            if not top.is_dir():
                raise ApiError("bad_request", said("runs.merge_no_folder"))
            branch, base = f"refs/heads/{wanted}", run.place["base"]
            shared = git.common(top, branch, head)
            if shared is None and not git.has(top, head):
                raise SetAside(said("runs.merge_gone").text)
            # with the commit it started from in the branch, a merge brings in its own changes and no more
            plain = shared in (base, head) or (shared is not None and git.holds(top, branch, base))
            # or all it builds on, which was read with it as one change (ADR 0236)
            plain = plain or (word is not None and self.putting.brings_all(git, top, run))
            if shared == head or (not plain and self._is_in(git, run)):
                self._merged(run, word)
                return said("runs.merged_before").text, None
            if not plain:
                self._in_order(git, run)
            try:
                self._guards.settle(git, top)
                tip = self._clear(git, top, wanted)
                if checked is not None and tip != checked.tip:
                    raise ApiError("bad_request", said("runs.merge_moved"))
                tree = git.merged_tree(top, "HEAD", head)
                if not plain:
                    own, _ = line.alone(git, top, run, tip)
                    if own is not None and own != tree:  # its branch holds more than what was signed
                        self._set_alone(git, run, tip, own)
                    head, tree = run.place["head"], own
                if tree is None:  # found here, before any check runs
                    raise ApiError("bad_request", self._clash(git, run, tip, plain))
                if way := git.in_the_way(top, git.paths(top, "HEAD", tree, "--diff-filter=d")):
                    code = "runs.merge_in_way" if _may_go(git, top, way) else "runs.merge_in_way_keep"
                    raise ApiError("bad_request", said(code, files=versions.in_words(way)))
                # the merged tree is the tree its checks saw: nothing new to check
                unseen = checked is None and ("unchecked" in run.place or tree != git.tree(top, head))
                if unseen and _checked(openwork.roadmap(self._need(), run.space_id)):
                    return "", tip
                title = run.body["title"]
                mark = {"kind": "piece", "title": title, "run": run.id}
                message = versions.message(f"Merge {run.body['branch']}: {title}", **mark)
                if word is not None:
                    self.putting.goes_in(git, top, run, card, tip, tree, message)
                else:
                    self.putting.signed_in(git, top, run, card, tip, tree, message)
                if checked is None:  # nothing of an earlier signature's checks is said of this one
                    run.body.pop("merged_checks", None)
            except GitError as e:
                log.warning("a signed piece did not go in (%s)", e)
                raise ApiError("bad_request", said("openwork.versions.stuck")) from None
            self._merged(run, word)
            if checked is not None and checked.already:
                return said("runs.merged_already", command=checked.already).text, None
            return self._is_in_words(git, top).text, None

    @staticmethod
    def _is_in_words(git: Git, top: Path) -> Said:
        """That a piece went in, with the version it became where versions have numbers."""
        with contextlib.suppress(GitError):
            if (n := versions.count(versions.story(git, top))) is not None:
                return said("runs.merged_as", version=n)
        return said("runs.merged")

    @staticmethod
    def _clear(git: Git, top: Path, wanted: str) -> str:
        """The commit the folder shows, when a piece can go in there: on the branch it was built for, with
        nothing of the person's that is not in a version yet. Raises with what stands in the way."""
        tip, out = git.head(top)
        if out != wanted:
            raise ApiError("bad_request", said("runs.merge_branch"))
        if unclean := git.unclean(top):
            if unclean == "busy":
                raise ApiError("bad_request", said("runs.merge_busy"))
            files = versions.in_words(git.own_changes(top)[0])
            raise ApiError("bad_request", said("runs.merge_dirty", files=files))
        return tip

    @staticmethod
    def _clash(git: Git, run: Run, tip: str, plain: bool) -> Said:
        """The refusal of a piece that changed the same place as the person did."""
        base = None if plain else run.place["base"]
        paths = git.clash(Path(run.place["repo"]), tip, run.place["head"], base)
        return said("runs.merge_conflict", files=versions.in_words(paths))

    # --- what stands in a piece's way, and how it goes on (ADR 0173) ------------------------------

    def way(self, run_id: str, how: RunWay, *, word: str | None = None) -> Said:
        """The person's answer to what a signature met. None of them signs: the piece waits as before, or
        is built again. `word`: hers, on their standing word given then, which only builds again."""
        run = self._table().get(run_id)
        if run is None:
            raise ApiError("unknown_ref", "no such run")
        self._need().spaces.ensure_open(run.space_id, "nothing starts in it")
        with self._starting:
            run = self._table().get(run_id)
            if run is None or (run.status != ("stopped" if how == "pick_up" else "review")):
                raise ApiError("bad_request", said("runs.merge_no_run"))
            if run.body.get("merging"):
                raise ApiError("bad_request", said("runs.way_checking"))
            if how == "again" and "swarm" in run.body:  # no one agent built it, and none builds it alone
                raise ApiError("bad_request", said("runs.way_chapter"))
            git, top = self.folder(run.space_id)
            try:
                if how == "pick_up":
                    told = self._pick_up(git, top, run)
                elif how == "again":
                    told = self._again(git, top, run, word)
                else:
                    told = self._make_way(git, top, run, how)
            except GitError as e:
                log.warning("a piece's way was not cleared (%s)", e)
                raise ApiError("bad_request", said("openwork.versions.stuck")) from None
        openwork.announce(self._need(), run.space_id)
        return told

    def _make_way(self, git: Git, top: Path, run: Run, how: RunWay) -> Said:
        """Files of the person's that stand where the piece brings one: theirs move to a free name beside it,
        or are kept in a version and the piece's stand in their place."""
        tip = self._clear(git, top, run.place["base_branch"])
        plain = git.holds(top, tip, run.place["base"])
        base = None if plain else run.place["base"]
        tree = git.merged_tree(top, tip, run.place["head"], base)
        if tree is None:
            raise ApiError("bad_request", self._clash(git, run, tip, plain))
        brings = git.paths(top, tip, tree, "--diff-filter=d")
        way = git.in_the_way(top, brings)
        if not way:
            return said("runs.way_clear")
        if how == "keep_both":
            moved: list[str] = []
            for path in way:
                to = _free_name(top, path, {*brings, *moved})
                try:
                    (top / path).rename(top / to)
                except OSError as e:
                    raise GitError("a file could not be moved") from e
                moved.append(to)
            return said("runs.kept_both", files=versions.in_words(moved))
        if not _may_go(git, top, way):
            raise ApiError("bad_request", said("runs.merge_in_way_keep", files=versions.in_words(way)))
        self._in_order(git, run)  # else what it was built on would come in with it, unsigned
        versions.keep(git, top, way)
        kept_at = git.head(top)[0]
        moved_to = git.commit_of(top, tree, [kept_at], self._message(run))
        self._move(git, run, line.Start(kept_at, kept_at, [], []), moved_to)
        self._table().save(run)
        return said("runs.took_piece", files=versions.in_words(way))

    def _again(self, git: Git, top: Path, run: Run, word: str | None = None) -> Said:
        """The piece is left out and its goal built once more, on the person's version. The next agent is
        told what they changed in the files both had changed, and that it stays."""
        daemon = self._need()
        tip = git.tip_of(top, run.place["base_branch"])
        since = git.common(top, tip, run.place["head"]) or run.place["base"]
        plain = git.holds(top, tip, run.place["base"])
        paths = git.clash(top, tip, run.place["head"], None if plain else run.place["base"])
        run.place["mine"] = json.dumps({"since": since, "paths": paths})
        self._table().save(run)
        words = said("runs.again")
        card = run.body.get("card")
        if card is None or not daemon.gate.withdraw(card, words.text, declined=True, word=word):
            raise ApiError("bad_request", said("runs.merge_no_run"))
        left = self._table().get(run.id)
        if left is None or left.status != "stopped":  # heard as any other no (`_dropped`)
            raise ApiError("bad_request", said("runs.merge_no_run"))
        _why(left, words)
        left.place.pop("kept", None)  # its work does not fit: nothing goes on from it
        if word is not None:  # once for a goal
            left.place["again_by_her"] = "1"
        self._table().save(left)
        self._goal(left, "queued")
        not_yet = self._not_yet() if word is not None else None  # what she begins herself waits for room
        if not_yet is not None:
            self._owed.append(_Owed(left.space_id, left.body["goal"]))
            return said("runs.again_later", why=not_yet.code)
        try:
            self.begin(left.space_id, left.body["goal"])
        except ApiError as e:
            why = Said(e.reason, e.code) if e.code else said("runs.night_broke")
            return said("runs.again_later", why=why.code)
        return said("runs.again_now")

    def _pick_up(self, git: Git, top: Path, run: Run) -> Said:
        """A piece the person left out waits for the signature once more, which runs its checks again."""
        daemon = self._need()
        goal = next(
            (g for g in openwork.roadmap(daemon, run.space_id)["goals"] if g["id"] == run.body["goal"]), None
        )
        if not run.place.get("kept") or not git.has(top, run.place.get("head", "")):
            raise ApiError("bad_request", said("runs.merge_gone"))
        if goal is None or goal["status"] not in ("proposed", "queued", "failed"):
            raise ApiError("bad_request", said("runs.pick_up_moved"))
        if goal["id"] in self._table().waiting(run.space_id):
            raise ApiError("bad_request", said("runs.goal_waiting"))
        run.status = "review"
        for told in ("kept", "refused_on"):
            run.place.pop(told, None)
        run.place["unchecked"] = "1"
        for word in ("reason", "reason_code", "card"):
            run.body.pop(word, None)
        self._table().save(run)
        self._goal(run, "review")
        self._file_card(run)
        return said("runs.picked_up", goal=run.body["title"])

    # --- the line: finished runs, each on the work before it ------------------------------------------

    def _line(self, space_id: str, top: Path, branch: str) -> list[Run]:
        """The project's runs that wait for the signature to go into `branch`, newest first."""
        return [
            run
            for run in self._table().of_space(space_id)
            if run.status == "review" and (run.place["repo"], run.place["base_branch"]) == (str(top), branch)
        ]

    def _unproven(self, git: Git, before: list[Run], checked: bool, tip: str) -> frozenset[str]:
        """The waiting runs nothing starts from, and with each those that stand on it. Its checks (`checked`:
        the project has some) have not passed since it was taken off other work, or they fail on it with
        the branch as it is at `tip`; or it holds what is not going in: work that was declined, or a commit
        the person took back."""
        asked: dict[str, bool] = {}
        out: set[str] = set()
        for run in reversed(before):  # the oldest first
            failing = checked and ("unchecked" in run.place or run.place.get("refused_on") == tip)
            if (
                failing
                or not out.isdisjoint(run.body.get("builds_on", []))
                or self._missing(git, run, asked)
                or line.brings_back(git, Path(run.place["repo"]), run, tip)
            ):
                out.add(run.id)
        return frozenset(out)

    def _in_order(self, git: Git, run: Run) -> None:
        """A merge brings in the work its run stands on, so that has to be signed first, and nothing of
        what was declined or taken back may come with it. Raises with why this one does not go now."""
        for run_id in reversed(run.body.get("builds_on", [])):  # the oldest first
            under = self._table().get(run_id)
            if under is not None and under.status == "review" and not self._is_in(git, under):
                code = "runs.merge_order_checking" if under.body.get("merging") else "runs.merge_order"
                raise ApiError("bad_request", said(code, goal=under.body["title"]))
        if missing := self._missing(git, run):  # it could not be taken off it then
            try:
                words = self._take_off(git, run, missing[0])
            except GitError as e:
                raise ApiError("bad_request", said("runs.base_stuck", why=str(e))) from None
            self._take_out(missing[0], run.id)
            raise SetAside(words)

    def _missing(self, git: Git, run: Run, asked: dict[str, bool] | None = None) -> list[Run]:
        """The runs `run` stands on whose work is not going in, the newest first: they ended without their
        merge, or the person took it back, and the branch does not hold the work by another way. `asked`
        keeps what git said of each."""
        asked = {} if asked is None else asked
        out: list[Run] = []
        for run_id in run.body.get("builds_on", []):
            under = self._table().get(run_id)
            if under is None or under.status not in ("stopped", "failed", "done"):
                continue
            if run_id not in asked:
                asked[run_id] = self._is_in(git, under)
            if not asked[run_id]:
                out.append(under)
        return out

    @staticmethod
    def _is_in(git: Git, run: Run) -> bool:
        """Whether the branch a run started from holds its work: its commits, or the same changes in commits
        of its own (a rebase, a cherry-pick) or in one of them (a squash)."""
        head, top, branch = run.place.get("head"), Path(run.place["repo"]), run.place["base_branch"]
        if not head:
            return False
        if git.taken_in(top, run.place["base"], str(head), branch):
            return True
        try:
            return line.alone(git, top, run, f"refs/heads/{branch}")[1]
        except GitError:  # the branch or the commit is not there to be asked
            return False

    def _take_out(self, gone: Run, moved: str = "") -> None:
        """A run was declined: the waiting runs that stand on its work are taken off it, the oldest first,
        so nothing that starts or is signed from now on brings it in. What stands on one that is moved is
        moved with it; `moved`: one that was already."""
        git, top = self._git(), Path(gone.place["repo"])
        off = {gone.id, moved}
        waiting = self._line(gone.space_id, top, gone.place["base_branch"])
        if not top.is_dir() or all(off.isdisjoint(run.body.get("builds_on", [])) for run in waiting):
            return
        try:
            if self._is_in(git, gone):
                return
            self._guards.settle(git, top)
        except GitError as e:
            log.warning("a declined run's work was not looked at (%s)", type(e).__name__)
            return
        for run in reversed(waiting):
            if off.isdisjoint(run.body.get("builds_on", [])):
                continue
            off.add(run.id)
            card = run.body.get("card")
            if card is not None and self._need().gate.get(card)["state"] != "waiting":
                continue  # it is being decided itself
            try:
                self._take_off(git, run, gone)
            except GitError as e:  # its signature tries once more
                log.warning("a run was not taken off a declined one (%s)", type(e).__name__)

    def _take_off(self, git: Git, run: Run, gone: Run) -> str:
        """Takes a waiting run off the work it stands on that is not going in, and files its merge anew, or
        ends it when its changes do not stand without that work. Answers what came of it."""
        had = run.body.get("card")
        reason = self._lift(git, run, gone)
        if reason is not None and self._is_in(git, run):
            return ""  # the branch has its work by another way: its signature closes the goal as it is
        if reason is None:
            words = said("runs.merge_renewed").text
            self._file_card(run, instead=(had, words) if had is not None else None)
        else:
            words = reason.text
            run.status = "failed"
            _why(run, reason)
            with self._need().store.tx():
                self._table().save(run)
                self._resolved(run, "failed")
                if had is not None:
                    self._need().gate.withdraw(had, words)
            self._drop_copy(run)
        openwork.announce(self._need(), run.space_id)
        return words

    def _lift(self, git: Git, run: Run, gone: Run) -> Said | None:
        """Moves what `run` itself changed onto the work it stood on that is still wanted, with the branch as
        it was when they started: what the person has committed since is for the signature to meet. Where
        that does not go (their history was rewritten), with the branch as it is. The checks have not seen
        the result, so the signature runs them. Answers why it cannot be done, None when it is."""
        top, branch = Path(run.place["repo"]), run.place["base_branch"]
        on = run.body.get("builds_on", [])
        still = [one for one in self._line(run.space_id, top, branch) if one.id in on]
        asked = {gone.id: False}
        missing = [one.id for one in self._missing(git, run, asked)]
        if any(self._missing(git, one, asked) for one in still):
            raise GitError("what it stands on has to be taken off that work first")
        tip = git.tip_of(top, branch)
        for at in dict.fromkeys([git.common(top, tip, run.place["base"]) or tip, tip]):
            start = line.start(git, top, at, still)
            if (moved := line.lifted(git, top, run, start.at, self._message(run))) is not None:
                break
        else:
            return said("runs.base_declined", goal=gone.body["title"])
        self._move(git, run, start, moved)
        run.body["taken_off"] = list(dict.fromkeys([*run.body.get("taken_off", []), gone.id, *missing]))
        return None

    def _set_alone(self, git: Git, run: Run, tip: str, tree: str) -> None:
        """Signed: what `run` itself changed is put on the branch as it is (`tree`), since its own branch
        would bring in more than that: a commit the person took out since, say."""
        try:
            moved = git.commit_of(Path(run.place["repo"]), tree, [tip], self._message(run))
            self._move(git, run, line.Start(tip, tip, [], []), moved)
        except GitError as e:
            raise ApiError("bad_request", said("runs.base_stuck", why=str(e))) from None
        self._table().save(run)

    def _move(self, git: Git, run: Run, start: line.Start, moved: str) -> None:
        """Moves a run's branch, and its copy with it, to `moved`, which grew from `start` and which no
        check has seen."""
        top = Path(run.place["repo"])
        copy = Copy(Path(run.place["work"]), Path(run.place.get("gitdir", "")))
        if run.place.get("gitdir") and copy.root.is_dir():
            git.stand_on(copy, moved)
        else:
            git.forget_copy(top, copy.root)
            git.move_branch(top, run.body["branch"], moved)
        run.place["head"], run.place["unchecked"] = moved, "1"
        for told in ("start", "refused_on"):  # of what it was before
            run.place.pop(told, None)
        _stands_on(run, start)
        run.body["committed"] = moved[:COMMIT_CHARS]
        _count(git, run, top, start.at, moved)

    def _message(self, run: Run) -> str:
        """What a run's own commit says."""
        title, agent = run.body["title"].strip()[:72], _agent_name(self.agents, run)
        return f"{title}\n\nAthena run {run.id}, by {agent}. Not reviewed yet."

    # --- checking the merged result -------------------------------------------------------------------

    def _check_merged(self, run_id: str, tip: str) -> str:
        """The roadmap's setup and checks on `tip` with the run merged into it, in a copy on no branch.
        Raises with why the merge must not go; answers the first check that fails on the branch alone too,
        "" when all passed."""
        daemon = self._need()
        run = self._table().get(run_id)
        if run is None:
            raise SetAside(said("runs.merge_no_run").text)
        road = openwork.roadmap(daemon, run.space_id)
        sandboxed = bool(run.body["sandboxed"])  # contained as the run was
        if "open" in run.place and road["containment"] == "sandbox":
            if not road.get("open_agents"):  # taken back since
                name = _agent_name(self.agents, run)
                raise ApiError("bad_request", said("runs.not_agreed_since", agent=name))
        elif not sandboxed and not road["unsandboxed_agreed"]:
            raise ApiError("bad_request", said("runs.not_agreed"))
        agent = self.agents.get(run.body["agent"])
        program = agent.find() if agent is not None else None
        if agent is None or (sandboxed and program is None):  # the sandbox is the agent's
            raise ApiError("bad_request", said("runs.missing", agent=_agent_name(self.agents, run)))
        live = _Live(run.space_id, done=threading.Event())
        with self._lock:
            if self._closing:
                raise ApiError("bad_request", said("runs.merged_stopped"))
            self._checking[run.id] = live
        checks: list[RunCheck] = []
        try:
            run.body["merging"] = True
            run.body.pop("merged_checks", None)
            self._table().save(run)
            openwork.announce(daemon, run.space_id)
            minutes = daemon.usage.params.number("run_max_minutes")
            deadline = clock.awake_s() + minutes * 60
            work = Path(run.place["work"])
            job = Job(
                brief="",
                checks=tuple(road["checks"]),
                setup=tuple(road["setup"]),
                sandboxed=sandboxed,
                model=DEFAULT_MODELS[agent.id],
                cwd=work,
                scratch=_beside(run, MERGED_SCRATCH),
                own_tests=_own_tests(road),
                place=_place(cast("Path", daemon.data_dir), work.parent, Path(run.place["repo"]))
                if sandboxed and sys.platform == "win32"
                else None,
            )
            job.scratch.mkdir(parents=True, exist_ok=True)
            held = self._guard(run)
            try:
                chosen = _Chosen(agent, program or [], job.model)
                return self._merged_result(live, run, chosen, job, held, tip, deadline, int(minutes), checks)
            finally:
                self._release(run, held)
        except guard.NotRestored:
            raise ApiError("bad_request", said("runs.not_restored")) from None
        except ApiError:
            raise
        except Exception as e:
            log.warning("a merged result was not checked (%s)", type(e).__name__)
            raise ApiError("bad_request", said("runs.merged_broke")) from None
        finally:
            run.body.pop("merging", None)
            if checks:
                run.body["merged_checks"] = checks
            self._table().save(run)
            delete_tree(_beside(run, MERGED_SCRATCH))
            with self._lock:
                self._checking.pop(run.id, None)
            openwork.announce(daemon, run.space_id)
            assert live.done is not None
            live.done.set()

    def _merged_result(
        self,
        live: _Live,
        run: Run,
        chosen: _Chosen,
        job: Job,
        held: guard.Hold,
        tip: str,
        deadline: float,
        minutes: int,
        checks: list[RunCheck],
    ) -> str:
        """`_check_merged`'s work, under the guard; what each command came to goes into `checks`."""

        def refuse(code: str, **values: str | int) -> ApiError:
            if live.stop.is_set():
                return ApiError("bad_request", said("runs.merged_stopped"))
            return ApiError("bad_request", said(code, **values))

        def late() -> ApiError:
            return refuse("runs.merged_too_long", n=minutes)

        git = self._git()
        repo, root = Path(run.place["repo"]), _beside(run, MERGED_SUFFIX)
        folder = openwork.folder_of(self._need(), run.space_id) or repo
        try:
            copy = git.add_look(repo, root, tip)
            held.join(copy.gitdir)
            if not git.take_in(copy, run.place["head"], f"Merge {run.body['branch']}"):
                raise ApiError("bad_request", self._clash(git, run, tip, plain=True))
            self._back(run, held)
            job = _with_own_tests(replace(job, cwd=_inside(copy, repo, folder)))
            inside = job.cwd.relative_to(copy.root)
            parts: list[tuple[_Part, tuple[str, ...]]] = [("setup", job.setup), ("checks", job.checks)]
            for part, commands in parts:
                for number, command in enumerate(commands):
                    if clock.awake_s() >= deadline:
                        raise late()
                    inside_job = replace(job, network=part == "setup")
                    ran = self._command(live, chosen, inside_job, command, number, deadline)
                    if live.stop.is_set():
                        raise refuse("runs.merged_stopped")
                    if part == "checks" or not ran.ok:
                        checks.append(_came_to(command, ran, part))
                    if ran.why == "timeout":
                        raise late()
                    if part == "setup" and not ran.ok:
                        raise refuse("runs.merged_setup", command=command)
                self._back(run, held)
                if part == "setup" and commands:
                    try:
                        git.after_setup(copy)
                    except LinkedFolder as e:
                        raise refuse("runs.linked", path=_shown(e.path)) from None
            failed = [c for c in checks if not c["ok"]]
            if not failed:
                if (untested := _untested(run, checks)) is not None:
                    raise ApiError("bad_request", untested)
                return ""
            # the control: the same checks on the branch alone
            self._second_look(
                live, run, chosen, job, checks, held, deadline, at=tip, root=_look_at(run), inside=inside
            )
            if clock.awake_s() >= deadline and any("already" not in c for c in failed):
                raise late()
            unknown = next((c for c in failed if "already" not in c), None)
            if unknown is not None or live.stop.is_set():
                raise refuse("runs.merged_unknown", command=(unknown or failed[0])["command"])
            broke = next((c for c in failed if not c["already"]), None)
            if broke is not None:
                run.place["refused_on"] = tip  # nothing starts from the two together
                raise refuse("runs.merged_check", command=broke["command"])
            return failed[0]["command"]
        finally:
            try:
                self._back(run, held)  # before git takes the copy away
            finally:
                self._remove_tree(repo, root)

    def signed(self, card: Card) -> str | None:
        """What a signed merge that was cut off came to: its words when the commit is merged, else None."""
        run, word = self._table().get(str(card["args"].get("run", ""))), card["args"].get("by_word")
        if run is not None and run.status == "done":  # it had got that far, however the branch has the work
            self._merged(run, word)
            return said("runs.merged").text
        if run is None or not run.place.get("head") or not Path(run.place["repo"]).is_dir():
            return None
        if not self._git().merged(Path(run.place["repo"]), run.place["head"], run.place["base_branch"]):
            return None
        self._merged(run, word)
        return said("runs.merged").text

    def _merged(self, run: Run, word: str | None = None) -> None:
        """`word`: it went in on the person's standing word, given then. The pieces that went in with it
        (ADR 0236) end in the same write, so that none is left waiting for what is there already."""
        daemon, came = self._need(), self.putting.came_with(self._git(), run)
        sent: dict[str, str] = json.loads(run.place.get("sent", "{}"))
        since = word or sent.get("since")
        told = said("runs.put_in", day=local_day(since)) if since else said("runs.merged_before")
        _ends_in(run, word)
        checks = self._named_checks(run)
        with daemon.store.tx():
            self._table().save(run)
            openwork.name_checks(daemon, run.space_id, checks)
            self._resolved(run, "done")
            for one in came:
                left_out = one.status == "stopped"
                if left_out:  # after it had been sent: it is in all the same
                    _why(one, said("runs.put_in_late", remote=sent.get("remote", "")))
                    one.place.pop("kept", None)
                _ends_in(one, since)
                self._table().save(one)
                if left_out:
                    goals = openwork.roadmap(daemon, one.space_id)["goals"]
                    if any(g["id"] == one.body["goal"] and g["status"] == "proposed" for g in goals):
                        self._goal(one, "done")
                else:
                    self._resolved(one, "done")
                    daemon.gate.settle(one.body["card"], told.text, word=since)
        for one in (run, *came):
            self._drop_copy(one)
            self._drop_branches(one)
        openwork.announce(daemon, run.space_id)

    def _drop_branches(self, run: Run) -> None:
        """The branch of a piece that went in, and those of the tries it was built again after: the work is
        in the versions. One with more on it than the run left stays, and so does one whose work the person
        took in by a way that leaves its commits out."""
        git, top = self._git(), Path(run.place["repo"])
        tries = [
            one
            for one in self._table().of_space(run.space_id)
            if one.body["goal"] == run.body["goal"]
            and one.place["repo"] == run.place["repo"]
            and one.body.get("reason_code", {}).get("code") == "runs.again"
        ]
        try:
            if git.merged(top, run.place["head"], run.place["base_branch"]):
                for one in (run, *tries):
                    git.drop_branch(top, one.body["branch"], one.place["head"])
        except GitError as e:
            log.warning("a branch that is in was not removed (%s)", type(e).__name__)

    def _named_checks(self, run: Run) -> list[str]:
        """The first merged run whose tests ran names the project's checks (ADR 0105): what it passed last,
        at the signature where that ran them again, as far as the project's files name it now."""
        folder = openwork.folder_of(self._need(), run.space_id)
        last: list[RunCheck] = [] if "unchecked" in run.place else run.body["checks"]
        passed = [
            c["command"]
            for c in run.body.get("merged_checks", last)
            if c["ok"] and c.get("tests") is not False
        ]
        if not passed or folder is None:
            return []
        there = own_tests(folder)
        return [c for c in passed if c in there]

    def _heard(self, event: AppEvent) -> None:
        """A declined merge drops the run: its working copy goes, its branch stays. So does one set
        aside at signing (its commit is gone): no card is left to decide it by. When something came from
        another computer of the person, or that one left the project, the goals are looked at (`_agree`)."""
        about = event.get("space_id", "") if event["type"] in ("both_changed", "space_changed") else ""
        if about and (event["type"] == "both_changed" or self._table().shared(about)):
            self._agree(about)
        if event["type"] != "card_resolved":
            return
        card = event["card"]
        if card["action"] != "run_merge" or card["state"] not in ("declined", "superseded"):
            return
        self._dropped(str(card["args"].get("run", "")), card)

    def _dropped(self, run_id: str, card: Card) -> None:
        with self._starting:  # nothing starts from its work, and nothing on it is merged, meanwhile
            run = self._table().get(run_id)
            if run is None or run.status != "review" or run.body.get("card") != card["id"]:
                return
            run.status = "stopped"
            _why(run, said("runs.declined" if card["state"] == "declined" else "runs.merge_gone"))
            if card["state"] == "declined":
                self._keep(run)
            with self._need().store.tx():
                self._table().save(run)
                self._resolved(run, "proposed")
            self._drop_copy(run)
            self._take_out(run)
        openwork.announce(self._need(), run.space_id)

    def _resolved(self, run: Run, status: GoalStatus) -> None:
        """Moves the goal of a run whose card was decided, in the transaction that ends the run, unless it
        has moved on since: another run holds it, or it is no longer the one in review. The goal of a swarm's
        chapters is done with the last of them, when one of them went in."""
        daemon = self._need()
        goal, others = run.body["goal"], self._table().of_space(run.space_id)
        held = any(
            other.id != run.id and other.body["goal"] == goal and other.status in ("running", "review")
            for other in others
        )
        chapters = [
            one for one in others if "swarm" in run.body and one.body.get("swarm") == run.body["swarm"]
        ]
        if any(one.status == "done" for one in chapters):  # the last one is decided, and something went in
            status = "done"
        road = openwork.roadmap(daemon, run.space_id)
        if not held and any(g["id"] == goal and g["status"] == "review" for g in road["goals"]):
            self._goal(run, status)

    # --- a project going away -------------------------------------------------------------------------

    def close_space(self, space_id: str) -> None:
        """Ends what runs in a project that is being closed, and the word that its work goes in."""
        self.putting.end(space_id)
        self._end(lambda live: live.space_id == space_id, "runs.stopped_closed")

    def held(self, space_id: str) -> list[Run]:
        """A project's runs, read before it is erased (their rows go with it)."""
        return self._table().of_space(space_id) if self._daemon is not None and space_id else []

    def forget_space(self, space_id: str, runs: list[Run]) -> None:
        """After a project was erased: ends its run and removes every working copy it had, with git's
        note of each. The branches in the person's own repository stay theirs, and `spaces.settle`
        removes the folder they stood in."""
        if self._daemon is None or self._daemon.data_dir is None or not space_id:
            return
        self._end(lambda live: live.space_id == space_id, "runs.stopped_closed")
        for run in runs:
            try:
                self._drop_copy(run)
            except Exception as e:  # git would not answer: the erase goes on, the folder stays owed
                log.warning("a run's working copy was not dropped (%s)", type(e).__name__)

    # --- working one run ------------------------------------------------------------------------------

    def _work(self, live: _Live, run: Run, chosen: _Chosen, job: Job, copy: Copy) -> None:
        began = clock.awake_s()  # time the computer sleeps is no time worked (ADR 0103)
        minutes = self._need().usage.params.number("run_max_minutes")
        deadline = began + minutes * 60
        result = Result()
        reason: Said | None = None
        try:
            job.scratch.mkdir(parents=True, exist_ok=True)
            held = self._guard(run, copy.gitdir)
            try:
                reason, left = self._setup(live, run, chosen, job, copy, held, deadline, minutes)
                if reason is None:  # a copy that could not be set up gets no agent
                    result, reason = self._agents(live, run, chosen, job, deadline, minutes)
                    self._back(run, held)  # before any git of Athena's reads what the agent left
                    if live.stop.is_set():
                        self._salvage(live, run, job.scratch, copy)
                    else:
                        reason = self._take(
                            live, run, chosen, job, copy, left, held, deadline, minutes, reason
                        )
                        if reason is not None and reason.code["code"] == "runs.check_failed":
                            reason = self._look_before(live, run, chosen, job, held, deadline, reason)
                        if reason is None and not live.stop.is_set():
                            result = self._read(live, run, chosen, job, copy, held, deadline, minutes, result)
            finally:
                self._release(run, held)
        except guard.NotRestored as e:
            log.warning("a run's repository was not put back: %s", e)
            reason = said("runs.not_restored")
        except Exception as e:
            log.warning("a run broke (%s)", type(e).__name__)
            reason = said("runs.broke")
        try:
            self._finish(live, run, copy, chosen, result, reason, int((clock.awake_s() - began) * 1000))
            delete_tree(job.scratch)
        except Exception as e:
            log.warning("a run could not be written down (%s)", type(e).__name__)
        finally:
            with self._lock:
                self._live.pop(run.id, None)

    def _several(self, live: _Live, run: Run, job: Job) -> tuple[together.Part, ...]:
        """The goal in parts for agents that stand in this copy at once (`run_hands`); none for one agent.
        Only contained agents, and never over work that is there already: that is one agent's to look at."""
        daemon = self._need()
        most = int(daemon.usage.params.number("run_hands"))
        if most < 2 or not job.sandboxed or "start" in run.place or run.body.get("yours"):
            return ()
        ask = reading.asking(daemon, run.space_id)
        if ask is None:
            return ()
        git, top, base = self._git(), Path(run.place["repo"]), run.place["base"]
        words = f"{run.body['title']}\nDone when: {run.place.get('done_when', '')}".strip()
        try:
            files = reading.listing(git.held(top, base))
            with call_limits(CallLimits(cancel=live.stop)):
                return together.parts(ask, words, files, reading.named_at(git, top, base, words), most)
        except (EngineError, GitError) as e:  # then one agent does it
            log.warning("a run was not cut into parts (%s)", type(e).__name__)
            return ()

    def _agents(
        self, live: _Live, run: Run, chosen: _Chosen, job: Job, deadline: float, minutes: float
    ) -> tuple[Result, Said | None]:
        """One agent's turn, or that of several in the same copy and then of one who minds the whole
        (ADR 0198). One of them that breaks off fails nothing: the last one hears of it."""
        parts = self._several(live, run, job)
        if not parts or live.stop.is_set():
            return self._agent(live, chosen, job, deadline, minutes)
        run.body["hands"] = [part.title for part in parts]
        self._table().save(run)
        self._changed(run.space_id)

        def turn(n: int) -> tuple[Result, Said | None]:
            scratch = job.scratch / f"part-{n}"
            scratch.mkdir(parents=True, exist_ok=True)
            told = together.brief_of(job.brief, parts, n)
            return self._agent(live, chosen, replace(job, brief=told, scratch=scratch), deadline, minutes)

        with ThreadPoolExecutor(len(parts), thread_name_prefix="agent-run-part") as pool:
            ended = list(pool.map(turn, range(len(parts))))
        results = [result for result, _ in ended]
        reasons = [reason for _, reason in ended]
        late = next((r for r in reasons if r is not None and r.code["code"] == "runs.too_long"), None)
        if live.stop.is_set() or late is not None or all(r is not None for r in reasons):
            return together.as_one(results[0], results[1:]), late or reasons[0]
        told = together.brief_last(job.brief, parts, results)
        last, reason = self._agent(live, chosen, replace(job, brief=told), deadline, minutes)
        return together.as_one(last, results), reason

    def _agent(
        self, live: _Live, chosen: _Chosen, job: Job, deadline: float, minutes: float
    ) -> tuple[Result, Said | None]:
        """The agent's turn: its result, and why the run fails of it."""
        if live.stop.is_set():
            return Result(), None
        name = chosen.agent.name
        try:
            command = chosen.agent.command(chosen.program, job)
            session = Session(chosen.agent, command, job.scratch / "agent-errors.txt")
        except OSError:
            return Result(), said("runs.no_start", agent=name)
        live.program = session.program
        began = heard = clock.moment()
        with watched(session.program, live.stop, deadline) as watch:
            for _ in session.events():
                heard = clock.moment()
            result = session.result()
        # It broke after the computer had slept, or was never heard of again: the sleep did that.
        since = heard if watch.why == "timeout" else began
        if (watch.why == "timeout" or result.error) and clock.asleep_since(since) > SLEPT_S:
            live.end("runs.slept")
            return result, None
        if watch.why == "timeout":
            return result, said("runs.too_long", n=int(minutes))
        if result.error:
            return result, said("runs.agent_failed", agent=name, why=result.error)
        return result, None

    def _setup(
        self,
        live: _Live,
        run: Run,
        chosen: _Chosen,
        job: Job,
        copy: Copy,
        held: guard.Hold,
        deadline: float,
        minutes: float,
    ) -> tuple[Said | None, list[str]]:
        """The roadmap's setup, in the copy, before the agent: why the run fails of it, and what it left
        there that git does not ignore. Tracked files it changed are put back as they were."""
        if not job.setup:
            self._set_up(run, [])
            return None, []
        reason = self._commands(live, run, chosen, job, "setup", deadline, minutes)
        self._back(run, held)
        if reason is not None or live.stop.is_set():
            return reason, []
        try:
            left = self._git().after_setup(copy)
        except LinkedFolder as e:
            return said("runs.linked", path=_shown(e.path)), []
        self._set_up(run, left)  # the window reads what was set up while the agent works
        self._changed(run.space_id)
        return None, left

    def _take(
        self,
        live: _Live,
        run: Run,
        chosen: _Chosen,
        job: Job,
        copy: Copy,
        left: list[str],
        held: guard.Hold,
        deadline: float,
        minutes: float,
        reason: Said | None,
    ) -> Said | None:
        """Takes the work from the copy: the checks, then the commit of what was there before them (so
        what a check writes is not committed, nor what setup left), then the count and whether it took its
        tests away. Answers why the run fails."""
        git = self._git()
        branch, base = run.body["branch"], run.place["base"]
        start = run.place.get("start", base)
        if not git.on_branch(copy, branch, base):
            return said("runs.left_branch")
        try:
            staged = git.stage(copy, left, job.scratch)
        except LinkedFolder as e:
            return said("runs.linked", path=_shown(e.path))
        if reason is None and not staged and git.tip(copy) == start:
            return said("runs.nothing_changed")
        if (
            reason is not None
            and reason.code["code"] in AGENT_BROKE
            and not staged
            and git.tip(copy) == start
        ):
            run.place["blameless"] = "1"
        if reason is None:
            reason = self._commands(live, run, chosen, _with_own_tests(job), "checks", deadline, minutes)
            self._back(run, held)
        if live.stop.is_set() and live.why not in _KEEPS:
            return reason
        self._commit(git, run, copy, staged)
        return reason or _untested(run, run.body["checks"])

    def _read(
        self,
        live: _Live,
        run: Run,
        chosen: _Chosen,
        job: Job,
        copy: Copy,
        held: guard.Hold,
        deadline: float,
        minutes: float,
        result: Result,
    ) -> Result:
        """Work whose checks pass is read by somebody who did not make it (ADR 0190). What has to be mended
        goes back to an agent, `run_sent_back` times at most; a mend that does not pass is taken out again,
        and what is still open then stands on the card. Nothing here fails a run."""
        daemon, git, top = self._need(), self._git(), Path(run.place["repo"])
        most = int(daemon.usage.params.number("run_sent_back"))
        ask = self._reader(run) if most else None
        if ask is None:
            return result
        words = f"{run.body['title']}\nDone when: {run.place.get('done_when', '')}".strip()
        if remarks := run.place.get("told"):
            words += f"\nThe remarks to settle:\n{remarks}"
        base, before, answer = run.place["base"], list[str](), ""
        try:
            named = reading.named_at(git, top, base, words)
            left = git.after_setup(copy)  # what the checks wrote is no part of a mend
            first = git.tip(copy)
            while True:
                good = git.tip(copy)
                with call_limits(CallLimits(cancel=live.stop)):
                    found = reading.of_run(
                        ask, words, git.patch(copy.root, base, good), named, before, answer
                    )
                if found["verdict"] == "accept":
                    run.body["reading"] = "mended" if git.tip(copy) != first else "clean"
                    return result
                if found["verdict"] == "unsure":
                    return result
                run.body["reading"], run.body["objections"] = "open", [found["remarks"]]
                if len(before) >= most or clock.awake_s() >= deadline:
                    return result
                before.insert(0, found["remarks"])
                more = self._mend(live, run, chosen, job, copy, left, held, deadline, minutes, before[0])
                if more is None:
                    return result
                result, answer = _together(result, more), more.answer or more.summary
                run.body.pop("reading"), run.body.pop("objections")
        except (EngineError, GitError, LinkedFolder) as e:  # it stays as it was, unread
            log.warning("a run was not read to the end (%s)", type(e).__name__)
            return result

    def _reader(self, run: Run, *, stand_in: bool = True) -> reading.Ask | None:
        """Who reads a run's work: the project's own engine. Work that was done without a sandbox under a
        permission of its own is read by the other maker's agent, when it is the same maker's otherwise, that
        agent is one of the project's, so its maker has this code anyway, and it is signed in. `stand_in`:
        when that one gives no answer, the project's own reads in its place."""
        daemon = self._need()
        word = openwork.word(daemon, run.space_id) or {}
        if run.body["sandboxed"] or not ("open" in run.place or word.get("open")):
            return reading.asking(daemon, run.space_id)

        def signed_in(name: CodingAgent) -> bool:
            agent = self.agents.get(name)
            program = agent.find() if agent is not None else None
            if agent is None or program is None:
                return False
            stop = LocalOnly(daemon.settings)
            return agent.sign_in_refusal(program, daemon.usage.accounts.programs.run, stop) is None

        road = openwork.roadmap(daemon, run.space_id)
        apart = reading.Apart(run.body["agent"], road["agents"], signed_in, road.get("second_reader"))
        return reading.asking(daemon, run.space_id, apart, stand_in=stand_in)

    def _mend(
        self,
        live: _Live,
        run: Run,
        chosen: _Chosen,
        job: Job,
        copy: Copy,
        left: list[str],
        held: guard.Hold,
        deadline: float,
        minutes: float,
        remarks: str,
    ) -> Result | None:
        """An agent mends what the reader found, in the copy as the work before it left it, and the checks
        run once more. None when that came to nothing: the work before it stands as it was. It stands too
        when the agent changed nothing, but then what it answers is read."""
        git, good = self._git(), self._git().tip(copy)
        was = {key: run.body.get(key) for key in _OF_THE_WORK}
        was_start = run.place.get("start")
        run.place["start"], run.body["checks"] = good, []
        done, reason = self._agent(
            live, chosen, replace(job, brief=sent_back(job.brief, remarks)), deadline, minutes
        )
        self._back(run, held)
        if not live.stop.is_set():
            reason = self._take(live, run, chosen, job, copy, left, held, deadline, minutes, reason)
        if was_start is None:
            run.place.pop("start")
        else:
            run.place["start"] = was_start
        if reason is None and not live.stop.is_set():
            return done
        if git.on_branch(copy, run.body["branch"], good):
            git.stand_on(copy, good)
        run.place["head"] = good
        for key, value in was.items():
            if value is None:
                run.body.pop(key, None)
            else:
                run.body[key] = value
        nothing = reason is not None and reason.code["code"] == "runs.nothing_changed"
        return done if nothing and not live.stop.is_set() else None

    def _commit(self, git: Git, run: Run, copy: Copy, staged: bool) -> None:
        """Commits what is staged on the run's branch, and counts what the branch holds past its base."""
        if staged:
            git.commit(copy, self._message(run))
        base, head = run.place["base"], git.tip(copy)
        if staged:
            run.body["committed"] = head[:COMMIT_CHARS]  # hers, shown above the agent's own words
        if head != base:
            run.place["head"] = head
            _count(git, run, copy, base, head)

    def _set_up(self, run: Run, left: list[str]) -> None:
        """Keeps what setup left before the agent starts: what a run ended from outside must not take."""
        run.place["left"] = json.dumps(left)
        self._table().save(run)
        if left:
            self._changed(run.space_id)

    def _salvage(self, live: _Live | None, run: Run, scratch: Path, copy: Copy) -> None:
        """A run stopped, or cut off by the app closing, keeps what its agent had changed, on its own
        branch and under the same rules as a finished one. What cannot be taken safely goes as before,
        and nothing is said of it."""
        if (live is not None and live.why not in _KEEPS) or "left" not in run.place:
            return
        git = self._git(STOP_WAIT_S / 3)
        try:
            if git.on_branch(copy, run.body["branch"], run.place["base"]):
                scratch.mkdir(parents=True, exist_ok=True)
                staged = git.stage(copy, json.loads(run.place["left"]), scratch)
                self._commit(git, run, copy, staged)
        except (GitError, OSError) as e:
            log.warning("a stopped run's work was not kept (%s)", type(e).__name__)

    def _commands(
        self,
        live: _Live,
        run: Run,
        chosen: _Chosen,
        job: Job,
        part: _Part,
        deadline: float,
        minutes: float,
    ) -> Said | None:
        """The roadmap's setup or checks, each to its end, within what is left of the run's time. Setup
        ends at the first that fails; every check is run."""
        for number, command in enumerate(job.setup if part == "setup" else job.checks):
            if live.stop.is_set():
                break
            if clock.awake_s() >= deadline:
                return said("runs.too_long", n=int(minutes))
            ran = self._command(
                live, chosen, replace(job, network=part == "setup"), command, number, deadline
            )
            run.body[part].append(_came_to(command, ran, part))
            if ran.why == "timeout":
                return said("runs.too_long", n=int(minutes))
            if part == "setup" and not ran.ok and not live.stop.is_set():
                return said("runs.setup_failed", command=command)
        failed = next((c["command"] for c in run.body.get(part, []) if not c["ok"]), None)
        return said("runs.check_failed", command=failed) if failed is not None and part == "checks" else None

    def _command(
        self, live: _Live, chosen: _Chosen, job: Job, command: str, number: int, deadline: float
    ) -> _Ran:
        """One command of the roadmap's, in `job`'s copy. One that did not pass while the computer slept
        in the middle of it is run once more: what it waited for may only have gone with the sleep. When it
        waited until the time was up, there is none left for that, and the sleep ends the run."""
        began = clock.moment()
        ran = self._command_once(live, chosen, job, command, number, deadline)
        if ran.ok or ran.why == "stopped" or not ran.started or clock.asleep_since(began) <= SLEPT_S:
            return ran
        if ran.why == "timeout":
            live.end("runs.slept")
            return replace(ran, why="stopped")
        return self._command_once(live, chosen, job, command, number, deadline)

    def _command_once(
        self, live: _Live, chosen: _Chosen, job: Job, command: str, number: int, deadline: float
    ) -> _Ran:
        argv: list[str] | str = command
        env = run_env()
        try:
            if job.sandboxed:
                argv = chosen.agent.check_argv(chosen.program, command, job, number)
                env = chosen.agent.check_env(command, job)
            program = Program(
                argv,
                cwd=job.cwd,
                env=env,
                shell=not job.sandboxed,
                keep=output.RAW_BYTES,
                background=True,
            )
        except OSError:
            return _Ran(ok=False, started=False)
        live.program = program
        with watched(program, live.stop, deadline) as watch:
            code = program.wait()
        if watch.why is None and code == 0:
            return _Ran(ok=True, tests=output.ran_tests(program.printed()))
        lines = int(self._need().usage.params.number("run_tail_lines"))
        raw = program.printed()
        return _Ran(ok=False, why=watch.why, printed=output.tail(raw, lines), failed=output.failures(raw))

    def _look_before(
        self,
        live: _Live,
        run: Run,
        chosen: _Chosen,
        job: Job,
        held: guard.Hold,
        deadline: float,
        reason: Said,
    ) -> Said:
        """Runs the checks that failed once more, on the commit the run started from, and says of each
        whether it failed there too (`already`); what cannot be known is left out. The run is failed
        either way; answers why, naming a check the agent broke before one that was broken already."""
        checks: list[RunCheck] = run.body["checks"]
        if live.stop.is_set() or clock.awake_s() >= deadline:
            return reason
        live.judged = True
        run.place["failed"] = next(c["command"] for c in checks if not c["ok"])
        self._table().save(run)  # a daemon that dies from here still knows how the run ended
        try:
            inside = job.cwd.relative_to(run.place["work"])
            at, root = run.place["base"], _look_at(run)
            self._second_look(live, run, chosen, job, checks, held, deadline, at=at, root=root, inside=inside)
        except guard.NotRestored:
            raise
        except Exception as e:
            log.warning("a run's checks were not looked at again (%s)", type(e).__name__)
        failed = [c for c in checks if not c["ok"]]
        broke = next((c["command"] for c in failed if c.get("already") is not True), None)
        if broke is None:
            return said("runs.check_failed_before", command=failed[0]["command"])
        return said("runs.check_failed", command=broke)

    def _second_look(
        self,
        live: _Live,
        run: Run,
        chosen: _Chosen,
        job: Job,
        checks: list[RunCheck],
        held: guard.Hold,
        deadline: float,
        *,
        at: str,
        root: Path,
        inside: Path,
    ) -> None:
        """The setup and the checks again, in a copy of `at` on no branch: the control for a check that
        failed, on the run's base or on the branch a merge would go into. The checks that passed are run
        too, up to the last that failed: a later one may need what an earlier one made."""
        git = self._git()
        repo = Path(run.place["repo"])
        scratch = job.scratch / "base"
        scratch.mkdir(parents=True, exist_ok=True)
        try:
            copy = git.add_look(repo, root, at)
            held.join(copy.gitdir)
            job = replace(job, cwd=_there(copy.root, inside), scratch=scratch)
            setting_up = replace(job, network=True)
            for number, command in enumerate(job.setup):
                ran = self._command(live, chosen, setting_up, command, number, deadline)
                if live.stop.is_set() or not ran.ok:
                    return
            if job.setup:
                self._back(run, held)
                git.after_setup(copy)
            last = max(n for n, c in enumerate(checks) if not c["ok"])
            there = own_tests(job.cwd) if job.own_tests else None
            for number, check in enumerate(checks[: last + 1]):
                if live.stop.is_set() or clock.awake_s() >= deadline:
                    return
                if there is not None and check["command"] not in there:  # no test of its own to fail yet
                    if not check["ok"]:
                        check["already"] = False
                    continue
                ran = self._command(live, chosen, job, check["command"], number, deadline)
                if ran.why is not None or not ran.started:
                    return
                if not check["ok"]:
                    if new := output.anew(check.get("failed"), ran.failed):
                        check["anew"] = new
                    check["already"] = not ran.ok and not new
        finally:
            try:
                self._back(run, held)  # before git takes the copy away
            finally:
                self._remove_tree(repo, root)

    def _finish(
        self,
        live: _Live,
        run: Run,
        copy: Copy,
        chosen: _Chosen,
        result: Result,
        reason: Said | None,
        latency_ms: int,
    ) -> None:
        landed = self._landed(run, copy)
        with self._starting:  # what it stands on is not declined while it is written down
            self._write_down(live, run, chosen, result, reason, latency_ms, landed)
        if run.status != "review":
            self._drop_copy(run)
        self._changed(run.space_id)

    def _write_down(
        self,
        live: _Live,
        run: Run,
        chosen: _Chosen,
        result: Result,
        reason: Said | None,
        latency_ms: int,
        landed: bool,
    ) -> None:
        daemon = self._need()
        if landed:  # said whatever else happened: the branch needs a look
            run.status, reason = "failed", said("runs.moved_branch")
        elif live.stop.is_set() and not live.judged:
            run.status, reason = "stopped", said(live.why or "runs.stopped")
        else:
            reason = reason or self._still_stands(run)
            run.status = "review" if reason is None else "failed"
        if run.status != "failed" or (reason is not None and reason.code["code"] not in AGENT_BROKE):
            run.place.pop("blameless", None)
        run.body["ended"] = clock.now_iso()
        if result.summary:
            run.body["summary"] = result.summary
        if reason is not None:
            _why(run, reason)
        if result.used is not None:
            used = result.used
            run.body["used"] = {"input_tokens": used.input_tokens, "output_tokens": used.output_tokens}
            if used.cost_usd is not None:
                run.body["used"]["cost_usd"] = used.cost_usd
        if run.status != "review":
            self._keep(run)
        with daemon.store.tx():
            self._table().save(run)
            if any(c.get("already") for c in run.body["checks"]):
                # they failed on what it started from: no other run is to start from that and fail of it
                self._table().refuse(run.body.get("builds_on", []), run.place["tip"])
            self._goal(run, *_belongs(run))
        openwork.announce(daemon, run.space_id)
        if run.blameless and run.night and reason is not None and daemon.spaces.exists(run.space_id):
            # by day too that agent is tried again before the day is over, and what comes then is the reason
            stands = not self._hours()[2]
            openwork.note_night(daemon, run.space_id, run.night, problem=reason, stands=stands)
        if daemon.spaces.exists(run.space_id):
            daemon.ledger.record(
                surface="run",
                space_id=run.space_id,
                engine=chosen.agent.id,
                model=chosen.model,
                latency_ms=latency_ms,
                ok=run.status == "review",
                input_tokens=result.used.input_tokens if result.used else None,
                output_tokens=result.used.output_tokens if result.used else None,
                cost_usd=result.used.cost_usd if result.used else None,
                cost_estimated=result.used is not None and result.used.cost_usd is not None,
                error=reason.text if reason is not None and run.status == "failed" else None,
                account=account_at(daemon.store, live.account) if chosen.agent.id == "claude_code" else None,
            )
        if run.status == "review":
            self._file_card(run)

    def _still_stands(self, run: Run) -> Said | None:
        """A run under this one may have been declined while it worked: its work is taken off that one's
        before it waits for a signature. Answers why it cannot be."""
        git = self._git()
        try:
            missing = self._missing(git, run)
            return self._lift(git, run, missing[0]) if missing else None
        except GitError as e:  # its signature tries once more
            log.warning("a run was not taken off a declined one (%s)", type(e).__name__)
            return None

    def _keep(self, run: Run) -> None:
        """Marks a run that ended without a card and left work a new run can go on from."""
        code = run.body.get("reason_code", {}).get("code")
        if run.place.get("head") and not run.blameless and code not in _NOT_KEPT:
            run.place["kept"] = "1"

    def _landed(self, run: Run, copy: Copy) -> bool:
        """Whether a commit of the run's is already on the branch it started from, which nobody signed: an
        agent without a sandbox can move the branch itself. It is noticed, not prevented."""
        git = self._git()
        try:
            top, branch, base = Path(run.place["repo"]), run.place["base_branch"], run.place["base"]
            return git.reached(top, branch, base, git.made(copy))
        except GitError:
            return False

    def _yours(self, run: Run) -> None:
        """Whether a piece built on the person's version still holds what they had written: what it does not
        is named on its card."""
        if not (mine := run.place.get("mine")):
            return
        git, top, head = self._git(), Path(run.place["repo"]), run.place["head"]
        run.body.pop("yours_gone", None)
        try:
            held, gone = json.loads(mine), []
            files = git.held(top, head)
            for one in versions.theirs(git, top, held["since"], run.place["tip"], held["paths"]):
                there = (
                    git.blob(top, files[one.path][1]).decode("utf-8", "replace") if one.path in files else ""
                )
                lines = {text.strip() for text in there.splitlines()}
                gone += [t for _, _, now in one.parts for t in now if t.strip() and t.strip() not in lines]
        except GitError as e:
            log.warning("a person's own lines were not looked for (%s)", type(e).__name__)
            return
        if gone:
            run.body["yours_gone"] = [_shown(text.strip())[:LINE_SHOWN] for text in gone[:YOURS_GONE_MAX]]

    def _file_card(self, run: Run, instead: tuple[str, str] | None = None) -> None:
        """Files a run's merge card and writes the run with it. `instead`: the card it takes the place of,
        and why that one goes. The windows hear of it inside the transaction, and what they read then waits
        for its end, as everything that reads the store does."""
        daemon = self._need()
        if not daemon.spaces.exists(run.space_id):
            return
        self._yours(run)
        body, changed = run.body, run.body.get("changed") or {"files": 0, "added": 0, "removed": 0}
        try:  # which files, so what is signed is seen: the merge writes them into the person's folder
            top, base, head = Path(run.place["repo"]), run.place["base"], run.place.get("head")
            paths = [_shown(p) for p in self._git().paths(top, base, head)] if head else []
        except GitError:
            paths = []
        asks = {
            "run": run.id,
            "where": run.place["base_branch"],
            "goal": body["title"],
            "branch": body["branch"],
            "agent": body["agent"],
            "sandboxed": body["sandboxed"],
            **changed,
            "paths": paths,
            "checks": body["checks"],
            "summary": body.get("summary", ""),
            **{
                key: body[key]
                for key in (
                    "restored",
                    "tests_gone",
                    "yours",
                    "yours_gone",
                    "committed",
                    "objections",
                    "reading",
                )
                if body.get(key)
            },
            **{key: found for key in ("builds_on", "taken_off") if (found := self._named_runs(run, key))},
        }
        label = said("runs.merge_card", goal=body["title"])
        with daemon.store.tx():
            if (to := self.putting.sends(run)) is not None:  # a signature sends it too, and the card says so
                asks["sends"] = to
            run.body["card"] = daemon.gate.file(run.space_id, "run_merge", asks, label)["id"]
            self._table().save(run)
            if instead is not None:
                daemon.gate.withdraw(*instead)
        self.putting.kick()

    def _named_runs(self, run: Run, key: str) -> list[dict[str, str]]:
        """The runs a list of `run`'s names, each with its goal's title, for its card."""
        found = [self._table().get(run_id) for run_id in run.body.get(key, [])]
        return [{"run": one.id, "goal": one.body["title"]} for one in found if one is not None]

    # --- the person's repository ----------------------------------------------------------------------

    def _guard(self, run: Run, own: Path | None = None) -> guard.Hold:
        """Takes down what git reads of the person's repository, before anything of the run works there."""
        repo, keep = Path(run.place["repo"]), _beside(run, KEPT_SUFFIX)
        return self._guards.open(self._git(), repo, keep, own)

    def _back(self, run: Run, held: guard.Hold) -> None:
        self._named(run, held.back())

    def _release(self, run: Run, held: guard.Hold) -> None:
        self._named(run, held.close())

    def _named(self, run: Run, names: list[str]) -> None:
        """Says on the run what was put back: the person may have changed it themselves meanwhile."""
        had: list[str] = run.body.get("restored", [])
        if all(n in had for n in names):
            return
        log.warning("something of a run changed the repository's settings or files; they were put back")
        run.body["restored"] = list(dict.fromkeys([*had, *names]))[: guard.NAMES_MAX]
        self._table().save(run)

    def _restore_left(self) -> None:
        """What a daemon that died mid-run left changed in a repository is put back. A file added or
        changed since is moved into the run's folder, not deleted: the person may have written it."""
        data = self._need().data_dir
        if data is None:
            return
        root = data.resolve()
        for keep in [
            *root.glob(f"spaces/*/work/*{KEPT_SUFFIX}"),
            *root.glob(f"{box.FOLDER}/*/*{KEPT_SUFFIX}"),
        ]:
            try:
                run = self._table().get(keep.name.removesuffix(KEPT_SUFFIX))
                if run is None:
                    continue
                shot = guard.load(keep)
                if shot.common != guard.common_of(Path(run.place["repo"])):
                    raise ValueError("another repository")
                self._named(run, guard.put_back(self._git(), shot, _beside(run, MOVED_SUFFIX)))
                keep.unlink()
            except Exception as e:
                log.warning("a repository was not put back (%s)", type(e).__name__)
                if run is not None and run.status == "running":
                    _why(run, said("runs.not_restored"))
                    run.place["unrestored"] = "1"
                    self._table().save(run)

    # --- the parts ------------------------------------------------------------------------------------

    def _choose(
        self, road: Roadmap, goal: Goal, space_id: str, sandboxed: bool, *, night: str | None
    ) -> _Chosen:
        """The first of the roadmap's agents that can work, within the plan's limit (`limit_near` says
        what past it means)."""
        daemon = self._need()
        if not road["agents"]:
            raise ApiError("bad_request", said("runs.no_agent"))
        params = daemon.usage.params
        line, near = params.number("limit_stop_pct"), params.get("limit_near")
        full: list[tuple[_Chosen, float]] = []  # past the line, in the roadmap's order
        refused: list[Said | str] = []
        rested = clock.iso(clock.now() - timedelta(seconds=BROKE_RESTS_S)) if self._hours()[2] else ""
        broken = self._table().broken(night, rested) if night is not None else {}
        open_too = bool(road.get("open_agents"))
        able = self._able(road["agents"], space_id, sandboxed, refused, broken, open_too)
        uses: Iterable[tuple[_Chosen, float | None]] = (
            (
                one,
                self._readings.used(daemon, one.agent.id, one.program[0], one.model, night=night is not None),
            )
            for one in able
        )
        if params.on("agents_even"):
            uses = self._evenly(list(uses))
        for chosen, used in uses:
            if used is None or used < line:
                return chosen
            full.append((chosen, used))
            if near == "essential" and road["priorities"] and goal["priority"] == road["priorities"][0]["id"]:
                return chosen
            if near != "switch":
                break
        if full:
            code = "runs.limit_first" if near == "essential" else "runs.limit"
            (first, used), opens = full[0], [self._readings.opens(c.agent.id, c.model, line) for c, _ in full]
            raise LimitReached(
                said(code, agent=first.agent.name, pct=int(used), line=int(line)),
                min((at for at in opens if at is not None), default=None),
            )
        raise ApiError("engine_unavailable", refused[0] if refused else said("runs.no_agent"))

    def _evenly(self, uses: list[tuple[_Chosen, float | None]]) -> list[tuple[_Chosen, float | None]]:
        """The agent whose plan has more left first, of two alike the one that works less now. The person's
        order while one of them cannot be read."""
        known = [(chosen, used) for chosen, used in uses if used is not None]
        if len(known) < len(uses):
            return uses
        going = [run.body["agent"] for run in self._table().with_status("running")]
        return [*sorted(known, key=lambda one: (one[1], going.count(one[0].agent.id)))]

    def _able(
        self,
        names: list[CodingAgent],
        space_id: str,
        sandboxed: bool,
        refused: list[Said | str],
        broken: dict[str, Run],
        open_too: bool = False,
    ) -> Iterator[_Chosen]:
        """The agents of `names` that can start, in that order; why each other cannot goes in `refused`.
        `open_too`: one that no sandbox here can hold works without one. Lazy, so a program is asked about its
        sign-in only when it is the one to be used."""
        daemon = self._need()
        for name in names:
            agent = self.agents.get(name)
            if agent is None:
                continue
            if (failed := broken.get(name)) is not None:  # no more of it tonight, in any project
                refused.append(Said(failed.body["reason"], failed.body["reason_code"]))
                continue
            open_ = sandboxed and open_too and _cannot_be_held(agent)
            if (why := agent.refusal(sandboxed and not open_)) is not None:
                refused.append(why)
                continue
            program = agent.find()
            if program is None:
                refused.append(said("runs.missing", agent=agent.name))
                continue
            model = run_model(daemon, name, space_id)
            if _MODEL.fullmatch(model) is None:
                refused.append(said("runs.bad_model", agent=agent.name))
                continue
            run = daemon.usage.accounts.programs.run
            if sign_in := agent.sign_in_refusal(program, run, LocalOnly(daemon.settings)):
                refused.append(sign_in)
                continue
            # asked last: it starts a program of its own
            data = daemon.data_dir if sandboxed and not open_ else None
            if data is not None and (why := agent.unable(program, data)) is not None:
                refused.append(why)
                continue
            yield _Chosen(agent, program, model, open_)

    def stops(self, road: Roadmap, folder: Path) -> Said | None:
        """What would keep the night from starting anything, as things stand. Only what this computer
        answers at once: no sign-in, no plan and no git command."""
        daemon = self._need()
        sandboxed = road["containment"] == "sandbox"
        if daemon.settings.local_only():
            return said("runs.local_only")
        if not folder.is_dir():
            return said("runs.merge_no_folder")
        if not sandboxed and not road["unsandboxed_agreed"]:
            return said("runs.not_agreed")
        agents = [a for name in road["agents"] if (a := self.agents.get(name)) is not None]
        if not agents:
            return said("runs.no_agent")
        refused = [_refusal(road, a) for a in agents]
        if all(why is not None or a.find() is None for a, why in zip(agents, refused, strict=True)):
            if refused[0] is not None:
                return refused[0]
            if len(agents) > 1:
                return said("runs.none_here")
            return said("runs.missing", agent=agents[0].name)
        head = _head_of(folder)
        if head is None:
            return said("runs.no_repo")
        return None if head.startswith("ref:") else said("runs.detached")

    def _end(self, which: _Which, why: str) -> None:
        with self._lock:
            ending = [live for live in [*self._live.values(), *self._checking.values()] if which(live)]
        for live in ending:
            live.end(why)
        until = time.monotonic() + STOP_WAIT_S  # for all of them together: they end side by side
        for live in ending:
            left = max(0.0, until - time.monotonic())
            if live.done is not None:
                live.done.wait(left)
            elif live.thread is not None and live.thread is not threading.current_thread():
                live.thread.join(left)

    def _reconcile(self) -> None:
        """What a closed app left: a run it was working is stopped, a finished one gets its card, a
        declined one is dropped. Then what an older version could leave (`_mend_cards`, `_mend_goals`)."""
        daemon = self._need()
        table = self._table()
        self._restore_left()  # before any git of Athena's works in those repositories
        for run in table.with_status("running"):
            try:
                copy = Copy(Path(run.place["work"]), Path(run.place.get("gitdir", "")))
                moved = bool(run.place.get("gitdir")) and self._landed(run, copy)
                failed = run.place.get("failed")  # its checks had failed it already
                run.status = "failed" if moved or failed else "stopped"
                run.body["ended"] = clock.now_iso()
                if run.place.get("unrestored"):
                    run.status, reason = "failed", said("runs.not_restored")
                elif moved:
                    reason = said("runs.moved_branch")
                elif failed:
                    reason = said("runs.check_failed", command=failed)
                else:
                    renewed = daemon.renewal.cut_off()
                    reason = said("runs.renewed" if renewed else "runs.stopped_closing")
                _why(run, reason)
                scratch = copy.root.with_name(f"{run.id}.scratch")
                if not (moved or run.place.get("unrestored")):
                    self._salvage(None, run, scratch, copy)
                self._keep(run)
                with daemon.store.tx():
                    table.save(run)
                    self._goal(run, *(("failed",) if moved or failed else _belongs(run)))
                openwork.announce(daemon, run.space_id)
                self._drop_merged(run, died=True)
                self._drop_copy(run)
                delete_tree(scratch)
            except Exception as e:
                log.warning("a run left open was not settled (%s)", type(e).__name__)
        for mend in (self._mend_cards, self._mend_goals):
            try:
                mend()
            except Exception as e:
                log.warning("what an older version left was not mended (%s)", type(e).__name__)
        if daemon.data_dir is not None:  # what no run stands in: a swarm's try or a probe the app closed on
            held_by = [*table.with_status("review"), *table.with_status("running")]
            box.sweep(self._git(), daemon.data_dir, [Path(run.place["work"]) for run in held_by])
        # the newest first: one declined itself is settled before what it stands on
        for run_id in [run.id for run in reversed(table.with_status("review"))]:
            try:
                held = table.get(run_id)
                if held is None or held.status != "review":  # settled with the one before
                    continue
                if held.body.pop("merging", None):  # the app closed while its merge was checked
                    table.save(held)
                    self._drop_merged(held, died=True)
                card_id = held.body.get("card")
                if card_id is None:
                    self._file_card(held)
                elif (card := daemon.gate.get(card_id))["state"] in ("declined", "superseded"):
                    self._dropped(held.id, card)
            except Exception as e:
                log.warning("a run waiting to be merged was not settled (%s)", type(e).__name__)

    def _mend_cards(self) -> None:
        """A run has one card, its own; another that waits is withdrawn. A signature that took its run off
        declined work files a new one, and comes back to the person when it is cut off right after. A version
        that filed a card and noted it on the run one after the other left one the run does not know, and
        filed a second at its next start. Nor does the card of a merged run wait: one whose signature was cut
        off could."""
        daemon, table = self._need(), self._table()
        for card in daemon.gate.list("waiting"):  # the newest first
            run = table.get(str(card["args"].get("run", ""))) if card["action"] == "run_merge" else None
            if run is not None and run.status == "done":
                daemon.gate.settle(card["id"], said("runs.merged").text, word=run.place.get("put_by"))
                log.warning("the card of a merged run was ended")
                continue
            if run is None or run.status != "review" or run.body.get("card") == card["id"]:
                continue
            if run.body.get("card") is None:
                run.body["card"] = card["id"]
                table.save(run)
                log.warning("a run was given back the card that was filed for it")
            else:
                daemon.gate.withdraw(card["id"], "Another card asks for the same merge.")
                log.info("a run's second card was withdrawn")

    def _mend_goals(self) -> None:
        """A goal that says a run works on it, or waits for its signature, and none does: a version that
        wrote the run and its goal one after the other could leave that, and the person could not move it.
        It goes where its newest run says. With no run at all it is queued: the one that was to start was
        lost, and a goal queued before still names the work it goes on from. A goal in review that never had
        a run is none of hers."""
        daemon = self._need()
        for space_id, road in openwork.tied(daemon):
            for goal, to, on in self._astray(space_id, road, "queued"):
                openwork.set_goal_status(daemon, space_id, goal["id"], to, continues=on)
                log.warning("a goal left %s without its run was put to %s", goal["status"], to)

    def _agree(self, space_id: str) -> None:
        """Goals and runs that came together from two computers of the person (ADR 0206): a goal changed on
        one while its run went on on the other stands as its run does, which is here; and one held by a
        computer that left the project is free again, for the person to begin."""
        daemon = self._need()
        with daemon.store.tx():
            if not space_id or not daemon.spaces.exists(space_id):
                return
            road = openwork.roadmap(daemon, space_id)
            found = self._astray(space_id, road, "proposed")
            for goal, to, on in found:
                openwork.move_goal(daemon, space_id, goal["id"], to, continues=on)
        if found:
            openwork.announce(daemon, space_id)
            return
        path = openwork.readable_path(daemon.data_dir, space_id)
        if path is not None and (road["goals"] or road["priorities"] or path.exists()):
            openwork.write_readable(daemon, space_id)

    def _astray(
        self, space_id: str, road: Roadmap, alone: GoalStatus
    ) -> list[tuple[Goal, GoalStatus, str | None]]:
        """The goals that do not stand as their runs do, each with where it goes and the run it goes on from.
        `alone`: where one goes that no run is known of."""
        table = self._table()
        runs, swarmed = table.of_space(space_id), self._need().swarms.goals()
        held = {(run.body["goal"], run.status) for run in runs}
        shared, left = table.shared(space_id), table.left_elsewhere(space_id)
        out: list[tuple[Goal, GoalStatus, str | None]] = []
        for goal in road["goals"]:
            gid, was = goal["id"], goal["status"]
            if (
                was in ("done", "dropped")
                or (gid, was) in held
                or ((gid, "running") in held and was == "review")
            ):
                continue
            if (space_id, gid) in swarmed:
                continue
            works = next((s for s in ("running", "review") if (gid, s) in held), None)
            if works is not None and (shared or was in ("running", "review")):
                out.append((goal, cast("GoalStatus", works), None))
                continue
            if was not in ("running", "review") or (shared and gid not in left):
                continue  # its run is on another computer, or on its way from there
            own = next((run for run in runs if run.body["goal"] == gid), None)  # the newest
            if gid in left:
                out.append((goal, "proposed", None))
            elif own is not None:
                to, on = _belongs(own)
                out.append((goal, cast("GoalStatus", to), on))
            elif was == "running":
                out.append((goal, alone, None))
        return out

    def _drop_copy(self, run: Run) -> None:
        """Removes a run's working copies, and its branch when nothing was committed on it."""
        top = Path(run.place["repo"])
        self._drop_merged(run)
        removed = self._remove_tree(top, Path(run.place["work"]))
        self._free(run)
        if removed and top.is_dir():
            empty = [run.place["base"]]
            if "start" in run.place and not run.place.get("kept"):  # nothing of its own on it
                empty.append(run.place["start"])
            with self._guards.still():
                self._git().drop_empty_branch(top, run.body["branch"], *empty)

    def _drop_merged(self, run: Run, died: bool = False) -> None:
        """Removes what a daemon that died while it checked left beside a run's copy. `died`: one did, so git
        may know a copy whose folder is gone already, and would refuse the next one in its place."""
        top = Path(run.place["repo"])
        scratch = _beside(run, MERGED_SCRATCH)  # no copy of git's
        for root in (_look_at(run), _beside(run, MERGED_SUFFIX), scratch):
            if os.path.lexists(root) or (died and root != scratch):
                self._remove_tree(top, root)

    def _free(self, run: Run) -> None:
        """Gives back the place a contained run stood in, when it had one and no copy is left there."""
        if (data := self._need().data_dir) is not None:
            box.free(Path(run.place["work"]).parent, data)

    def _remove_tree(self, top: Path, root: Path) -> bool:
        """Removes one working copy and git's note of it; False when `root` is not one of hers."""
        data = self._need().data_dir
        mine = [] if data is None else [data.resolve() / "spaces", data.resolve() / box.FOLDER]
        if not any(root.is_relative_to(folder) for folder in mine):
            return False  # only ever deletes under her own folder, wherever a row points
        if not delete_tree(root):
            log.warning("a run's working copy could not be removed")
        if top.is_dir():
            self._git().forget_copy(top, root)
        return True

    def _goal(self, run: Run, status: GoalStatus | str, continues: str | None = None) -> None:
        """Writes where a run's goal stands, in the transaction that writes the run; whoever opened it
        announces it afterwards."""
        try:
            to = cast("GoalStatus", status)
            openwork.move_goal(self._need(), run.space_id, run.body["goal"], to, continues=continues)
        except sqlite3.Error:  # the store took nothing: neither is written
            raise
        except Exception as e:  # the goal was taken off the roadmap meanwhile
            log.info("a run's goal was not moved (%s)", type(e).__name__)

    def _changed(self, space_id: str) -> None:
        self._need().events.publish({"type": "space_changed", "space_id": space_id})

    def _need(self) -> Daemon:
        if self._daemon is None:
            raise ApiError("bad_request", "agent runs are not available here")
        return self._daemon

    def _table(self) -> RunTable:
        return RunTable(self._need().store)

    def _git(self, timeout: float = GIT_TIMEOUT_S) -> Git:
        data = self._need().data_dir
        return Git((data or Path.home()).resolve() / "no-hooks", timeout)


def _broke() -> Said:
    return said("runs.night_broke")


def _cannot_be_held(agent: Agent) -> bool:
    """No sandbox on this computer can hold that agent, and without one it works."""
    return agent.refusal(True) is not None and agent.refusal(False) is None


def _refusal(road: Roadmap, agent: Agent) -> Said | None:
    """Why an agent cannot work in a project as its roadmap says (`Agent.refusal`)."""
    held = road["containment"] == "sandbox" and not (road.get("open_agents") and _cannot_be_held(agent))
    return agent.refusal(held)


def _place(data: Path, slot: Path, top: Path) -> box.Place:
    """Where contained work on `top` stands."""
    return box.Place(data.resolve(), slot, top, guard.common_of(top))


def _ends_in(run: Run, word: str | None) -> None:
    """Writes into a run that its work is in, by the person's word given at `word` or their signature."""
    if word is not None and run.status != "done":
        run.body["by_word"] = True
        run.place["put_in"], run.place["put_by"] = clock.now_iso(), word
    run.status = "done"
    for told in ("sent", "put"):
        run.place.pop(told, None)
    for told in ("waits", "waits_code"):
        run.body.pop(told, None)


def _may_go(git: Git, top: Path, paths: list[str]) -> bool:
    """Whether files of the person's may give way to a piece's: each can be kept in a version first."""
    if any(versions.never_kept(p) or versions.too_large(top / p) or not _plain(top / p) for p in paths):
        return False
    return not git.ignored(top, paths)


def _together(one: Result, other: Result) -> Result:
    """Two agents' turns on one run as one result: what both said, and what both used."""
    said_ = "\n\n".join(x for x in (one.summary, other.summary) if x)
    if one.used is None or other.used is None:
        return replace(one, summary=said_, used=one.used or other.used)
    cost = [u.cost_usd for u in (one.used, other.used) if u.cost_usd is not None]
    used = replace(
        one.used,
        input_tokens=one.used.input_tokens + other.used.input_tokens,
        output_tokens=one.used.output_tokens + other.used.output_tokens,
        cost_usd=sum(cost) if cost else None,
    )
    return replace(one, summary=said_, used=used)


def _plain(at: Path) -> bool:
    return at.is_file() and not at.is_symlink()


def _free_name(top: Path, path: str, taken: set[str]) -> str:
    """`notes-2.md` for `notes.md`, or the next number nothing stands under."""
    folder, _, name = path.rpartition("/")
    stem, dot, ending = name.rpartition(".")
    if not stem:  # no ending, or a name that starts with the dot
        stem, dot, ending = name, "", ""
    names = (f"{folder}/" * bool(folder) + f"{stem}-{n}{dot}{ending}" for n in itertools.count(2))
    return next(name for name in names if name not in taken and not os.path.lexists(top / name))


def _own_tests(road: Roadmap) -> bool:
    """Whether a run must pass the project's own tests: agreed to, while no command is by name (ADR 0105)."""
    return not road["checks"] and road.get("own_tests", False)


def _checked(road: Roadmap) -> bool:
    return bool(road["checks"]) or _own_tests(road)


def _came_to(command: str, ran: _Ran, part: _Part) -> RunCheck:
    """What a command of the roadmap's came to, as the run keeps it."""
    done: RunCheck = {"command": command, "ok": ran.ok}
    if not ran.ok and ran.printed:
        done["tail"] = ran.printed
    if not ran.ok and ran.failed:
        done["failed"] = ran.failed
    if ran.tests is not None and part == "checks":
        done["tests"] = ran.tests
    return done


def _count(git: Git, run: Run, at: Copy | Path, base: str, head: str) -> None:
    """Keeps how much a run changed, and which test files it took away: deleted, or named so that they are
    none."""
    run.body["changed"], gone = git.changed(at, base, head)
    tests = [_shown(name) for name, now in gone.items() if is_test(name) and not is_test(now)]
    if tests:
        run.body["tests_gone"] = tests[:TESTS_GONE_MAX] + (["…"] if len(tests) > TESTS_GONE_MAX else [])
    else:
        run.body.pop("tests_gone", None)


def _untested(run: Run, checks: list[RunCheck]) -> Said | None:
    """Why a run whose checks all passed fails all the same: it took tests away, and by their own words one
    of `checks` ran no test and none ran one. So a project does not lose what checks it unnoticed."""
    ran = [c.get("tests") for c in checks]
    if not run.body.get("tests_gone") or False not in ran or True in ran:
        return None
    return said("runs.tests_gone")


def _with_own_tests(job: Job) -> Job:
    """`job` with the test commands its copy's files name by now, beside those they named before: a run
    does not pass by taking its tests away."""
    if not job.own_tests:
        return job
    return replace(job, checks=tuple(dict.fromkeys([*job.checks, *own_tests(job.cwd)])))


def _goal(road: Roadmap, goal_id: str | None, waiting: set[str]) -> Goal:
    """The goal asked for, or the top queued one. One whose run still waits for the signature gets no
    second run, which would start without the first one's work."""
    if goal_id is None:
        queued = nights.ordered(road, "queued")
        if not queued:
            raise ApiError("bad_request", said("runs.nothing_queued"))
        free = next((g for g in queued if g["id"] not in waiting), None)
        if free is None:
            raise ApiError("bad_request", said("runs.goal_waiting"))
        return free
    goal = next((g for g in road["goals"] if g["id"] == goal_id), None)
    if goal is None:
        raise ApiError("unknown_ref", "no such goal")
    if goal["status"] not in ("proposed", "queued", "failed"):
        raise ApiError("bad_request", said("runs.goal_not_ready"))
    if goal["id"] in waiting:
        raise ApiError("bad_request", said("runs.goal_waiting"))
    return goal


def run_model(daemon: Daemon, agent: CodingAgent, space_id: str) -> str:
    """The project's model when its engine is this agent's program, else the Settings choice's, else the
    engine's default."""
    own = daemon.spaces.engine_of(space_id)
    if own is not None and own[0] == agent and own[1].strip():
        return own[1].strip()
    if own is None and daemon.settings.engine_choice() == agent:
        return daemon.settings.engine_model() or engine_model(agent)
    return DEFAULT_MODELS[agent]


def _inside(copy: Copy, top: Path, folder: Path) -> Path:
    """Where the agent starts: the same folder of the copy that the project was made from."""
    with contextlib.suppress(ValueError):
        cwd = copy.root / folder.resolve().relative_to(top.resolve())
        if cwd.is_dir():
            return cwd
    return copy.root


def _head_of(folder: Path) -> str | None:
    """What the HEAD of the repository holding `folder` says, read from the files: `.git` is looked for
    upward, as git looks. None when there is none to read."""
    with contextlib.suppress(OSError, UnicodeDecodeError):
        start = folder.resolve()
        for at in (start, *start.parents):
            dot = at / ".git"
            if dot.is_file():  # a path in it is from the folder that holds it
                dot = at / dot.read_text(encoding="utf-8").partition("gitdir:")[2].strip()
            if (dot / "HEAD").is_file():
                return (dot / "HEAD").read_text(encoding="utf-8")
    return None


def _agent_name(agents: dict[CodingAgent, Agent], run: Run) -> str:
    found = agents.get(run.body["agent"])
    return found.name if found is not None else str(run.body["agent"])


def _belongs(run: Run) -> tuple[str, str | None]:
    """Where the goal of a run that is not working any more belongs, and the run it goes on from. The
    person's no takes it back off the queue. The computer's sleep judged nothing, so the goal waits in the
    queue and goes on from what was done. An agent that broke says nothing of the goal, nor does an app or a
    project that closed: it goes back to where it was, and one that was going on goes on from this work."""
    if run.status in ("review", "done"):
        return run.status, None
    if run.status == "failed":
        return (run.place.get("was", "proposed") if run.blameless else "failed"), None
    code, left = run.body.get("reason_code", {}).get("code"), run.id if run.place.get("kept") else None
    if code in ("runs.stopped", "runs.declined", "runs.merge_gone"):
        return "proposed", None
    if code in ("runs.slept", "runs.renewed"):
        return "queued", left
    return run.place.get("was", "proposed"), left if run.body.get("continues") else None


def _look_at(run: Run) -> Path:
    work = Path(run.place["work"])
    return work.with_name(work.name + LOOK_SUFFIX)


def _beside(run: Run, suffix: str) -> Path:
    work = Path(run.place["work"])
    return work.with_name(work.name + suffix)


def _there(root: Path, inside: Path) -> Path:
    """The same folder of another copy, when the base has it."""
    found = root / inside
    return found if found.is_dir() else root


def _shown(path: str) -> str:
    """A file's name as the person reads it: nothing in it can break the line or reorder it."""
    return "".join(c if c.isprintable() else "?" for c in path)


def _stands_on(run: Run, start: line.Start) -> None:
    """Keeps the commit a run starts from, and what is in it: the branch as it is then, and the work of the
    waiting runs."""
    run.place["base"], run.place["tip"] = start.at, start.tip
    run.body.pop("builds_on", None)
    if start.on:
        run.body["builds_on"] = [one.id for one in start.on]


def _why(run: Run, reason: Said) -> None:
    run.body["reason"] = reason.text
    run.body["reason_code"] = reason.code
