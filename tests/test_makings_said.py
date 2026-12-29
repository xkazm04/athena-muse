"""What is said by rule while an Athena is made (ADR 0192): it fits a he, a she and a tree, and names
nothing that cannot be drawn."""

from __future__ import annotations

import re

from athena.codes.makings import CODES
from athena.makings import prompts, reading
from athena.makings.scripted import answer
from athena.recipes.format import FIELDS, FIXED
from makings_kit import Drawer, Hand, Model, drawer, hand, model

__all__ = ["drawer", "hand", "model"]

PERSON = re.compile(r"\b(?:she|her|hers|herself|he|him|his|himself)\b", re.I)
SAID = {code: said if isinstance(said, str) else " ".join(said) for code, said in CODES.items()}


def test_no_sentence_has_a_pronoun_for_whoever_is_made() -> None:
    """The person had said "he", and was asked "Which one is she?"."""
    assert {code: said for code, said in SAID.items() if PERSON.search(said)} == {}


def test_what_cannot_be_drawn_is_named_nowhere() -> None:
    for code, said in SAID.items():
        assert not re.search(r"\b(?:wire|petals?|thread|rope)\b", said, re.I), code
    assert not any(code.startswith("makings.ask.matter") for code in CODES)


def test_every_answer_has_its_words() -> None:
    for field, values in FIELDS.items():
        assert field in FIXED or all(f"makings.ask.{field}.{v}" in CODES for v in values)


def test_what_is_asked_first_says_what_she_draws_with(hand: Hand, model: Model) -> None:
    assert hand.now["ask"]["text_code"]["code"] == "makings.ask.who" and "sparks" in hand.now["ask"]["text"]
    hand.say("a wolf")
    system, told = model.calls[-1][1][0]["content"], model.told("talk")[-1]
    assert "Sparks are all you draw with" in system and "matter:" not in system
    assert "matter" not in told and not PERSON.search(told)
    hand.drawn()
    hand.say("larger ears")  # what the pictures were drawn with is told, and that one goes without saying
    assert "eyes iris" in model.told("talk")[-1] and "matter embers" not in model.told("talk")[-1]


def test_neither_call_calls_the_being_a_she_by_itself() -> None:
    """A model takes the word up. Where the rule about the word itself stands, both are named."""
    rule = next(line for line in prompts.TALK.splitlines() if line.startswith("- Speak of the being"))
    rest = prompts.TALK.replace("\\\n", " ").partition(rule)
    assert not PERSON.search(rest[0]) and not PERSON.search(prompts.LOOK)


def test_left_to_her_it_says_so_only_where_every_picture_is_another(hand: Hand, model: Model) -> None:
    def said() -> str | None:
        return next(o for o in hand.now["ask"]["options"] if o["value"] == "any").get("says")

    assert said()
    for field, differs in (
        ("colour", True),
        ("eyes", False),
        ("crop", True),
        ("pose", False),
        ("heart", False),
    ):
        with_ask = {"reply": "I see.", "ask": field}
        model.next["talk"] = [with_ask]
        hand.say("I do not know that yet")
        assert hand.asks == field and bool(said()) is differs
        hand.do("undo")


def test_a_wish_for_another_material_is_drawn_in_sparks_and_she_says_so(
    hand: Hand, model: Model, drawer: Drawer
) -> None:
    """A wish typed beside a picture is read by nobody but the second look."""
    looked = {"who": "fine", "wish": "fine", "words": "It smiles.", "stuff": True}
    model.next["look"] = [looked, {**looked, "stuff": "no"}]
    hand.drawn(wish="made of water, and smiling")
    assert hand.lines[-1] == "makings.says.only_sparks" and len(hand.pictures()) == 4
    assert all("It smiles." in a.prompt and "water" not in a.prompt for a in drawer.asks)
    hand.drawn(wish="smiling more")
    assert hand.lines[-1] == "smiling more"
    alone = reading.look('{"who":"fine","wish":"fine","words":"","stuff":true}', "")
    assert isinstance(alone, reading.Looked) and not alone.stuff  # nobody wished for anything
    told = answer(prompts.LOOK, 'THE WORDS: {"wish": "of rope"}')
    assert told is not None and '"words": "", "stuff": true' in told


def test_the_scripted_engine_reads_a_he() -> None:
    told = answer(prompts.TALK, 'THE PERSON SAYS: "he is a grey wolf."')
    assert told is not None and '"who": "a grey wolf"' in told
