"""Every short order of what can happen to runs, their goals and their merge cards (`runs_orders_kit`), with
the rules looked at after each event. A walk that was cut says how far it went, and proves nothing beyond."""

from __future__ import annotations

import os
import random
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager
from pathlib import Path
from typing import Any

import pytest

import runs_orders_kit as kit
from athena.runs import line
from athena.runs.git import Git
from athena.runs.service import Runs, _Checked
from athena.runs.store import Run, RunTable
from orders_kit import Broken, Found, explore, held, planted, replay
from runs_orders_kit import RunsWorld, after, world

#: How many events longer than the gate's each order may get.
DEEPER = int(os.environ.get("ATHENA_ORDERS_DEPTH", "0"))
#: Two finished runs, the second on the first, and a file that both changed.
TWO_WAITING = ("start g1", "end g1: in both", "start g2", "end g2: well")
#: The same, and the person committed in between: a signature runs the checks.
TWO_AND_MORE = ("start g1", "end g1: in both", "the person commits", "start g2", "end g2: well")
#: The first was sent back and goes on from what it had, the second waits.
WENT_ON = ("start g1", "end g1: well", "decline g1", "start g2", "end g2: well", "continue g1")

World = Callable[..., RunsWorld]


@pytest.fixture
def made(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[World]:
    """Opens a world with the events given behind it."""
    opened: list[AbstractContextManager[RunsWorld]] = []

    def make(*events: str, **more: Any) -> RunsWorld:
        one = world(tmp_path / f"world{len(opened)}", monkeypatch, **more)
        opened.append(one)
        return after(one.__enter__(), *events)

    yield make
    for one in reversed(opened):
        one.__exit__(None, None, None)


def walk(world: RunsWorld, depth: int) -> Found:
    found = explore(world, depth=depth + DEEPER)
    print(found, dict(found.reached), dict(world.mended))
    return found


# --- the walks ----------------------------------------------------------------------------------------------


def test_from_nothing(made: World) -> None:
    held(walk(made(), 3), kit.SALVAGED)


def test_two_runs_that_wait(made: World) -> None:
    found = walk(made(*TWO_WAITING, moves=True), 3)
    held(found, kit.ON_WAITING, kit.TAKEN_OFF, kit.CONFLICT, kit.CHECKS, kit.REFUSED, kit.ALREADY)


def test_a_goal_that_goes_on(made: World) -> None:
    world = made(*WENT_ON, ends=("well", "lands"), person=("commits", "both", "takes back"))
    held(walk(world, 3), kit.WENT_ON, kit.TAKEN_OFF, kit.LANDED)


def test_anything_while_a_merge_is_checked(made: World) -> None:
    held(walk(made(*TWO_AND_MORE, meanwhile=True), 2), kit.CHECKS, kit.MOVED, kit.STOPPED, kit.CONFLICT)


def test_the_app_dies_between_two_writes(made: World) -> None:
    world = made(*TWO_WAITING, deaths=True, mends=True, person=("squashes",))
    held(walk(world, 2), kit.DEATH, kit.TAKEN_OFF)


def test_the_app_dies_while_a_run_starts_and_ends(made: World) -> None:
    world = made(deaths=True, mends=True, person=(), goals=("g1",), ends=("well", "wrong"))
    held(walk(world, 3), kit.SALVAGED, kit.DEATH)


# --- what a death is known to leave -------------------------------------------------------------------------

LEFT: dict[str, tuple[str, ...]] = {
    "a goal that runs for ever, with no run": ("start g1; the app dies before the run is written (running)",),
    "a goal that runs for ever, its run waiting": (
        "start g1",
        "end g1: well; the app dies before the goal is written",
    ),
    "a goal that runs for ever, its run failed": (
        "start g1",
        "end g1: wrong; the app dies before the goal is written",
    ),
    "a goal that runs for ever, its run stopped": (
        "start g1",
        "stop g1 at once; the app dies before the goal is written",
    ),
    "two cards for one run": (
        "start g1",
        "end g1: well; the app dies before the run is written (review) (2)",
    ),
    "a goal in review, its run declined": (
        "start g1",
        "end g1: well",
        "decline g1; the app dies before the goal is written",
    ),
    "a card for a run that is done": (
        *TWO_WAITING,
        "the person squashes g2 in",
        "sign g2; the app dies before the goal is written",
    ),
    "a signature refused for a copy that is gone": (
        "start g1",
        "end g1: well",
        "the person commits",
        "sign g1; the app dies before a copy is forgotten",
        "sign g1",
    ),
}


@pytest.mark.parametrize("left", LEFT)
@pytest.mark.xfail(raises=Broken, strict=True, reason="two writes that belong together are made one by one")
def test_a_death_leaves_nothing_behind(made: World, left: str) -> None:
    """Each order breaks a rule today. Once one no longer does, it leaves this list, and `KNOWN` with it."""
    made(*LEFT[left], deaths=True)


# --- the key ------------------------------------------------------------------------------------------------

#: How many pairs of orders with one key are compared.
PAIRS = 12


def test_two_orders_with_one_key_have_the_same_future(made: World) -> None:
    world = made(*TWO_AND_MORE)
    pairs = _met_twice(world, depth=2 + DEEPER)
    assert len(pairs) >= PAIRS
    print(len(pairs), "pairs of orders with one key")
    for one, other in random.Random(1).sample(pairs, PAIRS if not DEEPER else len(pairs)):
        world.load(one)
        can = list(world.events())
        world.load(other)
        assert list(world.events()) == can
        for event in can:
            shapes = []
            for state in (one, other):
                world.load(state)
                world.do(event)
                shapes.append(world.shape())
            assert shapes[0] == shapes[1], event


def _met_twice(world: RunsWorld, depth: int) -> list[tuple[kit.State, kit.State]]:
    """States two different orders came to, as the first and the later one left them."""
    first, pairs, level = {world.key(): world.save()}, [], [world.save()]
    for _ in range(depth):
        fresh = []
        for state in level:
            world.load(state)
            for event in world.events():
                world.load(state)
                world.do(event)
                if (key := world.key()) in first:
                    pairs.append((first[key], world.save()))
                else:
                    first[key] = world.save()
                    fresh.append(first[key])
        level = fresh
    return pairs


def test_an_order_writes_no_other_table(made: World) -> None:
    """What `save` leaves out is not written by any event, so coming back to a state misses nothing. The two
    tables SQLite keeps for itself are left aside."""
    world = made()

    left_out = {*kit.TABLES, "sqlite_sequence", "memory_fts_data"}

    def rest() -> dict[str, list[tuple[Any, ...]]]:
        db = world.daemon.store._db
        names = [r["name"] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")]
        return {n: [tuple(r) for r in db.execute(f"SELECT * FROM {n}")] for n in names if n not in left_out}

    was = rest()
    order = (
        *TWO_AND_MORE,
        "the app closes and opens",
        "sign g1",
        "decline g2",
        "continue g2",
        "stop g2 at once",
    )
    replay(world, order)
    assert rest() == was


# --- bugs put in on purpose ---------------------------------------------------------------------------------


def _unchecked(patch: pytest.MonkeyPatch) -> None:
    """A merge into a branch that moved on goes in as it is."""
    real = Runs._merge

    def merge(runs: Runs, card: Any, checked: _Checked | None) -> tuple[str, str | None]:
        words, tip = real(runs, card, checked)
        return (words, None) if tip is None else real(runs, card, _Checked(tip, ""))

    patch.setattr(Runs, "_merge", merge)


def _not_waiting(patch: pytest.MonkeyPatch) -> None:
    """Nobody asks whether a goal has a run that waits."""
    patch.setattr(RunTable, "waiting", lambda table, space_id: set())


def _not_looked(patch: pytest.MonkeyPatch) -> None:
    """Commits that reached the branch before the signature are not noticed."""
    patch.setattr(Runs, "_landed", lambda runs, run, copy: False)


def _all_of_it(patch: pytest.MonkeyPatch) -> None:
    """A merge brings in the whole branch of its run, and only work that was declined is taken out of it."""

    def missing(runs: Runs, git: Git, run: Run, asked: Any = None) -> list[Run]:
        under = [runs._table().get(one) for one in run.body.get("builds_on", [])]
        ended = [one for one in under if one is not None and one.status in ("stopped", "failed")]
        return [one for one in ended if not Runs._is_in(git, one)][:1]

    def is_in(git: Git, run: Run) -> bool:
        head = run.place.get("head")
        return bool(head) and git.merged(Path(run.place["repo"]), str(head), run.place["base_branch"])

    patch.setattr(Runs, "_missing", missing)
    patch.setattr(Runs, "_is_in", staticmethod(is_in))
    patch.setattr(Runs, "_set_alone", lambda runs, git, run, tip, tree: None)
    patch.setattr(line, "brings_back", lambda git, top, run, tip: False)


def _left_in(patch: pytest.MonkeyPatch) -> None:
    """Nothing is taken off work that was declined, and a merge brings in the whole branch of its run."""
    patch.setattr(Runs, "_set_alone", lambda runs, git, run, tip, tree: None)
    patch.setattr(Runs, "_take_out", lambda runs, gone, moved="": None)
    patch.setattr(Runs, "_missing", lambda runs, git, run, asked=None: [])
    patch.setattr(line, "brings_back", lambda git, top, run, tip: False)


def _not_settled(patch: pytest.MonkeyPatch) -> None:
    """The app opens and looks at no run it left."""
    patch.setattr(Runs, "_reconcile", lambda runs: None)


def _not_merged(patch: pytest.MonkeyPatch) -> None:
    """A signature says done, and git was not asked."""
    patch.setattr(Runs, "_merge", lambda runs, card, checked: (_done(runs, card), None))


def _done(runs: Runs, card: Any) -> str:
    run = runs._table().get(card["args"]["run"])
    assert run is not None
    runs._merged(run)
    return "merged"


def _queued_again(patch: pytest.MonkeyPatch) -> None:
    """The goal of a merged run goes back to the queue."""
    real = Runs._resolved

    def resolved(runs: Runs, run: Run, status: Any) -> None:
        real(runs, run, "queued" if status == "done" else status)

    patch.setattr(Runs, "_resolved", resolved)


@pytest.mark.parametrize(
    ("bug", "events", "more", "rule"),
    [
        (_unchecked, ("start g1", "end g1: well", "the person commits"), {}, kit.CHECKED),
        (_not_waiting, TWO_WAITING, {"moves": True}, kit.STANDS),
        (_not_looked, ("start g1",), {"ends": ("lands",)}, kit.SIGNED),
        (_all_of_it, TWO_WAITING, {}, kit.TAKEN_BACK),
        (_left_in, TWO_WAITING, {}, kit.DECLINED),
        (_not_settled, (), {}, kit.SETTLED),
        (_not_merged, TWO_WAITING, {}, kit.MERGED),
        (_queued_again, TWO_WAITING, {}, kit.AGAIN),
    ],
)
def test_a_planted_bug_breaks_its_rule(
    made: World,
    monkeypatch: pytest.MonkeyPatch,
    bug: Callable[[pytest.MonkeyPatch], None],
    events: tuple[str, ...],
    more: dict[str, Any],
    rule: str,
) -> None:
    world = made(*events, **more)
    bug(monkeypatch)
    print(planted(bug.__name__, lambda: explore(world, depth=4), rule))
