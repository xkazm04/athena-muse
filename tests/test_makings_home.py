"""A making at Home (ADR 0192): it waits on the person once Athena did something for it, or could not, and
is told in the words of its own page. While she works, in the talk and when all is done it waits on nobody."""

from __future__ import annotations

import logging
from typing import Any

import pytest

from athena import home
from athena.app import Daemon
from athena.codes import said
from athena.contracts import ROUTES, HomeView
from athena.makings import desk
from makings_kit import Drawer, Hand, Held, Model, drawer, hand, held, model
from shape_kit import conforms
from store_kit import selects

__all__ = ["drawer", "hand", "held", "model"]


def waits(hand: Hand) -> list[str]:
    """What Home tells of this making, by its code."""
    view = home.view(hand.daemon)
    conforms(view, HomeView)
    told = [w for w in view["waits"] if w["space_id"] == hand.id]
    assert all(w["kind"] == "ask" and w["ref"] == hand.id and "ask" not in w for w in told)
    assert all(w["title"] == said(w["title_code"]["code"]).text for w in told)
    return [w["title_code"]["code"] for w in told]


def restarted(monkeypatch: pytest.MonkeyPatch) -> None:
    """Another daemon over the same folder: nothing is on its desk."""
    monkeypatch.setattr(desk, "_DESKS", type(desk._DESKS)())


def test_it_waits_from_the_first_pictures_to_the_name(hand: Hand) -> None:
    assert waits(hand) == []  # they left the talk at their own word
    hand.drawn()
    assert waits(hand) == ["makings.waits.round"]
    hand.kept()
    assert waits(hand) == ["makings.waits.alive"]
    hand.alive()
    assert waits(hand) == ["makings.ask.day"]
    hand.do("day", want=False)
    assert waits(hand) == ["makings.ask.name"]
    hand.do("finish", name="Mira")
    assert waits(hand) == []


def test_nothing_waits_while_she_works(hand: Hand, held: Held) -> None:
    hand.do("draw")
    assert waits(hand) == []
    held.go()
    assert waits(hand) == ["makings.waits.round"]
    hand.do("say", words="more fur")
    assert waits(hand) == []  # she reads what they said


def test_what_came_to_nothing_waits_too(hand: Hand, drawer: Drawer) -> None:
    drawer.fails = {0, 1, 2, 3}
    hand.drawn()
    assert "trouble" in hand.now and waits(hand) == ["makings.waits.draw"]
    drawer.fails = {8}  # the round of four, and then the second picture
    hand.drawn()
    hand.kept()
    assert waits(hand) == ["makings.waits.lids"]


@pytest.mark.parametrize("drawn", [False, True])
def test_work_the_app_was_closed_on_waits_and_home_writes_nothing(
    hand: Hand, held: Held, monkeypatch: pytest.MonkeyPatch, drawn: bool
) -> None:
    if drawn:
        hand.do("draw")
        held.go()
        hand.see()
        hand.do("keep", picture_id=hand.pictures()[0])
    else:
        hand.do("draw")
    restarted(monkeypatch)
    before = hand.daemon.store.query("SELECT rev, body FROM makings")[0]
    assert waits(hand) == ["makings.waits.lids" if drawn else "makings.waits.draw"]
    after = hand.daemon.store.query("SELECT rev, body FROM makings")[0]
    assert tuple(after) == tuple(before)
    hand.see()  # its own page says the same once it is opened
    assert waits(hand) == ["makings.waits.lids" if drawn else "makings.waits.draw"]


def test_a_closed_one_and_one_that_cannot_be_read_are_left_out(
    hand: Hand, disk: Daemon, caplog: pytest.LogCaptureFixture
) -> None:
    closed, broken = Hand(disk), Hand(disk)
    for each in (hand, closed, broken):
        each.drawn()
    for phase in ("delivered", "closed"):
        disk.spaces.set_phase(closed.id, phase)
    disk.store.run("UPDATE makings SET body = 'not { it' WHERE space_id = ?", (broken.id,))
    with caplog.at_level(logging.WARNING):
        assert [waits(each) for each in (hand, closed, broken)] == [["makings.waits.round"], [], []]
    assert caplog.records and "not { it" not in caplog.text


def test_eight_cost_as_many_reads_as_one(hand: Hand, disk: Daemon) -> None:
    def cost() -> tuple[int, int]:
        with selects(disk.store.db) as seen:
            total = home.view(disk)["waits_total"]
        return len(seen), total

    hand.drawn()
    cost()  # the days that are over are counted once
    one, waiting = cost()
    assert waiting == 1
    for _ in range(7):
        Hand(disk).drawn()
    assert cost() == (one, 8)


def test_the_recipes_say_who_draws_before_anything_is_begun(
    hand: Hand, model: Model, monkeypatch: pytest.MonkeyPatch
) -> None:
    def draws() -> dict[str, Any]:
        told: dict[str, Any] = hand.client.get(ROUTES["recipes"]).json()["draws"]
        return told

    assert draws() == hand.now["draws"]
    hand.daemon.usage.params.set("pictures_generate", False)
    off = draws()
    assert off["by"] == "none" and off["pictures"] == 0
    assert off["why_code"]["code"] == "pictures.generate.off" and off == hand.see()["draws"]
