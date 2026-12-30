"""What a swarm's conductor is given in the tests (docs/concepts/swarms): agents that end when the test says
so and make real commits, an instrument that reads the commit it is asked about, and a model whose answers are
set.

A yardstick here is a file of lines `needs <file> <words>`: it holds when a line of that file starts with
the words. What the instrument prints is what pytest printed (`fixtures/test_words`), read by the code that
reads it from a real program.

`SwarmWorld` is `runs_orders_kit.RunsWorld` with a swarm in it: the conductor, the runs' service, the gate,
the roadmap and the store are the real ones, git is `git_stand_kit`, and each of the conductor's two loops
takes a step when an event says so."""

from __future__ import annotations

import contextlib
import json
import re
import threading
from collections.abc import Callable, Collection, Hashable, Iterable, Iterator, Sequence
from dataclasses import dataclass, field
from functools import partial
from itertools import pairwise
from pathlib import Path
from typing import Any

import pytest

from athena.codes import Said, said
from athena.contracts import RunCheck, SwarmPiece, TryStatus
from athena.engine import TextDelta, ToolCall, Usage
from athena.runs.git import Git
from athena.runs.output import found_none, ran_tests, tail
from athena.runs.service import PlanUse
from athena.runs.store import Run
from athena.swarm import ahead, areas, conductor, judge, plan, replan
from athena.swarm.conductor import Conductor, Tools
from athena.swarm.hands import Heard, Order, Outcome, Room
from athena.swarm.store import ACTIVE, LIVE, Kept, SwarmTable
from git_stand_kit import lines, tree_id
from orders_kit import Broken, replay
from runs_orders_kit import BOTH, TABLES, RunsWorld, State

WORDS = Path(__file__).parent / "fixtures" / "test_words"
WAY = "pytest -q {files}"
USED = {"input_tokens": 100, "output_tokens": 10}
PEER = "peer_1"
#: A line the project's own check does not take, and the start of the title of a piece that takes it out.
CLASH, MENDING = "clash", "Make the checks pass"
TIDY = "Tidy up"


def printed(name: str) -> bytes:
    return (WORDS / f"{name}.txt").read_bytes()


def holds(test: str, files: dict[str, str]) -> bool | None:
    """Whether a yardstick's lines hold; None when it cannot even be loaded."""
    text = files.get(test)
    if text is None or "import what is not there" in text:
        return None
    wanted = [line.split(" ", 2)[1:] for line in text.splitlines() if line.startswith("needs ")]
    return all(any(one.startswith(words) for one in files.get(p, "").splitlines()) for p, words in wanted)


def clean(files: dict[str, str]) -> bool:
    return not any(line == CLASH for text in files.values() for line in text.splitlines())


class Bench:
    """Athena's instrument, on the files of the commit it is given."""

    def __init__(self, files: Callable[[str], dict[str, str]]) -> None:
        self.files = files
        self.why: Said | None = None  # why nothing can be contained here
        #: The project's own checks, by their command.
        self.others: dict[str, Callable[[dict[str, str]], bool]] = {"check": clean}
        #: What fails in one of them, by name, where it says so.
        self.names: Callable[[dict[str, str]], list[str]] | None = None
        self.middle: Callable[[], None] | None = None  # called once, at the next look
        self.breaks = False  # it answers nothing, as an instrument that is gone
        self.elsewhere = ""  # the folder whose files the test command does not look at
        self.counts = False  # the project's own checks say that a test ran
        self.asked: list[tuple[str, str]] = []

    def able(self, *, fresh: bool = False) -> Said | None:
        return self.why

    def one(self, command: str, files: dict[str, str]) -> RunCheck:
        head, _, named = command.partition(WAY.partition("{")[0])
        if head or not named:
            ok = self.others.get(command, lambda _: True)(files)
            check: RunCheck = {"command": command, "ok": ok}
            if ok and self.counts:
                check["tests"] = True
            if not ok:
                check["tail"] = "wrong"
                if self.names is not None:
                    check["failed"] = self.names(files)
            return check
        if self.elsewhere and all(test.startswith(self.elsewhere) for test in named.split()):
            assert found_none(printed("vitest_elsewhere"))
            return {"command": command, "ok": False, "tail": "none", "tests": False}
        came = [holds(test, files) for test in named.split()]
        raw = printed("pytest_import" if None in came else "pytest_pass" if all(came) else "pytest_fail")
        if not all(came):
            return {"command": command, "ok": False, "tail": tail(raw, 40)}
        ran = ran_tests(raw)
        assert ran is not None
        return {"command": command, "ok": True, "tests": ran}

    def check(
        self, space_id: str, repo: Path, commit: str, commands: tuple[str, ...], stop: threading.Event
    ) -> tuple[RunCheck, ...]:
        middle, self.middle = self.middle, None
        if middle is not None:
            middle()
        if stop.is_set() or self.breaks:
            return ()
        self.asked += [(commit, command) for command in commands]
        files = self.files(commit)
        return tuple(self.one(command, files) for command in commands)


