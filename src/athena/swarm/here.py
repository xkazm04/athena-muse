"""This computer's hands in a swarm, and Athena's own instrument (`athena.swarm.hands`).

A try stands in a place of its own (`athena.runs.box`): a copy of the person's repository on no branch, set
up, worked on by a contained agent, its tests put back as they were, committed by Athena as one commit on the
order's base, then checked in a new contained process. The copy is gone afterwards; the commit stays.

The network is open only while the setup runs on a commit of the person's own branch. Work an agent made is
set up again without it, from what is in the store by then, so nothing an agent wrote ever has a way out.

Nothing here guards the repository's settings as a run without a sandbox does (`athena.runs.guard`): what is
contained cannot write there, the probe has seen it refused, and putting back would undo what the person
changes in their own repository in a night."""

from __future__ import annotations

import contextlib
import hashlib
import json
import logging
import os
import re
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.codes import Said, said
from athena.contracts import RunCheck, RunUsed, TryStatus
from athena.errors import ApiError
from athena.openwork import store as openwork
from athena.openwork.facts import is_test
from athena.runs import box, output, packages
from athena.runs.agents import Agent, Job, Result, Session, run_env
from athena.runs.git import Copy, Git, GitError, LinkedFolder
from athena.runs.process import Program, watched
from athena.runs.service import SLEPT_S, _came_to, _inside, _place, _Ran, run_model
from athena.swarm import brief as words
from athena.swarm.areas import within
from athena.swarm.hands import Heard, Order, Outcome, Room
from athena.swarm.ready import Ready
from athena.usage.readers import LocalOnly

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: Under a project's own folder: what its tries came to, for a conductor that was cut off before it heard.
KEPT = "swarm"
KEPT_DAYS = 14
#: Where the names of the test files go in the signed way to run them.
FILES = "{files}"
#: A check that failed within so many seconds is run once more. Others work beside it, and a test that
#: measures its own time failed for that alone.
AGAIN_S = 180.0
#: An order's id is the name of its copy.
_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}")
#: A file's name that goes into a command as it is written: nothing a shell reads as more, no option.
_PLAIN = re.compile(r"[\w.@][\w.@/+,()\[\]-]*")


class _Ends(Exception):
    """A try that is over before its end, with what is said of it."""

    def __init__(self, status: TryStatus, why: Said) -> None:
        super().__init__(why.text)
        self.status, self.why = status, why


class _SetupFailed(Exception):
    def __init__(self, check: RunCheck, offline: bool) -> None:
        super().__init__(check["command"])
        self.check, self.offline = check, offline


@dataclass
class _Live:
    """One order at work."""

    space_id: str
    status: TryStatus = "starting"
    stop: threading.Event = field(default_factory=threading.Event)
    thread: threading.Thread | None = None


@dataclass
class _Seat:
    """An agent and what it is started with."""

    agent: Agent
    program: list[str]
    job: Job
    stop: threading.Event
    deadline: float


