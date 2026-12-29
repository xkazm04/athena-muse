"""Who she is, left to Athena by one press (ADR 0192), at any time and also while she reads."""

from __future__ import annotations

from athena.makings.store import Kept, Makings
from makings_kit import OWL, Hand, Held, Model, at_once, drawer, hand, held, model

__all__ = ["drawer", "hand", "held", "model"]


def kept(hand: Hand) -> Kept:
    """What is kept of it, with what no window reads."""
    return Makings(hand.daemon.store).get(hand.id)[1]


def test_who_she_is_can_be_left_to_athena(hand: Hand, model: Model) -> None:
    ask = hand.now["ask"]
    assert ask["id"] == "who" and "field" not in ask
    assert [(o["value"], o["label_code"]["code"]) for o in ask["options"]] == [("any", "makings.ask.any")]
    hand.do("choose", field="who", value="any")
    assert hand.asks == "colour" and hand.lines[-2:] == ["makings.ask.who", "makings.ask.any"]
    rev = hand.now["rev"]
    assert hand.do("choose", field="who", value="any")["rev"] == rev  # said already
    model.next["talk"] = [OWL]
    hand.say("an old owl")
    hand.drawn()
    assert {p["being"] for p in kept(hand)["rounds"][0]["pictures"]} == {OWL["look"]}
    hand.do("choose", field="who", value="any")
    assert "who" not in hand.now and hand.asks == "draw"  # something is different now
    hand.do("undo")
    assert hand.now["who"] == "an old owl"
    hand.do("choose", field="who", value="any")
    hand.drawn()
    shown = {p["being"] for p in kept(hand)["rounds"][1]["pictures"]}
    assert len(shown) == 4 and OWL["look"] not in shown


def test_you_decide_pressed_while_she_reads_wins(hand: Hand, held: Held, model: Model) -> None:
    """Nothing in the making is different by it, and still it is what the person said last: also of what she
    had not asked about yet."""
    model.next["talk"] = [{**OWL, "chosen": {"eyes": "lids", "colour": "blue"}}]
    hand.do("say", words="an old blue owl, asleep")
    assert hand.asks == "who"
    hand.do("choose", field="colour", value="any")
    hand.do("choose", field="who", value="any")
    held.go()
    asleep = {"matter": "embers", "eyes": "lids"}
    assert hand.see()["chosen"] == asleep and "who" not in hand.now
    hand.do("undo")
    assert hand.now["who"] == "an old owl" and hand.now["chosen"] == asleep
    hand.do("undo")
    assert hand.now["chosen"] == {**asleep, "colour": "blue"}


def test_who_she_is_said_while_the_last_one_is_refused_is_not_lost(
    hand: Hand, held: Held, model: Model
) -> None:
    detective = {"reply": "A detective.", "who": "Sherlock", "look": "A lean man."}
    model.next = {"talk": [detective, OWL], "look": [{"who": "known", "wish": "fine", "words": ""}]}
    hand.do("say", words="Sherlock Holmes")
    held.go()
    hand.do("draw")
    hand.do("say", words="or an old owl")
    drawing, reading = held.works
    held.works.clear()
    model.during = lambda: at_once(drawing)  # refused while she reads the next words
    at_once(reading)
    assert hand.see()["who"] == "an old owl" and "makings.says.no_person" in hand.lines
    assert "doing" not in hand.now and hand.asks == "draw"


def test_words_answer_what_she_asks_by_then(hand: Hand, held: Held, model: Model) -> None:
    """Said to one question, read after an option brought the next: that one is answered all the same."""
    model.next["talk"] = [{"reply": "Blue.", "chosen": {"colour": "blue"}}]
    hand.do("say", words="blue")
    model.during = lambda: hand.do("choose", field="who", value="any")
    held.go()
    assert hand.see()["chosen"]["colour"] == "blue" and hand.asks == "draw"
