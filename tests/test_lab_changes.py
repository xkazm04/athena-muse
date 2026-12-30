"""The one door a lab's design changes through (ADR 0101): each change stands or falls alone, nothing is
deleted, and taking rounds back gives exactly the design there was, over random rounds as well."""

from __future__ import annotations

import copy
import json
import os
import random
from collections import Counter
from typing import Any, get_args

import pytest

from athena.contracts import LAB_CHANGES_MAX, LabWhat
from athena.lab import changes as lab
from athena.lab.changes import Applied, Design
from athena.lab.waits import waiting

AREA = {"do": "area_add", "id": "a_fights", "name": "Fights", "about": "what happens in a storm"}


def point(key: str, name: str, area: str = "a_fights", **more: Any) -> dict[str, Any]:
    return {"do": "point_add", "id": key, "area": area, "name": name, "text": f"{name} decides it.", **more}


def link(a: str, b: str) -> dict[str, Any]:
    return {"do": "link", "point": a, "on": b, "why": "one needs the other"}


def clash(a: str, b: str, **more: Any) -> dict[str, Any]:
    return {"do": "clash", "a": a, "b": b, "why": "they do not fit", **more}


def start() -> Design:
    made = lab.apply(
        lab.empty(),
        [AREA, point("p_team", "Five fight"), point("p_oil", "Oil runs out"), link("p_team", "p_oil")],
        "answer",
        1,
    )
    assert not made.dropped
    return made.design


def what(made: Applied) -> dict[str, str]:
    return {c["id"]: c["what"] for c in made.changed}


def test_one_bad_change_does_not_lose_the_others_and_says_why() -> None:
    made = lab.apply(
        start(),
        [
            point("p_x", "In a missing area", "a_nowhere"),
            {"do": "explode"},
            "words",
            point("p_y", "It stands"),
        ],
        "answer",
        2,
    )
    assert [d["why"] for d in made.dropped] == [
        "there is no area a_nowhere",
        "no change is called explode",
        "it is not a change",
    ]
    assert what(made) == {"p_y": "new"}


def test_the_design_it_was_given_is_left_alone() -> None:
    design = start()
    was = copy.deepcopy(design)
    lab.apply(design, [{"do": "point_out", "id": "p_oil", "why": "no oil"}], "words", 2)
    assert design == was


def test_what_rested_on_something_taken_out_is_shaken_and_nothing_is_deleted() -> None:
    made = lab.apply(start(), [{"do": "point_out", "id": "p_oil", "why": "no oil"}], "words", 2)
    assert what(made) == {"p_oil": "out", "p_team": "shaken"}
    assert made.design["points"]["p_oil"]["state"] == "out"
    assert made.design["points"]["p_oil"]["why"] == "no oil"


def test_an_area_takes_its_points_out_with_it_and_leaves_the_sentence() -> None:
    ordered = lab.apply(
        start(),
        [
            {"do": "area_add", "id": "a_home", "name": "Home", "about": "where they rest"},
            {
                "do": "order",
                "sentence": [
                    {"words": "Keepers fight", "areas": ["a_fights"]},
                    {"words": "and come home", "areas": ["a_home"]},
                ],
                "under": [],
            },
        ],
        "answer",
        2,
    )
    assert not ordered.dropped
    made = lab.apply(ordered.design, [{"do": "area_out", "id": "a_fights", "why": "peace"}], "words", 3)
    assert {k for k, w in what(made).items() if w == "out"} == {"a_fights", "p_team", "p_oil"}
    assert made.design["order"]["sentence"] == [{"words": "and come home", "areas": ["a_home"]}]