def files_at(git: Git, top: Path) -> Callable[[str], dict[str, str]]:
    """The files of a commit in a real repository."""

    def read(commit: str) -> dict[str, str]:
        return {p: git.blob(top, at[1]).decode() for p, at in git.held(top, commit).items()}

    return read


def committing(git: Git, top: Path) -> Callable[[str, dict[str, str | None]], str]:
    """Makes a commit on another in a real repository, in no checkout."""

    def commit(base: str, files: dict[str, str | None]) -> str:
        put = {
            path: None
            if text is None
            else ("100644", git._out(["hash-object", "-w", "--stdin"], cwd=top, feed=text))
            for path, text in files.items()
        }
        return git.commit_of(top, git.tree_with(top, base, put), [base], "what an agent did")

    return commit


#: An agent that changes nothing and says why, and one that changes a file which nobody in the plan holds.
SAYS_WHY, ELSEWHERE, OLD_TEST = "says why", "elsewhere", "tests/old.txt"


def made(order: Order, how: str, mark: str, files: dict[str, str]) -> dict[str, str | None]:
    """The files an agent leaves behind that ends as `how` says. `mark` tells its work from another's."""
    own = order.area[0]
    if how in ("nothing", SAYS_WHY):
        return {}
    if how == ELSEWHERE:
        return {OLD_TEST: "brought up to date\n"}
    if order.title == TIDY:
        return tidied(order, how, mark, files)
    if order.title.startswith(MENDING):
        clean = {
            p: lines(ln for ln in files[p].splitlines() if ln != CLASH) for p in order.area if p in files
        }
        return {p: text for p, text in clean.items() if text != files[p] and how == "well"}
    if order.kind == "yardstick":
        what, _, _, name, *_ = order.done_when.split()
        wants = {"passes already": "needs README.md # Tiny", "does not load": "import what is not there"}
        return {own: lines(wants.get(how, f"needs {what} done {name}"), f"by {mark}")}
    name = re.sub(r".*/|\.txt$", "", own)
    was = [line for line in files.get(own, "").splitlines() if not line.startswith("done")]
    done = {own: lines(f"done {name}", f"by {mark}", *was)}
    if not order.tests and how != "no tests":  # who builds it writes its tests
        done |= {p: lines(f"needs {own} done {name}", f"by {mark}") for p in order.area if "test_" in p}
    out: dict[str, str | None] = {
        "wrong": {own: lines(f"half {name}", f"by {mark}", *was)},
        "changes its test": {own: lines(f"half {name}", f"by {mark}"), **dict.fromkeys(order.tests, "ok\n")},
        "sloppy": {**done, own: lines(f"done {name}", f"by {mark}", "sloppy", *was)},
        "goes outside": {**done, "src/b2.txt" if name != "b2" else "src/b1.txt": "mine now\n"},
        "needs more": {**done, f"src/{name}.more": lines(f"by {mark}")},
        "clashes": {**done, own: lines(f"done {name}", f"by {mark}", CLASH, *was)},
    }.get(how, dict(done))
    if how == "well" and BOTH in order.area:
        top, *rest = files[BOTH].splitlines()
        out[BOTH] = lines(top, f"both {mark}", *rest)
    return out


def tidied(order: Order, how: str, mark: str, files: dict[str, str]) -> dict[str, str | None]:
    """What one leaves that looks after the whole: the clashes gone, and a line in each file it may touch."""
    if how == "wrong":  # it spoils what was built
        return {p: None for p in order.area if p.startswith("src/") and p in files}
    if how != "well":
        return {order.area[0]: lines(*files[order.area[0]].splitlines(), how)}
    mine = [p for p in order.area if p in files and not p.startswith("tests/")]
    return {p: lines(*(ln for ln in files[p].splitlines() if ln != CLASH), f"tidied {mark}") for p in mine}


