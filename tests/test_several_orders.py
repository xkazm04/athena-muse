"""Every short order of what can happen to runs in several projects at once (`Runs.tick`, `begin`, `stop`,
`go_on`, ADR 0215), on the runs' world (`runs_orders_kit`). All the projects here stand on ONE repository,
which is harder on each other than two of anybody's would be: one branch, one guard, one list of copies.

What the runs' own walks ask of one project holds here for all of them, and four rules more. A place, the
room of the computer and the time between two starts are events; the swarm's place is in
`test_runs_several.py`."""

from __future__ import annotations

import contextlib
import copy
import random
import threading
import types
from collections.abc import Callable, Hashable, Iterable, Iterator, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import partial
from pathlib import Path
from typing import Any

import pytest

import runs_orders_kit as kit
from athena import clock
from athena.app import Daemon
from athena.codes import Said, said
from athena.contracts import Roadmap
from athena.openwork import store as openwork
from athena.runs import night as nights
from athena.runs import service
from athena.runs.agents import Result
from athena.runs.service import START_APART_S, Runs, _Live
from athena.runs.store import Run, RunTable
from athena.vitals.room import Room
from orders_kit import Broken, Found, explore, held, planted
from runs_orders_kit import RunsWorld, State, after

ONE_EACH = "a project has one run at a time"
PLACES = "no more projects work than may at once"
HOLDS = "nothing begins by itself without room, or right after another"
GOES_ON = "what can begin begins at the next look"

TWO_AT_WORK = "two projects at work"
WAITED = "a look that found this computer full"
TOO_SOON = "a look right after a start"
ALL_BACK = "all that a renewal stopped went on"
REFUSED = "a person's start refused for the places"


class _One:
    """The thread of one of several runs: it works when that run is ended."""

    def __init__(self, world: SeveralWorld, args: tuple[Any, ...]) -> None:
        self.world, self.args = world, args

    def start(self) -> None:
        self.world.at[self.args[1].id] = self

    def join(self, timeout: float | None = None) -> None:
        if self.world.at.pop(self.args[1].id, None) is self:
            self.world.daemon.runs._work(*self.args)


@dataclass(frozen=True)
class _Several:
    state: State
    at: tuple[tuple[Any, ...], ...]
    owed: tuple[Any, ...]
    over: str | None
    full: bool
    seconds: float


