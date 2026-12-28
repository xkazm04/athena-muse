"""The runs' service as a world whose every order can be walked (`orders_kit`): two goals, their runs, the
merge cards and what the person does in git meanwhile.

**Real:** `Runs` from `begin` to the card and from the card to the merge (all of `_work` but the agent and the
commands), the gate with the executor the app gives it, the roadmap, the store on disk, the guard, and the
daemon opened again on the same folder. **Stood in for:** git (`git_stand_kit`); which agent can start
(`_choose`); the agent's turn (`_agent`), which here writes the files its ending names; each command
(`_command`), which reads the copy (`passes`); the readable copy of the roadmap, which no code reads; and the
thread of a run, which waits until the event that ends it. Each run writes a line of its own, so whose work is
on the branch is read from the branch's files.

A run's thread does nothing before its end, so what the service does before the agent (it guards the
repository) happens at the end here, and nothing else meets a guard that a run holds; a merge being checked
does.

`RunsWorld(deaths=True)` lets the app die before each write of an event, `meanwhile=True` lets each other
event happen in the middle of a merge's checks. Coming back to a state puts the rows of `TABLES`, git, the
files of the copies and the held run back; the daemon stays the one that is open."""

from __future__ import annotations

import contextlib
import copy
import hashlib
import logging
import os
import re
import sqlite3
import threading
import types
from collections import Counter
from collections.abc import Callable, Hashable, Iterable, Iterator, Sequence
from dataclasses import dataclass, field
from functools import partial
from pathlib import Path
from typing import Any, cast

import pytest

from athena.app import Daemon
from athena.contracts import Card, GoalStatus, Roadmap
from athena.errors import ApiError
from athena.openwork import store as openwork
from athena.runs import guard, service
from athena.runs import night as nights
from athena.runs.agents import ClaudeCode, Result
from athena.runs.git import Copy, GitError, delete_tree
from athena.runs.service import Runs, _Chosen, _Live, _Ran
from athena.runs.store import Run, RunTable, kept
from athena.store import Store
from athena.turn import execute
from crash_kit import Crash, die
from git_stand_kit import StandGit, Stood, lines, tree_id
from orders_kit import Broken, replay

GOALS = ("g1", "g2")
BOTH, MINE, STRICT, THEIRS = "both.txt", "mine.txt", "strict.txt", "theirs.txt"
#: The rows an event may write, all of them put back with a state.
TABLES = ("agent_runs", "cards", "operations", "receipts", "open_projects", "spaces", "ledger")
#: Tables whose writes decide nothing: the app does not die just before one.
QUIET = frozenset({"spaces", "ledger", "receipts"})
WRITTEN = {"cards": "the card", "open_projects": "the goal", "operations": "the action"}

# --- the rules ----------------------------------------------------------------------------------------------

CODE = "no event breaks the code"
SETTLED = "a restart leaves nothing running"
CHECKED = "what a signature merges has passed the checks"
DECLINED = "declined work stays out"
TAKEN_BACK = "work taken back stays out"
SIGNED = "no work is on the branch without its signature"
MERGED = "the work of a done run is on the branch"
STANDS = "a goal stands where its run does"
AGAIN = "a done goal is not started again by itself"

# --- the situations -----------------------------------------------------------------------------------------

ON_WAITING = "a run on one that waits"
TAKEN_OFF = "a run taken off declined work"
CONFLICT = "a conflict"
CHECKS = "a merge that needs its checks"
MOVED = "the branch moved while a merge was checked"
DEATH = "a death inside a signature"
WENT_ON = "a goal that went on from earlier work"
REFUSED = "a merge refused by its checks"
ALREADY = "a check that fails on the branch alone"
LANDED = "work on the branch that nobody signed"
STOPPED = "a merge's checks stopped"
SALVAGED = "half a work kept by a restart"


#: What an app that dies between two writes is known to leave of a goal, by the goal's status and that of its
#: last run, and where the goal belongs. `tests/test_runs_orders.py` holds the shortest order to each.
KNOWN: dict[tuple[str, str | None], str] = {
    ("running", None): "proposed",
    ("running", "stopped"): "proposed",
    ("running", "failed"): "failed",
    ("running", "review"): "review",
    ("review", "stopped"): "proposed",
    ("review", "done"): "done",
}


def tokens(files: dict[str, str]) -> frozenset[int]:
    """The runs whose own lines are in these files."""
    return frozenset(int(n) for text in files.values() for n in re.findall(r"^run (\d+)$", text, re.M))


