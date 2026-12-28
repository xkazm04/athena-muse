"""What a page stands on, read out of the talk, with kept answers and no model: what a program cannot read
goes back to her once, she never signs for the person, and a page is given what its rules need."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest

from athena.app import Daemon
from athena.buildup.trade import Missing
from athena.contracts import OWN_RESERVED, OwnSet
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.own import kinds
from athena.pages import kept, stand
from own_kit import line, pottery
from pages_kit import Fake, call, project, surfaces

DAY = "2027-01-11"
MISSING: list[Missing] = [
    {"what": "How much a kiln holds", "changes": "the room left", "then": "say"},
    {
        "what": "How long a firing takes",
        "changes": "the week",
        "then": "guess",
        "guess": "9 hours",
        "usual": "stoneware",
    },
]


class Says(Fake):
    """Answers with the next of what was kept."""

    def __init__(self, *answers: Any) -> None:
        super().__init__()
        self.answers = [a if isinstance(a, str) else json.dumps(a) for a in answers]

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        list(super().complete(messages, tools))
        yield TextDelta(self.answers[len(self.sent) - 1])
        yield Usage(100, 20, 0.02)


def answer(**other: Any) -> dict[str, Any]:
    """The pottery as she writes it down, with the slips she makes that can mean only one thing."""
    own: dict[str, Any] = {k: v for k, v in pottery().items() if k != "rev"}
    own["lists"][0]["order"] = "on"
    own["lists"][0]["where"] = own["lists"][0]["where"][0]
    own["values"][0]["draft"] = True
    own["figures"][0]["signed"] = DAY
    own["kinds"][1]["fields"][0]["unit"] = None
    return {
        **own,
        "question": "Is there room in the kiln?",
        "answer": "room",
        "reads": {"kiln": ["state"]},
        "changes": {"kiln": ["state", "+", "-"]},
        "leaves": [{"label": "Ask Jana for her pieces", "does": "propose", "to": "Jana"}],
        **other,
    }


def stood(daemon: Daemon, *answers: Any, missing: list[Missing] | None = None) -> tuple[stand.Stood, Says]:
    engine = Says(*answers)
    done = stand.stand(call(daemon, project(daemon), engine), "They fire pots.", DAY, missing or [])
    return done, engine


def test_her_answer_is_read_into_the_set_and_the_promise(daemon: Daemon) -> None:
    done, engine = stood(
        daemon, f"Here it is:\n```json\n{json.dumps(answer(region='CZ'))}\n```", missing=MISSING
    )
    assert done.left == [] and len(engine.sent) == 1 and surfaces(daemon) == ["stand"]
    own, promise = done.own, done.promise
    assert own == {**pottery(), "region": "CZ"}
    assert promise["figures"] == ["pieces", "room"] and promise["lists"] == ["to_fire"]
    assert promise["open"] == [{"what": "How much a kiln holds", "changes": "the room left"}]
    model, asked, _ = engine.sent[0]
    assert model == "opus" and "# What the page will stand on" in asked and f"Today is {DAY}." in asked
    assert "How long a firing takes: 9 hours (stoneware)" in asked and "Not known yet" in asked
    space = project(daemon, "Pottery")
    kinds.put_set(daemon, space, own, by="athena", words="", change=line(daemon, space))


def test_the_page_is_given_what_its_rules_need(daemon: Daemon) -> None:
    promise = stood(daemon, answer())[0].promise
    assert promise["reads"] == {"kiln": ["state", "name", "pieces", "on"]}
    assert promise["changes"]["value"] == ["limit"]


def test_what_cannot_be_read_goes_back_once(daemon: Daemon) -> None:
    wrong = answer(answer="full")
    wrong["figures"][1]["rule"] = {"minus": [{"value": "limits"}, "pieces"]}
    wrong["kinds"][0]["colour"] = "red"
    mended = {"figures": [pottery()["figures"][1]], "answer": "room"}
    done, engine = stood(daemon, wrong, mended)
    assert done.left == [] and len(engine.sent) == 2
    back = engine.sent[1][1]
    assert 'kinds, glaze: nobody reads "colour" there' in back and 'figure "room"' in back
    assert "You wrote this down" in back and '"limits"' in back
    assert [f["key"] for f in done.own["figures"]] == ["pieces", "room"]
    assert done.promise["answer"] == "room" and done.own["kinds"] == pottery()["kinds"]


def test_what_is_wrong_twice_is_said_and_not_mended(daemon: Daemon) -> None:
    wrong = answer(answer="full")
    done, engine = stood(daemon, wrong, "I would rather not.", "No.")
    assert len(engine.sent) == 3
    assert done.left == ['"full" answers the page\'s question, and there is no such figure or list']


def test_she_can_take_one_out(daemon: Daemon) -> None:
    wrong = answer()
    wrong["figures"].append(
        {"key": "mood", "label": "mood", "says": "How it feels.", "rule": {"feel": "kiln"}}
    )
    done, _ = stood(daemon, wrong, {"drop": {"figures": ["mood"]}})
    assert done.left == [] and done.promise["figures"] == ["pieces", "room"]


def test_no_answer_at_all_is_an_error(daemon: Daemon) -> None:
    done, engine = stood(daemon, "Let me think.", answer())
    assert done.left == [] and "could not be read" in engine.sent[1][1]
    with pytest.raises(EngineError):
        stood(daemon, "Let me think.", "[1, 2]")


def test_the_engine_that_asks_nobody_shows_the_kept_project(daemon: Daemon) -> None:
    engine = Says()
    engine.simulated = True
    done = stand.stand(call(daemon, project(daemon), engine), "Anything", DAY, [])
    assert done.own == kept.case()["own"] and engine.sent == []


def _faults(own: OwnSet | None = None, **promise: Any) -> list[str]:
    base, _ = stand._read(answer(), [])
    return stand.faults(own or base.own, {**base.promise, **promise}, DAY)  # type: ignore[typeddict-item]


def test_a_promise_names_what_is_there(daemon: Daemon) -> None:
    assert _faults() == []
    assert _faults(question="") == ["the page has no question"]
    assert _faults(figures=["left"]) == ['the page promises "left", and there is none among the figures']
    assert _faults(reads={"pot": ["name"], "kiln": ["size"]}) == [
        'reads names "pot", and there is no such kind',
        'reads, kiln: there is no "size"',
    ]
    assert _faults(changes={"value": ["limit", "rate"]}) == ['changes, value: there is no "rate"']
    assert "no press may change it" in _faults(changes={})[0]
    assert "to whom" in _faults(leaves=[{"label": "Send", "does": "propose"}])[0]


def test_the_answer_has_a_sentence_for_each_state(daemon: Daemon) -> None:
    assert "has no states" in _faults(answer="pieces")[0]
    own = pottery()
    own["figures"][1]["states"] = {"known": "Room for {left}", "unknown": "{n} is not known"}
    assert _faults(own) == [
        '"room", known: only {n} is filled in, not {left}',
        '"room", unknown: there is no number to put in for {n}',
    ]
    own = pottery()
    own["figures"][1]["rule"] = {"none": "nobody can say"}
    assert "no rule can say it" in _faults(own)[0]


def test_a_day_gone_by_is_no_part_of_a_rule(daemon: Daemon) -> None:
    own = pottery()
    for day, wrong in (("2027-01-10", 1), ("2027-02-10", 0)):
        own["figures"][0]["rule"] = {
            "sum": "kiln",
            "of": ["pieces"],
            "where": [{"field": "on", "after": day}],
        }
        assert len(_faults(own)) == wrong


def test_the_instructions_name_all_that_the_set_can_hold() -> None:
    text = stand.told()
    for word in (*OWN_RESERVED, "readings", "passed", "careful", "states", "region", "start"):
        assert word in text, word
    example = text.split("```")[1]
    for part in (*stand.PARTS, *stand.SINGLE):
        assert f'"{part}"' in example, part
