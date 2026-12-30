"""A swarm's plan and what starts from it (`athena.swarm.plan`, `moves`): rules alone, nothing runs."""

from __future__ import annotations

import random
from pathlib import Path
from typing import Any

import pytest

from athena.contracts import Goal, SwarmPiece
from athena.errors import ApiError
from athena.openwork.reader import Repo
from athena.runs import reading
from athena.swarm import areas, plan, replan
from athena.swarm.moves import State, next_moves
from athena.swarm.store import Kept
from swarm_kit import PLAN, piece, planned

GOAL: Goal = {"id": "g1", "priority": "p1", "title": "Say it", "done_when": "it is said", "status": "queued"}


def read(raw: dict[str, Any]) -> plan.Plan:
    found = plan.read(raw, "The goal")
    assert found is not None
    return found


def codes(raw: dict[str, Any], most: int = 3) -> list[str]:
    found = read(raw)
    return [
        str(w.code["code"]).removeprefix("swarms.plan.")
        for w in plan.faults(found.pieces, found.chapters, most)
    ]


def test_a_plan_that_keeps_the_rules_has_no_fault() -> None:
    assert codes(PLAN) == []


@pytest.mark.parametrize(
    ("pieces", "fault"),
    [
        ((piece("b1", 1), piece("t2", 2), piece("b2", 2, "t2")), "no_tests"),
        ((piece("t1", 1, "b1"), piece("b1", 1, "t1"), piece("t2", 2), piece("b2", 2, "t2")), "round"),
        ((piece("t1", 1), piece("b1", 1, "t1"), piece("b2", 2, "t1")), "whose_tests"),
        ((piece("t1", 1), piece("b1", 1, "t1", "b2"), piece("t2", 2), piece("b2", 2, "t2")), "after_later"),
        ((piece("t1", 1), piece("b1", 1, "t1", "b7"), piece("t2", 2), piece("b2", 2, "t2")), "after"),
        ((piece("t1", 1), piece("b1", 1, "t1"), piece("t2", 2)), "chapter_empty"),
        (
            (piece("t1", 1), piece("b1", 1, "t1", attempts=4), piece("t2", 2), piece("b2", 2, "t2")),
            "attempts",
        ),
        ((piece("t1", 1), piece("b1", 5, "t1"), piece("t2", 2), piece("b2", 2, "t2")), "chapter"),
    ],
)
def test_what_is_wrong_with_a_plan_is_named(pieces: tuple[dict[str, Any], ...], fault: str) -> None:
    assert fault in codes(planned(*pieces))


@pytest.mark.parametrize("chapters", [1, 7])
def test_a_plan_has_two_to_six_chapters(chapters: int) -> None:
    pieces = [p for n in range(1, chapters + 1) for p in (piece(f"t{n}", n), piece(f"b{n}", n, f"t{n}"))]
    assert codes(planned(*pieces, chapters=chapters)) == ["chapters"]


@pytest.mark.parametrize(
    "path",
    ["../other", "/etc", "C:\\Windows", "src/../../x", ".git/hooks", "a/.GIT/config", "", "a:b", "src/*"],
)
def test_an_area_lies_inside_the_repository(path: str) -> None:
    assert areas.area_of(path) is None
    assert "area" in codes(planned(*({**p, "area": [path]} for p in PLAN["pieces"])))


def test_areas_meet_where_a_file_could_be_in_both() -> None:
    assert areas.overlap(["src/a"], ["src/a/b.py"]) and areas.overlap(["SRC/A.py"], ["src/a.py"])
    assert not areas.overlap(["src/a"], ["src/ab.py"])
    assert areas.within("src/a/b.py", ["src/a"]) and not areas.within("src/ab.py", ["src/a"])


def test_a_test_file_goes_into_a_command_only_under_a_plain_name() -> None:
    assert plan.runnable("tests/test_a.py")
    for name in (
        "tests/a b.py",
        "tests/a;rm.py",
        "-x.py",
        "tests/$(x).py",
        "../a.py",
        "tests/a&b.py",
        "`x`.py",
    ):
        assert not plan.runnable(name), name


def test_the_way_that_runs_a_file_is_found_by_its_ending() -> None:
    ways = ["uv run pytest -q {files}", "npx vitest run {files}", "bin/check {files}"]
    assert plan.fitting(ways, ["tests/test_a.py"]) == ways[0]
    assert plan.fitting(ways, ["src/a.test.tsx"]) == ways[1]
    assert plan.fitting(ways, ["tests/a.rb"]) == ways[2]  # the person's own word that it does
    assert plan.fitting(ways[:2], ["tests/a.rb"]) is None
    assert plan.command(ways[0], ["a.py", "b.py"]) == "uv run pytest -q a.py b.py"