class SeveralWorld(RunsWorld):
    def __init__(
        self,
        folder: Path,
        patch: pytest.MonkeyPatch,
        *,
        projects: Sequence[str] = ("a", "b", "c"),
        goals: int = 1,
        places: int = 2,
        **more: Any,
    ) -> None:
        self.at: dict[str, _One] = {}
        self.seconds, self.full, self.renewing = 0.0, False, False
        self.spaces: dict[str, str] = {}
        patch.setattr(clock, "now", lambda: datetime(2030, 1, 3, 12, tzinfo=UTC) + self._passed())
        patch.setattr(clock, "awake_s", lambda: self.seconds)
        patch.setattr(Room, "held", lambda room: said("sandbox.no_room") if self.full else None)
        own = [[f"{name}{n}" for n in range(1, goals + 1)] for name in projects]
        super().__init__(folder, patch, goals=own[0], person=(), **more)
        thread = types.SimpleNamespace(
            Thread=lambda target, args, name, daemon: _One(self, args),
            Event=threading.Event,
            Lock=threading.Lock,
            RLock=threading.RLock,
            current_thread=threading.current_thread,
        )
        patch.setattr(service, "threading", thread)
        self.spaces[projects[0]] = self.space
        first = self.road()
        for name, named in zip(projects[1:], own[1:], strict=True):
            space = self.daemon.spaces.create({"name": name})["id"]
            self.spaces[name] = space
            openwork.point_at(self.daemon, space, self.git.folder)
            goals_ = [{**first["goals"][0], "id": goal, "title": f"Goal {goal}"} for goal in named]
            openwork.agree(self.daemon, space, {**first, "goals": goals_, "agents": ["claude_code"]})
        self.work_folder = self.data.resolve() / "spaces"
        self.work_folder.mkdir(parents=True, exist_ok=True)
        params = self.daemon.usage.params
        params.set("runs_at_once", places)
        params.set("runs_by_day", True)
        params.set("night_max_runs", 300)

    def _passed(self) -> timedelta:
        return timedelta(seconds=self.seconds)

    # --- what is there, in all the projects ----------------------------------------------------------

    def runs(self) -> list[Run]:
        rows = self.daemon.store.query("SELECT * FROM agent_runs ORDER BY rowid")
        return [RunTable._run(row) for row in rows]

    def road(self) -> Roadmap:
        roads = [openwork.roadmap(self.daemon, space) for space in self.spaces.values() or (self.space,)]
        return {**roads[0], "goals": [goal for road in roads for goal in road["goals"]]}

    def cards(self) -> list[Any]:
        found = [card for card in self.daemon.gate.list("waiting") if card["action"] == "run_merge"]
        return found[::-1]

    def going(self) -> dict[str, str]:
        """The projects an agent works in, each with its run."""
        return {run.space_id: run.id for run in self.runs() if run.status == "running"}

    def can_begin(self) -> list[str]:
        """The projects that a look may begin something in, asked of the roadmaps alone."""
        going, table = self.going(), self.table()
        return [
            space
            for space in self.spaces.values()
            if space not in going
            and nights.pick(
                openwork.roadmap(self.daemon, space),
                self.daemon.runs.worked(space),
                table.waiting(space),
            )
            is not None
        ]

    def apart(self) -> bool:
        lives = self.daemon.runs._live.values()
        return any(self.seconds - live.began < START_APART_S for live in lives)

    def places(self) -> int:
        return int(self.daemon.usage.params.number("runs_at_once"))

    # --- what can happen -----------------------------------------------------------------------------

    def _agent(self, cwd: Path) -> tuple[Result, Any]:
        if self.now.how == "breaks":
            return Result(), said("runs.agent_failed", agent="Claude Code", why="it is out")
        return super()._agent(cwd)

    def _actions(self) -> dict[str, Callable[[], None]]:
        out: dict[str, Callable[[], None]] = {
            "a minute later she looks": self._later,
            "she looks again at once": self._look,
        }
        going = self.going()
        for run in self.runs():
            if run.status == "running":
                goal = run.body["goal"]
                for how in self.ends:
                    out[f"end {goal}: {how}"] = partial(self._ends, run.id, how)
                if self.stops:
                    out[f"stop {goal}"] = partial(self._stop, run.id, "well")
        for name, space in self.spaces.items():
            goals = openwork.roadmap(self.daemon, space)["goals"]
            free = [g["id"] for g in goals if g["status"] in ("proposed", "queued", "failed")]
            if free and not name.isupper():
                out[f"the person starts {free[0]}"] = partial(self.daemon.runs.begin, space, free[0])
        for card in self.cards():
            goal = next(run.body["goal"] for run in self.runs() if run.id == card["args"]["run"])
            out[f"sign {goal}"] = partial(self._sign, card["id"])
            out[f"decline {goal}"] = partial(self._decline, card["id"])
        out["this computer has room again" if self.full else "this computer is full"] = self._fills
        if self.closes and going:
            out["the app closes and opens"] = self._closes
            out["the app dies and opens"] = self._died
            out["she renews herself"] = self._renews
        return out

    def _look(self) -> None:
        self.daemon.runs.tick()

    def _later(self) -> None:
        self.seconds += START_APART_S
        self._look()

    def _fills(self) -> None:
        self.full = not self.full

    def _ends(self, run_id: str, how: str) -> None:
        self.now.how = how
        self.at[run_id].join()

    def _died(self) -> None:
        self.at.clear()
        self.now.dead = self.now.closing = True

    def _renews(self) -> None:
        self.now.closing = self.renewing = True
        self.daemon.runs.renew()

    def _opens(self) -> None:
        self.at.clear()
        super()._opens()
        if self.renewing:
            self.renewing = False
            self.daemon.runs.go_on()

    def _open(self) -> Daemon:
        daemon = super()._open()
        daemon.renewal.cut_off = lambda: False  # type: ignore[method-assign]
        return daemon

    def _told(self, code: str) -> None:
        super()._told(code)
        if code == "runs.full":
            self.now.met.add(REFUSED)

    def do(self, event: str) -> None:
        looks = "she looks" in event
        self.seconds += 1.0  # nothing happens in no time: who was left longest is told by it
        later = event.startswith("a minute")
        if later:
            self.seconds += START_APART_S  # as `_later` will: what is so before the look
        owed = list(self.daemon.runs._owed)
        before, full, apart = self.going(), len(self.going()) >= self.places(), self.apart()
        can = self.can_begin()
        if later:
            self.seconds -= START_APART_S
        super().do(event)
        if not looks:
            return
        begun = self.going().keys() - before.keys()
        if begun and (len(begun) > 1 or apart or self.full):
            raise Broken(HOLDS, f"{len(begun)} began; no room {self.full}, too soon {apart}")
        if not begun and can and not (full or apart or self.full):
            raise Broken(GOES_ON, f"{len(can)} projects could, and none did")
        self.now.met |= {WAITED} if can and self.full else set()
        self.now.met |= {TOO_SOON} if can and apart else set()
        if owed and begun and not self.daemon.runs._owed:
            self.now.met.add(ALL_BACK)

    # --- what must hold ------------------------------------------------------------------------------

    def check(self) -> None:
        going = [run.space_id for run in self.runs() if run.status == "running"]
        if len(set(going)) < len(going):
            raise Broken(ONE_EACH, f"{len(going)} runs in {len(set(going))} projects")
        if len(going) > self.places():
            raise Broken(PLACES, f"{len(going)} of {self.places()}")
        super().check()

    def met(self) -> Iterable[str]:
        return {*super().met(), *({TWO_AT_WORK} if len(self.going()) > 1 else ())}

    def shape(self) -> Hashable:
        number = {run.id: n for n, run in enumerate(self.runs(), 1)}
        owed = [(one.goal, number.get(one.run)) for one in self.daemon.runs._owed]
        return super().shape(), owed, self.full, self.apart()

    # --- one state and another -----------------------------------------------------------------------

    def save(self) -> Any:
        runs = self.daemon.runs
        at = []
        for one in self.at.values():
            live, run, *more = one.args
            at.append((live.space_id, live.began, copy.deepcopy(run), *more))
        return _Several(super().save(), tuple(at), tuple(runs._owed), runs._over, self.full, self.seconds)

    def _back_to(self, saved: Any) -> None:
        super()._back_to(saved.state)
        runs = self.daemon.runs
        runs._owed, runs._over = list(saved.owed), saved.over
        self.full, self.seconds, self.at = saved.full, saved.seconds, {}
        for space, began, run, *more in saved.at:
            live = _Live(space, began=began)
            one = _One(self, (live, copy.deepcopy(run), *more))
            live.thread = one  # type: ignore[assignment]
            runs._live[run.id], self.at[run.id] = live, one