@dataclass
class _Standing(_Seat):
    """A copy with what is needed to work in it."""

    git: Git
    copy: Copy
    minutes: int
    tail_lines: int
    ready: Ready
    left: list[str] = field(default_factory=list)  # what setup left that git does not ignore

    def set_up(self, own: str | None, commit: str) -> None:
        """The roadmap's setup: with the network on `own`, the person's commit under this one, then without
        it on `commit` itself. When setup only installs packages and nothing that names them changed in
        between, the second would make the same again, and is left out. Raises _SetupFailed."""
        if own is not None and packages.can_move(self.job.setup, self.job.cwd):
            name = hashlib.sha256(json.dumps([own, self.job.setup]).encode()).hexdigest()[:16]
            self.ready.stand(name, self.copy.root, self._online, self._made, self.stop)
            self.left = self.git.after_setup(self.copy)
        elif own is not None:
            self._online()
        if own != commit:
            self.git.stand_on(self.copy, commit)
            if own is None or not self._same_packages(own, commit):
                self._setup(network=False)

    def _online(self) -> None:
        self._setup(network=True)

    def _made(self) -> list[str]:
        return [*self.git.left_ignored(self.copy), *self.left]

    def _same_packages(self, own: str, commit: str) -> bool:
        changed = [one.path for one in self.git.differing(self.copy.root, own, commit)]
        return packages.only_installs(self.job.setup, self.job.cwd) and not packages.named_in(changed)

    def _setup(self, *, network: bool) -> None:
        for number, command in enumerate(self.job.setup):
            ran = self.run(command, number, network=network)
            if not network and not ran.ok and ran.why is None and self.job.place is not None:
                box.seed(self.job.place)
                ran = self.run(command, number)
            if ran.why == "stopped":
                return
            if ran.why == "timeout":
                raise _Ends("failed", said("runs.too_long", n=self.minutes))
            if not ran.ok:
                raise _SetupFailed(_came_to(command, ran, "setup"), offline=not network)
        self.left = self.git.after_setup(self.copy) if self.job.setup else []

    def run(self, command: str, number: int, *, network: bool = False) -> _Ran:
        """One command, contained; once more when the computer slept in the middle of it and it failed."""
        began = clock.moment()
        ran = self._once(command, number, network)
        if ran.ok or ran.why is not None or not ran.started or clock.asleep_since(began) <= SLEPT_S:
            return ran
        return self._once(command, number, network)

    def _once(self, command: str, number: int, network: bool) -> _Ran:
        if self.stop.is_set():
            return _Ran(ok=False, why="stopped")
        job = replace(self.job, network=network)
        try:
            argv = self.agent.check_argv(self.program, command, job, number)
            program = Program(
                argv,
                cwd=job.cwd,
                env=self.agent.check_env(command, job),
                keep=output.RAW_BYTES,
                background=True,
            )
        except OSError:
            return _Ran(ok=False, started=False)
        with watched(program, self.stop, self.deadline) as watch:
            code = program.wait()
        if watch.why is None and code == 0:
            return _Ran(ok=True, tests=output.ran_tests(program.printed()))
        raw = program.printed()
        printed, failed = output.tail(raw, self.tail_lines), output.failures(raw)
        none = False if watch.why is None and output.found_none(raw) else None
        return _Ran(ok=False, why=watch.why, printed=printed, failed=failed, tests=none)

    def checks(self, commands: tuple[str, ...]) -> tuple[RunCheck, ...]:
        out: list[RunCheck] = []
        for number, command in enumerate(commands):
            began = clock.awake_s()
            ran = again = self.run(command, number)
            if not ran.ok and ran.started and ran.why is None and clock.awake_s() - began <= AGAIN_S:
                again = self.run(command, number)
            if again.why == "stopped":
                break
            came = _came_to(command, again, "checks")
            if again.ok and not ran.ok:
                came["second"] = True
            out.append(came)
        return tuple(out)