def test_the_person_names_a_command_that_has_a_place_for_files() -> None:
    assert plan.test_with_from(["pytest  -q {files}"]) == ["pytest -q {files}"]
    with pytest.raises(ApiError):
        plan.test_with_from(["pytest -q"])


def test_the_scripted_plan_keeps_the_rules_and_says_simulated() -> None:
    for files, ways in (
        (["src/a.py", "README.md"], ["pytest -q {files}"]),
        (["lib/a.js"], ["node --test {files}"]),
        ([], []),
    ):
        drafted = plan.by_rule(plan.Asked(GOAL, None, files, Repo(root=None), ways, 3))  # type: ignore[arg-type]
        assert plan.faults(drafted.pieces, drafted.chapters, 3) == []
        assert "Simulated" in drafted.title and all("Simulated" in c["title"] for c in drafted.chapters)


def test_why_one_agent_would_do_is_kept_only_where_the_planner_says_so() -> None:
    why = "One sitting is enough."
    assert read({**PLAN, "one_agent": True, "why": why}).alone == why
    for other in (
        {},
        {"one_agent": False, "why": why},
        {"one_agent": "true", "why": why},
        {"one_agent": True},
    ):
        assert read({**PLAN, **other}).alone == ""


def test_the_plans_shape_says_when_one_agent_would_do() -> None:
    """The four rows are plans of real swarms, and what each of them needs before it."""
    for after, words in (
        ({"a": ""}, "swarms.alone.one_part"),
        ({"core": "", "store": "core", "tools": "store", "pages": "store"}, "swarms.alone.in_a_row"),
        ({"a": "", "b": "a", "c": "b", "d": "c", "e": "d", "f": "d"}, "swarms.alone.in_a_row"),
        ({"a": "", "b": "", "c": "a", "d": "b"}, None),
    ):
        pieces = [
            {**plan.piece(key, "build", key, "x", ["src"], [n for n in needs.split() if n], 1, "c1")}
            for key, needs in after.items()
        ]
        said = plan.one_would_do(plan.Plan("t", pieces, []))  # type: ignore[arg-type]
        assert (said.code["code"] if words else said) == (words or "")  # type: ignore[union-attr,index]


def test_a_long_listing_is_cut_by_folders_and_names_no_secret() -> None:
    files = [f"src/part{n}/file{m}.py" for n in range(20) for m in range(20)] + [".env", "README.md"]
    told = reading.listing(files, 50)
    assert "src/part3/ (20 files)" in told and "README.md" in told and ".env" not in told
    assert len(told.splitlines()) <= 50


def test_a_file_the_goal_names_is_read_with_it(tmp_path: Path) -> None:
    held = {
        "docs/plan.md": "Three parts.\npassword = hunter2hunter2",
        "plan.md": "Another.",
        "secrets/key.md": "x",
    }
    for name, text in held.items():
        (tmp_path / name).parent.mkdir(exist_ok=True)
        (tmp_path / name).write_text(text, encoding="utf-8")
    goal: Goal = {**GOAL, "done_when": "It is as docs/plan.md and secrets/key.md say, and gone/away.md."}
    named = plan.named_in(goal, [*held, "gone/away.md"], tmp_path.resolve())
    assert [path for path, _ in named] == ["docs/plan.md"]
    assert "Three parts." in named[0][1] and "hunter2" not in named[0][1]
    (tmp_path / "docs/plan.md").write_text("x" * (plan.NAMED_BYTES + 1), encoding="utf-8")
    assert plan.named_in(goal, list(held), tmp_path.resolve()) == []


def test_nothing_the_person_sends_makes_a_piece_look_done() -> None:
    raw = {**read(PLAN).pieces[0], "status": "joined", "tries": [{"id": "x"}], "id": ""}
    made = plan.pieces_from([raw], [])
    assert made[0]["status"] == "waiting" and made[0]["tries"] == []


def test_limits_stay_in_their_range() -> None:
    pieces = read(PLAN).pieces
    good = {"workers": 2, "tokens_max": 5_000_000, "minutes_max": 60, "tries_max": 6}
    assert plan.limits_from(good, pieces, 3) == good
    for key, value in (
        ("tries_max", 3),
        ("tries_max", 13),
        ("workers", 99),
        ("tokens_max", 1),
        ("minutes_max", -1),
        ("workers", True),
    ):
        with pytest.raises(ApiError):
            plan.limits_from({**good, key: value}, pieces, 3)


# --- what starts now ----------------------------------------------------------------------------------------


