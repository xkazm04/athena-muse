"""The first records from the talk: what was said with its line, what is a draft, and what is neither."""

from __future__ import annotations

from typing import Any

import pytest

import fill_kit as kit
from athena.app import Daemon
from athena.engine import EngineError
from athena.fill import talk as talks
from athena.fill.rows import Filled


def one(daemon: Daemon, records: list[dict[str, Any]], **more: Any) -> Filled:
    return kit.rows(daemon, kit.made(daemon), kit.Script(rows={"values": {}, "records": records}), **more)


def fields(some: list[Any]) -> dict[str, Any]:
    return {f"{r['kind']}:{r['key']}": r["fields"] for r in some}


def test_said_drafted_and_waiting_for_the_second_reader(daemon: Daemon) -> None:
    found = kit.rows(daemon, kit.made(daemon), kit.Script())
    assert fields(found.told) == {
        "value:places": {"value": 30.0},
        "person:anna": {"name": "Anna"},
        "person:ben": {"name": "Ben"},
        "step:show": {"what": "The show", "on": "2027-02-20"},
    }
    assert fields(found.drafted) == {
        "step:chairs": {"what": "Borrow chairs", "on": "2027-02-18", "cost": 25.0}
    }
    assert fields(found.held) == {"person:anna": {"paid": True}, "person:ben": {"nuts": "nuts"}}
    assert found.places["value:places"]["value"] == "t1.2"
    assert found.places["step:show"]["on"] == "t1.1"
    assert found.places["person:anna"]["paid"] == "t3.2"
    assert found.left == []


def test_what_she_proposed_is_a_draft_whatever_line_she_names(daemon: Daemon) -> None:
    engine = kit.Script(rows={"values": {"price": {"is": 40, "from": "t5"}}, "records": []})
    found = kit.rows(daemon, kit.made(daemon), engine)
    assert (found.told, fields(found.drafted)) == ([], {"value:price": {"value": 40.0}})


@pytest.mark.parametrize("place", ["t2", "t5", "t99", "", None, 4, ["t2"]])
def test_a_field_without_a_line_of_theirs_is_a_draft(daemon: Daemon, place: Any) -> None:
    found = one(daemon, [{"kind": "person", "key": "eva", "fields": {"name": "Eva"}, "from": place}])
    assert (found.told, fields(found.drafted)) == ([], {"person:eva": {"name": "Eva"}})


def test_nothing_others_rely_on_is_drafted(daemon: Daemon) -> None:
    held = {"name": "Eva", "paid": True, "nuts": "peanuts", "note": "Deposit paid"}
    step = {"what": "Lease signed", "on": "2027-01-20", "state": "done"}
    found = one(
        daemon,
        [
            {"kind": "person", "key": "eva", "fields": held, "draft": list(held)},
            {"kind": "step", "key": "lease", "fields": step, "draft": list(step)},
        ],
    )
    assert fields(found.drafted) == {"person:eva": {"name": "Eva"}}
    assert found.held == []


def test_what_does_not_fit_goes_back_once_and_the_rest_stands(daemon: Daemon) -> None:
    bad = {"kind": "step", "key": "show", "fields": {"what": "The show", "on": "soon"}, "from": "t1"}
    good = {**bad, "fields": {"what": "The show", "on": "2027-02-20"}}
    engine = kit.Script(rows=[{"values": {}, "records": [bad]}, {"values": {}, "records": [good]}])
    found = kit.rows(daemon, kit.made(daemon), engine)
    assert fields(found.told)["step:show"]["on"] == "2027-02-20" and found.left == []
    assert len(engine.asked) == 2 and "step:show" in engine.asked[1][1]
    engine = kit.Script(rows={"values": {}, "records": [bad]})
    found = kit.rows(daemon, kit.made(daemon), engine)
    assert fields(found.told) == {"step:show": {"what": "The show"}} and found.left
    assert len(engine.asked) == 2


def test_a_day_they_named_and_that_stands_nowhere_is_asked_for_once(daemon: Daemon) -> None:
    left_out = {"kind": "step", "key": "show", "fields": {"what": "The show"}, "from": "t1"}
    whole = {**left_out, "fields": {"what": "The show", "on": "2027-02-20"}}
    says = [{"values": {}, "records": [left_out]}, {"values": {}, "records": [whole]}]
    engine = kit.Script(rows=says)
    found = kit.rows(daemon, kit.made(daemon), engine)
    assert '"20 February" (t1)' in engine.asked[1][1]
    assert fields(found.told)["step:show"]["on"] == "2027-02-20" and found.left == []


