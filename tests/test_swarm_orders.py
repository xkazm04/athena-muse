"""Every short order of what can happen to a swarm (`swarm_kit.SwarmWorld`), the rules looked at after each
event; the same with a bug put in for each rule; and whole swarms by chance, from fresh seeds each time."""

from __future__ import annotations

import os
import random
import types
from collections.abc import Callable, Iterator, Sequence
from contextlib import AbstractContextManager
from pathlib import Path
from typing import Any

import pytest

import swarm_kit as kit
from athena.swarm import conductor, judge, moves, row
from athena.swarm.conductor import Conductor
from athena.swarm.store import ACTIVE, LIVE, Kept
from orders_kit import Found, explore, held, planted
from runs_orders_kit import BOTH
from swarm_kit import SwarmWorld, after, piece, planned, swarm_world

#: How many events longer than the gate's the cut walks get, and how many swarms by chance are played.
DEEPER = int(os.environ.get("ATHENA_ORDERS_DEPTH", "0"))
CHANCES = int(os.environ.get("ATHENA_SWARMS", "6"))
GIVE, LOOK = "she gives work out", "she looks at work"
#: The first tests are in: three pieces are left, two agents work at once.
FIRST = (GIVE, GIVE, "t1 1 ends: well", LOOK)
#: Both tests are in: two builds are left that write one file.
RED = (*FIRST, "t2 1 ends: well", LOOK)
SMALL: dict[str, Any] = {"rounds": 1, "limits": {"tries_max": 5}}

World = Callable[..., SwarmWorld]