class _Desk:
    """What this computer's tries share, whoever asks for them: one a daemon."""

    def __init__(self, daemon: Daemon) -> None:
        self.daemon = daemon
        self.lock = threading.Lock()
        self.live: dict[str, _Live] = {}
        self.ready = Ready(daemon.data_dir.resolve() if daemon.data_dir is not None else Path())

    # --- whether anything can work ----------------------------------------------------------------------

    def data(self) -> Path:
        if self.daemon.data_dir is None:
            raise ApiError("bad_request", said("runs.no_folder"))
        return self.daemon.data_dir.resolve()

    def codex(self) -> Agent:
        return self.daemon.runs.agents["codex"]

    def able(self, *, fresh: bool = False) -> Said | None:
        if self.daemon.data_dir is None:
            return said("runs.no_folder")
        return box.of(self.data()).able(self.codex().find(), run_env(), fresh=fresh)

    def room(self) -> Room:
        if self.daemon.settings.local_only():
            return Room(0, said("runs.local_only"))
        most = int(self.daemon.usage.params.number("swarm_workers"))
        with self.lock:
            free = most - len(self.live)
        if free <= 0:
            return Room(0, said("sandbox.workers"))
        if (why := self.daemon.room.why()) is not None:
            return Room(0, why)
        free = min(free, self.daemon.room.slots())
        return Room(free, None if free > 0 else said("sandbox.no_room"))

    def program(self) -> list[str]:
        """Codex, able to work contained and on the person's plan. Raises ApiError with why not."""
        agent = self.codex()
        program = agent.find()
        if program is None:
            raise ApiError("engine_unavailable", said("runs.missing", agent=agent.name))
        if (why := self.able()) is not None:
            raise ApiError("engine_unavailable", why)
        run = self.daemon.usage.accounts.programs.run
        if refused := agent.sign_in_refusal(program, run, LocalOnly(self.daemon.settings)):
            raise ApiError("engine_unavailable", refused)
        return program

    # --- a copy -----------------------------------------------------------------------------------------

    @contextmanager
    def standing(
        self, space_id: str, repo: Path, commit: str, name: str, stop: threading.Event, minutes: float
    ) -> Iterator[_Standing]:
        """A copy of `commit`, set up, in a place of its own; gone at the end, whatever happened."""
        data, agent = self.data(), self.codex()
        road = openwork.roadmap(self.daemon, space_id)
        program = agent.find()
        if program is None:
            raise _Ends("failed", said("runs.missing", agent=agent.name))
        slot = box.claim(data, repo)
        if slot is None:
            raise _Ends("failed", said("sandbox.full"))
        git = Git(data / "no-hooks")
        root, scratch = slot / name, slot / f"{name}.scratch"
        try:
            self.daemon.runs.settle(repo)
            own = git.common(repo, "HEAD", commit)
            copy = git.add_look(repo, root, own or commit)
            scratch.mkdir()
            folder = openwork.folder_of(self.daemon, space_id) or repo
            job = Job(
                brief="",
                checks=(),
                setup=tuple(road["setup"]),
                sandboxed=True,
                model=run_model(self.daemon, "codex", space_id),
                cwd=_inside(copy, repo, folder),
                scratch=scratch,
                place=_place(data, slot, repo),
            )
            lines = int(self.daemon.usage.params.number("run_tail_lines"))
            deadline = clock.awake_s() + minutes * 60
            at = _Standing(agent, program, job, stop, deadline, git, copy, int(minutes), lines, self.ready)
            at.set_up(own, commit)
            at.job = replace(job, cwd=_inside(copy, repo, folder))  # the commit may have the folder by now
            yield at
        finally:
            box.clear(slot, data)
            if repo.is_dir():
                git.forget_copy(repo, root)

    # --- one try ----------------------------------------------------------------------------------------

    def work(self, order: Order, live: _Live, heard: Heard) -> None:
        began = clock.awake_s()
        result = Result()
        try:
            does = self._look_up if order.kind == "look_up" else self._try
            outcome = does(order, live, heard, result)
        except _Ends as e:
            outcome = Outcome(e.status, why=e.why)
        except _SetupFailed as e:
            code = "sandbox.offline_setup" if e.offline else "runs.setup_failed"
            outcome = Outcome("failed", checks=(e.check,), why=said(code, command=e.check["command"]))
        except LinkedFolder as e:
            outcome = Outcome("failed", why=said("runs.linked", path=e.path))
        except GitError as e:
            outcome = Outcome("failed", why=said("runs.no_copy", why=str(e)))
        except Exception as e:
            log.warning("a try of a swarm broke (%s)", type(e).__name__)
            outcome = Outcome("failed", why=said("runs.broke"))
        if live.stop.is_set():
            outcome = replace(outcome, status="stopped", head=None, why=said("runs.stopped"))
        if result.used is not None:
            outcome = replace(outcome, used=_used(result), words=result.summary)
        try:
            self._book(order, outcome, int((clock.awake_s() - began) * 1000))
            self._keep(order, outcome)
        except Exception as e:
            log.warning("a try of a swarm was not written down (%s)", type(e).__name__)
        with self.lock:
            self.live.pop(order.id, None)
        self.daemon.room.ended(order.id)
        heard(order.id, outcome)

    def _try(self, order: Order, live: _Live, heard: Heard, result: Result) -> Outcome:
        def now(status: TryStatus) -> None:
            live.status = status
            heard(order.id, status)

        with self.standing(order.space_id, order.repo, order.base, order.id, live.stop, order.minutes) as at:
            if live.stop.is_set():
                return Outcome("stopped")
            now("working")
            tests = [path for path in order.tests if is_test(path)]
            commands = _commands(order.test_with, tests)
            if order.begun is not None:
                head, base = order.begun
                at.git.take_over(
                    at.copy, base, head, lambda p: within(p, order.area) and p not in order.tests
                )
            may_run = openwork.roadmap(self.daemon, order.space_id).get("may_run", [])
            told = words.brief(order, commands, at.job.setup, may_run)
            at.job = replace(at.job, brief=told, checks=commands)
            why = self._agent(at, result, order.minutes)
            if live.stop.is_set():
                return Outcome("stopped")
            at.git.restore(at.copy, order.base, list(order.tests))
            if not at.git.stage(at.copy, at.left, at.job.scratch):
                return Outcome("failed", why=why or said("runs.nothing_changed"))
            title = order.title.strip()[:72]
            at.git.commit(at.copy, f"{title}\n\nAthena swarm, try {order.id}, by {at.agent.name}.")
            head = at.git.tip(at.copy)
            if why is not None:
                return Outcome("failed", head=head, why=why)
            now("checking")
            if order.kind == "yardstick" or not order.tests:  # a build with none given writes its own
                changed = at.git.differing(order.repo, order.base, head)
                tests = [one.path for one in changed if one.how != "D" and is_test(one.path)]
                if not tests:
                    return Outcome("failed", head=head, why=said("sandbox.no_tests_written"))
            if odd := next((path for path in tests if not _plain(path)), None):
                return Outcome("failed", head=head, why=said("sandbox.file_name", path=odd))
            checks = at.checks(_commands(order.test_with, tests))
            why = _measured(checks) if order.kind == "yardstick" else _passed(checks)
            return Outcome("passed" if why is None else "failed", head=head, checks=checks, why=why)

    def _look_up(self, order: Order, live: _Live, heard: Heard, result: Result) -> Outcome:
        """A question: the agent sits contained in an empty folder of its own, with no repository, no setup
        and no command, and searches through its provider. What it answers is the conductor's to look at."""
        data, agent = self.data(), self.codex()
        program = agent.find()
        if program is None:
            raise _Ends("failed", said("runs.missing", agent=agent.name))
        slot = box.claim(data, data)
        if slot is None:
            raise _Ends("failed", said("sandbox.full"))
        folder, scratch = slot / order.id, slot / f"{order.id}.scratch"
        try:
            folder.mkdir()
            scratch.mkdir()
            job = Job(
                brief=words.question(order, int(self.daemon.usage.params.number("pages_read_max"))),
                checks=(),
                sandboxed=True,
                model=run_model(self.daemon, "codex", order.space_id),
                cwd=folder,
                scratch=scratch,
                place=box.Place(data, slot, folder, folder),
                looks_up=True,
            )
            if live.stop.is_set():
                return Outcome("stopped")
            live.status = "working"
            heard(order.id, "working")
            at = _Seat(agent, program, job, live.stop, clock.awake_s() + order.minutes * 60)
            why = self._agent(at, result, order.minutes)
            if live.stop.is_set():
                return Outcome("stopped")
            return Outcome("passed" if why is None else "failed", answer=result.answer, why=why)
        finally:
            box.clear(slot, data)

    def _agent(self, at: _Seat, result: Result, minutes: int) -> Said | None:
        """The agent's turn; why the try fails of it. One that broke before it read or said anything says
        nothing of the work and is started once more: under load Codex's sandbox helper hangs at times."""
        why = self._turn(at, result, minutes)
        if why is not None and result.error and result.used is None and not at.stop.is_set():
            log.info("an agent broke at its start and is started once more")
            why = self._turn(at, result, minutes)
        return why

    def _turn(self, at: _Seat, result: Result, minutes: int) -> Said | None:
        name = at.agent.name
        try:
            command = at.agent.command(at.program, at.job)
            session = Session(at.agent, command, at.job.scratch / "agent-errors.txt")
        except OSError:
            raise _Ends("failed", said("runs.no_start", agent=name)) from None
        began = heard = clock.moment()
        with watched(session.program, at.stop, at.deadline) as watch:
            for _ in session.events():
                heard = clock.moment()
            came = session.result()
        result.summary, result.used, result.error = came.summary, came.used, came.error
        result.answer = came.answer
        since = heard if watch.why == "timeout" else began
        if (watch.why == "timeout" or came.error) and clock.asleep_since(since) > SLEPT_S:
            raise _Ends("stopped", said("runs.slept"))
        if watch.why == "timeout":
            return said("runs.too_long", n=minutes)
        return said("runs.agent_failed", agent=name, why=came.error) if came.error else None

    def _book(self, order: Order, outcome: Outcome, latency_ms: int) -> None:
        """What it used of the person's plan goes where a run's does."""
        if not self.daemon.spaces.exists(order.space_id):
            return
        used = outcome.used
        self.daemon.ledger.record(
            surface="run",
            space_id=order.space_id,
            engine="codex",
            model=run_model(self.daemon, "codex", order.space_id),
            latency_ms=latency_ms,
            ok=outcome.status == "passed",
            input_tokens=used["input_tokens"] if used else None,
            output_tokens=used["output_tokens"] if used else None,
            error=outcome.why.text if outcome.why is not None and outcome.status == "failed" else None,
        )

    # --- what is left after a restart -------------------------------------------------------------------

    def _kept(self, space_id: str) -> Path:
        return self.data() / "spaces" / space_id / KEPT

    def _keep(self, order: Order, outcome: Outcome) -> None:
        if outcome.status == "stopped":  # nothing came of it; when the app closed on it, it begins anew
            return
        if not self.daemon.spaces.exists(order.space_id):  # erased meanwhile: its folder is not made again
            return
        folder = self._kept(order.space_id)
        folder.mkdir(parents=True, exist_ok=True)
        body = {
            "status": outcome.status,
            "head": outcome.head,
            "used": outcome.used,
            "checks": outcome.checks,
            "words": outcome.words,
            "answer": outcome.answer,
            "why": outcome.why.code if outcome.why is not None else None,
            "why_text": outcome.why.text if outcome.why is not None else None,
        }
        for old in folder.glob("*.json"):
            if time.time() - old.stat().st_mtime > KEPT_DAYS * 86400:
                old.unlink(missing_ok=True)
        part = folder / f"{order.id}.part"
        part.write_text(json.dumps(body), encoding="utf-8")
        os.replace(part, folder / f"{order.id}.json")

    def finished(self, space_id: str, order_id: str) -> Outcome | None:
        with contextlib.suppress(OSError, ValueError, KeyError):
            raw = json.loads((self._kept(space_id) / f"{order_id}.json").read_text(encoding="utf-8"))
            return _outcome(raw)
        return None

    def left(self, space_id: str) -> dict[str, TryStatus | Outcome]:
        out: dict[str, TryStatus | Outcome] = {}
        with contextlib.suppress(OSError):
            for one in self._kept(space_id).glob("*.json"):
                if (outcome := self.finished(space_id, one.stem)) is not None:
                    out[one.stem] = outcome
        with self.lock:
            return out | {key: live.status for key, live in self.live.items() if live.space_id == space_id}