class Agents:
    """The hands of one computer. A try works until `end`, and what it leaves is a commit."""

    def __init__(self, commit: Callable[[str, dict[str, str | None]], str], bench: Bench) -> None:
        self.commit, self.files = commit, bench.files
        self.free = 9
        self.refuses: Exception | None = None
        self.live: dict[str, Order] = {}
        self.gone: dict[str, Order] = {}  # lost on the way: it may be heard of once more
        self.said: dict[str, Outcome] = {}
        self.unheard: dict[str, Outcome] = {}  # ended while nobody listened
        self.heard: dict[str, Heard] = {}
        self.orders: list[Order] = []
        self.stopped: list[str] = []

    def room(self, space_id: str) -> Room:
        free = max(0, self.free - len(self.live))
        return Room(free, None if free else said("runs.busy"))

    def start(self, order: Order, heard: Heard) -> None:
        if self.refuses is not None:
            raise self.refuses
        self.orders.append(order)
        self.live[order.id] = order
        self.heard[order.id] = heard

    def stop(self, order_id: str) -> None:
        if self.live.pop(order_id, None) is not None:
            self.stopped.append(order_id)

    def left(self, space_id: str) -> dict[str, TryStatus | Outcome]:
        working: dict[str, TryStatus | Outcome] = dict.fromkeys(self.live, "working")
        return {**working, **self.unheard}

    def outcome(self, order: Order, how: str, mark: str) -> Outcome:
        if how == "lost":
            return Outcome("lost", why=said("swarms.try.silent"))
        if how == SAYS_WHY:
            why = said("runs.nothing_changed")
            return Outcome("failed", None, USED, words=f"The cause is\nin {OLD_TEST}.", why=why)
        files = made(order, how, mark, self.files(order.base))
        head = self.commit(order.base, files) if files else None
        return Outcome("passed" if head else "failed", head, USED)  # type: ignore[arg-type]

    def ends(self, order_id: str, how: str, mark: str = "it") -> Outcome:
        """The try comes to its end, and says so to nobody yet."""
        order = self.live.pop(order_id, None) or self.gone.pop(order_id)
        out = self.outcome(order, how, mark)
        if how == "lost":
            self.gone[order_id] = order
        else:
            self.said[order_id] = out
        return out

    def end(self, order_id: str, how: str = "well", mark: str = "it") -> None:
        self.heard[order_id](order_id, self.ends(order_id, how, mark))


@dataclass
class Model:
    """The project's engine: a plan, a reader that sends back what is `sloppy`, and one thought."""

    plan: dict[str, Any]
    thought: dict[str, Any] | Callable[[str], dict[str, Any]] = field(
        default_factory=lambda: {"do": "ask", "why": "Only you can say."}
    )
    best: str = "A"
    simulated: bool = False
    middle: Callable[[], None] | None = None
    seen: list[list[dict[str, Any]]] = field(default_factory=list)
    id: str = "muse"
    model: str = "stand-in"
    cost_estimated: bool = False
    tokens: tuple[int, int] = (0, 0)

    def probe(self) -> dict[str, Any]:
        return {"ok": True}

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        assert not tools, "a swarm's own calls have no tools"
        middle, self.middle = self.middle, None
        if middle is not None:
            middle()
        self.seen.append(messages)
        yield TextDelta(json.dumps(self.answer(messages[0]["content"], messages[1]["content"])))
        yield Usage(input_tokens=self.tokens[0], output_tokens=self.tokens[1])

    def answer(self, system: str, user: str) -> dict[str, Any]:
        if system.startswith(plan.HEADING):
            return self.plan
        if system.startswith(judge.RANK):
            return {"best": self.best}
        if system.startswith(replan.HEADING):
            return self.thought(user) if callable(self.thought) else self.thought
        assert system.startswith(judge.REVIEW)
        bad = "+sloppy" in user
        return {"verdict": "again" if bad else "accept", "remarks": "Tidy it up." if bad else ""}

    def told(self, heading: str) -> list[str]:
        """What it was shown in the calls of one kind."""
        return [m[1]["content"] for m in self.seen if m[0]["content"].startswith(heading)]


def piece(key: str, chapter: int, *after: str, area: Sequence[str] = (), attempts: int = 1) -> dict[str, Any]:
    """`t1` is the yardstick of `b1`."""
    tests = key.startswith("t")
    own = f"tests/test_b{key[1:]}.py" if tests else f"src/{key}.txt"
    return {
        "key": key,
        "kind": "yardstick" if tests else "build",
        "title": key,
        "done_when": f"src/b{key[1:]}.txt says that b{key[1:]} is done",
        "area": [own, *area],
        "after": list(after),
        "attempts": attempts,
        "chapter": chapter,
    }


def planned(*pieces: dict[str, Any], chapters: int = 2) -> dict[str, Any]:
    told = [{"title": f"Chapter {n}", "what": f"Part {n} is there."} for n in range(1, chapters + 1)]
    return {"title": "The goal", "chapters": told, "pieces": list(pieces)}


#: Two chapters of one build each. Both builds write one file, so they never work at the same time.
PLAN = planned(
    piece("t1", 1), piece("b1", 1, "t1", area=[BOTH]), piece("t2", 2), piece("b2", 2, "t2", area=[BOTH])
)

# --- the rules ----------------------------------------------------------------------------------------------

ONCE = "a piece goes in once"
SET_ASIDE = "what is set aside is what the agents out there hold"
APART = "no two agents work where the other may write"
RED = "tests that go in failed before the work"
KEPT = "nobody but their writer changes the tests"
SETTLED = "what is in stays as it went in"
WITHIN = "it stays within what was signed"
BRANCH = "the branch stands where the row says"
GOAL = "the goal stands where its swarm does"
ALONE = "a swarm and a run never work at once"
GOES_ON = "it never stands still without saying why"
OVER = "nothing works on for what is over"
CHAPTERS = "each chapter stands by itself, and the last holds all of it"