@pytest.fixture
def made(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[World]:
    """Opens a world with the events given behind it."""
    opened: list[AbstractContextManager[SwarmWorld]] = []

    def make(*events: str, ends: Sequence[str] = ("well", "wrong", "lost"), **more: Any) -> SwarmWorld:
        """`ends`: how an agent may end from here on."""
        one = swarm_world(tmp_path / f"world{len(opened)}", monkeypatch, **more)
        opened.append(one)
        world = after(one.__enter__(), *events)
        world.ends = ends
        return world

    yield make
    for one in reversed(opened):
        one.__exit__(None, None, None)


def walk(world: SwarmWorld, depth: int) -> Found:
    found = explore(world, depth=depth + DEEPER)
    print(found, dict(found.reached))
    return found


def whole(world: SwarmWorld) -> Found:
    """To the end of every order: nothing is left out."""
    found = walk(world, 60)
    assert found.verdict == "whole", str(found)
    return found


# --- the walks ----------------------------------------------------------------------------------------------


def test_every_order_of_ends_and_losses(made: World) -> None:
    world = made(
        *FIRST, ends=("well", "lost"), stops=False, closes=False, late=False, chapters=False, **SMALL
    )
    held(whole(world), kit.SIDE_BY_SIDE, kit.LOST, kit.HANDED, kit.PART, kit.WAITS)


def test_every_order_with_a_stop(made: World) -> None:
    world = made(*FIRST, ends=("well",), closes=False, late=False, chapters=False, **SMALL)
    held(whole(world), kit.SIDE_BY_SIDE, kit.HANDED, kit.PART, kit.NOTHING)


def test_every_order_with_restarts(made: World) -> None:
    world = made(*RED, ends=("well",), stops=False, late=False, chapters=False, **SMALL)
    held(whole(world), kit.RESTARTED, kit.HANDED, kit.PART)


def test_every_order_of_work_that_fails(made: World) -> None:
    world = made(*RED, ends=("well", "wrong"), closes=False, late=False, chapters=False, **SMALL)
    held(whole(world), kit.SENT_BACK, kit.THOUGHT, kit.ASKED, kit.LEFT_OUT, kit.HANDED, kit.PART)


def test_every_order_when_a_piece_is_left_out(made: World) -> None:
    """She drops the first build, and what comes after it goes with it, whatever its agents are doing."""
    pieces = planned(piece("t1", 1), piece("b1", 1, "t1"), piece("t2", 2), piece("b2", 2, "t2", "b1"))
    drop = {"do": "drop", "why": "It is not worth it."}
    more = {"stops": False, "closes": False, "late": False, "chapters": False, "ends": ("well", "wrong")}
    world = made(GIVE, "t1 1 ends: well", LOOK, plan=pieces, thought=drop, **more, **SMALL)
    held(whole(world), kit.SIDE_BY_SIDE, kit.THOUGHT, kit.LEFT_OUT, kit.HANDED, kit.PART)


def test_everything_at_once(made: World) -> None:
    held(walk(made(*FIRST, away=True, **SMALL), 3), kit.TWICE, kit.LOST, kit.RESTARTED, kit.SENT_BACK)


def test_lost_agents_that_are_heard_of_again(made: World) -> None:
    world = made(*FIRST, GIVE, ends=("lost", "well"), stops=False, closes=False, answers=False, **SMALL)
    held(walk(world, 6), kit.LOST, kit.CAME_BACK, kit.TOO_LATE, kit.TWICE)


#: Three builds that write their tests themselves and wait for nobody.
FREE = planned(*(piece(f"b{n}", min(n, 2), area=[f"tests/test_b{n}.py"]) for n in (1, 2, 3)))
SIDES: dict[str, Any] = {"plan": FREE, "beside": True, "workers": 3, "late": False, "chapters": False}


def test_every_order_of_builds_that_go_in_together(made: World) -> None:
    more = {"ends": ("well", "wrong"), "answers": False, "rounds": 1}
    world = made(GIVE, GIVE, GIVE, stops=False, closes=False, **more, **SIDES)
    held(whole(world), kit.TOGETHER, kit.SENT_BACK, kit.THOUGHT, kit.HANDED)


def test_a_stop_and_a_restart_while_several_go_in_together(made: World) -> None:
    ends = [f"b{n} 1 ends: well" for n in (1, 2, 3)]
    held(walk(made(GIVE, GIVE, GIVE, *ends, looks=True, rounds=1, **SIDES), 4), kit.TOGETHER, kit.CUT_SHORT)


def test_the_app_dies_while_several_go_in_together(made: World) -> None:
    ends = [f"b{n} 1 ends: well" for n in (1, 2, 3)]
    held(walk(made(GIVE, GIVE, GIVE, *ends, deaths=True, rounds=1, **SIDES), 4), kit.TOGETHER)


def test_a_paired_computer_works_on_through_a_restart(made: World) -> None:
    world = made(
        *FIRST, away=True, workers=1, ends=("well",), stops=False, late=False, chapters=False, **SMALL
    )
    held(walk(world, 7), kit.SIDE_BY_SIDE, kit.RESTARTED)


def test_anything_while_she_looks_at_work(made: World) -> None:
    held(walk(made(*FIRST, looks=True, **SMALL), 3), kit.CUT_SHORT, kit.LOOK, kit.RESTARTED)


def test_the_app_dies_between_two_writes(made: World) -> None:
    world = made(*RED, GIVE, "b1 1 ends: well", deaths=True, ends=("well",), late=False, **SMALL)
    held(walk(world, 3), kit.LOOK)


def test_the_app_dies_while_chapters_are_handed_over(made: World) -> None:
    world = made(
        *RED, GIVE, "b1 1 ends: well", LOOK, GIVE, "b2 1 ends: well", LOOK, LOOK, deaths=True, **SMALL
    )
    held(walk(world, 4), kit.HANDED)


def test_chapters_are_signed_and_declined_in_every_order(made: World) -> None:
    handed = (GIVE, "b1 1 ends: well", LOOK, GIVE, "b2 1 ends: well", LOOK, LOOK, LOOK, LOOK, LOOK, LOOK)
    world = made(*RED, *handed, **SMALL)
    assert world.swarm().status == "handed_over"
    held(whole(world), kit.HANDED)


# --- two orders that come to one state ----------------------------------------------------------------------


def test_two_states_with_one_key_go_on_alike(made: World) -> None:
    """A walk leaves out a state whose key it has met, so a key must tell all that a later event reads."""
    world = made(*FIRST, away=True, **SMALL)
    firsts: dict[Any, Any] = {world.key(): world.save()}
    pairs, waiting = [], [world.save()]
    for _ in range(3):
        waiting, now = [], waiting
        for saved in now:
            world.load(saved)
            for event in list(world.events()):
                world.load(saved)
                world.do(event)
                key, state = world.key(), world.save()
                if key in firsts:
                    pairs.append((firsts[key], state))
                else:
                    firsts[key] = state
                    waiting.append(state)
    assert len(pairs) > 40
    for one, other in random.Random(1).sample(pairs, 12 if not DEEPER else len(pairs)):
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


# --- a bug for each rule ------------------------------------------------------------------------------------


def _twice(patch: pytest.MonkeyPatch) -> None:
    """The desk joins, and does it once more as if it did not know."""
    real = Conductor._take_in

    def again(self: Conductor, *args: Any) -> None:
        real(self, *args)
        with_row = self.get(args[0].id)
        if with_row.status in LIVE:
            real(self, *args)

    patch.setattr(Conductor, "_take_in", again)


def _double_join(patch: pytest.MonkeyPatch) -> None:
    """And the row is not asked whether the piece is still to be judged."""
    _twice(patch)
    patch.setattr(row, "goes_on", lambda kept, was, pid: kept.piece(pid))


def _never_given_back(patch: pytest.MonkeyPatch) -> None:
    """What was set aside for an agent that is lost stays set aside."""
    real = Kept.used

    def used(kept: Kept) -> Any:
        lost = [t["id"] for p in kept.pieces for t in p["tries"] if t["status"] == "lost"]
        out = real(kept)
        out["held"] += sum(kept.held[tid]["share"] for tid in lost)
        return out

    patch.setattr(Kept, "used", used)


def _late_result_taken(patch: pytest.MonkeyPatch) -> None:
    """A lost agent's result is judged whatever became of its piece."""
    patch.setattr(row, "is_open", lambda kept, piece: kept.status in LIVE)
    real = row.round_over

    def over(kept: Kept, of: Any) -> None:
        if of["status"] == "joined":
            of["status"] = "waiting"
        real(kept, of)

    patch.setattr(row, "round_over", over)
    hear = row.hear

    def heard(kept: Kept, tid: str, what: Any, started: bool) -> None:
        hear(kept, tid, what, started)
        found = kept.found(tid)
        if found is not None and found[0]["status"] == "joined" and not isinstance(what, str):
            over(kept, found[0])

    patch.setattr(row, "hear", heard)


def _areas_meet(patch: pytest.MonkeyPatch) -> None:
    patch.setattr(moves, "areas", types.SimpleNamespace(overlap=lambda *_: False))


def _green_tests_taken(patch: pytest.MonkeyPatch) -> None:
    patch.setattr(judge, "fails", lambda sight, commit, command: (sight.run(commit, [command])[0], None))


def _tests_as_the_worker_left_them(patch: pytest.MonkeyPatch) -> None:
    """The tests' files are not put back."""
    real = judge.taken
    patch.setattr(
        judge, "taken", lambda git, top, base, head, tests, words: real(git, top, base, head, (), words)
    )


def _anything_outside(patch: pytest.MonkeyPatch) -> None:
    """A file outside the piece's area is nobody's, whoever holds it."""
    patch.setattr(row, "nobodys", lambda *_: True)


def _worker_edits_a_test(patch: pytest.MonkeyPatch) -> None:
    _tests_as_the_worker_left_them(patch)
    _anything_outside(patch)


def _runs_beside_it(patch: pytest.MonkeyPatch) -> None:
    """Its project does not know that a swarm holds it, nor does this computer that one goes."""
    patch.setattr(Conductor, "holds", lambda self, space_id: False)
    patch.setattr(Conductor, "going", lambda self: False)


def _tries_not_counted(patch: pytest.MonkeyPatch) -> None:
    real = conductor.next_moves
    patch.setattr(
        conductor,
        "next_moves",
        lambda s: real(types.SimpleNamespace(**{**vars(s), "used": {**s.used, "tries": 0}})),  # type: ignore[arg-type]
    )


def _branch_left_behind(patch: pytest.MonkeyPatch) -> None:
    patch.setattr(Conductor, "_ref", lambda *_: None)


def _agents_left_working(patch: pytest.MonkeyPatch) -> None:
    patch.setattr(Conductor, "_stop_try", lambda *_: None)


def _goal_forgotten(patch: pytest.MonkeyPatch) -> None:
    patch.setattr(Conductor, "_goal", lambda *_: None)


def _stands_still(patch: pytest.MonkeyPatch) -> None:
    """A limit that is used up ends nothing and says nothing."""
    patch.setattr(Conductor, "_stands", lambda *_: False)


def _red_chapter(patch: pytest.MonkeyPatch) -> None:
    """Work goes in whatever its tests say, and a chapter is handed over whatever they say."""
    patch.setattr(judge, "passes", lambda sight, commit, commands: (sight.run(commit, commands)[0], None))
    real = Conductor._whole
    patch.setattr(Conductor, "_whole", lambda self, *args: (real(self, *args)[0], []))


#: Two builds that share nothing, and four tries used of the four that were allowed.
APART = planned(piece("t1", 1), piece("b1", 1, "t1"), piece("t2", 2), piece("b2", 2, "t2"))
FOUR = (GIVE, GIVE, "t1 1 ends: lost", "t2 1 ends: lost", GIVE, GIVE)

FAULTS: list[tuple[Callable[[pytest.MonkeyPatch], None], str, tuple[str, ...], int, dict[str, Any]]] = [
    (_double_join, kit.ONCE, FIRST, 4, {}),
    (_never_given_back, kit.SET_ASIDE, FIRST, 4, {"ends": ("lost",)}),
    (_late_result_taken, kit.SETTLED, (*RED, GIVE), 8, {"plan": APART, "stops": False, "closes": False}),
    (_areas_meet, kit.APART, FIRST, 6, {}),
    (_green_tests_taken, kit.RED, (), 5, {"ends": ("passes already",)}),
    (_worker_edits_a_test, kit.KEPT, FIRST, 5, {"ends": ("changes its test",)}),
    (_runs_beside_it, kit.ALONE, FIRST, 2, {}),
    (_tries_not_counted, kit.WITHIN, FOUR, 3, {"ends": ("lost",), "limits": {"tries_max": 4}}),
    (_branch_left_behind, kit.BRANCH, (GIVE, GIVE, "t1 1 ends: well"), 2, {}),
    (_agents_left_working, kit.OVER, (GIVE,), 2, {}),
    (_goal_forgotten, kit.GOAL, FIRST, 3, {}),
    (_stands_still, kit.GOES_ON, FOUR, 5, {"ends": ("lost",), "limits": {"tries_max": 4}}),
    (_red_chapter, kit.CHAPTERS, (*RED, GIVE), 9, {"ends": ("wrong",), "closes": False, "late": False}),
]  # fmt: skip


@pytest.mark.parametrize(
    ("fault", "rule", "start", "depth", "more"), FAULTS, ids=lambda one: getattr(one, "__name__", "")
)
def test_a_bug_breaks_its_rule(
    made: World,
    monkeypatch: pytest.MonkeyPatch,
    fault: Callable[[pytest.MonkeyPatch], None],
    rule: str,
    start: tuple[str, ...],
    depth: int,
    more: dict[str, Any],
) -> None:
    world = made(*start, **{**SMALL, **more})
    with monkeypatch.context() as patch:
        fault(patch)
        print(planted(fault.__name__, lambda: explore(world, depth=depth), rule))


@pytest.mark.parametrize("wall", [_twice, _tests_as_the_worker_left_them, _anything_outside])
def test_one_wall_alone_still_holds(
    made: World, monkeypatch: pytest.MonkeyPatch, wall: Callable[[pytest.MonkeyPatch], None]
) -> None:
    """Asked twice, a join is one; and of the two walls round a test's file either is enough."""
    world = made(*FIRST, ends=("well", "changes its test"), closes=False, stops=False, late=False, **SMALL)
    with monkeypatch.context() as patch:
        wall(patch)
        held(walk(world, 7))


# --- whole swarms by chance ---------------------------------------------------------------------------------


def _any_plan(dice: random.Random) -> dict[str, Any]:
    builds = dice.randint(2, 5)
    chapters = dice.randint(2, min(3, builds))
    at = sorted([*range(1, chapters + 1), *(dice.randint(1, chapters) for _ in range(builds - chapters))])
    pieces: list[dict[str, Any]] = []
    for n, chapter in enumerate(at, 1):
        after_ = [f"b{m}" for m in range(1, n) if dice.random() < 0.3]
        area = [f"src/b{n}", *([BOTH] if dice.random() < 0.4 else [])]
        pieces.append(piece(f"t{n}", chapter, *(a for a in after_ if dice.random() < 0.5)))
        pieces.append(
            piece(f"b{n}", chapter, f"t{n}", *after_, area=area, attempts=dice.choice((1, 1, 1, 2)))
        )
    dice.shuffle(pieces)
    return planned(*pieces, chapters=chapters)


def _any_thought(dice: random.Random) -> Callable[[str], dict[str, Any]]:
    def think(user: str) -> dict[str, Any]:
        name = user.split('"title": "', 1)[1].split('"', 1)[0]
        do = dice.choice(("again", "split", "add", "drop", "yardstick", "ask"))
        n = name[1:] + "9"
        where = f"src/{name}/b{n}.txt" if do == "split" else f"src/b{n}.txt"
        part = {"title": f"b{n}", "done_when": f"{where} says that b{n} is done", "area": [where]}
        return {"do": do, "why": "So it is.", "parts": [{**part, "tests": f"tests/test_b{n}.py"}]}

    return think


ENDS = (
    *("well",) * 9, "wrong", "nothing", "lost", "lost", "sloppy", "goes outside", "needs more", "clashes",
    "changes its test", "passes already", "does not load",
)  # fmt: skip


def _play(world: SwarmWorld, dice: random.Random) -> list[str]:
    """One swarm to its end and its chapters after it; what happened."""
    told = world.told

    def let(event: str) -> None:
        told.append(event)
        world.do(event)
        world.check()

    for _ in range(dice.randint(20, 200)):
        can = world.events()
        steps = [e for e in can if e in (GIVE, LOOK)]
        works = [e for e in can if " ends: " in e]
        rare = [e for e in can if e not in steps and e not in works]
        if dice.random() < 0.9:
            rare = [e for e in rare if not e.startswith("stop ")]
        chance = dice.random()
        if world.swarm().status not in LIVE:
            break
        if chance < 0.05:
            world.time += dice.choice((30, 600))
        elif chance < 0.06 or world.used > 90:
            world.used = dice.choice((95.0, 10.0, 10.0, 10.0))
        elif chance < 0.08:
            world.bench.breaks = not world.bench.breaks
        elif chance < 0.2 and rare:
            let(dice.choice(rare))
        elif chance < 0.5 and works:
            let(dice.choice(works))
        else:
            let(dice.choice(steps))
    world.used, world.bench.breaks = 10.0, False
    for _ in range(400):  # from here on nothing stands in its way
        if (kept := world.swarm()).status not in LIVE:
            break
        world.time += 31
        can = world.events()
        works = [e for e in can if e.endswith(" ends: well")]
        answers = [e for e in can if e.startswith("answer: ")]
        for event in [*answers[-1:], *works[:1], GIVE, LOOK]:
            if event in world.events():
                let(event)
    assert (kept := world.swarm()).status not in LIVE, (
        f"it never ended: {kept.status} {kept.body.get('reason')}"
    )
    assert not [t for p in kept.pieces for t in p["tries"] if t["status"] in ACTIVE and not t.get("joined")]
    while can := [e for e in world.events() if e.startswith(("sign ", "decline "))]:
        let(dice.choice(can))
    return told


@pytest.mark.parametrize("n", range(CHANCES))
def test_swarms_by_chance(made: World, n: int) -> None:
    seed = (
        int(os.environ.get("ATHENA_SWARM_SEED", "0")) + n
        if "ATHENA_SWARM_SEED" in os.environ
        else random.SystemRandom().randrange(10**9)
    )
    dice = random.Random(seed)
    print("seed", seed)
    pieces = _any_plan(dice)
    agents = sum(p["attempts"] for p in pieces["pieces"])
    world = made(
        plan=pieces,
        thought=_any_thought(dice),
        workers=dice.randint(1, 3),
        rounds=dice.randint(1, 3),
        away=dice.random() < 0.4,
        tidies=dice.random() < 0.5,
        ends=tuple(dict.fromkeys(ENDS)),
        limits={
            "tries_max": dice.randint(agents, agents * 3),
            "minutes_max": dice.choice((60, 480)),
            "tokens_max": dice.choice((1, 5, 20)) * 1_000_000,
        },
    )
    world.model.tokens = (dice.choice((0, 1000)), 10)
    world.ends = [dice.choice(ENDS) for _ in range(4)] + ["well"]
    try:
        told = _play(world, dice)
    except BaseException:
        print("\n".join(world.told[-40:]), kit.brief(world.swarm()), sep="\n")
        raise
    print(world.swarm().status, len(told), "events;", *sorted(set(world.met())), sep=" | ")