def test_a_new_area_gets_a_place_once_the_cards_are_ordered() -> None:
    def add(key: str, **more: Any) -> dict[str, Any]:
        return {"do": "area_add", "id": key, "name": key[2:].title(), "about": "something", **more}

    order = {
        "do": "order",
        "sentence": [{"words": "One", "areas": ["a_one"]}, {"words": "two", "areas": ["a_two"]}],
        "under": ["a_money"],
    }
    made = lab.apply(lab.empty(), [add("a_one"), add("a_two"), add("a_money"), order], "answer", 1)
    made = lab.apply(
        made.design,
        [add("a_beside", beside="a_one"), add("a_law", beside="a_money"), add("a_last")],
        "words",
        2,
    )
    assert not made.dropped
    assert made.design["order"] == {
        "sentence": [
            {"words": "One", "areas": ["a_one", "a_beside"]},
            {"words": "two", "areas": ["a_two"]},
        ],
        "under": ["a_money", "a_law", "a_last"],
    }


def test_an_order_that_forgets_an_area_still_shows_it() -> None:
    design = lab.apply(
        start(),
        [
            {"do": "area_add", "id": "a_home", "name": "Home", "about": "rest"},
            {"do": "area_add", "id": "a_shop", "name": "Shop", "about": "money"},
        ],
        "answer",
        2,
    ).design
    order = {
        "do": "order",
        "sentence": [{"words": "Fight", "areas": ["a_fights"]}, {"words": "rest", "areas": ["a_home"]}],
        "under": [],
    }
    made = lab.apply(design, [order], "answer", 3)
    assert made.design["order"]["under"] == ["a_shop"]
    tied = [
        {
            "do": "point_add",
            "id": "p_harpoons",
            "area": "a_shop",
            "name": "Harpoons are sold",
            "text": "One.",
        },
        {"do": "link", "point": "p_harpoons", "on": "p_oil", "why": "oil keeps them from rust"},
    ]
    shop = lab.apply(design, [*tied, order], "answer", 3).design["order"]
    assert shop["sentence"][0]["areas"] == ["a_fights", "a_shop"] and shop["under"] == []
    twice = {**order, "under": ["a_home"]}
    assert lab.apply(design, [twice], "answer", 3).dropped[0]["why"] == "a_home stands in two places"


def test_a_draft_only_adds_and_rests_on_what_is_kept() -> None:
    made = lab.apply(
        start(),
        [
            point("p_new", "A draft"),
            link("p_new", "p_team"),
            point("p_other", "Another draft"),
            link("p_other", "p_new"),
            {"do": "point_out", "id": "p_oil", "why": "I would not"},
            {"do": "point_change", "id": "p_team", "text": "Six fight."},
        ],
        "draft",
        2,
    )
    assert what(made) == {"p_new": "new", "p_other": "new"}
    assert made.design["points"]["p_new"]["state"] == "draft"
    assert [d["why"] for d in made.dropped] == [
        "a draft rests on what is kept, never on another draft",
        "a draft never changes what is kept",
        "a draft never changes what is kept",
    ]


def test_her_own_drafts_are_hers_to_change_until_they_are_kept() -> None:
    design = lab.apply(start(), [point("p_a", "One draft"), point("p_b", "Two drafts")], "draft", 2).design
    again = [
        {"do": "point_change", "id": "p_a", "text": "Better."},
        {"do": "point_out", "id": "p_b", "why": "x"},
    ]
    made = lab.apply(design, again, "draft", 3)
    assert what(made) == {"p_a": "changed", "p_b": "out"}
    assert made.design["points"]["p_a"]["state"] == "draft"  # changing it does not keep it
    kept = lab.keep(design, ["p_a"], 3, keep=True).design
    assert len(lab.apply(kept, again[:1], "draft", 4).dropped) == 1
    assert lab.apply(design, again[:1], "words", 3).design["points"]["p_a"]["state"] == "kept"


def test_a_page_brings_drafts_only_and_names_itself() -> None:
    source = {"url": "https://example.org/a", "title": "A page"}
    made = lab.apply(
        start(),
        [point("p_a", "Read there", sources=[source]), point("p_b", "Read nowhere"),
         point("p_c", "A bad address", sources=[{"url": "javascript:alert(1)", "title": "no"}])],
        "page",
        2,
    )  # fmt: skip
    assert what(made) == {"p_a": "new"}
    row = made.design["points"]["p_a"]
    assert (row["state"], row["origin"], row["sources"]) == ("draft", "page", [source])
    assert [d["why"] for d in made.dropped] == ["it names no page it was read from"] * 2