World = Callable[..., SeveralWorld]


@pytest.fixture
def made(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[World]:
    with contextlib.ExitStack() as opened:

        def make(*events: str, **more: Any) -> SeveralWorld:
            patch = opened.enter_context(monkeypatch.context())
            one = SeveralWorld(tmp_path / f"world{id(patch)}", patch, **more)
            opened.callback(one.close)
            after(one, *events)
            return one

        yield make


def walk(world: SeveralWorld, depth: int) -> Found:
    found = explore(world, depth=depth)
    print(found, dict(found.reached))
    return found


LOOKS = "a minute later she looks"


def test_three_projects_and_two_places(made: World) -> None:
    world = made(ends=("well", "breaks"), closes=False)
    held(walk(world, 4), TWO_AT_WORK, WAITED, TOO_SOON, REFUSED)


def test_two_at_work_that_end_stop_and_are_signed_in_any_order(made: World) -> None:
    world = made(LOOKS, LOOKS, projects=("a", "b"), goals=2, ends=("in both",))
    held(walk(world, 4), TWO_AT_WORK, kit.CONFLICT, kit.SALVAGED)


def test_all_that_a_renewal_stopped_go_on(made: World) -> None:
    world = made(LOOKS, LOOKS, LOOKS, "she renews herself", places=3, ends=("well",), stops=False)
    held(walk(world, 3), ALL_BACK, WAITED)
    after(world := made(LOOKS, LOOKS, LOOKS, places=3), "she renews herself")
    assert len(world.going()) == 1 and len(world.daemon.runs._owed) == 2  # one at a time, as at any start
    after(world, LOOKS, LOOKS)
    assert len(world.going()) == 3 and all(run.body.get("continues") for run in world.runs()[-3:])


@pytest.mark.parametrize("seed", range(4))
def test_nobody_starves(made: World, seed: int) -> None:
    """Five projects that always have something to do, and three places: whoever is free and has work is
    begun before four others were."""
    names, dice = ("a", "b", "c", "d", "e"), random.Random(seed)
    world = made(projects=names, goals=12, places=3, ends=("well",), closes=False, stops=False)
    order: list[str] = []
    space_of = {space: name for name, space in world.spaces.items()}
    waits = dict.fromkeys(names, 0)
    for _ in range(60):
        going = world.going()
        if going and dice.random() < 0.45:
            run = dice.choice(sorted(going.values()))
            world.do(f"end {next(r.body['goal'] for r in world.runs() if r.id == run)}: well")
            continue
        world.do(LOOKS)
        world.check()
        for space in world.going().keys() - going.keys():
            order.append(space_of[space])
            free = [name for name in names if world.spaces[name] not in world.going()]
            waits = {name: waits[name] + 1 if name in free else 0 for name in names}
            assert max(waits.values()) <= 4, order
    assert len(order) >= 12 and set(order) == set(names)


# --- each rule, without what keeps it ---------------------------------------------------------------------


def _no_places(patch: pytest.MonkeyPatch) -> None:
    patch.setattr(Runs, "full", lambda runs, but="": None)


def _forgets_its_own(patch: pytest.MonkeyPatch) -> None:
    """A project is not asked whether it works already."""
    lives = Runs._lives

    def others(runs: Runs) -> list[_Live]:
        names = {space["id"]: space["name"] for space in runs._need().spaces.list()}
        return [live for live in lives(runs) if names[live.space_id] != "Tiny"]

    patch.setattr(Runs, "_lives", others)


def _never_too_soon(patch: pytest.MonkeyPatch) -> None:
    patch.setattr(Runs, "_apart", lambda runs: False)


def _does_not_ask(patch: pytest.MonkeyPatch) -> None:
    held_: Callable[[Room], Said | None] = lambda room: None  # noqa: E731
    patch.setattr(Room, "held", held_)


def _one_and_done(patch: pytest.MonkeyPatch) -> None:
    """As it was: nothing is looked for while one works."""
    tick = Runs.tick
    patch.setattr(Runs, "tick", lambda runs, now=None: None if runs._live else tick(runs, now))


#: The bug, the rule, and what has happened when it is put in.
BUGS: list[tuple[Callable[[pytest.MonkeyPatch], None], str, tuple[str, ...]]] = [
    (_no_places, PLACES, ()),
    (_forgets_its_own, ONE_EACH, ("the person starts a1", "end a1: well", LOOKS)),
    (_never_too_soon, HOLDS, ()),
    (_does_not_ask, HOLDS, ()),
    (_one_and_done, GOES_ON, ()),
]


@pytest.mark.parametrize(("bug", "rule", "begun"), BUGS, ids=lambda one: getattr(one, "__name__", ""))
def test_each_rule_is_broken_by_a_bug_meant_for_it(
    made: World, bug: Any, rule: str, begun: tuple[str, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    places = 4 if rule == ONE_EACH else 2  # else the places are what breaks first
    world = made(*begun, closes=False, goals=3, stops=False, ends=("well",), places=places)
    with monkeypatch.context() as patch:
        bug(patch)
        planted(bug.__name__, lambda: walk(world, 3), rule)