@pytest.mark.parametrize(
    ("words", "days"),
    [
        ("The notary has us on the 12th of January at 10.", {(1, 12)}),
        ("Zuletzt am 3. März geimpft, wieder am 5.4.2027", {(3, 3), (4, 5)}),
        ("Od 7. července do 9. června, 3.5 hodiny", {(7, 7), (6, 9)}),
        ("المعرض يوم ٢٠ شباط، والتسليم 5 كانون الثاني", {(2, 20), (1, 5)}),
        ("I may 3 times run 3 marathons in 2 decades; March 4, then 10 more", {(3, 4)}),
        ("Rent 936.40 a month, 12.5 kg, version 1.2.3", set()),
    ],
)
def test_a_day_is_read_out_of_a_sentence(words: str, days: set[tuple[int, int]]) -> None:
    assert set(talks.days(words)) == days


def test_told_never_points_to_a_draft_as_told(daemon: Daemon) -> None:
    found = one(
        daemon,
        [
            {"kind": "person", "key": "eva", "fields": {"name": "Eva"}, "draft": ["name"]},
            {"kind": "step", "key": "show", "fields": {"what": "The show", "who": "eva"}, "from": "t1"},
            {"kind": "step", "key": "hall", "fields": {"what": "The hall", "who": "nobody"}, "from": "t1"},
        ],
    )
    assert fields(found.told) == {"step:show": {"what": "The show"}, "step:hall": {"what": "The hall"}}
    assert fields(found.drafted) == {"person:eva": {"name": "Eva"}, "step:show": {"who": "eva"}}


def test_usual_in_a_trade_only_with_the_words_that_were_given(daemon: Daemon) -> None:
    lacks: list[Any] = [
        {"what": "deposit", "changes": "too kind", "then": "guess", "guess": "100", "usual": "in halls"}
    ]
    row = {
        "kind": "step",
        "key": "hall",
        "fields": {"what": "Deposit", "cost": 100},
        "draft": ["what", "cost"],
    }
    usual = {"cost": "in halls", "what": "everywhere"}
    found = one(daemon, [{**row, "usual": usual}], missing=lacks)
    assert found.usual == {"step:hall": {"cost": "in halls"}}


def test_an_answer_that_cannot_be_read_is_asked_for_once_more(daemon: Daemon) -> None:
    engine = kit.Script(rows="I would rather talk about it.")
    with pytest.raises(EngineError):
        kit.rows(daemon, kit.made(daemon), engine)
    assert len(engine.asked) == 2


def test_the_engine_that_asks_nobody_puts_in_what_fits(daemon: Daemon) -> None:
    engine = kit.Script()
    engine.simulated = True
    found = kit.rows(daemon, kit.made(daemon), engine)
    assert engine.asked == [] and found.told == []  # the kept exams have no place in a workshop


# --- the talk -----------------------------------------------------------------------------------------------


def test_who_said_each_line() -> None:
    them = talks.lines(kit.TALK)
    assert [x.theirs for x in them] == [True, False, True, False, False]
    assert [x.at for x in them] == ["t1", "t2", "t3", "t4", "t5"]


def test_a_line_that_nobody_marked_is_not_theirs() -> None:
    talk = 'They said: "A shop"\nWhat Athena understood: a shop with a till\n\nIt opens on Monday.'
    assert [x.theirs for x in talks.lines(talk)] == [True, False, False]


def test_their_own_words_come_back_with_what_was_asked() -> None:
    them = talks.lines(kit.TALK)
    line = next(x for x in them if x.words.startswith("Anna and Ben"))
    [found] = talks.said(them, [f"{line.at}.2", f"{line.at}.2"])
    assert found == {"at": f"{line.at}.2", "words": "Anna has paid.", "asked": "Who takes part?"}
    assert talks.said(them, ["t2", "t99", "p1.1"]) == []


def test_the_talk_of_a_build_up_marks_what_she_settled() -> None:
    ask = {"id": "cost", "ask": "What does it cost?", "options": [{"value": "a", "label": "40"}]}
    kept = {
        "sentence": "A workshop.\n\nIn my barn.",
        "plan": {"questions": [ask]},
        "answers": [{"question": "cost", "values": ["a"], "source": "athena"}],
    }
    them = talks.lines(talks.of(kept))
    assert (them[0].words, them[0].theirs) == ("A workshop. In my barn.", True)
    assert not them[-1].theirs