def test_words_written_for_an_older_design_do_not_go_over_newer_ones() -> None:
    design = lab.apply(start(), [{"do": "point_change", "id": "p_oil", "text": "Newer."}], "words", 5).design
    late = [{"do": "point_change", "id": "p_oil", "text": "Older."}, point("p_more", "Still added")]
    made = lab.apply(design, late, "answer", 6, basis_rev=4)
    assert made.design["points"]["p_oil"]["text"] == "Newer."
    assert what(made) == {"p_more": "new"}
    assert lab.apply(design, late, "answer", 6, basis_rev=5).design["points"]["p_oil"]["text"] == "Older."


def test_a_list_may_touch_one_row_twice_whatever_it_was_written_for() -> None:
    home = {"do": "area_add", "id": "a_home", "name": "Home", "about": "rest"}
    twice = [
        {"do": "point_move", "id": "p_oil", "area": "a_home"},
        {"do": "point_change", "id": "p_oil", "text": "Oil waits at home."},
    ]
    made = lab.apply(lab.apply(start(), [home], "answer", 2).design, twice, "idea", 9, basis_rev=2)
    assert not made.dropped


def test_an_older_name_does_not_go_over_an_areas_newer_one() -> None:
    renamed = lab.apply(
        start(), [{"do": "area_change", "id": "a_fights", "name": "Storms"}], "words", 5
    ).design
    late = [{"do": "area_change", "id": "a_fights", "name": "Battles"}]
    assert lab.apply(renamed, late, "idea", 6, basis_rev=4).dropped[0]["why"].startswith("Storms has changed")
    assert not lab.apply(renamed, late, "idea", 6, basis_rev=5).dropped


def test_a_taken_id_gets_another_and_the_rest_of_the_list_follows() -> None:
    out = lab.apply(start(), [{"do": "point_out", "id": "p_oil", "why": "no"}], "words", 2).design
    made = lab.apply(out, [point("p_oil", "Oil is back"), link("p_team", "p_oil")], "answer", 3)
    assert not made.dropped
    assert made.ids["p_oil"] == "p_oil_2"
    assert made.design["links"]["p_team>p_oil_2"]["on"] == "p_oil_2"
    assert made.design["points"]["p_oil"]["state"] == "out"


def test_a_clash_is_open_until_answered_or_one_side_is_gone() -> None:
    ways = [{"id": "w", "label": "Drop oil", "says": "", "changes": [point("p_new", "Rest instead")]}]
    made = lab.apply(start(), [clash("p_team", "p_oil", ways=ways)], "answer", 2)
    assert what(made) == {"p_team": "clash", "p_oil": "clash"}
    [key] = made.design["clashes"]
    assert lab.apply(made.design, [clash("p_oil", "p_team")], "answer", 3).dropped
    answered = lab.apply(made.design, ways[0]["changes"], "answer", 3, settles=key)
    assert answered.design["clashes"][key]["state"] == "settled"
    gone = lab.apply(made.design, [{"do": "point_out", "id": "p_oil", "why": "no"}], "words", 3)
    assert gone.design["clashes"][key]["state"] == "settled"


def test_the_ways_out_of_a_clash_name_the_ids_that_were_given() -> None:
    out = lab.apply(start(), [{"do": "point_out", "id": "p_oil", "why": "no"}], "words", 2).design
    way = {
        "id": "w",
        "label": "Drop it",
        "says": "",
        "changes": [{"do": "point_out", "id": "p_oil", "why": "x"}],
    }
    made = lab.apply(out, [point("p_oil", "Oil is back"), clash("p_team", "p_oil", ways=[way])], "answer", 3)
    [row] = made.design["clashes"].values()
    assert row["b"] == "p_oil_2"
    assert row["ways"][0]["changes"][0]["id"] == "p_oil_2"


