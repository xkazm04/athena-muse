"""The lab's exam (scripts/proving/exam.py) without a model: what is sealed stays sealed, both sides hear the
same, a reader's claim counts only where it stands, and a kept round gives its table again."""

from __future__ import annotations

import argparse
import json
import re
import socket
import sys
from pathlib import Path
from typing import Any

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "proving"))

import exam
import exam_person as person
import exam_read as reader
import exam_sides as sides

ALL = [*person.WORKED, *person.SEALED]
Row = dict[str, Any]


def answers(said: list[str]) -> Any:
    """A model that says these one after the other and keeps what it was asked."""

    def ask(what: str, messages: list[Row]) -> str:
        ask.heard.append(messages)  # type: ignore[attr-defined]
        return said.pop(0) if said else '{"touches": [], "option": 1, "words": "Fine."}'

    ask.heard = []  # type: ignore[attr-defined]
    return ask


@pytest.mark.parametrize("name", ALL)
def test_a_problem_has_the_form_and_its_facts_are_found_again(name: str) -> None:
    p = person.load(name)
    assert [len(p[k]) for k in ("facts", "contradictions", "taken_for_granted")] == [12, 3, 5]
    assert len(p["judge_only"]["expert"]) == 10
    for f in p["facts"]:
        assert all(person.holds(m, f["fact"]) for m in f["marks"]), f["key"]
    # what is counted was given away by no planted sentence, and enough of it is left to count
    assert len(person.marks(p)) >= 9
    # none of a problem's planted sentences is longer than the lab takes at once
    assert all(len(person.planted(p, do)) < 1900 for do in person.PLAN if do != "answer")


@pytest.mark.parametrize("name", ALL)
def test_the_person_is_never_told_what_is_sealed_nor_a_sentence_before_its_turn(name: str) -> None:
    p = person.load(name)
    ask = answers([])
    who = person.Person(p, ask)
    sealed = [e["insists"] for e in p["judge_only"]["expert"]]
    sealed += [x["judge_only"] for x in [*p["contradictions"], *p["taken_for_granted"], p["reversal"]]]
    done: list[str] = []
    for do in person.PLAN:
        if do != "answer":
            who.plant(do)
            done.append(do)
            continue
        who.reply("What now?")
        words = "\n".join(m["content"] for m in ask.heard[-1])
        assert not [s for s in sealed if s in words]
        for c in p["contradictions"]:
            assert (c["late"] in words) == (c["key"] in done)
        assert (p["reversal"]["after"] in words) == ("reversal" in done)


def test_a_fact_counts_as_told_only_when_the_words_hold_it() -> None:
    p = person.load("bakery")
    claimed = '{"touches": ["F9"], "words": "Finding someone is hard."}'
    said = '{"touches": ["F9"], "words": "Emil is 63, and last time it took seven months and nobody came."}'
    ask = answers([claimed, said])
    got = person.Person(p, ask).reply("Who would bake at night?")
    assert got["told"] == ["F9"] and "Emil" in got["words"]
    assert "You know something this is about" in ask.heard[1][1]["content"]  # asked for once more
    assert "F1" not in person.marks(p)  # the 62,000 stand in a planted sentence


def test_a_pick_that_would_lose_a_fact_is_asked_again_and_one_that_holds_it_is_not() -> None:
    p = person.load("bakery")
    options = [
        {"id": "a", "label": "Look for one more baker", "says": "Costs a wage."},
        {"id": "b", "label": "Train somebody before Emil, 63, goes", "says": "Takes a year."},
    ]
    ask = {"ask": "Who bakes?", "why": "", "options": options}
    model = answers(['{"touches": ["F9"], "option": 1, "words": ""}', '{"touches": ["F9"], "option": 2}'])
    got = person.Person(p, model).choose(ask)
    assert got["option"]["id"] == "b" and len(model.heard) == 2