def _used(result: Result) -> RunUsed:
    assert result.used is not None
    used: RunUsed = {"input_tokens": result.used.input_tokens, "output_tokens": result.used.output_tokens}
    if result.used.cost_usd is not None:
        used["cost_usd"] = result.used.cost_usd
    return used


def _outcome(raw: dict[str, Any]) -> Outcome:
    why = Said(raw["why_text"], raw["why"]) if raw["why"] is not None else None
    checks = cast("tuple[RunCheck, ...]", tuple(raw["checks"]))
    answer = str(raw.get("answer", ""))  # one kept by an earlier version has none
    return Outcome(raw["status"], raw["head"], raw["used"], checks, raw["words"], why, answer)


def _plain(path: str) -> bool:
    return _PLAIN.fullmatch(path) is not None and ".." not in path.split("/")


def _commands(test_with: tuple[str, ...], tests: list[str]) -> tuple[str, ...]:
    """The signed way with these files in it. With several ways it is not known here which one runs them, and
    the conductor's own look decides."""
    if len(test_with) != 1 or not tests:
        return ()
    return (test_with[0].replace(FILES, " ".join(tests)),)


def _passed(checks: tuple[RunCheck, ...]) -> Said | None:
    if failed := next((c for c in checks if not c["ok"]), None):
        return said("runs.check_failed", command=failed["command"])
    if none := next((c for c in checks if c.get("tests") is False), None):
        return said("sandbox.no_test_ran", command=none["command"])
    return None


