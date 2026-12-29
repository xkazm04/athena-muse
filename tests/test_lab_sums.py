"""The figures of a design and the sums over them (ADR 0190): worked out by code at every read, never kept,
and nothing but arithmetic is ever read of a rule."""

from __future__ import annotations

import json
import random
from typing import Any

import pytest

from athena.app import Daemon
from athena.lab import changes as lab
from athena.lab import prompts, reading, session, sums
from lab_kit import begun, see

LEASE = {
    "do": "point_add", "id": "p_lease", "area": "a_oven", "name": "What the room costs", "fact": True,
    "text": "The room costs {p_lease.rent} euros a month.",
    "figures": [
        {"key": "rent", "n": 2350, "unit": "EUR a month"},
        {"key": "until", "day": "2027-03-31"},
        {"key": "wages", "unit": "EUR a month"},
    ],
}  # fmt: skip
YEAR = {
    "do": "point_add", "id": "p_year", "area": "a_oven", "name": "What a year costs",
    "text": "A year costs {p_year} euros.",
    "sum": {"rule": "p_lease.rent * 12 + 1800", "unit": "EUR", "most": "28000"},
}  # fmt: skip


def made(*changes: dict[str, Any]) -> lab.Design:
    first = [{"do": "area_add", "id": "a_oven", "name": "Oven", "about": "it"}, *changes]
    done = lab.apply(lab.empty(), first, "words", 1)
    assert done.dropped == []
    return done.design


def total(rule: str, **more: Any) -> Any:
    design = made(LEASE, {**YEAR, "sum": {"rule": rule, **more}, "text": "It."})
    return sums.worked(design)["p_year"]


def test_a_sum_is_worked_out_with_its_limit_and_what_is_left() -> None:
    assert sums.worked(made(LEASE, YEAR)) == {"p_year": {"n": 30000, "gap": 2000, "breaks": True}}
    assert total("p_lease.rent", least="2000") == {"n": 2350, "gap": 350, "breaks": False}


def test_days_are_reckoned_too() -> None:
    assert total("p_lease.until - 90") == {"day": "2026-12-31"}
    assert total("p_lease.until - 90 - p_lease.until") == {"n": -90}
    assert total("p_lease.until - 90", least="p_lease.until")["gap"] == 90
    assert "a day cannot be multiplied" in total("p_lease.until * 2")["missing"]


def test_what_nobody_knows_is_left_out_of_a_sum_and_said() -> None:
    assert total("p_lease.rent + p_lease.wages") == {"n": 2350, "missing": ["What the room costs: wages"]}
    assert total("p_lease.wages * 12") == {"missing": ["What the room costs: wages"]}
    assert total("p_lease.rent / 0") == {"missing": ["it would be divided by nothing"]}


@pytest.mark.parametrize(
    "rule",
    [
        "__import__('os')", "p_lease.rent ** 9999999", "p_lease.__class__.x", "[1][0]", "p_x if 1 else 2",
        "'a' * 3", "lambda: 1", "p_x(1)", "True", "", "1 +", "9" * 400, "(" * 250 + "1" + ")" * 250,
    ],
)  # fmt: skip
def test_nothing_but_arithmetic_is_read(rule: str) -> None:
    with pytest.raises(sums.Unread):
        sums.check(rule)


def test_a_sum_names_only_what_is_there() -> None:
    def why(**more: Any) -> str:
        return lab.apply(made(LEASE), [{**YEAR, **more}], "words", 2).dropped[0]["why"]

    assert why(sum={"rule": "p_lease.price"}) == "p_lease has no figure price"
    assert why(sum={"rule": "p_lease"}) == "p_lease has no sum: name one of its figures"
    assert "p_gone" in why(sum={"rule": "p_gone.rent"})
    assert "nothing stands for {p_lease}" in why(text="It costs {p_lease}.")
    assert "never stands in a text" in why(text="It is over by {p_year.over}.")
    assert lab.apply(made(LEASE), [{**YEAR, "sum": {"rule": "x"}}], "words", 2).design["points"].keys() == {
        "p_lease"
    }


def test_a_sum_of_itself_is_not_known_and_ends() -> None:
    design = made(LEASE, YEAR)
    own = {"do": "point_change", "id": "p_year", "sum": {"rule": "p_year + 1"}}
    assert sums.worked(lab.apply(design, [own], "words", 2).design)["p_year"]["missing"] == [
        "What a year costs"
    ]