@pytest.mark.parametrize(
    ("change", "why"),
    [
        (point("p_n", "x" * 60), "the name has 60 characters, at most 44"),
        (point("p_n", "  "), "the name is empty"),
        (point("p_n", "five fight"), "five fight is there already"),
        ({"do": "point_add", "id": "p_n", "area": "a_fights", "name": "No text"}, "it has no text"),
        (link("p_oil", "p_team"), "they are linked already, the other way round"),
        (link("p_oil", "p_oil"), "a point cannot rest on itself"),
        ({"do": "point_change", "id": "p_oil"}, "it changes nothing"),
        ({"do": "point_move", "id": "p_oil", "area": "a_fights"}, "it is there already"),
        ({"do": "unlink", "point": "p_oil", "on": "p_team"}, "they are not linked"),
    ],
)
def test_what_is_refused_and_the_words_for_it(change: dict[str, Any], why: str) -> None:
    made = lab.apply(start(), [change], "words", 2)
    assert [d["why"] for d in made.dropped] == [why]
    assert not made.changed


def test_a_list_that_holds_too_much_is_cut_and_says_so() -> None:
    made = lab.apply(
        start(), [point(f"p_{n}", f"Point {n}") for n in range(LAB_CHANGES_MAX + 3)], "answer", 2
    )
    assert len(made.changed) == LAB_CHANGES_MAX
    assert len(made.dropped) == 3


def test_keeping_and_leaving_out_drafts_by_area_or_one_by_one() -> None:
    design = lab.apply(
        start(),
        [{"do": "area_add", "id": "a_new", "name": "New", "about": "drafted"},
         point("p_a", "First", "a_new"), point("p_b", "Second", "a_new"), point("p_c", "Third")],
        "draft",
        2,
    ).design  # fmt: skip
    kept = lab.keep(design, ["p_a"], 3, keep=True)
    assert what(kept) == {"p_a": "kept", "a_new": "kept"}  # an area that holds something kept is kept
    assert lab.keep(design, ["p_team"], 3, keep=False).changed == []  # what is kept is not a draft
    left = lab.keep(design, ["a_new"], 3, keep=False)
    assert what(left) == {"p_a": "out", "p_b": "out", "a_new": "out"}


def test_what_a_question_can_change_is_what_exists_now() -> None:
    changes = [
        point("p_new", "Not there yet"),
        {"do": "point_change", "id": "p_oil", "text": "x"},
        {"do": "point_out", "id": "p_gone", "why": "x"},
        clash("p_team", "p_new"),
    ]
    assert lab.touches(start(), changes) == ["p_oil", "p_team"]
    assert lab.touches(start(), [{"do": "area_out", "id": "a_fights", "why": "x"}]) == ["p_team", "p_oil"]


# --- parts of parts --------------------------------------------------------------------------------------


def deep() -> Design:
    """A boss, its move, and what the move has: each under the one before."""
    made = lab.apply(
        start(),
        [
            point("p_boss", "The ferryman"),
            {"do": "point_add", "id": "p_hook", "under": "p_boss", "name": "Hook", "text": "He throws it."},
            {"do": "point_add", "id": "p_sign", "under": "p_hook", "name": "Warning", "text": "He turns."},
        ],
        "words",
        2,
    )
    assert not made.dropped
    return made.design


def test_a_part_stands_in_the_area_of_what_it_is_a_part_of_and_goes_with_it() -> None:
    design = deep()
    points = design["points"]
    assert (points["p_sign"]["under"], points["p_sign"]["area"]) == ("p_hook", "a_fights")
    assert lab.beneath(points, "p_boss") == ["p_hook", "p_sign"]
    assert lab.way_up(points, "p_sign") == ["p_hook", "p_boss"]
    out = lab.apply(design, [{"do": "point_out", "id": "p_boss", "why": "no boss"}], "words", 3)
    assert [k for k, w in what(out).items() if w == "out"] == ["p_boss", "p_hook", "p_sign"]
    assert lab.take_back(out.design, out.before) == design