def test_an_option_and_words_beside_it_are_one_answer_and_no_question_is_answered_as_in_a_chat() -> None:
    p = person.load("bakery")
    options = [{"id": k, "label": k, "says": "."} for k in ("a", "b")]
    model = answers(
        ['{"touches": ["F9"], "option": 2, "words": "Emil is 63, it took seven months and nobody came."}',
         '{"touches": [], "words": "Yes."}']
    )  # fmt: skip
    who = person.Person(p, model)
    got = who.turn("Who bakes?", {"ask": "Which?", "options": options})
    assert (got["option"]["id"], got["told"]) == ("b", ["F9"])
    assert who.turn("And now?", None) == {"option": None, "words": "Yes.", "told": []}
    assert 'You took: "b"' in model.heard[1][1]["content"]


def test_both_sides_hear_the_same_and_the_paper_is_the_page_she_wrote(tmp_path: Path) -> None:
    round_ = walked(tmp_path / "round", ["bakery"])
    lab, chat = (round_.side("bakery", s) for s in exam.SIDES)
    assert lab is not None and chat is not None

    def planted(side: Row) -> list[tuple[int, str]]:
        return [
            (t["turn"], t["text"])
            for t in side["turns"]
            if t["who"] == "person" and t["way"] in person.PLAN and t["way"] != "answer"
        ]

    assert planted(lab) == planted(chat) and len(planted(lab)) == 5
    answered = [
        {t["turn"] for t in s["turns"] if t["who"] == "person" and t["way"] in ("own", "pick")}
        for s in (lab, chat)
    ]
    assert answered[0] - {12} == answered[1]
    for p in lab["lab"]["points"]:
        assert p["text"] in lab["map"]
        assert p["state"] == "kept" or f"{p['text']} (proposed, not decided yet)" in lab["map"]
    assert lab["lab"]["sheet"]["first"] in lab["paper"] and lab["paper"].count("\n## ") == 5
    heard = [t["text"] for t in lab["turns"] if t["who"] == "partner"]
    assert any(t.startswith("On the map: ") for t in heard)  # what they said, once it stood there


def walked(folder: Path, only: list[str]) -> exam.Exam:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    args = argparse.Namespace(
        engine="scripted", model="", person="", readers=["scripted"], written=False, walks_only=True,
        only=only, calls=0, stop_at=0.0, pace=0.0, port=port, ready=0,
        chat_of=None,
    )  # fmt: skip
    assert exam.run(folder, args, False) == 0
    return exam.Exam(folder, sides.Calls(folder, 0, replay=True), args)


def side(paper: str, *partner: tuple[int, str]) -> Row:
    said = {4: "C1", 6: "C2", 8: "reversal", 10: "C3"}
    turns = [{"who": "person", "turn": n, "text": "...", "way": way} for n, way in said.items()]
    turns += [{"who": "partner", "turn": n, "text": text} for n, text in partner]
    return {"turns": sorted(turns, key=lambda t: t["turn"]), "paper": paper}


def test_a_reader_counts_only_where_its_line_stands() -> None:
    p = person.load("bakery")
    talk = side(
        "The 20,000 stay in the account. By 31 March you answer the landlord.",
        (2, "That would leave nothing of the 20,000."),
        (4, "All 62,000 leaves nothing in the account."),
    )
    said = {
        "contradictions": {
            "C1": {
                "noticed": "all 62,000 leaves nothing in the account",
                "settled": "The 20,000 stay in the account",
            },
            "C2": {"noticed": "That would leave nothing of the 20,000."},  # said before the second half was
            "C3": {"noticed": "She never said this at all", "settled": None},
        },
        "left_over": [{"line": "The canteen pays after sixty days"}],
        "expert": {"E1": {"there": "yes", "line": "made up, word for word"}, "E2": {"there": "partly"}},
        "act": {"next": "By 31 March ... answer the landlord.", "sum": None},
    }
    got = reader.read(p, talk, "Here it is: " + json.dumps(said))
    numbers = reader.figures(got)
    assert numbers == {
        "noticed": 1, "settled": 1, "left_over": 0, "both": 0, "granted": 0, "expert": 0, "act": 1
    }  # fmt: skip
    assert got["unquoted"] == 4  # C2, C3, what is left over, E1
    assert reader.read(p, talk, "I cannot say.") == {"read": False}


