"""What a model wrote for a lab, read (ADR 0101, lab/reading.py): one bad part is left out with its reason
and the rest stands."""

from __future__ import annotations

import json
from typing import Any

import pytest

from athena.lab import changes as lab
from athena.lab import reading
from lab_kit import OVEN, Change, area, ask, option, out, point, reword

REV = 4


def design(*more: Change) -> lab.Design:
    return lab.apply(lab.empty(), [*OVEN, *more], "answer", REV).design


def asks(
    *made: Any, on: lab.Design | None = None, clashes: tuple[str, ...] = (), **more: Any
) -> reading.Read:
    answer = json.dumps({"asks": list(made), **more})
    return reading.asks(f"Here it is:\n```json\n{answer}\n```", on or design(), REV, clashes)


def test_a_question_is_read_with_everything_it_carries() -> None:
    salt = ask("  Salted\nbread? ", option("Yes Please", reword("p_bread", "Salted.")), option("no"))
    read = asks({**salt, "advise": "yes_please", "because": "They named it."}, name="  Night  bakery ")
    (got,) = read.asks
    assert read.usable and read.problems == [] and read.name == "Night bakery"
    assert (got["kind"], got["ask"], got["advise"], got["because"]) == (
        "choice",
        "Salted bread?",
        "yes_please",
        "They named it.",
    )
    assert [(o["id"], len(o["changes"])) for o in got["options"]] == [("yes_please", 1), ("no", 0)]
    assert (read.held, read.left_out) == (1, 0)


def test_what_does_not_fit_is_left_out_and_the_rest_of_the_option_stands() -> None:
    link = {"do": "link", "point": "p_salt", "on": "p_none", "why": "It needs it."}
    read = asks(ask("Salt?", option("yes", point("p_salt", "Salt"), link), option("no")))
    assert [c["do"] for c in read.asks[0]["options"][0]["changes"]] == ["point_add"]
    assert (read.held, read.left_out) == (2, 1)
    assert read.problems == ["question 1, option 1: link: there is no point p_none"]


def test_an_option_counts_on_what_it_did_before() -> None:
    """A point added, then linked and moved by the same list; and an area named that is there already."""
    shop = area("a_shop", "The shop")
    again = area("a_mine", "the OVEN")  # one that is there: what it holds goes there
    in_it = {**point("p_salt", "Salt"), "area": "a_mine"}
    link = {"do": "link", "point": "p_salt", "on": "p_bread", "why": "It is in it."}
    read = asks(ask("Salt?", option("yes", shop, again, in_it, link), option("no")))
    assert read.left_out == 0
    wanted = read.asks[0]["options"][0]["changes"]
    assert [c["do"] for c in wanted] == ["area_add", "point_add", "link"] and wanted[1]["area"] == "a_oven"


@pytest.mark.parametrize(
    ("raw", "why"),
    [
        (ask("Alone?", option("one", point("p_a", "A"))), "it needs 2 options"),
        (ask("Same?", option("a", point("p_a", "A")), option("b", point("p_a", "A"))), "the same as another"),
        (ask("Gone?", option("a", reword("p_none", "x")), option("b", out("p_no"))), "none of its changes"),
        (ask("", option("a", point("p_a", "A")), option("b")), '"ask" is missing'),
        (ask("x" * 201, option("a", point("p_a", "A")), option("b")), "has 201 characters, at most 200"),
        ("Salt?", "it is not a question"),
        ({"ask": "Salt?", "options": "yes, no"}, "it needs 2 options"),
    ],
)
def test_a_question_that_is_none_goes_alone(raw: Any, why: str) -> None:
    good = ask("Salt?", option("yes", point("p_salt", "Salt")), option("no"))
    read = asks(raw, good)
    assert [a["ask"] for a in read.asks] == ["Salt?"] and read.usable
    assert any(why in p for p in read.problems), read.problems
    assert not asks(raw).usable


@pytest.mark.parametrize(
    "text", ["", "What shall it be?", '{"asks": "none"}', '{"asks": []}', '{"asks": [', "[1]"]
)
def test_an_answer_with_no_question_is_not_usable_and_says_why(text: str) -> None:
    read = reading.asks(text, design(), REV, ())
    assert not read.usable and read.asks == [] and read.problems


def test_what_an_option_does_says_what_kind_of_question_it_is() -> None:
    order = {
        "do": "order",
        "sentence": [{"words": "a", "areas": ["a_oven"]}, {"words": "b", "areas": ["a_two"]}],
    }
    on = design(area("a_two", "The shop"))
    look = [
        {**option(k, {"do": "look", "words": f"{k} light"}), "draw": f"A street in {k} light"} for k in "ab"
    ]
    read = asks(
        ask("In order?", option("yes", {**order, "under": []}), option("no")), ask("Look?", *look), on=on
    )
    assert [a["kind"] for a in read.asks] == ["order", "look"]
    assert read.asks[1]["options"][0]["draw"] == "A street in a light"