def test_a_changed_figure_changes_what_rests_on_it_and_the_round_says_so(daemon: Daemon) -> None:
    space = begun(daemon)
    session.hand(daemon, space, [LEASE, YEAR])
    (year,) = [p for p in see(daemon, space)["points"] if p["id"] == "p_year"]
    assert year["text"] == "A year costs 30,000 euros." and year["worked"]["gap"] == 2000
    less = {"do": "point_change", "id": "p_lease", "figures": [{"key": "rent", "n": 2000}]}
    moved = session.hand(daemon, space, [less])
    (row,) = moved["round"]["worked"]
    assert (row["was"]["n"], row["now"]["n"], row["now"]["breaks"]) == (30000, 25800, False)
    points = {p["id"]: p for p in moved["lab"]["points"]}
    assert points["p_year"]["text"] == "A year costs 25,800 euros."
    assert [f["key"] for f in points["p_lease"]["figures"]] == ["rent", "until", "wages"]
    (changed,) = [c for c in moved["round"]["changed"] if c["id"] == "p_lease"]
    assert changed["was"]["text"] == "The room costs 2,350 euros a month."
    session.undo(daemon, space)
    (year,) = [p for p in see(daemon, space)["points"] if p["id"] == "p_year"]
    assert year["text"] == "A year costs 30,000 euros."


def test_an_id_taken_meanwhile_is_followed_into_rules_and_texts() -> None:
    design = made(LEASE)
    again = {**LEASE, "name": "Another room", "figures": [{"key": "rent", "n": 100}]}
    done = lab.apply(design, [again, YEAR], "words", 2)
    new = next(k for k in done.design["points"] if k not in ("p_lease", "p_year"))
    assert done.dropped == [] and new in done.design["points"]["p_year"]["sum"]["rule"]
    assert new in done.design["points"][new]["text"]


def test_her_word_for_a_limit_has_to_be_the_true_one() -> None:
    design = made(LEASE, YEAR)
    worked = sums.worked(design)
    assert sums.untrue("Over by {p_year.over}, at {p_year}.", design, worked) == []
    assert "it is {p_year.over}" in sums.untrue("{p_year.left} is left.", design, worked)[0]
    assert sums.filled("Over by {p_year.over}.", design, worked, ".") == "Over by 2.000."


def test_a_figure_may_be_called_as_the_word_for_a_limit() -> None:
    roll = {**LEASE, "text": "Of each {p_lease.left} cents stay.", "figures": [{"key": "left", "n": 6}]}
    design = made(roll)
    assert sums.filled(design["points"]["p_lease"]["text"], design, {}, ",") == "Of each 6 cents stay."


@pytest.mark.parametrize(
    ("text", "written"),
    [("", "1,234,567"), ("Es sind 12.500 Euro.", "1.234.567"), ("12 500 kr", "1 234 567")],
)
def test_numbers_are_written_as_the_person_writes_them(text: str, written: str) -> None:
    assert sums.number(1234567, sums.grouping([text])) == written


def test_small_numbers_keep_their_places_and_none_is_finer_than_it_can_be() -> None:
    written = {0.5: "0.5", 12.25: "12.25", 74 / 3: "24.7", 1234.5: "1,234", -3000: "-3,000", 7: "7"}
    assert {n: sums.number(n) for n in written} == written
    assert sums.number(0.5, ".") == "0,5"


def test_what_was_told_and_stands_nowhere_is_found() -> None:
    design = made(LEASE)
    told = "The room is 2.350 a month. The oven cost 9,400 euros! It runs until 31 March 2027. I like it."
    assert sums.nowhere(told, design) == ["The oven cost 9,400 euros!"]


def test_she_is_told_the_figures_and_what_a_sum_comes_to() -> None:
    told, _ = prompts.design_text(made(LEASE, YEAR), [])
    assert "p_lease [kept, told] What the room costs" in told
    assert "rent = 2350 EUR a month; until = 2027-03-31; wages = not known yet EUR a month" in told
    assert "p_lease.rent * 12 + 1800 comes to 30000 EUR, at most 28000, which it misses by 2000" in told


def test_a_star_in_a_rule_is_no_mark() -> None:
    rule = "p_lease.rent * 12 + p_lease.rent * 2"
    answer = {"said": "So.", "changes": [{**YEAR, "sum": {"rule": rule}}]}
    got = reading.words(json.dumps(answer), made(LEASE), 2)
    assert got.changes[0]["sum"]["rule"] == rule


def test_any_rule_of_the_right_kind_is_worked_out_without_a_fault() -> None:
    dice = random.Random(7)

    def rule(deep: int) -> str:
        if deep == 0 or dice.random() < 0.2:
            return dice.choice(["p_lease.rent", "p_lease.until", "p_lease.wages", "0", "3.5"])
        return f"({rule(deep - 1)} {dice.choice('+-*/')} {rule(deep - 1)})"

    for _ in range(400):
        written = rule(3)
        if len(written) <= sums.RULE_MAX:
            total(written, most=rule(1), least=rule(1))