# --- the situations -----------------------------------------------------------------------------------------

LOST = "an agent lost"
CAME_BACK = "the result of a lost agent used"
TOO_LATE = "a result for a piece that is in"
TWICE = "a result heard twice"
SENT_BACK = "work sent back"
THOUGHT = "the plan changed by her"
ASKED = "a question to the person"
SIDE_BY_SIDE = "two agents at once"
HANDED = "all of it handed over"
PART = "a part handed over"
NOTHING = "nothing to hand over"
LEFT_OUT = "a piece left out"
CUT_SHORT = "a stop in the middle of a look"
RESTARTED = "a restart while an agent worked"
CORRECTED = "tests written anew"
WAITS = "a run refused while a swarm works"
LOOK = "a look at work"
TOGETHER = "several went in together"


class AtOnce(ahead.Ahead):
    """Looks as the app takes them, made when the desk asks what is done, so an order of events is one."""

    def __init__(self) -> None:
        super().__init__(lambda: 1)

    def _go(self) -> None:
        """No thread of its own."""

    def done(self, names: Collection[str]) -> bool:
        while self._waiting:
            seen, look, context = self._waiting.pop(0)
            if seen.set_running_or_notify_cancel():
                self._at_work += 1
                self._work(seen, partial(context.run, look))
        return super().done(names)


@dataclass(frozen=True)
class Whole:
    """`State` of the runs' world and what this one adds."""

    runs: State
    agents: tuple[tuple[dict[str, Any], ...], ...]
    known: frozenset[str]
    tried: frozenset[str]
    together: dict[str, int]