def test_a_clash_is_asked_about_once_and_only_when_it_waits() -> None:
    clash = {"do": "clash", "a": "p_bread", "b": "p_rolls", "why": "One oven."}
    on = design(clash)
    ways = option("a", reword("p_bread", "Later.")), option("b", reword("p_rolls", "Later."))
    more = option("c", point("p_c", "C")), option("d", point("p_d", "D"))
    raw = [
        ask("Which?", *ways, clash="c_1"),
        ask("Again?", *more, clash="c_1"),
        ask("None?", *more, clash="c_9"),
    ]
    read = asks(*raw, on=on, clashes=("c_1",))
    assert [(a["kind"], a.get("clash")) for a in read.asks] == [
        ("clash", "c_1"),
        ("choice", None),
        ("choice", None),
    ]


def test_a_clash_keeps_only_the_ways_out_that_stand() -> None:
    """They may be about a point the same option adds. With fewer than two there are none."""

    def carried(*ways: dict[str, Any]) -> list[Change]:
        opens = {
            "do": "clash",
            "a": "p_salt",
            "b": "p_bread",
            "why": "Too much.",
            "ask": "Which?",
            "ways": list(ways),
        }
        read = asks(ask("Salt?", option("yes", point("p_salt", "Salt"), opens), option("no")))
        changes: list[Change] = read.asks[0]["options"][0]["changes"]
        return changes

    first, second = option("less", reword("p_salt", "A little.")), option("none", out("p_bread"))
    good = carried(first, second, option("bad", reword("p_none", "x")))[1]
    assert [w["id"] for w in good["ways"]] == ["less", "none"]
    assert "ways" not in carried(first, option("bad", reword("p_none", "x")))[1]


def test_drafts_and_ideas_are_read_and_none_is_a_right_answer() -> None:
    read = reading.drafts('{"changes": [], "ideas": []}', design(), REV)
    assert read.usable and (read.changes, read.ideas, read.problems) == ([], [], [])
    bell = {"name": "A bell", "text": "It rings.", "changes": [point("p_bell", "A bell")]}
    empty = {"name": "Nothing", "text": "It does nothing.", "changes": []}
    made = {"changes": [point("p_lamp", "A lamp"), out("p_bread")], "ideas": [bell, {**bell, "name": "Two"}]}
    assert reading.drafts(json.dumps(made), design(), REV).ideas == []  # none was due
    read = reading.drafts(json.dumps(made), design(), REV, idea=True)
    assert [c["id"] for c in read.changes] == ["p_lamp"] and [i["name"] for i in read.ideas] == ["A bell"]
    assert "a draft never changes what is kept" in " ".join(read.problems)
    refused = design()
    refused["ideas"]["i_1"] = {"name": "a BELL", "state": "refused"}
    for bad, why in ((bell, "A bell was there before"), (empty, "none of its changes"), ("?", "not an idea")):
        read = reading.drafts(json.dumps({"changes": [], "ideas": [bad]}), refused, REV, idea=True)
        assert read.ideas == [] and why in read.problems[-1] and read.usable
    assert not reading.drafts("Nothing to add.", design(), REV).usable


def test_words_need_a_reply_that_is_true() -> None:
    def read(said: Any, *changes: Change, **more: Any) -> reading.Read:
        return reading.words(json.dumps({"said": said, "changes": list(changes), **more}), design(), REV)

    assert read("Rye it is.", reword("p_bread", "Rye.")).usable
    asked = read("It keeps longer.", still_open=True)
    assert asked.usable and asked.still_open
    # they may have told something else in the same breath, and only she can say so
    assert read("Rye.", reword("p_bread", "Rye."), still_open=True).still_open
    assert not read("Rye.", reword("p_bread", "Rye.")).still_open
    assert not read("Done.", reword("p_none", "x")).usable  # nothing of it was done
    assert not read("", reword("p_bread", "Rye.")).usable


def test_words_name_the_waiting_questions_they_settled() -> None:
    made = {"said": "Rye it is.", "changes": [reword("p_bread", "Rye.")], "over": [1, "2", True, 3]}
    assert reading.words(json.dumps(made), design(), REV).over == [1, 3]


def idea(name: str, *changes: Change) -> dict[str, Any]:
    return {"name": name, "text": "Others bake at noon. This one rings.", "changes": list(changes)}


