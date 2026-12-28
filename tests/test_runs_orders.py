"""Every short order of what can happen to runs, their goals and their merge cards (`runs_orders_kit`), with
the rules looked at after each event. A walk that was cut says how far it went, and proves nothing beyond."""

from __future__ import annotations

import os
import random
import sys
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, nullcontext
from pathlib import Path
from typing import Any

import pytest

import runs_orders_kit as kit
from athena.runs import line, service
from athena.runs.git import Git
from athena.runs.service import Runs, _Checked
from athena.runs.store import Run, RunTable
from athena.store import Store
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
    print(found, dict(found.reached))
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
    world = made(*TWO_WAITING, deaths=True, person=("squashes",))
    held(walk(world, 2), kit.DEATH, kit.TAKEN_OFF)


def test_the_app_dies_while_a_run_starts_and_ends(made: World) -> None:
    world = made(deaths=True, person=(), goals=("g1",), ends=("well", "wrong"))
    held(walk(world, 3), kit.SALVAGED, kit.DEATH)


# --- a death between two writes -----------------------------------------------------------------------------


def _one_by_one(patch: pytest.MonkeyPatch) -> None:
    """The runs' service commits each of its writes alone, and mends nothing at its next start."""
    real = Store.tx

    def tx(store: Store) -> AbstractContextManager[Any]:
        alone = sys._getframe(1).f_globals["__name__"] == service.__name__
        return nullcontext(store.db) if alone else real(store)

    patch.setattr(Store, "tx", tx)
    patch.setattr(Runs, "_mend_cards", lambda runs: None)
    patch.setattr(Runs, "_mend_goals", lambda runs: None)


def _not_finished(patch: pytest.MonkeyPatch) -> None:
    """A signature that was cut off after its run was done is asked of git alone, which knows no squash."""
    real = Runs.signed

    def signed(runs: Runs, card: Any) -> str | None:
        run = runs._table().get(card["args"]["run"])
        in_git = run is not None and runs._git().merged(Path(run.place["repo"]), run.place["head"], "main")
        return real(runs, card) if in_git else None

    patch.setattr(Runs, "signed", signed)
    patch.setattr(Runs, "_mend_cards", lambda runs: None)


def _still_noted(patch: pytest.MonkeyPatch) -> None:
    """The next start removes the copies it finds on disk, and no other."""
    real = Runs._drop_merged
    patch.setattr(Runs, "_drop_merged", lambda runs, run, died=False: real(runs, run))


#: What a death once left behind: the events before it, the one it comes in, what is done after, and the fix
#: undone.
LEFT: dict[str, tuple[tuple[str, ...], str, tuple[str, ...], Callable[[pytest.MonkeyPatch], None]]] = {
    "a goal that runs for ever, with no run": ((), "start g1", (), _one_by_one),
    "a goal that runs for ever, its run waiting": (("start g1",), "end g1: well", (), _one_by_one),
    "a goal that runs for ever, its run failed": (("start g1",), "end g1: wrong", (), _one_by_one),
    "a goal that runs for ever, its run stopped": (("start g1",), "stop g1 at once", (), _one_by_one),
    "two cards for one run": (("start g1",), "end g1: in both", (), _one_by_one),
    "a goal in review, its run declined": (("start g1", "end g1: well"), "decline g1", (), _one_by_one),
    "a card for a run that is done": (
        (*TWO_WAITING, "the person squashes g2 in"),
        "sign g2",
        (),
        _not_finished,
    ),
    "a signature refused for a copy that is gone": (
        ("start g1", "end g1: well", "the person commits"),
        "sign g1",
        ("sign g1",),
        _still_noted,
    ),
}


def _dies_in(world: RunsWorld, event: str, then: tuple[str, ...]) -> int:
    """The app dies before each write of `event` but the first, each time from the same state, and what can
    still be done of `then` is done. How many deaths that were."""
    here, deaths = world.save(), [one for one in world.events() if one.startswith(f"{event}; the app dies")]
    for death in deaths:
        world.load(here)
        replay(world, (death,))
        replay(world, [one for one in then if one in world.events()])
    return len(deaths)


@pytest.mark.parametrize("left", LEFT)
def test_a_death_leaves_nothing_behind(made: World, monkeypatch: pytest.MonkeyPatch, left: str) -> None:
    before, event, then, undone = LEFT[left]
    assert _dies_in(made(*before, deaths=True), event, then) >= 1
    undone(monkeypatch)
    with pytest.raises(Broken) as broken:
        _dies_in(made(*before, deaths=True), event, then)
    assert broken.value.rule == (kit.CODE if undone is _still_noted else kit.STANDS)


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