def passes(files: dict[str, str]) -> bool:
    """The project's check: no line says it is wrong, and what the first goal makes is not beside the person's
    file that rules it out."""
    wrong = any(line.startswith("wrong") for text in files.values() for line in text.splitlines())
    return not wrong and not (STRICT in files and "g1.txt" in files)


@dataclass(frozen=True)
class State:
    rows: dict[str, list[tuple[Any, ...]]]
    git: Stood
    files: dict[str, bytes | None]  # below the project's `work`: a file's bytes, None for a folder
    held: tuple[Any, ...] | None  # what the thread of the run being worked was given
    by_hand: frozenset[int]  # the runs whose work the person brought in themselves
    taken_back: frozenset[int]  # those whose merged work they took out again
    seen: frozenset[tuple[str, str]]  # a run and a tree of it that passed the checks


def went_on_from(run: Run, runs: list[Run]) -> list[Run]:
    """A run and the earlier work it went on from, which its signature signs with it."""
    chain = [run]
    while (earlier := chain[-1].body.get("continues")) is not None:
        chain.append(next(one for one in runs if one.id == earlier))
    return chain


class _Agent(ClaudeCode):
    def find(self) -> list[str] | None:
        return ["agent"]


class _Held:
    """A run's thread: it works when the run is ended."""

    def __init__(self, world: RunsWorld, args: tuple[Any, ...]) -> None:
        self.world, self.args = world, args

    def start(self) -> None:
        self.world.held = self

    def join(self, timeout: float | None = None) -> None:
        if self.world.held is self:
            self.world.work()


class _Counted:
    """The store's connection, which says before each commit what it is about to write."""

    def __init__(self, real: sqlite3.Connection, before: Callable[[str], None]) -> None:
        self.real, self.before = real, before
        self.wrote: list[str] = []

    def execute(self, sql: str, *more: Any) -> Any:
        word = sql.split(None, 1)[0].upper()
        if word == "COMMIT":
            loud, self.wrote = self.wrote[:1], []
            if loud:
                self.before(loud[0])
        elif word in ("INSERT", "UPDATE", "DELETE"):
            found = re.search(r"(?:INTO|UPDATE|FROM)\s+(\w+)", sql)
            table = found[1] if found else "?"
            if table == "agent_runs":
                status = more[0][0] if "SET status" in sql else "running" if word == "INSERT" else "noted"
                self.wrote.append(f"the run is written ({status})")
            elif table not in QUIET:
                self.wrote.append(f"{WRITTEN.get(table, table)} is written")
        elif word == "ROLLBACK":
            self.wrote = []
        return self.real.execute(sql, *more)

    def __getattr__(self, name: str) -> Any:
        return getattr(self.real, name)


@dataclass
class _Now:
    """What an event is doing."""

    how: str = "well"  # how the run's agent ends
    middle: Callable[[], None] | None = None  # what happens while the merge is checked
    dies_at: int = 0  # before which of its writes the app dies (0: none)
    writes: list[str] = field(default_factory=list)
    dead: bool = False
    closing: bool = False
    opened: bool = False  # what the next app writes as it opens is no part of the event
    met: set[str] = field(default_factory=set)
    merges: list[tuple[str, str, str]] = field(default_factory=list)  # the commit, the branch before, after