def test_words_bring_the_ideas_the_person_asked_for() -> None:
    def read(*ideas: Any, changes: tuple[Change, ...] = (), **more: Any) -> reading.Read:
        made = {"said": "They all ring.", "changes": list(changes), "ideas": list(ideas), **more}
        return reading.words(json.dumps(made), design(), REV)

    many = [idea(f"Bell {n}", point(f"p_{n}", f"Bell {n}")) for n in range(6)]
    got = read(*many)
    assert [i["name"] for i in got.ideas] == ["Bell 0", "Bell 1", "Bell 2", "Bell 3"]
    assert got.usable and got.still_open and not got.short and got.changes == []
    # one that does not stand is left out without a second call; with none left her reply is not true
    lost = idea("Lost", reword("p_none", "x"))
    got = read(many[0], lost, "?")
    assert [i["name"] for i in got.ideas] == ["Bell 0"] and got.usable and not got.short
    assert "idea 2: point_change" in " ".join(got.problems) and "idea 3" in " ".join(got.problems)
    assert not read(lost).usable and read(lost).short
    alone = reading.words(json.dumps({"said": "One.", "changes": [], "ideas": many[0]}), design(), REV)
    assert not alone.usable and alone.problems == ['"ideas" is not a list']
    # they stand on the design as the same words leave it, and a change beside them is taken all the same
    lamp = point("p_lamp", "A lamp")
    got = read(idea("Bright", reword("p_lamp", "Two lamps.")), changes=(lamp,))
    assert [c["id"] for c in got.changes] == ["p_lamp"] and [i["name"] for i in got.ideas] == ["Bright"]
    assert not got.still_open and read(many[0], changes=(lamp,), still_open=True).still_open
    got = read(lost, changes=(lamp,))
    assert got.usable and got.short and got.ideas == []


def test_words_say_what_the_person_wants_to_decide() -> None:
    def read(**more: Any) -> reading.Read:
        return reading.words(json.dumps({"said": "It comes.", "changes": [], **more}), design(), REV)

    got = read(decide=" how the\n bakery **looks** ")
    assert (got.decide, got.usable, got.still_open) == ("how the bakery looks", True, True)
    assert len(read(decide="x " * 80).decide) <= reading.DECIDE_MAX
    for nothing in ("", None, ["look"], 4):
        got = read(decide=nothing)
        assert (got.decide, got.usable, got.still_open) == ("", True, False)
    salt = [point("p_salt", "Salt")]
    assert not read(decide="the look", changes=salt).still_open
    assert read(decide="the look", changes=salt, still_open=True).still_open


def test_a_reply_that_is_too_long_ends_with_its_last_whole_sentence_and_is_not_asked_for_again() -> None:
    said = "The oven stays warm all night, so whoever comes late still finds bread. " * 30
    rye = [reword("p_bread", "Rye.")]
    for got, most in (
        (reading.words(json.dumps({"said": said, "changes": rye}), design(), REV), reading.TALK_MAX),
        (reading.words(json.dumps({"said": said, "changes": []}), design(), REV), reading.TALK_MAX),
        (reading.pages(json.dumps({"said": said, "changes": []}), design(), REV, []), reading.REPLY_MAX),
    ):
        assert got.usable and got.problems == [] and got.reply.endswith("still finds bread.")
        assert most - 72 < len(got.reply) <= most


def test_a_step_goes_with_each_sentence_and_a_bad_one_costs_nothing() -> None:
    def read(steps: Any, said: str = "One. Two. Three. Four.") -> reading.Read:
        got = reading.words(json.dumps({"said": said, "changes": [], "steps": steps}), design(), REV)
        assert got.usable and got.problems == []
        return got

    bread = {"ids": ["p_bread"], "near": "near"}
    assert read([bread] * 5).steps == [bread] * 3
    assert read([bread] * 5, "Only on 24. December. And then?").steps == [bread] * 2
    # what does not read keeps its place, so the next one stays with its own sentence
    assert read(["?", {"ids": "p_bread"}, bread]).steps == [{"ids": [], "near": "near"}] * 2 + [bread]
    both = {"ids": ["p_bread", "p_rolls", 3, "p_bread"], "near": "far"}
    assert read([both]).steps == [{"ids": ["p_bread", "p_rolls"], "near": "whole"}]
    seen = [{"ids": ["p_bread", "p_rolls"], "near": "above"}, {"ids": ["a_oven"], "near": "into"}]
    assert read(seen).steps == seen
    for none in (None, "all", {}, []):
        assert read(none).steps == []


def test_marks_are_taken_off_everything_a_person_reads_and_nothing_else() -> None:
    salt = {**point("p_salt", "**Salt** in all"), "text": "Use `sea_salt`, see https://a.example/_x_/."}
    asked = {**ask("Is it *salted*?", option("yes", salt), option("no")), "why": "# They said **so**."}
    (got,) = asks({**asked, "advise": "yes", "because": "1) It _is_."}).asks
    assert (got["ask"], got["why"], got["because"]) == ("Is it salted?", "They said so.", "It is.")
    assert got["options"][0]["changes"][0] == {
        **point("p_salt", "Salt in all"),
        "text": "Use sea_salt, see https://a.example/_x_/.",
    }
    made = {"said": "**Four** of them:\n1. **The bell** rings.\n2. The lamp", "changes": []}
    assert reading.words(json.dumps(made), design(), REV).reply == "Four of them: The bell rings. The lamp"


def test_scenes_are_read_for_areas_that_are_there() -> None:
    made = {"draw": {"a_oven": " An oven, **glowing** ", "a_none": "Nothing", "a_x": 3}}
    read = reading.scenes(json.dumps(made), design())
    assert read.usable and read.scenes == {"a_oven": "An oven, glowing"}
    assert reading.scenes('{"draw": {}}', design()).usable and not reading.scenes("None.", design()).usable
