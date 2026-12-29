"""A head alone has no chest for a light (ADR 0192): when both are asked for, the later one holds, she says
so, and a step back brings the earlier one again."""

from __future__ import annotations

import pytest

import athenas_kit
from athena.app import Daemon
from makings_kit import Drawer, Hand, Held, Model, drawer, hand, held, model

__all__ = ["drawer", "hand", "held", "model"]

HEART, CROP = "makings.says.gives_way.heart", "makings.says.gives_way.crop"
EMBERS = {"matter": "embers"}


def test_the_later_option_holds_and_she_says_so(hand: Hand) -> None:
    hand.do("choose", field="heart", value="chest")
    hand.do("choose", field="crop", value="bust")
    assert HEART not in hand.lines  # there is room for it
    hand.do("choose", field="crop", value="face")
    assert hand.now["chosen"] == {**EMBERS, "crop": "face"} and hand.lines[-1] == HEART
    hand.do("undo")
    assert hand.now["chosen"] == {**EMBERS, "crop": "bust", "heart": "chest"} and HEART not in hand.lines
    hand.do("choose", field="crop", value="face")
    hand.do("choose", field="heart", value="throat")
    assert hand.now["chosen"] == {**EMBERS, "crop": "face", "heart": "throat"}
    hand.do("choose", field="heart", value="chest")
    assert hand.now["chosen"] == {**EMBERS, "heart": "chest"} and hand.lines[-1] == CROP
    hand.drawn()
    assert all(p["chosen"]["crop"] != "face" for p in hand.now["rounds"][0]["pictures"])


def test_a_picture_with_a_light_in_its_chest_loses_it_as_a_head_alone(hand: Hand, drawer: Drawer) -> None:
    """The way the wolf was made: the light in the chest first, then only the head."""
    hand.do("choose", field="heart", value="chest")
    hand.drawn()
    hand.do("choose", field="heart", value="any")
    hand.do("choose", field="crop", value="face")
    hand.drawn(like=hand.pictures()[0])
    made = [p["chosen"] for p in hand.now["rounds"][1]["pictures"]]
    assert {(m["crop"], m["heart"]) for m in made} == {("face", "none")}
    assert all("There is no other light" in a.prompt for a in drawer.asks[4:])


@pytest.mark.parametrize(
    ("said", "decided", "line"),
    [
        ({"crop": "face", "heart": "chest"}, {"heart": "chest"}, CROP),
        ({"heart": "chest", "crop": "face"}, {"crop": "face"}, HEART),
        ({"heart": "chest", "crop": "bust"}, {"heart": "chest", "crop": "bust"}, None),
        ({"heart": "chest", "crop": None}, {"heart": "chest"}, None),
    ],
)
def test_words_that_ask_for_both(
    hand: Hand, model: Model, said: dict[str, str | None], decided: dict[str, str], line: str | None
) -> None:
    """She says it by rule only when the words read did not settle it themselves."""
    hand.do("choose", field="crop", value="face")
    model.next["talk"] = [{"reply": "A light in the chest.", "chosen": said}]
    hand.say("with a light in the chest")
    assert hand.now["chosen"] == {**EMBERS, **decided}
    assert hand.lines[-1] == (line or "A light in the chest.")


def test_an_option_pressed_after_the_words_is_the_later_one(hand: Hand, held: Held, model: Model) -> None:
    model.next["talk"] = [{"reply": "A light in the chest.", "chosen": {"heart": "chest"}}]
    hand.do("say", words="with a light in the chest")
    hand.do("choose", field="crop", value="face")
    held.go()
    assert hand.see()["chosen"] == {**EMBERS, "crop": "face"} and hand.lines[-1] == HEART
    hand.do("undo")
    assert hand.now["chosen"] == {**EMBERS, "heart": "chest"}


def test_begun_like_one_that_has_both_it_is_the_head_that_stays(disk: Daemon, model: Model) -> None:
    made = {**athenas_kit.MADE, "crop": "face", "heart": "chest"}
    hand = Hand(
        disk, like=athenas_kit.install(disk.athenas, athenas_kit.packed(athenas_kit.about(made=made)))
    )
    assert hand.now["chosen"]["crop"] == "face" and "heart" not in hand.now["chosen"]
    assert hand.lines == ["makings.says.like", HEART] and hand.asks == "who"