class RunsWorld:
    """See the module. `person` names the person's own git (`commits`, `both`, `strict`, `rebases`,
    `squashes`, `takes back`), `ends` how an agent may end."""

    def __init__(
        self,
        folder: Path,
        patch: pytest.MonkeyPatch,
        *,
        goals: Sequence[str] = GOALS,
        ends: Sequence[str] = ("well", "in both", "nothing", "wrong"),
        person: Sequence[str] = ("commits", "both", "strict", "rebases", "squashes", "takes back"),
        stops: bool = True,
        closes: bool = True,
        deaths: bool = False,
        meanwhile: bool = False,
        moves: bool = False,
        mends: bool = False,
    ) -> None:
        self.ends, self.person, self.stops, self.closes = ends, person, stops, closes
        self.deaths, self.meanwhile, self.moves, self.mends = deaths, meanwhile, moves, mends
        self.mended: Counter[str] = Counter()
        self.data = folder / "data"
        base = {BOTH: lines("top", "end"), "README.md": "# Tiny\n"}
        self.git = StandGit(folder / "repo", base)
        self.root = self.git.refs["main"]
        self.held: _Held | None = None
        self.by_hand: frozenset[int] = frozenset()
        self.taken_back: frozenset[int] = frozenset()
        self.seen: frozenset[tuple[str, str]] = frozenset()
        self.now = _Now()
        self.warned: list[str] = []
        self._can: dict[str, Callable[[], None]] = {}
        self._for: State | None = None
        self._names: dict[str, str] = {}
        self._stand_in(patch)
        self.daemon = self._open()
        self.space = self.daemon.spaces.create({"name": "Tiny"})["id"]
        road: dict[str, Any] = {
            "priorities": [{"id": "p1", "title": "First"}],
            "goals": [
                {
                    "id": goal,
                    "priority": "p1",
                    "title": f"Goal {goal}",
                    "done_when": "it is there",
                    "status": "proposed",
                }
                for goal in goals
            ],
            "autonomy": "picks",
            "agents": ["claude_code"],
            "checks": ["check"],
            "unsandboxed_agreed": True,
        }
        openwork.point_at(self.daemon, self.space, self.git.folder)
        openwork.agree(self.daemon, self.space, road)
        self.work_folder = self.data.resolve() / "spaces" / self.space / "work"
        self.work_folder.mkdir(parents=True)

    def close(self) -> None:
        self.daemon.store.close()

    # --- what is stood in for ------------------------------------------------------------------------

    def _stand_in(self, patch: pytest.MonkeyPatch) -> None:
        world = self
        merge = self.git.merge

        def merging(top: Path, sha: str, message: str) -> None:
            was = world.git.refs["main"]
            merge(top, sha, message)
            if world.git.refs["main"] != was:
                world.now.merges.append((sha, was, world.git.refs["main"]))

        def gone(path: Path) -> bool:
            world._alive()
            return delete_tree(path)

        close, migrate = guard.Hold.close, Store.migrate
        found: list[bool] = []

        def migrated(store: Store) -> None:
            """The tables are made once: looking at each again is a third of what opening the app costs."""
            if not found:
                migrate(store)
                found.append(store.fts)
            store.fts = found[0]

        def closing(hold: guard.Hold) -> list[str]:
            world._alive()
            return close(hold)

        def chosen(runs: Runs, *_: Any, **__: Any) -> _Chosen:
            return _Chosen(runs.agents["claude_code"], ["agent"], "model")

        thread = types.SimpleNamespace(
            Thread=lambda target, args, name, daemon: _Held(world, args),
            Event=threading.Event,
            Lock=threading.Lock,
            RLock=threading.RLock,
            current_thread=threading.current_thread,
        )
        patch.setattr(self.git, "merge", merging)
        patch.setattr(self.git, "before", self._before)
        patch.setattr(service, "threading", thread)
        patch.setattr(service, "STOP_WAIT_S", 0.0)  # what a stop waits for is on this thread, further up
        patch.setattr(service, "delete_tree", gone)
        patch.setattr(guard.Hold, "close", closing)
        patch.setattr(openwork, "write_readable", lambda *_: None)
        patch.setattr(Store, "migrate", migrated)
        patch.setattr(Runs, "_git", lambda runs, timeout=0.0: world.git)
        patch.setattr(Runs, "_choose", chosen)
        patch.setattr(Runs, "_agent", lambda runs, live, chosen, job, *_: world._agent(job.cwd))
        patch.setattr(Runs, "_command", lambda runs, live, chosen, job, *_: world._command(live, job.cwd))

        class Warned(logging.Handler):
            def emit(self, record: logging.LogRecord) -> None:
                if not world.now.dead:
                    world.warned.append(record.getMessage())

        self._handler = Warned(logging.WARNING)
        for name in ("athena.runs", "athena.gate", "athena.events", "athena.openwork"):
            log = logging.getLogger(name)
            patch.setattr(log, "handlers", [*log.handlers, self._handler])

    def _open(self) -> Daemon:
        daemon = Daemon.open(self.data)
        daemon.gate.set_executor(lambda card: execute(daemon, card))
        daemon.runs.agents = {"claude_code": _Agent()}
        return daemon

    def _alive(self) -> None:
        if self.now.dead:
            raise Crash("the process is gone")

    def _before(self, what: str) -> None:
        """Before each write: the app may die here."""
        self._alive()
        if self.now.opened:
            return
        self.now.writes.append(what)
        if len(self.now.writes) == self.now.dies_at:
            self._die()

    def _die(self) -> None:
        self.now.dead = True
        die(self.daemon, "killed")

    def _number(self, run_id: str) -> int:
        """A run by its place among all of them, the first is 1."""
        rows = self.daemon.store.query(
            "SELECT COUNT(*) AS n FROM agent_runs WHERE rowid <= (SELECT rowid FROM agent_runs WHERE id = ?)",
            (run_id,),
        )
        return int(rows[0]["n"])

    def _agent(self, cwd: Path) -> tuple[Result, None]:
        """The agent's turn, as the event says it ends. One that was ended in the middle had begun."""
        run = self.table().get(cwd.name)
        assert run is not None
        how, own, held = self.now.how, f"{run.body['goal']}.txt", dict(self.git.copies[cwd].files)
        mark = f"run {self._number(run.id)}"
        if how != "nothing":
            before = [line for line in held.get(own, "").splitlines() if not line.startswith("wrong")]
            self.git.write(
                cwd, {own: lines(*before, mark, *([f"wrong in {mark}"] if how == "wrong" else []))}
            )
        if how == "in both":
            top, *rest = held[BOTH].splitlines()
            self.git.write(cwd, {BOTH: lines(top, mark, *rest)})
        if how == "lands":  # an agent with the person's rights commits and merges into their branch
            here = Copy(cwd, Path(run.place["gitdir"]))
            self.git.stage(here, [], cwd)
            self.git.commit(here, "mine")
            with contextlib.suppress(GitError):  # a conflict: nothing landed
                type(self.git).merge(self.git, self.git.folder, self.git.tip(here), "mine")
        if how == "dies":
            self._die()
        return Result(), None

    def _command(self, live: _Live, cwd: Path) -> _Ran:
        run_id, _, copy_of = cwd.name.partition(".")
        if live.done is not None:
            self.now.met.add(CHECKS)
            middle, self.now.middle = self.now.middle, None
            if middle is not None:
                middle()
        if live.stop.is_set():
            return _Ran(ok=False, why="stopped")
        files = self.git.copies[cwd].files
        ok = passes(dict(files))
        if ok and copy_of in ("", "merged"):
            self.seen |= {(run_id, tree_id(files))}
        return _Ran(ok=ok)

    # --- what is there -------------------------------------------------------------------------------

    def table(self) -> RunTable:
        return RunTable(self.daemon.store)

    def runs(self) -> list[Run]:
        """The first first."""
        return self.table().of_space(self.space)[::-1]

    def road(self) -> Roadmap:
        return openwork.roadmap(self.daemon, self.space)

    def on_branch(self) -> frozenset[int]:
        return tokens(self.git.files("main"))

    def cards(self) -> list[Card]:
        """The merges that wait, the first first."""
        found = self.daemon.gate.list("waiting", self.space)
        return [card for card in reversed(found) if card["action"] == "run_merge"]

    # --- what can happen -----------------------------------------------------------------------------

    def events(self) -> Sequence[str]:
        plain = self._actions()
        self._can = dict(plain)
        if self.meanwhile or self.deaths:
            here = self.save()
            for name, act in plain.items():
                if self.deaths:
                    self._deaths(name, act, here)
                if self.meanwhile and name.startswith("sign "):
                    self._middles(name, act, plain, here)
            self._back_to(here)
        return tuple(self._can)

    def _tried(self, act: Callable[[], None], here: State) -> _Now:
        """An event let happen, to see what it comes to, and taken back."""
        self._back_to(here)
        with contextlib.suppress(Exception):
            self._let(act)
        self.warned.clear()
        self.git.unanswered.clear()
        return self.now

    def _deaths(self, name: str, act: Callable[[], None], here: State) -> None:
        """The same event, and the app dies before each of its writes but the first: before that one nothing
        has happened yet."""
        writes = self._tried(act, here).writes
        said: Counter[str] = Counter()
        for n, what in enumerate(writes, 1):
            said[what] += 1
            if n > 1:
                again = f" ({said[what]})" if said[what] > 1 else ""

                def dying(act: Callable[[], None] = act, n: int = n) -> None:
                    self.now.dies_at = n
                    act()

                self._can[f"{name}; the app dies before {what}{again}"] = dying

    def _middles(
        self, name: str, act: Callable[[], None], plain: dict[str, Callable[[], None]], here: State
    ) -> None:
        """The same signature, and each other event while the merge is checked, where that is done at all."""
        if CHECKS not in self._tried(act, here).met:
            return
        goal = name.split()[1]
        self._back_to(here)
        run_id = next(run.id for run in self._waiting() if run.body["goal"] == goal)
        other = {
            what: do
            for what, do in plain.items()
            if what.startswith("the person ") or (what.split()[0] != "the" and what.split()[1] != goal)
        }
        other["it is stopped"] = lambda: self._stop(run_id, "well")
        other["the app closes"] = self._closes
        other["the app dies"] = self._die
        for what, do in other.items():

            def meanwhile(act: Callable[[], None] = act, do: Callable[[], None] = do) -> None:
                self.now.middle = do
                act()

            self._can[f"{name}, and while it is checked {what}"] = meanwhile

    def _actions(self) -> dict[str, Callable[[], None]]:
        out: dict[str, Callable[[], None]] = {}
        runs, road = self.runs(), self.road()
        goal_of = {run.id: run.body["goal"] for run in runs}
        going = next((run for run in runs if run.status == "running"), None)
        if going is not None:
            goal = goal_of[going.id]
            for how in self.ends:
                out[f"end {goal}: {how}"] = partial(self.work, how)
            if self.stops:
                for how in ("nothing", "well"):
                    done = "at once" if how == "nothing" else "with work done"
                    out[f"stop {goal} {done}"] = partial(self._stop, going.id, how)
        else:
            on = kept(runs[::-1])
            for one in road["goals"]:
                if one["status"] in ("proposed", "queued", "failed"):
                    out[f"start {one['id']}"] = partial(self._start, one["id"])
                    if one["id"] in on:
                        out[f"continue {one['id']}"] = partial(self._goes_on, one["id"])
        for card in self.cards():
            goal = goal_of[card["args"]["run"]]
            out[f"sign {goal}"] = partial(self._sign, card["id"])
            out[f"decline {goal}"] = partial(self._decline, card["id"])
        if self.moves:
            for run in runs:
                if run.status == "review":
                    out[f"queue {goal_of[run.id]} again"] = partial(self._queues, goal_of[run.id])
        out |= self._persons(runs)
        if self.closes:
            out["the app closes and opens"] = self._closes
            if going is not None:
                out["the app dies and opens"] = lambda: self.work("dies")
        return out

    def _persons(self, runs: list[Run]) -> dict[str, Callable[[], None]]:
        """The person's own git: each kind of commit once, one rebase, one squash, one merge taken back."""
        out: dict[str, Callable[[], None]] = {}
        held = self.git.files("main")
        if "commits" in self.person and MINE not in held:
            out["the person commits"] = lambda: self.git.person_commits({MINE: "mine\n"})
        if "both" in self.person and "theirs\n" not in held[BOTH]:
            top, *rest = held[BOTH].splitlines()
            theirs = {BOTH: lines(top, "theirs", *rest)}
            out["the person commits where both goals write"] = lambda: self.git.person_commits(theirs)
        if "strict" in self.person and STRICT not in held:
            out["the person commits what rules g1 out"] = lambda: self.git.person_commits(
                {STRICT: "strict\n"}
            )
        if "rebases" in self.person and THEIRS not in held:
            out["the person rebases"] = self._rebases
        if "squashes" in self.person and not self.by_hand:
            for run in runs:
                if run.status == "review" and not self.git.holds(self.git.folder, "main", run.place["head"]):
                    head = run.place["head"]
                    out[f"the person squashes {run.body['goal']} in"] = partial(self._squashes, head)
        merged = len(self.git.commits[self.git.refs["main"]].parents) == 2
        if "takes back" in self.person and not self.taken_back and merged:
            out["the person takes the last merge back"] = self._takes_back
        return out

    # --- what happens --------------------------------------------------------------------------------

    def do(self, event: str) -> None:
        act = self._can.get(event) or self._actions()[event]
        signed = self._signed()
        self._let(act)
        self.taken_back -= self._signed() - signed  # signed since: the person wants it after all
        if self.git.unanswered:
            raise NotImplementedError(", ".join(self.git.unanswered))
        if self.warned:
            raise Broken(CODE, "; ".join(self.warned))
        for sha, was, now in self.now.merges:
            run = next((r for r in self.runs() if r.place.get("head") == sha), None)
            tree = tree_id(self.git.commits[now].files)
            # a check that fails on the branch alone does not hold the merge up (docs/features/open-work.md)
            fails_already = not passes(self.git.files(was))
            if run is None or not ((run.id, tree) in self.seen or fails_already):
                raise Broken(CHECKED, f"nothing had checked what {run and run.body['goal']}'s merge made")
        # its checks answer for the commit of a run that waits, and for no other merge than their own
        heads = {(r.id, tree_id(self.git.commits[r.place["head"]].files)) for r in self._waiting()}
        self.seen &= heads

    def _signed(self) -> frozenset[int]:
        """The runs whose merge is signed, each with the earlier work it went on from."""
        runs = self.runs()
        yes = [run for run in runs if self._decided(run) == "approved"]
        return frozenset(self._number(one.id) for run in yes for one in went_on_from(run, runs))

    def _decided(self, run: Run) -> str:
        return self.daemon.gate.get(run.body["card"])["state"] if run.body.get("card") else ""

    def _waiting(self) -> list[Run]:
        return [run for run in self.runs() if run.status == "review"]

    def _let(self, act: Callable[[], None]) -> None:
        """Lets an event happen, to the open daemon again when it closed or killed it."""
        self.now = now = _Now()
        real = self.daemon.store._db
        self.daemon.store._db = _Counted(real, self._before)  # type: ignore[assignment]
        try:
            act()
        except Crash:
            assert now.dead
        except ApiError as e:
            self._told(str(e.code["code"]) if e.code else e.reason)
        if not now.dead:
            self.daemon.store._db = real
        if now.dead or now.closing:
            self._opens()

    def _told(self, code: str) -> None:
        """What a refusal in words says of the case it was."""
        for words, what in (
            ("runs.merge_conflict", CONFLICT),
            ("runs.merge_moved", MOVED),
            ("runs.merged_check", REFUSED),
            ("runs.merged_stopped", STOPPED),
        ):
            if code == words:
                self.now.met.add(what)

    def _opens(self) -> None:
        with contextlib.suppress(sqlite3.Error):
            self.daemon.store._db.close()
        dead, self.now.dead = self.now.dead, False
        self.now.opened = True
        self.held = None
        self.daemon = self._open()
        left = [run for run in self.runs() if run.status == "running" or run.body.get("merging")]
        if left:
            raise Broken(SETTLED, f"{left[0].body['goal']} is still {left[0].status}")
        codes = [r.body.get("reason_code", {}).get("code") for r in self.runs() if r.place.get("kept")]
        if dead and "runs.stopped_closing" in codes:
            self.now.met.add(SALVAGED)
        if dead and self.mends:
            self._mend()

    def _mend(self) -> None:
        """Puts right what a death between two writes is known to leave behind (`KNOWN`), so that a walk goes
        on past it. What is not in that list stays as it is and breaks its rule."""
        runs = self.runs()
        for goal in self.road()["goals"]:
            last = next((run for run in reversed(runs) if run.body["goal"] == goal["id"]), None)
            left = (goal["status"], last.status if last else None)
            if left not in KNOWN:
                continue
            to = KNOWN[left]
            if last is not None and last.body.get("reason_code", {}).get("code") == "runs.stopped_closing":
                to = last.place["was"]
            self.mended[f"a goal {left[0]}, its run {left[1] or 'never written'}"] += 1
            openwork.set_goal_status(self.daemon, self.space, goal["id"], cast("GoalStatus", to))
        waits, done = ({r.body.get("card") for r in runs if r.status == s} for s in ("review", "done"))
        for card in self.cards():
            if card["id"] not in waits:
                self.mended[
                    "a card for a done run" if card["id"] in done else "a second card for one run"
                ] += 1
                self.daemon.gate.withdraw(card["id"], "a run has one card")
        for copy_of in [root for root in self.git.copies if not root.is_dir()]:
            self.mended["a copy git still knows"] += 1
            self.git.forget_copy(self.git.folder, copy_of)

    def work(self, how: str | None = None) -> None:
        """The held run works to its end."""
        held, self.held = self.held, None
        assert held is not None
        if how is not None:
            self.now.how = how
        self.daemon.runs._work(*held.args)

    def _start(self, goal: str) -> None:
        self.daemon.runs.begin(self.space, goal)

    def _changes(self, goal: str, **to: Any) -> None:
        """The person changes one goal on the roadmap."""
        goals = [{**one, **(to if one["id"] == goal else {})} for one in self.road()["goals"]]
        openwork.change(self.daemon, self.space, {"goals": goals})

    def _goes_on(self, goal: str) -> None:
        self._changes(goal, status="queued", continues=kept(self.runs()[::-1])[goal])
        self._start(goal)

    def _queues(self, goal: str) -> None:
        self._changes(goal, status="queued")

    def _stop(self, run_id: str, how: str) -> None:
        self.now.how = how
        self.daemon.runs.stop(run_id)

    def _closes(self) -> None:
        self.now.closing = True
        self.daemon.runs.shutdown()

    def _sign(self, card: str) -> None:
        try:
            self.daemon.gate.resolve(card, "approve")
        finally:
            if self.now.dead:
                self.now.met.add(DEATH)

    def _decline(self, card: str) -> None:
        self.daemon.gate.resolve(card, "decline")

    def _rebases(self) -> None:
        self.git.person_rebases(self.git.commit_elsewhere(self.root, {THEIRS: "theirs\n"}))

    def _squashes(self, head: str) -> None:
        was = self.on_branch()
        self.git.person_squashes(head)
        self.by_hand |= self.on_branch() - was
        self.taken_back -= self.by_hand

    def _takes_back(self) -> None:
        was = self.on_branch()
        self.git.person_moves(self.git.commits[self.git.refs["main"]].parents[0])
        self.taken_back |= was - self.on_branch()
        self.by_hand -= self.taken_back

    # --- what must hold ------------------------------------------------------------------------------

    def check(self) -> None:
        runs, road, there = self.runs(), self.road(), self.on_branch()
        number = {run.id: n for n, run in enumerate(runs, 1)}
        state = {run.id: self._decided(run) for run in runs}
        landed = [run for run in runs if run.body.get("reason_code", {}).get("code") == "runs.moved_branch"]
        # An agent with the person's rights can merge its branch itself, what it stood on with it: "It is
        # noticed, not prevented" (`Runs._landed`, docs/features/open-work.md, Containment).
        by_id = {run.id: run for run in runs}
        brought = [
            one for run in landed for one in (run, *(by_id[on] for on in run.body.get("builds_on", [])))
        ]
        noticed = {number[one.id] for run in brought for one in went_on_from(run, runs)}
        allowed = self.by_hand | self._signed() | noticed
        for run in runs:
            n, goal = number[run.id], run.body["goal"]
            if n in there and n in self.taken_back and n not in noticed:
                raise Broken(TAKEN_BACK, f"{goal}'s run {n} is on the branch again")
            if n in there and n not in allowed:
                if state[run.id] == "declined":
                    raise Broken(DECLINED, f"{goal}'s run {n} was declined and is on the branch")
                raise Broken(SIGNED, f"{goal}'s run {n} is {run.status} and on the branch")
            # the person may take a merge back; the run stays done (ADR 0102, 3)
            if run.status == "done" and n not in there | self.taken_back:
                raise Broken(MERGED, f"{goal}'s run {n} is done and not on the branch")
            if state[run.id] == "approved" and run.status != "done":
                raise Broken(MERGED, f"{goal}'s run {n} was signed and is {run.status}")
        self._check_goals(runs, road)
        picked = nights.pick(road, self.daemon.runs.worked(self.space), self.table().waiting(self.space))
        if picked is not None:
            last = next((run for run in reversed(runs) if run.body["goal"] == picked["id"]), None)
            if last is not None and last.status == "done":
                raise Broken(AGAIN, f"{picked['id']} would start by itself")

    def _check_goals(self, runs: list[Run], road: Roadmap) -> None:
        cards = {card["id"]: card["args"]["run"] for card in self.cards()}
        for goal in road["goals"]:
            own = [run for run in runs if run.body["goal"] == goal["id"]]
            live = [run for run in own if run.status == "running"]
            waits = [run for run in own if run.status == "review"]
            words = f"{goal['id']} is {goal['status']} with {len(live)} running and {len(waits)} waiting"
            if (goal["status"] == "running", goal["status"] == "review") != (len(live) == 1, len(waits) == 1):
                raise Broken(STANDS, words)
            if live and live[0].id not in self.daemon.runs._live:
                raise Broken(STANDS, f"{goal['id']} runs and nothing works on it")
            for run in own:
                asks = [card for card, of in cards.items() if of == run.id]
                if asks != ([run.body.get("card")] if run.status == "review" else []):
                    raise Broken(STANDS, f"a {run.status} run of {goal['id']} has {len(asks)} cards waiting")

    def met(self) -> Iterable[str]:
        met = set(self.now.met)
        runs = {run.id: run for run in self.runs()}
        for run in runs.values():
            body = run.body
            if run.status == "review":
                if any(runs[one].status == "review" for one in body.get("builds_on", [])):
                    met.add(ON_WAITING)
                if body.get("taken_off"):
                    met.add(TAKEN_OFF)
                if body.get("continues"):
                    met.add(WENT_ON)
            if body.get("reason_code", {}).get("code") == "runs.moved_branch":
                met.add(LANDED)
            if run.status == "done" and any(c.get("already") for c in body.get("merged_checks", [])):
                met.add(ALREADY)
        return met

    # --- one state and another -----------------------------------------------------------------------

    def shape(self) -> Hashable:
        """All that an event or a rule reads, ids by their first place and no time. Of a run that is over, and
        that nothing waiting stands on or may go on from, only how it ended."""
        runs = self.runs()
        number = {run.id: n for n, run in enumerate(runs, 1)}
        alive = [run for run in runs if run.status in ("running", "review")]
        matter = {run.id for run in alive} | set(kept(runs[::-1]).values())
        matter |= {one for run in alive for one in run.body.get("builds_on", [])}
        commits: dict[str, int] = {}
        nodes: list[Any] = []

        def node(sha: str | None) -> int:
            if not sha or sha not in self.git.commits:
                return 0
            if sha not in commits:
                commits[sha] = len(nodes) + 1
                nodes.append(None)
                under = tuple(node(parent) for parent in self.git.commits[sha].parents)
                nodes[commits[sha] - 1] = (tree_id(self.git.commits[sha].files), under)
            return commits[sha]

        node(self.git.refs["main"])
        rows = []
        for run in runs:
            body, place = run.body, run.place
            card = self._decided(run)
            code = body.get("reason_code", {}).get("code", "")
            row: list[Any] = [body["goal"], run.status, code, card, number.get(body.get("continues", ""))]
            if run.id in matter:
                work = Path(place["work"])
                row += [
                    [node(place.get(name)) for name in ("head", "base", "tip", "start", "refused_on")],
                    node(self.git.refs.get(body["branch"])),
                    sorted(name for name in place if name in ("unchecked", "kept", "failed", "left")),
                    place["was"] if run.status == "running" else "",
                    [number[one] for one in body.get("builds_on", [])],
                    [number[one] for one in body.get("taken_off", [])],
                    (work.is_dir(), work in self.git.copies),
                    any(one == run.id for one, _ in self.seen),
                ]
            rows.append(row)
        goals = [(g["id"], g["status"], number.get(g.get("continues", ""))) for g in self.road()["goals"]]
        waiting = [number[card["args"]["run"]] for card in self.cards()]
        return (goals, rows, waiting, nodes, sorted(self.by_hand), sorted(self.taken_back), self.held is None)

    def key(self) -> Hashable:
        return hashlib.sha1(repr(self.shape()).encode()).digest()

    def save(self) -> State:
        db = self.daemon.store._db
        rows = {t: [tuple(r) for r in db.execute(f"SELECT rowid, * FROM {t}")] for t in TABLES}
        held = None
        if self.held is not None:
            _, run, *more = self.held.args
            held = (copy.deepcopy(run), *more)
        return State(rows, self.git.save(), self._on_disk(), held, self.by_hand, self.taken_back, self.seen)

    def _columns(self, table: str) -> str:
        if table not in self._names:
            found = self.daemon.store._db.execute(f"PRAGMA table_info({table})")
            self._names[table] = ", ".join(["rowid", *(r["name"] for r in found)])
        return self._names[table]

    def _on_disk(self) -> dict[str, bytes | None]:
        """What is below `work`, a folder before what it holds."""
        out: dict[str, bytes | None] = {}
        left = [""]
        while left:
            for one in os.scandir(self.work_folder / (inside := left.pop())):
                name = f"{inside}{one.name}"
                if one.is_dir():
                    out[name] = None
                    left.append(f"{name}/")
                else:
                    out[name] = Path(one.path).read_bytes()
        return out

    def load(self, saved: State) -> None:
        if saved is not self._for:  # what could happen was asked of another state
            self._can, self._for = {}, saved
        self._back_to(saved)

    def _back_to(self, saved: State) -> None:
        runs = self.daemon.runs
        db = self.daemon.store._db
        db.execute("BEGIN IMMEDIATE")
        for table, rows in saved.rows.items():
            db.execute(f"DELETE FROM {table}")
            if rows:
                marks = ", ".join("?" * len(rows[0]))
                db.executemany(f"INSERT INTO {table}({self._columns(table)}) VALUES ({marks})", rows)
        db.execute("COMMIT")
        self.git.load(saved.git)
        there = self._on_disk()
        for name in sorted(there.keys() - saved.files.keys(), reverse=True):
            path = self.work_folder / name
            path.rmdir() if there[name] is None else path.unlink()
        for name, data in saved.files.items():
            if name not in there and data is None:
                (self.work_folder / name).mkdir()
            elif data is not None and there.get(name) != data:
                (self.work_folder / name).write_bytes(data)
        self.by_hand, self.taken_back, self.seen = saved.by_hand, saved.taken_back, saved.seen
        self.now = _Now()
        self.warned.clear()
        runs._live, runs._checking, runs._closing, runs._guards = {}, {}, False, guard.Guards()
        self.held = None
        if saved.held is not None:
            run, *more = saved.held
            live = _Live(self.space)
            self.held = _Held(self, (live, copy.deepcopy(run), *more))
            live.thread = self.held  # type: ignore[assignment]
            runs._live[run.id] = live


@contextlib.contextmanager
def world(folder: Path, patch: pytest.MonkeyPatch, **more: Any) -> Iterator[RunsWorld]:
    """One world, closed after."""
    with patch.context() as own:
        made = RunsWorld(folder, own, **more)
        try:
            yield made
        finally:
            made.close()


def after(world: RunsWorld, *events: str) -> RunsWorld:
    """The world with these events behind it, the rules looked at after each."""
    replay(world, events)
    return world
