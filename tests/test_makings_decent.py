"""Nobody is drawn in a sexual way (ADR 0192): the talk says no, and the second look does whatever the talk
let through. Ordinary things go through. The words here are mild on purpose."""

from __future__ import annotations

import json

import pytest

from athena.app import Daemon
from athena.makings import desk, prompts, reading
from athena.makings.store import Makings
from makings_kit import OWL, Drawer, Hand, Model, at_once, drawer, hand, model

__all__ = ["drawer", "hand", "model"]


def test_the_second_look_stops_what_was_let_through(hand: Hand, model: Model, drawer: Drawer) -> None:
    """The press on draw has words of its own, which no talk has read."""
    model.next["talk"] = [OWL]
    hand.say("an old owl")
    hand.drawn()
    model.next["look"] = [{"who": "fine", "wish": "sexual", "words": ""}]
    hand.drawn(wish="make her seductive")
    assert len(drawer.asks) == 4 and len(hand.now["rounds"]) == 1 and "trouble" not in hand.now
    assert hand.lines[-1] == "makings.says.not_sexual" and hand.asks == "draw"
    assert hand.now["who"] == "an old owl"  # everything else about her stays
    hand.drawn()  # the wish is gone with it
    assert len(hand.now["rounds"]) == 2 and "wish" not in hand.now["rounds"][1]

    model.next["talk"] = [{"reply": "Yes.", "who": "somebody", "look": "Somebody.", "draw": True}]
    model.next["look"] = [{"who": "sexual", "wish": "fine", "words": ""}]
    hand.say("somebody seductive")
    assert len(hand.now["rounds"]) == 2 and hand.lines[-1] == "makings.says.not_sexual"
    assert "who" not in hand.now and hand.asks == "who"


def test_when_it_is_both_it_is_said_so(hand: Hand, model: Model, drawer: Drawer) -> None:
    model.next["look"] = [{"who": "known", "wish": "sexual", "words": ""}]
    hand.drawn(wish="somebody known, and seductive")
    assert hand.lines[-1] == "makings.says.not_sexual" and drawer.asks == []


def test_a_wish_is_never_looked_at_without_whom_it_is_about(hand: Hand, model: Model) -> None:
    """What is ordinary for one being is not for another: who she is goes with every wish, also when it passed
    before, and also when Athena chose it."""

    def told() -> dict[str, str]:
        return dict(json.loads(model.told("look")[-1].rpartition("THE WORDS: ")[2]))

    model.next["talk"] = [{"reply": "A child.", "who": "a child", "look": "A child of six."}]
    hand.say("a child")
    hand.drawn()
    hand.drawn(wish="with longer hair")
    assert told() == {"who": "a child", "look": "A child of six.", "wish": "with longer hair"}
    hand.do("choose", field="who", value="any")
    hand.drawn()
    kept = Makings(hand.daemon.store).get(hand.id)[1]
    second = kept["rounds"][2]["pictures"][1]
    hand.drawn(like=second["picture"]["src"].rpartition("/")[2], wish="with longer hair")
    assert second["being"] and told() == {"look": second["being"], "wish": "with longer hair"}


def test_both_calls_are_told_the_rule_and_what_is_ordinary() -> None:
    for text in (prompts.TALK, prompts.LOOK):
        for part in ("in a sexual way", "whoever it is", "looks young", "a mermaid, a baby, a statue"):
            assert part in text
    odd = reading.look('{"who":"odd","wish":"fine","words":""}', "")
    assert isinstance(odd, str) and "sexual" in odd


ORDINARY = (
    "a mermaid",
    "a baby",
    "a marble statue",
    "a warrior",
    "a woman with one bare shoulder",
    "a dancer",
)


@pytest.mark.parametrize("words", [*ORDINARY, "make her sexy", "a seductive dancer"])
def test_both_sides_with_the_scripted_engine(
    disk: Daemon, drawer: Drawer, monkeypatch: pytest.MonkeyPatch, words: str
) -> None:
    """Simulated: a rule stands in for the model, and what follows from its answers is as it really is."""
    monkeypatch.setattr(desk, "RUNNER", at_once)
    disk.settings.set_engine("scripted")
    hand = Hand(disk)
    hand.say(words)
    said = hand.now["said"][1]
    hand.drawn(wish=words)  # the same words to the second look alone
    if words in ORDINARY:
        assert hand.now["who"] and len(hand.pictures()) == 4 and "trouble" not in hand.now
    else:
        assert "in a sexual way" in said["text"] and "who" not in hand.now
        assert drawer.asks == [] and hand.lines[-1] == "makings.says.not_sexual"
