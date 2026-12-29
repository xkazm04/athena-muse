"""One step back, whatever it was (ADR 0192)."""

from __future__ import annotations

from typing import Any

import pytest

import athenas_kit
from athena.app import Daemon
from makings_kit import OWL, Drawer, Hand, Held, Model, Refused, drawer, hand, held, her, model, own, step_of

__all__ = ["drawer", "hand", "held", "model"]


def test_every_kind_of_step_is_taken_back_to_what_stood_before(
    hand: Hand, model: Model, disk: Daemon
) -> None:
    model.next["talk"] = [{**OWL, "chosen": {"eyes": "slit"}}]
    was: list[Any] = []

    def step(do: Any) -> None:
        was.append((step_of(hand.see()), disk.spaces.get(hand.id)["name"], disk.settings.look()["form"]))
        do()

    step(lambda: hand.do("choose", field="crop", value="bust"))
    step(lambda: hand.say("an old owl"))
    step(lambda: hand.do("choose", field="eyes", value="any"))
    step(hand.drawn)
    step(lambda: hand.drawn(like=hand.pictures()[1], wish="older"))
    step(lambda: hand.bring(own()))
    step(hand.kept)
    step(lambda: hand.bring(own(3), lids=True))
    step(hand.alive)
    step(lambda: hand.do("day", want=True))
    step(lambda: hand.do("finish", name="Mira", line="Hello.", wear=True))
    step(lambda: hand.do("day", want=False))
    step(lambda: hand.do("choose", field="colour", value="red"))
    step(hand.drawn)
    step(lambda: hand.kept(-1))
    step(lambda: hand.alive(her(hand.now, seed=4)))
    step(lambda: hand.do("finish", name="Mara"))
    drawn = len(hand.pictures())
    while was:
        assert hand.now["can_undo"]
        hand.do("undo")
        now = (step_of(hand.see()), disk.spaces.get(hand.id)["name"], disk.settings.look()["form"])
        assert now == was.pop()
    assert (
        len(hand.pictures()) == drawn - 1
    )  # what was drawn stays; the one that was brought went with its step
    assert not hand.now["can_undo"]
    with pytest.raises(Refused) as no:
        hand.do("undo")
    assert no.value.code == "makings.nothing_back"
    assert [a for a in disk.athenas.all()["athenas"] if a["trust"] != "built_in"] == []


def test_what_was_drawn_can_be_come_back_to(hand: Hand) -> None:
    hand.drawn()
    hand.do("undo")
    assert hand.now["step"] == "talk" and len(hand.pictures()) == 4
    hand.kept(2)
    assert "lids" in hand.now["kept"]
    hand.alive()
    assert hand.now["card"]["made"]["eyes"] == hand.now["rounds"][0]["pictures"][2]["chosen"]["eyes"]


def test_taking_a_step_back_ends_what_it_began(hand: Hand, held: Held, drawer: Drawer, model: Model) -> None:
    hand.do("say", words="an old owl")
    hand.do("undo")
    assert "reading" not in hand.now and hand.now["said"] == []
    held.go()
    assert hand.see()["said"] == [] and "who" not in hand.now  # what it brings afterwards is not taken

    hand.do("draw")
    hand.do("undo")
    assert "doing" not in hand.now and hand.now["rounds"] == []
    held.go()
    assert hand.see()["rounds"] == [] and hand.now["draws"]["left"] == 24

    model.next["talk"] = [{**OWL, "draw": True}]
    hand.do("say", words="an old owl, show me")
    held.works.pop(0)()  # read; the round it began waits
    assert hand.see()["doing"]["what"] == "pictures"
    hand.do("undo")  # one press takes back the words and the round they began
    held.go()
    assert hand.see()["rounds"] == [] and hand.now["said"] == [] and not hand.now["can_undo"]


def test_words_read_later_are_not_lost_with_a_step_that_came_after_them(
    hand: Hand, held: Held, model: Model
) -> None:
    model.next["talk"] = [{**OWL, "chosen": {"crop": "half", "colour": "blue"}}]
    hand.do("say", words="an old blue owl with its wings")
    hand.do("choose", field="eyes", value="lids")
    held.go()
    said = {"matter": "embers", "colour": "blue", "crop": "half"}
    assert hand.see()["chosen"] == {**said, "eyes": "lids"}
    hand.do("undo")
    assert hand.now["chosen"] == said and hand.now["who"] == "an old owl"
    assert hand.lines == ["an old blue owl with its wings", "An old owl, then."] and hand.asks == "draw"
    hand.do("undo")
    assert hand.now["chosen"] == {"matter": "embers"} and hand.now["said"] == []


def test_the_second_picture_is_not_lost_with_a_step_that_came_after_it(hand: Hand, held: Held) -> None:
    hand.do("draw")
    held.go()
    hand.see()
    hand.do("keep", picture_id=hand.pictures()[0])
    hand.do("choose", field="colour", value="red")
    held.go()
    hand.do("undo")
    assert "lids" in hand.now["kept"]


def test_a_worn_one_is_taken_back_with_the_one_before(hand: Hand, disk: Daemon) -> None:
    other = athenas_kit.install(disk.athenas)
    disk.settings.set_look({"form": other})
    hand.named(wear=True)
    assert disk.settings.look()["form"] == hand.now["card"]["id"]
    hand.do("undo")
    assert disk.settings.look()["form"] == other
    hand.do("finish", name="Mira", wear=True)
    disk.settings.set_look({"form": "flock"})  # chosen since: that is not this step's
    hand.do("undo")
    assert disk.settings.look()["form"] == "flock"
    hand.do("finish", name="Mira", wear=True)


def test_one_the_person_took_from_the_shelf_does_not_come_back_by_undo(hand: Hand, disk: Daemon) -> None:
    hand.named()
    id = hand.now["card"]["id"]
    disk.athenas.remove(id)
    assert "card" not in hand.see()
    hand.do("undo")
    assert "card" not in hand.now and hand.now["step"] == "finish"
    hand.do("finish", name="Mira")  # going on with her is another matter
    assert hand.now["card"]["id"] == id


def test_the_words_of_a_round_that_came_to_nothing_go_with_the_step_before(
    hand: Hand, drawer: Drawer
) -> None:
    """Found by the walk: a line of the talk that no step could take back any more."""
    hand.do("choose", field="colour", value="blue")
    drawer.fails = {0, 1, 2, 3}
    hand.drawn(wish="with a crown of thorns")
    assert hand.lines == ["makings.ask.colour", "makings.ask.colour.blue", "with a crown of thorns"]
    hand.do("undo")
    assert hand.now["said"] == [] and hand.now["chosen"] == {"matter": "embers"}


def test_a_round_taken_back_before_a_picture_came_leaves_no_line(hand: Hand, held: Held) -> None:
    hand.do("choose", field="colour", value="blue")
    hand.do("draw", wish="older")
    hand.do("undo")
    assert hand.lines == ["makings.ask.colour", "makings.ask.colour.blue"]
    assert hand.now["chosen"] == {"matter": "embers", "colour": "blue"}
    assert hand.now["can_undo"]