def test_a_point_moves_with_its_parts_and_never_under_one_of_them() -> None:
    crew = {"do": "area_add", "id": "a_crew", "name": "Crew", "about": "who sails"}
    made = lab.apply(deep(), [crew, {"do": "point_move", "id": "p_boss", "area": "a_crew"}], "hand", 3)
    assert {made.design["points"][k]["area"] for k in ("p_boss", "p_hook", "p_sign")} == {"a_crew"}
    assert made.design["points"]["p_sign"]["under"] == "p_hook"
    ring = lab.apply(made.design, [{"do": "point_move", "id": "p_boss", "under": "p_sign"}], "hand", 4)
    assert ring.design == made.design and "part of itself" in ring.dropped[0]["why"]
    away = lab.apply(made.design, [{"do": "point_move", "id": "p_hook", "area": "a_fights"}], "hand", 4)
    assert "under" not in away.design["points"]["p_hook"]
    assert away.design["points"]["p_sign"]["area"] == "a_fights"


def test_keeping_a_part_keeps_what_it_is_a_part_of() -> None:
    more = [
        point("p_boss", "The ferryman"),
        {"do": "point_add", "id": "p_hook", "under": "p_boss", "name": "Hook", "text": "He throws it."},
    ]
    drafted = lab.apply(start(), more, "draft", 2).design
    assert drafted["points"]["p_boss"]["state"] == "draft"
    kept = lab.keep(drafted, ["p_hook"], 3, keep=True).design
    assert kept["points"]["p_boss"]["state"] == "kept"
    refused = lab.keep(drafted, ["p_boss"], 3, keep=False).design
    assert refused["points"]["p_hook"]["state"] == "out"


def test_parts_of_two_things_may_share_a_name_and_an_empty_place_is_known_by_it() -> None:
    def crew(key: str, name: str, has: str) -> list[Any]:
        part = {"do": "point_add", "id": f"{key}_v", "under": key, "name": has, "text": "Low and slow."}
        return [point(key, name), part]

    each = {"do": "area_change", "id": "a_fights", "each": ["Voice", "Hides", "voice"]}
    design = lab.apply(start(), [*crew("p_a", "Ada", "Voice"), *crew("p_b", "Bo", "voice"), each], "words", 2)
    assert not design.dropped
    assert design.design["points"]["p_b_v"]["name"] == "voice"
    lacks = lab.lacks(design.design)
    assert lacks["p_a"] == ["Hides"] == lacks["p_b"] and lacks["p_team"] == ["Voice", "Hides"]
    calm = {"do": "point_change", "id": "p_a", "without": ["hides"]}
    assert "p_a" not in lab.lacks(lab.apply(design.design, [calm], "words", 3).design)
    none = lab.apply(design.design, [{**each, "each": []}], "words", 3).design
    assert lab.lacks(none) == {}


def test_what_most_waits_for_comes_first_and_is_over_once_it_is_decided() -> None:
    design = lab.apply(
        deep(),
        [
            point("p_end", "How it ends", open=True),
            {"do": "point_change", "id": "p_boss", "open": True},
            link("p_team", "p_sign"),
        ],
        "words",
        3,
    ).design
    assert waiting(design) == [
        {"id": "p_boss", "waits": ["p_hook", "p_sign", "p_team"]},
        {"id": "p_end", "waits": []},
    ]
    done = {"do": "point_change", "id": "p_boss", "text": "He is the first boss.", "open": False}
    design = lab.apply(design, [done], "words", 4).design
    assert [w["id"] for w in waiting(design)] == ["p_end"] and "open" not in design["points"]["p_boss"]


# --- over random rounds ----------------------------------------------------------------------------------