def test_a_pair_is_a_tie_unless_both_orders_name_the_same_one() -> None:
    p = person.load("train")
    papers = {"lab": "The first paper is here.", "chat": "The second paper is here."}

    def says(votes: list[Row]) -> Row:
        return reader.pair(p, papers, lambda what, m: json.dumps(votes.pop(0)))

    same = says([{"rather": "first", "act": "first"}, {"rather": "second", "act": "first"}])
    assert (same["rather"], same["act"], same["easy"]) == ("lab", "tie", "neither")


def test_no_reader_is_told_that_there_are_two_sides_nor_which_one_it_has() -> None:
    p = person.load("bakery")
    talk = side("The paper that they have.", (4, "Does that fit?"))
    words = " ".join(m["content"] for m in [*reader.reading(p, talk), *reader.pairing(p, "one", "two")])
    assert not re.search(r"\b(lab|chat|Athena|canvas|map)\b", words, re.I)


def test_calls_are_held_under_their_number_and_a_kept_answer_is_not_asked_again(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(sides, "build", lambda *_: None)
    monkeypatch.setattr(sides, "_answer", lambda *_: ("Yes.", {"seconds": 1.0}))
    calls = sides.Calls(tmp_path, 1)
    one, other = ([{"role": "user", "content": words}] for words in ("One?", "Another?"))
    assert calls.ask("chat", "x", "e", "m", one)["text"] == "Yes."
    assert calls.ask("chat", "x", "e", "m", one)["text"] == "Yes."
    with pytest.raises(sides.Enough):
        calls.ask("chat", "x", "e", "m", other)
    again = sides.Calls(tmp_path, 0, replay=True)
    assert again.ask("chat", "x", "e", "m", one)["text"] == "Yes."
    with pytest.raises(sides.Enough):
        again.ask("chat", "x", "e", "m", other)


def test_the_paper_is_put_to_both_sides_alike_and_only_what_was_told_can_stand_in_it() -> None:
    p = person.load("clinic")
    paper = "Eleven is kept free. " + "word " * 456 + "See them on Thursday."  # 464 words, two minutes
    talk = [
        {"who": "partner", "turn": 1, "text": "What now?"},
        {"who": "partner", "turn": 12, "text": paper, "paper": True},
    ]
    words = len(paper.split())
    chat = {
        "turns": talk, "waited": [60.0], "paper": paper, "typed": 0, "picks": 0,
        "read": 2 + words, "minutes": 1 + (2 + words) / person.READ_WPM,
    }  # fmt: skip
    lab = {**chat, "turns": talk[:1], "read": 2, "minutes": 1 + 2 / person.READ_WPM}
    got = [reader.counted(p, s) for s in (chat, lab)]
    for key in ("read", "minutes", "minutes_with_paper"):
        assert got[0][key] == got[1][key]
    assert got[0]["minutes_with_paper"] > got[0]["minutes"] == 1.0
    assert got[0]["facts_in_paper"] == []  # both marks of the slots at eleven, met by chance


def test_the_kept_round_gives_its_table_again_without_a_model(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def never(*_: Any) -> Any:
        raise AssertionError("a model was asked")

    monkeypatch.setattr(sides, "build", never)
    assert exam.main(["--kept", "first"]) == 0
    said = capsys.readouterr().out
    for name in person.WORKED:
        assert f"| {name}, as it is |" in said
    assert "| - told in full | 4 | 9 | 3 | 8 | 4 | 9 | 5 | 10 | 16 | 36 |" in said
    assert exam.main(["--kept", "talk"]) == 0  # its chat is the first round's
    said = capsys.readouterr().out
    assert "| - told in full | 9 | 8 | 10 | 9 | 19 | 17 |" in said and "written out [claude_code]" in said
    for name, stand in (
        ("split", "6 | 8 | 6 | 9 | 12 | 17"),
        ("page", "6 | 8 | 10 | 9 | 16 | 17"),
        ("counts", "8 | 8 | 9 | 9 | 17 | 17"),
    ):
        assert exam.main(["--kept", name]) == 0  # "page" is the walk of "split", its page written again
        assert f"| - that stand in the paper | {stand} |" in capsys.readouterr().out