class SwarmWorld(RunsWorld):
    """See the module. `ends`: how an agent may end; `away`: one place more on a paired computer, whose agents
    live through a restart; `looks`: each other event in the middle of a look at work too; `beside`: looks go
    on beside the desk, so what is ready goes in together."""

    tables = (*TABLES, "swarms")
    engine: type[Model] = Model
    hands: type[Agents] = Agents
    ways: Sequence[str] = (WAY,)

    def asks(self) -> dict[str, Any]:
        """What the swarm is drafted for, in the window's words."""
        return {"goal": "g1"}

    def __init__(
        self,
        folder: Path,
        patch: pytest.MonkeyPatch,
        *,
        plan: dict[str, Any] | None = None,
        thought: dict[str, Any] | Callable[[str], dict[str, Any]] | None = None,
        workers: int = 2,
        rounds: int = 2,
        limits: dict[str, int] | None = None,
        away: bool = False,
        looks: bool = False,
        answers: bool = True,
        chapters: bool = True,
        late: bool = True,
        ends: Sequence[str] = ("well", "wrong", "lost"),
        stops: bool = True,
        closes: bool = True,
        deaths: bool = False,
        tidies: bool = False,
        beside: bool = False,
    ) -> None:
        self.beside = beside
        self.away_too, self.looks, self.answers, self.late = away, looks, answers, late
        self.chapters = chapters
        self.time = 0.0
        self.told: list[str] = []  # what a play let happen
        self.used = 10.0
        self.model = self.engine(plan or PLAN, *([thought] if thought else []))
        self.tried: frozenset[str] = frozenset()  # the trees the project's own check ran on
        self._quiet: dict[Hashable, set[str]] = {}
        super().__init__(
            folder, patch, goals=("g1", "g2"), ends=ends, person=(), stops=stops, closes=closes, deaths=deaths
        )
        self._params(swarm_workers=workers, swarm_tries=3, swarm_tidy=tidies)
        swarms = self.daemon.swarms
        asked = self.asks()
        self.id = swarms.draft(self.space, asked)["id"]
        drafted = swarms.get(self.id)
        assert drafted.status == "to_sign", drafted.body.get("reason")
        swarms.change(
            self.id,
            {
                "test_with": list(self.ways),
                "devices": [PEER] if away else [],
                "limits": {
                    **drafted.body["limits"],
                    "tries_max": rounds * sum(p["attempts"] for p in drafted.pieces),
                    **(limits or {}),
                },
            },
        )
        swarms.sign(self.id, self.swarm().body["rev"])
        kept = self.swarm()
        kept.place["rounds"] = rounds  # fewer in a row than the setting's, so that walks stay short
        swarms._table().save(kept)

    def _params(self, **to: float) -> None:
        for name, value in to.items():
            self.daemon.usage.params.set(name, value)

    # --- what is stood in for ------------------------------------------------------------------------

    def _stand_in(self, patch: pytest.MonkeyPatch) -> None:
        super()._stand_in(patch)
        git = self.git
        self.bench = Bench(git.files)
        self.here, self.there = (self.hands(git.commit_elsewhere, self.bench) for _ in range(2))
        self.there.free = 1
        tools = Tools(self.here, self.bench, lambda peer: self.there)
        devices = [{"id": PEER, "name": "Laptop", "ready": True, "workers": 1, "chosen": True}]

        def alone() -> Conductor:
            made = Conductor(tools, lambda space, again: PlanUse(self.used, 90.0), alone=True)
            made._ahead = AtOnce() if self.beside else None
            return made

        patch.setattr(conductor, "Conductor", alone)
        patch.setattr(conductor, "engine_for", lambda *_: self.model)
        patch.setattr(conductor, "RUNNER", lambda work: work())
        patch.setattr(Conductor, "_devices", lambda *_: devices if self.away_too else [])
        patch.setattr("athena.clock.awake_s", lambda: self.time)
        for name in ("athena.swarm.conductor",):
            log = conductor.log
            assert log.name == name
            patch.setattr(log, "handlers", [*log.handlers, self._handler])

    # --- what is there -------------------------------------------------------------------------------

    def swarm(self) -> Kept:
        found = SwarmTable(self.daemon.store).get(self.id)
        assert found is not None
        return found

    def _agents(self, device: str) -> Agents:
        return self.there if device else self.here

    def named(self, kept: Kept) -> dict[str, str]:
        """Each try by its piece and its number there."""
        return {t["id"]: f"{p['title']} {n}" for p in kept.pieces for n, t in enumerate(p["tries"], 1)}

    # --- what can happen -----------------------------------------------------------------------------

    def _actions(self) -> dict[str, Callable[[], None]]:
        kept = self.swarm()
        live = kept.status in LIVE
        out: dict[str, Callable[[], None]] = {}
        if live:
            out["she gives work out"] = partial(self._step, "start_next")
            out["she looks at work"] = partial(self._step, "settle_next")
        for tid, name in self.named(kept).items():
            agents = self._agents(kept.held[tid]["device"])
            if tid in agents.live:
                for how in self.ends:
                    out[f"{name} ends: {how}"] = partial(self._ends, tid, how, name)
            elif not self.late or not live:
                continue
            elif tid in agents.gone:
                out[f"{name} is heard of again: well"] = partial(self._ends, tid, "well", name)
            elif tid in agents.said:
                out[f"{name} says so again"] = partial(self._says, tid)
        if live and self.stops:
            for how, over in (("and hand over", True), ("and drop it", False)):
                out[f"stop {how}"] = partial(self._stops, over)
        if live and self.answers and (asked := kept.body.get("question")):
            for n, how in enumerate(("again", "leave it out", "hand over")):
                out[f"answer: {how}"] = partial(self._answers, asked["id"], n)
        if live:
            out["start g2"] = partial(self._start, "g2")
        elif self.chapters:
            for card in self.cards():
                run = next(r for r in self.runs() if r.id == card["args"]["run"])
                out[f"sign {run.body['title']}"] = partial(self._sign, card["id"])
                out[f"decline {run.body['title']}"] = partial(self._decline, card["id"])
        if self.closes and (live or self.chapters):
            out["the app closes and opens"] = self._closes
            out["the app dies and opens"] = self._die
            for tid, order in self.there.live.items():
                out[f"the app closes, {self.named(kept)[order.id]} ends well, and it opens"] = partial(
                    self._closes_while, tid
                )
        return out

    def events(self) -> Sequence[str]:
        super().events()
        if self.looks:
            here = self.save()
            plain = dict(self._actions())
            look = plain.get("she looks at work")
            if look is not None and LOOK in self._tried(look, here).met:
                self._back_to(here)
                plain = self._actions()
                look = plain.pop("she looks at work")
                for what, do in plain.items():
                    self._can[f"she looks at work, and meanwhile {what}"] = partial(self._meanwhile, look, do)
            self._back_to(here)
        return tuple(self._can)

    # --- what happens --------------------------------------------------------------------------------

    def _stops(self, hand_over: bool) -> None:
        self.daemon.swarms.stop(self.id, hand_over=hand_over)

    def _answers(self, question: str, option: int) -> None:
        self.daemon.swarms.answer(self.id, question, option)

    def _step(self, step: str) -> None:
        asked, seen = len(self.bench.asked), len(self.model.seen)
        getattr(self.daemon.swarms, step)()
        if len(self.bench.asked) > asked or len(self.model.seen) > seen:
            self.now.met.add(LOOK)

    def _meanwhile(self, look: Callable[[], None], do: Callable[[], None]) -> None:
        kept = self.swarm()

        def middle() -> None:
            do()
            if kept.status in LIVE and self.swarm().status != kept.status:
                self.now.met.add(CUT_SHORT)

        self.bench.middle = self.model.middle = middle

        def once() -> None:  # whichever is asked first
            self.bench.middle = self.model.middle = None
            middle()

        self.bench.middle = self.model.middle = once
        try:
            look()
        finally:
            self.bench.middle = self.model.middle = None

    def _ends(self, tid: str, how: str, name: str) -> None:
        kept = self.swarm()
        agents = self._agents(kept.held[tid]["device"])
        found = kept.found(tid)
        assert found is not None
        if tid in agents.gone and found[0]["status"] == "joined":
            self.now.met.add(TOO_LATE)
        if how == "lost":
            self.now.met.add(LOST)
        back = tid in agents.gone
        self.daemon.swarms.heard(self.id, tid, agents.ends(tid, how, name))
        now = self.swarm().found(tid)
        if back and now is not None and now[1]["status"] == "checking":
            self.now.met.add(CAME_BACK)

    def _says(self, tid: str) -> None:
        before = self.swarm()
        agents = self._agents(before.held[tid]["device"])
        self.daemon.swarms.heard(self.id, tid, agents.said[tid])
        self.now.met.add(TWICE)

    def _closes(self) -> None:
        if self.swarm().running():
            self.now.met.add(RESTARTED)
        self.now.closing = True
        self.daemon.swarms.shutdown()
        self.daemon.runs.shutdown()

    def _closes_while(self, tid: str) -> None:
        self._closes()
        name = self.named(self.swarm())[tid]
        self.there.unheard[tid] = self.there.ends(tid, "well", name)

    def _opens(self) -> None:
        self.here.live.clear()  # no agent here outlives her
        self.here.gone.clear()
        super()._opens()

    def do(self, event: str) -> None:
        step = event in ("she gives work out", "she looks at work")
        before, was = self.key() if step else None, self.swarm()
        super().do(event)
        now = self.swarm()
        if now.status == "handed_over" != was.status:
            self._check_handed(now)
        if step and self.key() == before:
            quiet = self._quiet.setdefault(before, set())
            quiet.add(event)
            waits = now.running() or now.status in ("asking", "paused") or now.status not in LIVE
            waits = waits or now.place.get("resting")  # and it says why
            if len(quiet) == 2 and not waits:
                raise Broken(GOES_ON, f"it is {now.status}, nothing runs, and neither step does anything")

    def _let(self, act: Callable[[], None]) -> None:
        super()._let(act)
        heads = [r for r in self.runs() if r.body.get("swarm") and r.status == "review"]
        ran = {commit for commit, command in self.bench.asked if command == "check"}
        self.tried |= {tree_id(self.git.commits[c].files) for c in ran}
        at = {(r.id, tree_id(self.git.commits[r.place["head"]].files)) for r in heads}
        self.seen |= {(one, tree) for one, tree in at if tree in self.tried}

    def _told(self, code: str) -> None:
        super()._told(code)
        if code == "runs.swarm_works":
            self.now.met.add(WAITS)

    # --- what must hold ------------------------------------------------------------------------------

    def check(self) -> None:
        kept = self.swarm()
        self._check_row(kept)
        self._check_work(kept)
        self._check_ends(kept)

    def _check_row(self, kept: Kept) -> None:
        live, limits, used = kept.status in LIVE, kept.body["limits"], kept.used()
        known = kept.id in self.daemon.swarms._known
        out = {tid for one in (self.here, self.there) for tid in one.live}
        if live and known:
            held = sum(kept.held[tid]["share"] for tid in out)
            if used["held"] != held:
                raise Broken(SET_ASIDE, f"{used['held']} are, and the agents out there hold {held}")
        if not live and (used["held"] or self.here.live):
            raise Broken(OVER, f"{kept.status} with {used['held']} set aside, {len(self.here.live)} at work")
        for p in kept.pieces:
            if p["status"] in ("joined", "dropped") and any(t["status"] in ACTIVE for t in p["tries"]):
                raise Broken(OVER, f"{p['title']} is {p['status']} and has a try that is not over")
        if used["tries"] > limits["tries_max"]:
            raise Broken(WITHIN, f"{used['tries']} tries of {limits['tries_max']}")
        if len(self.here.live) > limits["workers"]:
            raise Broken(WITHIN, f"{len(self.here.live)} agents on this computer")
        if (
            live
            and known
            and "branch" in kept.place  # a question has none
            and self.git.refs.get(kept.place["branch"], kept.place["base"]) != kept.place["head"]
        ):
            raise Broken(BRANCH, "it stands somewhere else")
        busy = [p for p in kept.pieces if p["status"] in ("working", "judging")]
        for n, one in enumerate(busy):
            for other in busy[n + 1 :]:
                if areas.overlap(one["area"], other["area"]):
                    raise Broken(APART, f"{one['title']} and {other['title']} are both worked on")

    def _check_work(self, kept: Kept) -> None:
        names, joins, head = self.named(kept), kept.place["joins"], self.git.files(kept.place["head"])
        for p in kept.pieces:
            into = [j for j in joins if j["piece"] == p["id"] and not j["out"]]
            taken = [names[t["id"]] for t in p["tries"] if t.get("joined")]
            if len(into) != len(taken) or (len(into) > 1 and p["kind"] == "build"):
                raise Broken(ONCE, f"{p['title']} went in {len(into)} times, from {taken}")
            if p["status"] == "joined" and not into:
                raise Broken(ONCE, f"{p['title']} is called in and is not")
            if into and p["kind"] == "build" and p["status"] != "joined":
                raise Broken(SETTLED, f"{p['title']} is in and is {p['status']} again")
            if p["kind"] == "build":
                if p["title"].startswith((MENDING, TIDY)):
                    continue
                there = re.findall(rf"^by ({p['title']} \d+)$", head.get(p["area"][0], ""), re.M)
                if there != taken:
                    raise Broken(SETTLED, f"{p['title']} holds the work of {there}, and {taken} went in")
                continue
            for join in into:
                files = self.git.files(join["commit"])
                if holds(p["area"][0], files) is not False:
                    raise Broken(RED, f"{p['title']} went in and nothing in it fails")
            if into and not kept.about(p["id"]).get("out"):
                test = p["area"][0]
                if head.get(test) != self.git.files(into[-1]["commit"]).get(test):
                    raise Broken(KEPT, f"{test} is not as {p['title']} wrote it")

    def _check_ends(self, kept: Kept) -> None:
        runs = [r for r in self.runs() if r.body.get("swarm") == kept.id]
        goal = next(g["status"] for g in self.road()["goals"] if g["id"] == "g1")
        running = [r for r in self.runs() if r.status == "running"]
        if kept.status in LIVE:
            fits, one = goal == "running", not running
            if not one:
                raise Broken(ALONE, "a run was started beside it")
        elif kept.status != "handed_over":
            fits = goal == ("failed" if kept.status == "failed" else "proposed")
        else:
            waiting = {card["args"]["run"] for card in self.cards()}
            if waiting != {r.id for r in runs if r.status == "review"}:
                raise Broken(CHAPTERS, "a chapter that waits has no card of its own")
            if waiting:
                fits = goal == "review"
            else:
                fits = goal == "done" if any(r.status == "done" for r in runs) else goal != "review"
        if not fits:
            raise Broken(GOAL, f"it is {goal} and the swarm is {kept.status}")
        main = self.git.files("main")
        for run in runs:
            for p in self._built(kept, run):
                there = f"done {p['title']}" in main.get(p["area"][0], "")
                if there != (run.status == "done"):
                    raise Broken(CHAPTERS, f"{run.body['title']} is {run.status}, and {there=} on the branch")

    def _built(self, kept: Kept, run: Run) -> list[SwarmPiece]:
        mine = {c["id"] for c in kept.body["chapters"] if c.get("run") == run.id}
        built = [p for p in kept.pieces if p["chapter"] in mine and p["kind"] == "build"]
        mends = (MENDING, TIDY, "Mend: ")  # the last writes into the file of the piece it mends
        return [p for p in built if p["status"] == "joined" and not p["title"].startswith(mends)]

    def _check_handed(self, kept: Kept) -> None:
        """At the moment of handing over."""
        runs = [r for r in self.runs() if r.body.get("swarm") == kept.id]
        before = kept.place["base"]
        for run in runs:
            if run.place["base"] != before or self.git.commits[run.place["head"]].parents != (before,):
                raise Broken(CHAPTERS, f"{run.body['title']} does not stand on the one before it")
            before, files = run.place["head"], self.git.files(run.place["head"])
            for p in self._built(kept, run):
                if f"done {p['title']}" not in files.get(p["area"][0], ""):
                    raise Broken(CHAPTERS, f"{run.body['title']} has no {p['title']}")
            if not clean(files):
                raise Broken(CHAPTERS, f"{run.body['title']} is handed over and the project's check fails")
            tests = [path for path in files if path.startswith("tests/")]
            if red := [test for test in tests if not holds(test, files)]:
                raise Broken(CHAPTERS, f"{run.body['title']} is handed over and {red} fail")
        whole = {c["id"] for c in kept.body["chapters"] if "run" in c}
        if all(p["chapter"] in whole for p in kept.pieces if p["status"] == "joined"):
            tree = self.git.tree(self.git.folder, kept.place["head"])
            if self.git.tree(self.git.folder, before) != tree:
                raise Broken(CHAPTERS, "the last chapter is not what was tried as a whole")

    def met(self) -> Iterable[str]:
        kept, met = self.swarm(), set(self.now.met)
        tries = [(p, t) for p in kept.pieces for t in p["tries"]]
        handed = [c for c in kept.body["chapters"] if "run" in c or "findings" in c]
        situations = {
            SIDE_BY_SIDE: len(kept.running()) > 1,
            TOGETHER: self.beside and self._chained(kept),
            SENT_BACK: any(t["status"] == "failed" for _, t in tries),
            THOUGHT: any(kept.about(p["id"]).get("thought") for p in kept.pieces),
            ASKED: "question" in kept.body,
            HANDED: kept.status == "handed_over" and len(handed) == len(kept.body["chapters"]),
            PART: kept.status == "handed_over" and len(handed) < len(kept.body["chapters"]),
            NOTHING: kept.status in ("failed", "stopped"),
            LEFT_OUT: any(p["status"] == "dropped" for p in kept.pieces),
            CORRECTED: any(d["what"] == "yardstick" for d in kept.body["decisions"]),
        }  # fmt: skip
        return met | {name for name, there in situations.items() if there}

    def _chained(self, kept: Kept) -> bool:
        """Whether two joins came of one look: nothing was asked of the instrument about the first."""
        asked = {commit for commit, _ in self.bench.asked}
        joins = [j["commit"] for j in kept.place["joins"]]
        return any(b in asked and a not in asked for a, b in pairwise(joins))

    # --- one state and another -----------------------------------------------------------------------

    def shape(self) -> Hashable:
        kept = self.swarm()
        names = self.named(kept)
        names |= {p["id"]: p["title"] for p in kept.pieces}
        names |= {run.id: f"run {n}" for n, run in enumerate(self.runs(), 1)}
        names |= {rid: f"run {n}" for n, rid in enumerate(kept.place.get("handing", []), 1)}
        body = {k: v for k, v in kept.body.items() if k != "decisions"}
        place = kept.place if kept.status in LIVE else {}
        text = repr([kept.status, _sorted(_renamed(body, names)), _sorted(_renamed(place, names))])
        text = re.sub(r"\d{4}-\d\d-\d\dT[\d:.]+Z?|swq_\w+", "-", text)
        text = re.sub(r"\b[0-9a-f]{40}\b", lambda m: self._tree(m[0]), text)
        agents = [
            [sorted(names.get(t, t) for t in held) for held in (one.live, one.gone, one.unheard, one.said)]
            for one in (self.here, self.there)
        ]
        known = kept.id in self.daemon.swarms._known
        together = self.daemon.swarms._most_together.get(kept.id)
        return (super().shape(), text, agents, known, together)

    def _tree(self, sha: str) -> str:
        found = self.git.commits.get(sha)
        return tree_id(found.files) if found is not None else sha

    def save(self) -> Whole:  # type: ignore[override]
        agents = tuple(
            tuple(dict(held) for held in (one.live, one.gone, one.said, one.unheard, one.heard))
            for one in (self.here, self.there)
        )
        swarms = self.daemon.swarms
        return Whole(
            super().save(), agents, frozenset(swarms._known), self.tried, dict(swarms._most_together)
        )

    def _back_to(self, saved: Whole) -> None:  # type: ignore[override]
        super()._back_to(saved.runs)
        for one, held in zip((self.here, self.there), saved.agents, strict=True):
            one.live, one.gone, one.said, one.unheard, one.heard = (dict(h) for h in held)
        swarms = self.daemon.swarms
        swarms._known, swarms._closing, swarms._not_before = set(saved.known), False, 0.0
        swarms._cuts.clear()
        swarms._most_together = dict(saved.together)
        if swarms._ahead is not None:
            swarms._ahead.only(())
        self.tried = saved.tried
        self.bench.asked.clear()
        self.model.seen.clear()