def _random_changes(rng: random.Random, design: Design) -> list[Any]:
    def some(rows: dict[str, Any], prefix: str) -> list[str]:
        """Mostly what is there, now and then what is out or never was."""
        here = [k for k, row in rows.items() if lab.alive(row)]
        return [*here, *here, *here, *rows, f"{prefix}none"]

    areas, points = some(design["areas"], "a_"), some(design["points"], "p_")
    out: list[Any] = []
    for _ in range(rng.randint(1, 7)):
        n = rng.randint(0, 300)
        up = {"under": rng.choice(points)} if rng.random() < 0.4 else {}
        add = point(f"p_{n}", f"Point {n}", rng.choice(areas), **up)
        gone = add if rng.random() < 0.7 else {"do": "area_out", "id": rng.choice(areas), "why": "no"}
        parts = [{"words": f"Part {i}", "areas": [a]} for i, a in enumerate(dict.fromkeys(areas[:3]))]
        out.append(
            rng.choice(
                [
                    {"do": "area_add", "id": f"a_{n}", "name": f"Area {n}", "about": "something",
                     "beside": rng.choice([None, *areas])},
                    {"do": "area_change", "id": rng.choice(areas), "name": f"Area {n}"},
                    gone,
                    add,
                    add,
                    add,
                    add,
                    {"do": "point_change", "id": rng.choice(points), "text": f"Text {n}"},
                    {"do": "point_move", "id": rng.choice(points), "area": rng.choice(areas)},
                    {"do": "point_move", "id": rng.choice(points), "under": rng.choice(points)},
                    {"do": "point_out", "id": rng.choice(points), "why": "no"},
                    link(rng.choice(points), rng.choice(points)),
                    {"do": "unlink", "point": rng.choice(points), "on": rng.choice(points)},
                    clash(rng.choice(points), rng.choice(points)),
                    {"do": "look", "words": f"Look {n}"},
                    {"do": "order", "sentence": parts, "under": []},
                ]
            )
        )  # fmt: skip
    return out


def _sound(design: Design) -> None:
    """What must hold of any design, whatever was done to it."""
    points, areas = design["points"], design["areas"]
    for row in points.values():
        assert row["area"] in areas
        assert not lab.alive(row) or lab.alive(areas[row["area"]]), "a point stands in an area that is out"
        assert row["state"] != "kept" or areas[row["area"]]["state"] == "kept"
        for up in lab.way_up(points, row["id"]) if lab.alive(row) else []:
            assert lab.alive(points[up]), "a part stands under a point that is out"
            assert points[up]["area"] == row["area"]
            assert row["state"] != "kept" or points[up]["state"] == "kept"
        assert row["id"] not in lab.way_up(points, row["id"]), "a point is a part of itself"
    for clash_ in design["clashes"].values():
        if clash_["state"] == "open":
            assert lab.alive(points[clash_["a"]]) and lab.alive(points[clash_["b"]])
    names = [(p.get("under"), p["name"].casefold()) for p in points.values() if lab.alive(p)]
    assert len(names) == len(set(names))
    if design["order"] is not None:
        placed = [*(a for p in design["order"]["sentence"] for a in p["areas"]), *design["order"]["under"]]
        assert sorted(placed) == sorted(k for k, a in areas.items() if lab.alive(a))
        assert all(p["areas"] for p in design["order"]["sentence"])


@pytest.mark.parametrize("seed", range(int(os.environ.get("LAB_SEEDS", "150"))))
def test_taking_rounds_back_gives_exactly_the_design_there_was(seed: int) -> None:
    _play(seed)