def _state(dice: random.Random) -> State:
    pieces: list[SwarmPiece] = []
    for n in range(dice.randint(1, 7)):
        area = [f"src/{dice.choice('abc')}"] if dice.random() < 0.7 else [f"src/{dice.choice('abc')}/x.py"]
        one = plan.piece(
            f"p{n}",
            "build",
            f"p{n}",
            "done",
            area,
            [p["id"] for p in pieces if dice.random() < 0.2],
            dice.randint(1, 3),
            "c",
        )
        one["status"] = dice.choice(
            ("waiting", "waiting", "waiting", "working", "judging", "joined", "dropped", "asking")
        )
        pieces.append(one)
    limits = {"workers": 3, "tokens_max": 1000, "minutes_max": 60, "tries_max": 12}
    used = {
        "tokens": dice.randint(0, 900),
        "held": dice.choice((0, 100)),
        "minutes": dice.randint(0, 65),
        "tries": dice.randint(0, 12),
    }
    free = {"": dice.randint(0, 3), "peer": dice.randint(0, 2)}
    return State(pieces, limits, used, free, dice.choice((50, 100, 400)))  # type: ignore[arg-type]


def test_whatever_the_state_what_starts_keeps_every_limit() -> None:
    dice, started, held = random.Random(7), 0, set()
    for _ in range(4000):
        state = _state(dice)
        found = next_moves(state)
        by_id = {p["id"]: p for p in state.pieces}
        agents = [device for move in found.now for device in move.devices]
        started += len(agents)
        held.add(found.held)
        assert all(agents.count(device) <= n for device, n in state.free.items())
        assert state.used["tries"] + len(agents) <= max(state.limits["tries_max"], state.used["tries"])
        spent = state.used["tokens"] + state.used["held"]
        assert not agents or spent + len(agents) * state.share <= state.limits["tokens_max"]
        assert not agents or state.used["minutes"] < state.limits["minutes_max"]
        taken = [p["area"] for p in state.pieces if p["status"] in ("working", "judging")]
        for move in found.now:
            one = by_id[move.piece]
            assert one["status"] == "waiting" and all(by_id[a]["status"] == "joined" for a in one["after"])
            assert not any(areas.overlap(one["area"], area) for area in taken)
            assert 1 <= len(move.devices) <= one["attempts"]
            taken.append(one["area"])
    assert started > 500 and held == {"", "tokens_max", "minutes_max", "tries_max", "room"}


def test_a_piece_for_three_waits_for_its_places_and_is_not_passed_by() -> None:
    many = plan.piece("many", "build", "many", "x", ["a"], [], 3, "c")
    one = plan.piece("one", "build", "one", "x", ["b"], [], 1, "c")
    at_work = {**plan.piece("busy", "build", "busy", "x", ["d"], [], 1, "c"), "status": "working"}
    limits = {"workers": 3, "tokens_max": 1000, "minutes_max": 60, "tries_max": 12}
    used = {"tokens": 0, "held": 0, "minutes": 0, "tries": 0}
    found = next_moves(State([many, one, at_work], limits, used, {"": 2}, 10))  # type: ignore[list-item, arg-type]
    assert found.now == () and found.held == "room"
    alone = next_moves(State([many, one], limits, used, {"": 2}, 10))  # type: ignore[arg-type]
    assert [len(m.devices) for m in alone.now] == [2]  # nobody else to wait for: it takes what there is


# --- what she may change ------------------------------------------------------------------------------------


def _kept() -> Kept:
    drafted = read(PLAN)
    return Kept("s", "x", "working", "", {"pieces": drafted.pieces, "chapters": drafted.chapters}, {})


PART = {"title": "part", "done_when": "it is there", "area": ["src/b1.txt"], "tests": "tests/test_part.py"}


def test_a_part_in_front_is_a_split_inside_the_area_and_else_an_addition() -> None:
    kept = _kept()
    stuck = kept.pieces[1]
    for part, what in ((PART, "split"), ({**PART, "area": ["lib/new.txt"]}, "add")):
        made = replan.with_parts(kept, stuck, [part], 3)
        assert made is not None and made[0] == what
        tests, build, changed = made[1][1:4]
        assert (
            tests["kind"] == "yardstick"
            and build["after"] == [tests["id"]]
            and build["id"] in changed["after"]
        )
        assert plan.faults(made[1], kept.body["chapters"], 3, ()) == []


@pytest.mark.parametrize(
    "part",
    [{"title": "x"}, {**PART, "area": ["../x"]}, {**PART, "tests": "/etc/x.py"}, {**PART, "title": ""}],
)
def test_a_part_that_breaks_a_rule_changes_nothing(part: dict[str, Any]) -> None:
    kept = _kept()
    assert replan.with_parts(kept, kept.pieces[1], [part], 3) is None


def test_an_answer_that_names_no_change_asks_the_person() -> None:
    for raw in (None, [], {"do": "sign"}, {"do": 3}, "again"):
        assert replan.read(raw).do == "ask"
