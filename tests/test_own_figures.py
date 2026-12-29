"""What a project's figures and lists say on a day: right today, tomorrow and in three weeks, whatever was
entered in between, with the sentence for what they are now and what they leave out."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import OwnFigureValue, OwnSet
from athena.own import figures, kinds, rules, workdays
from athena.pages import kept
from own_kit import DAY, line, made, on, pottery, put


@pytest.fixture(autouse=True)
def _day(monkeypatch: pytest.MonkeyPatch) -> None:
    on(monkeypatch, DAY)


def said(daemon: Daemon, space: str, day: str = DAY) -> dict[str, OwnFigureValue]:
    found = figures.figures(kinds.of(daemon, space), kinds.records(daemon, space), day)
    return {f["id"]: f for f in found}


def listed(daemon: Daemon, space: str, day: str = DAY) -> dict[str, Any]:
    return {x["key"]: x for x in figures.lists(kinds.of(daemon, space), kinds.records(daemon, space), day)}


def test_the_kept_project_is_worked_out_as_it_was_kept() -> None:
    case = kept.case()
    assert figures.figures(case["own"], case["records"], case["day"]) == case["figures"]
    assert figures.lists(case["own"], case["records"], case["day"]) == case["lists"]
    assert figures.passed(case["own"], case["records"], case["day"]) == case["passed"]


def test_a_figure_has_a_sentence_for_what_it_is_now(daemon: Daemon) -> None:
    space = made(daemon)
    room = said(daemon, space)["room"]
    assert ("value" in room, room["in_words"]) == (False, "Nobody has said how much goes in")
    assert room["why_code"] == {"code": "own.why.untold", "values": {}}
    put(daemon, space, "value:limit", {"value": 10})
    put(daemon, space, "kiln:a", {"name": "A", "pieces": 4})
    room = said(daemon, space)["room"]
    assert (room["value"], room["in_words"]) == (6, "Room for {n} more")
    put(daemon, space, "kiln:b", {"name": "B", "pieces": 6})
    assert said(daemon, space)["room"]["in_words"] == "It is full"
    put(daemon, space, "kiln:b", {"pieces": 9})
    room = said(daemon, space)["room"]
    assert (room["value"], room["in_words"]) == (-3, "{n} too many")
    assert room["records"] == ["value:limit", "kiln:a", "kiln:b"]
    assert said(daemon, space)["pieces"]["parts"] == [4, 9]


def test_what_is_not_known_is_counted_as_missing_and_never_as_nothing(daemon: Daemon) -> None:
    space = made(daemon)
    assert said(daemon, space)["pieces"]["value"] == 0  # no firing at all
    put(daemon, space, "kiln:a", {"name": "A"})
    pieces = said(daemon, space)["pieces"]
    assert ("value" in pieces, pieces["missing"], pieces["why_code"]["code"]) == (False, 1, "own.why.nothing")
    put(daemon, space, "kiln:b", {"pieces": 3, "name": "B"}, origin="model", by="athena")
    pieces = said(daemon, space)["pieces"]
    assert (pieces["value"], pieces["missing"], pieces["assumed"]) == (3, 1, 1)


def test_a_figure_no_rule_can_say_stands_there_with_her_reason(daemon: Daemon) -> None:
    own = pottery()
    own["figures"][0]["rule"] = {"none": "Nobody weighs the clay"}
    found = said(daemon, made(daemon, own))
    assert (found["pieces"]["why"], "why_code" in found["pieces"]) == ("Nobody weighs the clay", False)
    assert found["room"]["why_code"]["code"] == "own.why.untold"


def test_a_list_says_who_is_on_it_in_its_order(daemon: Daemon) -> None:
    space = made(daemon)
    assert listed(daemon, space)["to_fire"] == {"key": "to_fire", "records": [], "in_words": "All fired"}
    put(daemon, space, "kiln:late", {"name": "Late", "on": "2027-02-01"})
    put(daemon, space, "kiln:soon", {"name": "Soon", "on": "2027-01-12"})
    put(daemon, space, "kiln:gone", {"name": "Gone", "state": "fired"})
    now = listed(daemon, space)["to_fire"]
    assert (now["records"], now["in_words"]) == (["kiln:soon", "kiln:late"], "{n} to fire")


def total(rule: Any) -> OwnSet:
    own = pottery()
    own["figures"] = [
        {"key": "sold", "label": "sold", "says": "What was told and what came since.", "rule": rule}
    ]
    return own


def test_a_told_total_counts_what_came_after_it_on_the_same_day_too(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    fired = [{"field": "state", "is": "fired"}]
    space = made(daemon, total({"told": "sold", "since": {"count": "kiln", "where": fired}}))
    put(daemon, space, "kiln:before", {"name": "Before", "state": "fired"})
    put(daemon, space, "kiln:noon", {"name": "Noon"})
    put(daemon, space, "value:sold", {"value": 37})
    assert said(daemon, space)["sold"]["value"] == 37
    noon = line(daemon, space)
    put(daemon, space, "kiln:noon", {"state": "fired"}, change=noon)
    sold = said(daemon, space)["sold"]
    assert (sold["value"], sold["told"], sold["since"], sold["day"]) == (38, 37, 1, DAY)
    put(daemon, space, "kiln:before", {"state": "broken"})  # it was in the 37
    assert said(daemon, space)["sold"]["value"] == 37
    # one that only got its name now was in the 37 already
    put(daemon, space, "kiln:named", {"name": "Named", "state": "fired"}, was={"state": "fired"})
    assert said(daemon, space)["sold"]["value"] == 37
    kinds.back(daemon, space, noon)
    assert said(daemon, space)["sold"]["value"] == 36
    on(monkeypatch, "2027-01-20")
    put(daemon, space, "value:sold", {"value": 37})  # told once more: from here on it is 37
    assert said(daemon, space, "2027-01-20")["sold"]["value"] == 37


def rota() -> OwnSet:
    own = pottery()
    own["kinds"][0]["fields"] += [
        {
            "key": "often",
            "label": "how often",
            "type": "rhythm",
            "last": "last",
            "next": "next",
            "paused": "away",
        },
        {"key": "last", "label": "last done", "type": "day"},
        {"key": "next", "label": "moved to", "type": "day"},
        {"key": "away", "label": "away", "type": "yes_no"},
    ]
    own["lists"].append(
        {
            "key": "free",
            "label": "Mondays nobody stirs",
            "days": "mon",
            "within_days": 21,
            "unless": [{"on": "glaze.often"}],
            "states": {"known": "{n} Mondays are free", "zero": "Every Monday is covered"},
        }
    )
    return own


def test_what_comes_again_is_right_today_tomorrow_and_in_three_weeks(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    own = rota()
    space = made(daemon, own)
    on(monkeypatch, "2027-01-08")  # what was never noted counts from the day after it was told
    assert listed(daemon, space)["free"]["days"] == ["2027-01-11", "2027-01-18", "2027-01-25"]
    put(daemon, space, "glaze:blue", {"name": "Blue", "often": "mon"})

    def how(day: str) -> dict[str, Any]:
        [record] = kinds.records(daemon, space)
        often = next(f for f in own["kinds"][0]["fields"] if f["key"] == "often")
        return rules.stands(often, rules.of_row(record), day)

    assert how(DAY) == {"state": "today", "day": DAY}
    assert how("2027-01-12") == {"state": "late", "since": DAY, "missed": 1}
    assert how("2027-02-01") == {"state": "late", "since": DAY, "missed": 3}
    assert listed(daemon, space)["free"]["in_words"] == "Every Monday is covered"
    put(daemon, space, "glaze:blue", {"last": DAY})
    assert how(DAY) == {"state": "coming", "day": "2027-01-18", "on": DAY}
    put(daemon, space, "glaze:blue", {"next": "2027-01-19"})
    assert how(DAY) == {"state": "moved", "day": "2027-01-19", "instead": "2027-01-18", "on": DAY}
    put(daemon, space, "glaze:blue", {"away": True})
    assert how(DAY) == {"state": "away"}


def test_a_day_that_passed_is_asked_about_until_it_was_answered(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space, own = made(daemon), pottery()
    put(daemon, space, "kiln:a", {"name": "A", "on": "2027-01-12"})
    on(monkeypatch, "2027-01-13")

    def asks(day: str = "2027-01-13") -> list[str]:
        return figures.passed(own, kinds.records(daemon, space), day)

    assert (asks("2027-01-12"), asks()) == ([], ["kiln:a"])
    put(daemon, space, "kiln:a", {"state": "not fired yet"})
    assert asks() == []
    put(daemon, space, "kiln:a", {"on": "2027-01-15"})
    assert asks("2027-01-16") == ["kiln:a"]  # another day is another question


def test_the_free_days_of_a_region_are_known_and_of_no_other() -> None:
    days = workdays.off("CZ", DAY)
    assert days is not None
    assert {"2026-12-24", "2027-03-29", "2028-01-01"} <= set(days)
    assert days == sorted(days) and {d[:4] for d in days} == {"2026", "2027", "2028"}
    bavaria, germany = workdays.off("DE-BY", DAY), workdays.off("DE", DAY)
    assert bavaria and germany and "2027-01-06" in set(bavaria) - set(germany)
    assert (workdays.off(None, DAY), workdays.off("XX", DAY), workdays.off("", DAY)) == (None, None, None)


def test_every_reason_the_rules_give_has_a_sentence_of_ours() -> None:
    """A reason that is in none of ours would be shown as her own words, in English."""
    cases = Path(__file__).parent / "pages" / "cases"
    for file in sorted(cases.glob("*.json")):
        case = json.loads(file.read_text(encoding="utf-8"))
        hers = {str(f["rule"].get("none")) for f in case["stand"]["figures"] if isinstance(f["rule"], dict)}
        for f in figures.rules.figures(case["stand"], case["records"], case["today"]).values():
            assert f.get("why") is None or f["why"] in figures.WHY or f["why"] in hers, file.name