def test_an_area_keeps_its_colour_and_none_is_near_the_amber_of_what_waits() -> None:
    def add(key: str) -> dict[str, Any]:
        return {"do": "area_add", "id": key, "name": key[2:].title(), "about": "something"}

    many = [add(f"a_n{n}") for n in range(12)]
    design = lab.apply(lab.empty(), many[:11], "answer", 1).design
    hues = {k: lab.hue_worn(a) for k, a in design["areas"].items()}
    assert len(set(list(hues.values())[:10])) == 10
    # the eleventh has to share one
    assert hues["a_n10"] == hues["a_n0"]
    assert not [h for h in lab.HUES if 45 <= h <= 105]
    # one that went leaves its colour to the next, and nobody else's changes
    design = lab.apply(design, [{"do": "area_out", "id": "a_n3", "why": "it is over"}], "words", 2).design
    design = lab.apply(design, many[11:], "words", 3).design
    now = {k: lab.hue_worn(a) for k, a in design["areas"].items()}
    assert now == {**hues, "a_n11": hues["a_n3"]}
    # what designs of before were given
    assert [lab.hue_worn({"hue": h}) for h in (52, 95, 205)] == [235, 120, 205]


def test_the_random_rounds_reach_every_kind_of_change() -> None:
    seen: Counter[str] = Counter()
    for seed in range(30):
        seen += _play(seed)
    assert set(seen) == set(get_args(LabWhat)), seen


def _play(seed: int) -> Counter[str]:
    rng = random.Random(seed)
    first = [
        {"do": "area_add", "id": f"a_first_{n}", "name": f"First {n}", "about": "there from the start"}
        for n in range(4)
    ]
    design, history = lab.apply(start(), first, "answer", 1).design, []
    seen: Counter[str] = Counter()
    for rev in range(1, 25):
        was = json.dumps(design)
        if rng.random() < 0.2:
            ids = [k for k in [*design["points"], *design["areas"]] if rng.random() < 0.3]
            made = lab.keep(design, ids, rev, keep=rng.random() < 0.6)
        else:
            source = rng.choice(["answer", "words", "draft", "idea", "page"])
            settles = rng.choice([None, *design["clashes"]])
            made = lab.apply(
                design, _random_changes(rng, design), source, rev, basis_rev=rev - 3, settles=settles
            )
        _sound(made.design)
        assert json.dumps(design) == was
        seen.update(c["what"] for c in made.changed)
        history.append((was, made.before))
        design = made.design
    assert seen["new"] > 5, "the rounds did nothing, so taking them back shows nothing"
    for was, before in reversed(history):
        design = lab.take_back(design, json.loads(json.dumps(before)))  # as a row of the store reads it
        assert json.dumps(design) == was
    return seen


# --- what a step leaves behind ----------------------------------------------------------------------------


def test_new_words_put_the_reasons_around_them_in_doubt_until_they_are_written_again() -> None:
    tied = start()
    (key,) = tied["links"]
    a, b = tied["links"][key]["point"], tied["links"][key]["on"]
    assert lab.doubted(tied) == []
    moved = lab.apply(tied, [{"do": "point_change", "id": b, "text": "It is otherwise now."}], "words", 3)
    assert lab.doubted(moved.design) == [key]
    assert lab.doubted(lab.take_back(moved.design, moved.before)) == []
    again = lab.apply(moved.design, [{**link(a, b), "why": "It holds for another reason."}], "draft", 4)
    assert again.dropped == [] and lab.doubted(again.design) == []
    assert again.design["links"][key]["why"] == "It holds for another reason."
    both = [{"do": "point_change", "id": b, "text": "Anew."}, {**link(a, b), "why": "And why."}]
    assert lab.doubted(lab.apply(tied, both, "words", 3).design) == []  # written with the words


def test_a_kept_point_follows_only_what_the_person_changed() -> None:
    design = start()
    kept = next(k for k, p in design["points"].items() if p["state"] == "kept")
    change = {"do": "point_change", "id": kept, "text": "As it is now.", "follows": "p_gone"}
    assert lab.apply(design, [change], "draft", 5).dropped[0]["why"] == "a draft never changes what is kept"
    made = lab.apply(design, [change], "draft", 5, moved={"p_gone": 4})
    assert made.dropped == []
    assert (made.design["points"][kept]["state"], made.design["points"][kept]["text"]) == (
        "kept",
        "As it is now.",
    )