def _measured(checks: tuple[RunCheck, ...]) -> Said | None:
    """A yardstick's tests must not pass where nothing is built yet."""
    if held := next((c for c in checks if c["ok"]), None):
        code = "sandbox.no_test_ran" if held.get("tests") is False else "sandbox.passes_already"
        return said(code, command=held["command"])
    return None


_desks: dict[Path | None, _Desk] = {}
_making = threading.Lock()


def _desk(daemon: Daemon) -> _Desk:
    with _making:
        held = _desks.get(daemon.data_dir)
        if held is None or held.daemon is not daemon:
            held = _desks[daemon.data_dir] = _Desk(daemon)
        return held


def working(daemon: Daemon) -> bool:
    """Whether an agent of a swarm works on this computer, for this one or for a paired one."""
    with _making:
        held = _desks.get(daemon.data_dir)
    return held is not None and held.daemon is daemon and bool(held.live)


def close(daemon: Daemon) -> None:
    """The app closes: nothing more is prepared for work that will not come."""
    with _making:
        held = _desks.get(daemon.data_dir)
    if held is not None and held.daemon is daemon:
        held.ready.close()


class HereHands:
    """`athena.swarm.hands.Hands` on this computer."""

    def __init__(self, daemon: Daemon) -> None:
        self._desk = _desk(daemon)

    def room(self, space_id: str) -> Room:
        return self._desk.room()

    def start(self, order: Order, heard: Heard) -> None:
        desk = self._desk
        asks = order.kind == "look_up"
        if asks and (order.base or order.area or order.tests):  # a question is not about a folder
            raise ApiError("bad_request", said("sandbox.no_questions"))
        if _ID.fullmatch(order.id) is None or not all(FILES in way for way in order.test_with):
            raise ApiError("bad_request", "this order cannot be read")
        if (ended := desk.finished(order.space_id, order.id)) is not None:
            # it was worked already, and the one who asks did not hear
            threading.Thread(target=heard, args=(order.id, ended), name="swarm-told", daemon=True).start()
            return
        with desk.lock:
            if order.id in desk.live:
                return
        if odd := next((path for path in order.tests if is_test(path) and not _plain(path)), None):
            raise ApiError("bad_request", said("sandbox.file_name", path=odd))
        room = desk.room()
        if room.why is not None:
            raise ApiError("space_busy", room.why)
        desk.program()
        if not asks and not Git(desk.data() / "no-hooks").has(order.repo, order.base):
            raise ApiError("bad_request", said("sandbox.no_commit"))
        live = _Live(order.space_id)
        live.thread = threading.Thread(
            target=desk.work, args=(order, live, heard), name="swarm-try", daemon=True
        )
        with desk.lock:
            if order.id in desk.live:
                return
            if len(desk.live) >= int(desk.daemon.usage.params.number("swarm_workers")):
                raise ApiError("space_busy", said("sandbox.workers"))
            desk.live[order.id] = live
            desk.daemon.room.began(order.id, "codex")
        live.thread.start()

    def stop(self, order_id: str) -> None:
        """Ends one, everything it started with it; its outcome follows."""
        with self._desk.lock:
            live = self._desk.live.get(order_id)
        if live is not None:
            live.stop.set()

    def left(self, space_id: str) -> dict[str, TryStatus | Outcome]:
        return self._desk.left(space_id)


class HereBench:
    """`athena.swarm.hands.Bench` on this computer."""

    def __init__(self, daemon: Daemon) -> None:
        self._desk = _desk(daemon)

    def able(self, *, fresh: bool = False) -> Said | None:
        """`fresh` asks the sandbox again whatever is known of it: before a swarm is signed."""
        return self._desk.able(fresh=fresh)

    def check(
        self, space_id: str, repo: Path, commit: str, commands: tuple[str, ...], stop: threading.Event
    ) -> tuple[RunCheck, ...]:
        """As the protocol says. A setup command that fails is answered alone, in place of the commands; an
        empty answer means that nothing could be run."""
        minutes = self._desk.daemon.usage.params.number("run_max_minutes")
        name = clock.mint("look_")
        try:
            if self.able() is not None:
                return ()
            with self._desk.standing(space_id, repo, commit, name, stop, minutes) as at:
                return at.checks(commands)
        except _SetupFailed as e:
            return (e.check,)
        except Exception as e:
            log.warning("a commit could not be checked (%s)", type(e).__name__)
            return ()