def brief(kept: Kept) -> str:
    """A swarm's row in a few lines, for a test that failed."""
    rows = [f"{kept.status}: {kept.body.get('reason', '')} {kept.used()}"]
    for p in kept.pieces:
        tries = ", ".join(f"{t['status']} ({t.get('reason', '')})" for t in p["tries"])
        rows.append(f"  {p['title']} {p['status']} {kept.about(p['id'])}: {tries}")
    return "\n".join(rows)


def _renamed(value: Any, names: dict[str, str]) -> Any:
    if isinstance(value, dict):
        return {names.get(k, k): _renamed(v, names) for k, v in value.items()}
    if isinstance(value, list):
        return [_renamed(v, names) for v in value]
    return names.get(value, value) if isinstance(value, str) else value


def _sorted(value: Any) -> Any:
    if isinstance(value, dict):
        return sorted((k, _sorted(v)) for k, v in value.items())
    return [_sorted(v) for v in value] if isinstance(value, list) else value


@contextlib.contextmanager
def swarm_world(
    folder: Path, patch: pytest.MonkeyPatch, world: type[SwarmWorld] = SwarmWorld, **more: Any
) -> Iterator[SwarmWorld]:
    with patch.context() as own:
        made = world(folder, own, **more)
        try:
            yield made
        finally:
            made.close()


def after(world: SwarmWorld, *events: str) -> SwarmWorld:
    replay(world, events)
    return world
