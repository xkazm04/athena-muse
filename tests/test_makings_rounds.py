"""Her pictures (ADR 0192): a round, what a window saw, the second picture, and those of one's own."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from athena import pictures
from athena.app import Daemon
from athena.codes import said as says
from athena.contracts import MAKING_UPLOAD_MAX, ROUTES
from athena.makings import words
from makings_kit import OWL, Drawer, Hand, Held, Model, Refused, drawer, hand, held, her, model, on_a_key, own

__all__ = ["drawer", "hand", "held", "model"]


def setting(hand: Hand, key: str, value: Any) -> None:
    hand.daemon.usage.params.set(key, value)


def code(hand: Hand) -> str:
    """What stands as a trouble."""
    return str(hand.now["trouble"]["reason_code"]["code"])  # type: ignore[typeddict-item]


def test_each_picture_is_there_as_soon_as_it_is_drawn(hand: Hand, drawer: Drawer, held: Held) -> None:
    setting(hand, "pictures_at_once", 1)
    seen = []
    drawer.during = lambda _n: seen.append(hand.see()["doing"])
    hand.do("draw")
    assert "ask" not in hand.now and hand.now["step"] == "rounds"  # there is nothing to choose from yet
    held.go()
    assert [(d["n"], d["of"], len(d["trying"])) for d in seen] == [(0, 4, 4), (1, 4, 3), (2, 4, 2), (3, 4, 1)]
    round_ = hand.see()["rounds"][0]
    assert [p["chosen"] for p in round_["pictures"]] == seen[0]["trying"]
    assert "doing" not in hand.now and hand.asks == "round"


def test_a_round_and_the_whole_making_are_bounded(hand: Hand, drawer: Drawer) -> None:
    setting(hand, "making_pictures_round", 3)
    setting(hand, "making_pictures_max", 8)
    assert hand.see()["draws"] == {"by": "scripted", "pictures": 3, "left": 8}
    hand.drawn()
    hand.drawn()
    assert hand.now["draws"]["pictures"] == 1 and hand.now["draws"]["left"] == 2
    hand.drawn()  # one is left for the second picture
    assert len(drawer.asks) == 7
    assert (hand.now["draws"]["pictures"], hand.now["draws"]["left"]) == (0, 1)
    assert hand.now["draws"]["why_code"]["code"] == "makings.full"
    with pytest.raises(Refused) as no:
        hand.do("draw")
    assert no.value.code == "makings.full" and len(drawer.asks) == 7
    hand.kept()
    assert "lids" in hand.now["kept"] and hand.now["draws"]["left"] == 0
    hand.kept(1)
    assert "lids" not in hand.now["kept"] and "doing" not in hand.now
    assert hand.now["ask"]["text_code"]["code"] == "makings.ask.alive.bring"
    setting(hand, "making_pictures_max", 9)
    hand.kept(1)  # allowed one more, she tries again
    assert "lids" in hand.now["kept"]


def test_a_round_begins_from_the_picture_the_person_pointed_at(hand: Hand, drawer: Drawer) -> None:
    hand.drawn()
    third = hand.pictures()[2]
    hand.drawn(like=third, wish="with a longer neck")
    round_ = hand.now["rounds"][1]
    assert (round_["like"], round_["wish"]) == (third, "with a longer neck")
    assert hand.lines[-1] == "with a longer neck"
    assert {a.like for a in drawer.asks[:4]} == {None} and {a.like for a in drawer.asks[4:]} == {third}
    assert all(a.prompt.startswith("with a longer neck.") and a.shape == "tall" for a in drawer.asks[4:])
    hand.drawn()  # and the next one is anew
    assert "like" not in hand.now["rounds"][2] and drawer.asks[8].like is None
    for like in ("pic_0000000000000000", 4):
        with pytest.raises(Refused) as no:
            hand.do("draw", like=like)
        assert no.value.code == "makings.picture.gone"


def test_one_thing_is_drawn_at_a_time(hand: Hand, held: Held) -> None:
    hand.bring(own())
    hand.do("draw")
    mine = hand.pictures()[0]
    for name, body in (("draw", {}), ("draw", {"like": mine}), ("keep", {"picture_id": mine})):
        with pytest.raises(Refused) as no:
            hand.do(name, **body)
        assert no.value.status == 409 and no.value.code == "makings.busy.pictures"
    held.go()
    hand.see()
    hand.do("keep", picture_id=hand.pictures()[1])
    for refused in (lambda: hand.do("draw"), lambda: hand.bring(own(2), lids=True)):
        with pytest.raises(Refused) as no:
            refused()
        assert no.value.code == "makings.busy.pictures"
    held.go()
    assert "lids" in hand.see()["kept"]


def test_some_that_could_not_be_drawn_are_missing(hand: Hand, drawer: Drawer) -> None:
    setting(hand, "pictures_at_once", 1)
    drawer.fails = {1, 2}
    hand.drawn()
    (round_,) = hand.now["rounds"]
    assert len(round_["pictures"]) == 2 and round_["missing"] == 2
    assert hand.now["trouble"]["what"] == "pictures" and hand.now["draws"]["left"] == 22
    hand.kept()
    assert "trouble" not in hand.now


def test_when_nothing_came_the_press_is_as_if_it_had_not_been(hand: Hand, drawer: Drawer) -> None:
    hand.do("choose", field="colour", value="blue")
    drawer.fails = {0, 1, 2, 3}
    hand.drawn(wish="with a crown of thorns")
    assert hand.now["rounds"] == [] and hand.now["step"] == "talk" and hand.asks == "draw"
    assert hand.now["trouble"]["what"] == "pictures"
    hand.drawn()  # draw again is the same wish again
    assert hand.now["rounds"][0]["wish"] == "with a crown of thorns"
    hand.do("undo")
    hand.do("undo")  # two steps: the round and the colour
    assert hand.now["chosen"] == {"matter": "embers"} and not hand.now["can_undo"]


def test_when_nothing_came_of_words_they_are_still_said(hand: Hand, drawer: Drawer, model: Model) -> None:
    model.next["talk"] = [{**OWL, "draw": True}]
    drawer.fails = {0, 1, 2, 3}
    hand.say("an old owl, show me")
    assert hand.now["step"] == "talk" and hand.asks == "draw" and hand.now["who"] == "an old owl"
    assert hand.now["trouble"]["what"] == "pictures"
    hand.do("undo")
    assert "who" not in hand.now


def test_what_it_costs_is_said_before_and_after(
    hand: Hand, drawer: Drawer, monkeypatch: pytest.MonkeyPatch, disk: Daemon
) -> None:
    on_a_key(monkeypatch)
    assert hand.see()["draws"]["usd"] == 1.0
    hand.do("choose", field="colour", value="blue")

    def paid(_n: int) -> None:
        disk.store.run(
            "INSERT INTO ledger(ts, surface, space_id, engine, model, cost_usd, cost_estimated, latency_ms, "
            "ok, tag) VALUES ('', 'design', ?, 'openai_api', '', 0.2, 1, 1, 1, 'picture')",
            (hand.id,),
        )

    drawer.during = paid
    hand.drawn()
    assert hand.now["rounds"][0]["usd"] == 0.8
    assert hand.now["draws"]["usd_second"] == 0.25  # keeping one draws one more
    assert hand.now["ask"]["text_code"] == {"code": "makings.ask.round.usd", "values": {"usd": 0.25}}
    drawer.fails = {4}
    hand.kept()
    assert hand.now["ask"]["text_code"] == {"code": "makings.ask.alive.again.usd", "values": {"usd": 0.25}}


def test_the_second_picture_has_its_price_as_long_as_it_can_be_drawn(
    hand: Hand, drawer: Drawer, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert "usd_second" not in hand.now["draws"]  # on a plan nothing is billed
    on_a_key(monkeypatch)
    setting(hand, "making_pictures_max", 5)
    assert hand.see()["draws"] == {"by": "scripted", "pictures": 4, "left": 5, "usd": 1.0, "usd_second": 0.25}
    hand.drawn()  # no round is left; the one kept back for the second picture costs all the same
    assert "usd" not in hand.now["draws"] and hand.now["draws"]["usd_second"] == 0.25
    assert hand.now["ask"]["text_code"]["code"] == "makings.ask.round.usd"
    hand.kept()
    assert hand.now["draws"]["left"] == 0 and "usd_second" not in hand.now["draws"]
    hand.kept(1)  # nothing is drawn any more, so nothing is said to cost
    assert hand.now["ask"]["text_code"]["code"] == "makings.ask.alive.bring"
    monkeypatch.setattr(pictures, "why_none", lambda _daemon, **_: says("pictures.generate.none"))
    setting(hand, "making_pictures_max", 9)
    assert "usd_second" not in hand.see()["draws"]  # nobody draws


# --- what a window saw -----------------------------------------------------------------------------------


def test_one_that_cannot_come_alive_is_shown_with_its_reason_and_not_kept(hand: Hand) -> None:
    hand.drawn()
    first = hand.pictures()[0]
    rev = hand.do("looked", picture_id=first, fits=False, why_not="edge")["rev"]
    shown = hand.now["rounds"][0]["pictures"][0]
    assert shown["fits"] is False and shown["why_not"] == "edge"
    assert hand.do("looked", picture_id=first, fits=False, why_not="edge")["rev"] == rev  # no news
    with pytest.raises(Refused) as no:
        hand.do("keep", picture_id=first)
    assert no.value.code == "makings.picture.unfit" and "kept" not in hand.see()
    hand.do("looked", picture_id=first, fits=True)
    assert "why_not" not in hand.now["rounds"][0]["pictures"][0]
    hand.do("keep", picture_id=first)
    bad = ({"fits": "yes"}, {"fits": True, "why_not": "edge"}, {"fits": False, "why_not": "ugly"})
    for body in bad:
        with pytest.raises(Refused):
            hand.do("looked", picture_id=first, **body)


def test_when_a_whole_round_does_not_fit_the_next_one_is_drawn_differently(
    hand: Hand, drawer: Drawer
) -> None:
    hand.drawn()
    before = hand.now["words"]
    for n, id in enumerate(hand.pictures()):
        assert "makings.says.edge" not in hand.lines
        hand.do("looked", picture_id=id, fits=False, why_not="bright" if n == 0 else "edge")
    hand.do("looked", picture_id=hand.pictures()[0], fits=False, why_not="edge")  # seen once more
    assert hand.lines[-1] == "makings.says.edge" and hand.lines.count("makings.says.edge") == 1
    assert words.FIX["edge"] in hand.now["words"] and words.FIX["edge"] not in before
    hand.drawn()
    assert all(words.FIX["edge"] in a.prompt for a in drawer.asks[4:])
    for id in hand.pictures()[4:]:
        hand.do("looked", picture_id=id, fits=id != hand.pictures()[5], why_not=None)
    assert hand.lines.count("makings.says.edge") == 1  # some fit: nothing to say


def test_one_looked_at_only_after_it_was_kept(hand: Hand) -> None:
    hand.drawn()
    hand.kept()
    hand.do("looked", picture_id=hand.pictures()[0], fits=False, why_not="face")
    assert hand.now["step"] == "rounds" and "kept" not in hand.now
    assert hand.lines[-1] == "makings.says.unfit"
    hand.kept(1)
    lids = hand.now["kept"]["lids"]["src"].rpartition("/")[2]
    hand.do("looked", picture_id=lids, fits=False, why_not="face")
    assert "lids" not in hand.now["kept"] and hand.lines[-1] == "makings.says.lids_unfit"
    assert hand.now["ask"]["text_code"]["code"] == "makings.ask.alive.again"


def test_one_found_unfit_does_not_come_back_with_a_step_taken_back(hand: Hand) -> None:
    """Found by the walk: she could then come alive from a picture that no window can bring to life."""
    hand.drawn()
    first = hand.pictures()[0]
    hand.do("keep", picture_id=first)
    hand.do("choose", field="colour", value="red")
    hand.do("looked", picture_id=first, fits=False, why_not="surface")
    hand.do("undo")
    assert "kept" not in hand.now and hand.now["step"] == "rounds" and hand.asks == "round"

    hand.kept(1)
    drawn = hand.now["kept"]["lids"]["src"].rpartition("/")[2]
    hand.do("choose", field="colour", value="red")
    hand.do("looked", picture_id=drawn, fits=False)
    hand.do("undo")
    assert "lids" not in hand.now["kept"]


def test_one_she_came_alive_from_and_that_does_not_fit_after_all(hand: Hand) -> None:
    hand.named()
    first = hand.now["kept"]["picture_id"]
    hand.do("looked", picture_id=first, fits=False)
    assert hand.now["step"] == "done" and hand.now["card"]["name"] == "Mira"  # she is there
    for again in (hand.alive, lambda: hand.bring(own(), lids=True)):
        with pytest.raises(Refused) as no:
            again()
        assert no.value.code == "makings.picture.unfit"
    hand.kept(1)
    hand.alive()
    assert hand.now["step"] == "done" and hand.now["card"]["name"] == "Mira"


def test_the_second_picture_of_one_that_does_not_fit_is_not_drawn_on(hand: Hand, held: Held) -> None:
    hand.do("draw")
    held.go()
    hand.see()
    first = hand.pictures()[0]
    hand.do("keep", picture_id=first)
    hand.do("looked", picture_id=first, fits=False)
    assert "doing" not in hand.now and "kept" not in hand.now
    hand.do("keep", picture_id=hand.pictures()[1])  # nothing is in the way


# --- the second picture ----------------------------------------------------------------------------------


def test_keeping_draws_the_second_picture_from_the_first(hand: Hand, drawer: Drawer, held: Held) -> None:
    hand.do("draw")
    held.go()
    hand.see()
    kept = hand.pictures()[3]
    hand.do("keep", picture_id=kept)
    assert hand.now["doing"]["what"] == "lids" and hand.asks == "alive"
    assert hand.now["ask"]["text_code"]["code"] == "makings.ask.alive.drawing"
    held.go()
    hand.see()
    assert drawer.asks[-1].like == kept and drawer.asks[-1].prompt == hand.now["words_lids"]
    assert len([p for r in hand.now["rounds"] for p in r["pictures"]]) == 4  # nobody looks at that one
    n = len(drawer.asks)
    hand.do("keep", picture_id=hand.pictures()[0])
    held.go()
    hand.do("keep", picture_id=kept)  # come back to: its second picture is still there
    assert "lids" in hand.now["kept"] and len(drawer.asks) == n + 1
    rev = hand.now["rev"]
    assert hand.do("keep", picture_id=kept)["rev"] == rev


def test_a_second_picture_that_failed_is_tried_again_or_brought(hand: Hand, drawer: Drawer) -> None:
    hand.drawn()
    drawer.fails = {4, 5}
    hand.kept()
    assert hand.now["trouble"]["what"] == "lids" and "lids" not in hand.now["kept"]
    assert hand.now["ask"]["text_code"]["code"] == "makings.ask.alive.again"
    with pytest.raises(Refused) as no:  # eyes found in one picture alone were sure and wrong
        hand.alive()
    assert no.value.code == "makings.lids_first" and "card" not in hand.see()
    hand.kept()
    assert hand.now["trouble"]["what"] == "lids"
    hand.kept()
    assert "lids" in hand.now["kept"] and "trouble" not in hand.now
    drawn = hand.now["kept"]["lids"]["src"]
    hand.bring(own(), lids=True)
    assert hand.now["kept"]["lids"]["src"] != drawn and hand.now["kept"]["lids"]["origin"] == "own"
    hand.do("undo")
    assert hand.now["kept"]["lids"]["src"] == drawn


# --- what the person brings ------------------------------------------------------------------------------


def test_a_picture_of_ones_own_is_kept_and_goes_nowhere(hand: Hand, drawer: Drawer, model: Model) -> None:
    mine = own()
    hand.bring(mine)
    (id,) = hand.pictures()
    where = ROUTES["space_picture"].format(id=hand.id, picture_id=id)
    assert hand.client.get(where).content == mine
    hand.kept()
    assert "doing" not in hand.now and "lids" not in hand.now["kept"]  # the second one would send it away
    hand.say("she is quiet")
    hand.drawn()
    assert {a.like for a in drawer.asks} == {None}
    assert hand.now["words_lids"]

    # only a round begun from it does, and she says so first
    n = len(drawer.asks)
    hand.do("draw", like=id, wish="as a wolf")
    said = hand.now["said"][-1]
    assert said["text_code"] == {"code": "makings.says.leaves", "values": {"who": "Athena's own test"}}
    assert len(drawer.asks) == n and "doing" not in hand.now and hand.asks == "draw"
    hand.drawn()  # the yes
    assert {a.like for a in drawer.asks[n:]} == {id} and hand.now["rounds"][-1]["like"] == id
    assert all(words.ANEW in a.prompt and "as a wolf" in a.prompt for a in drawer.asks[n:])
    label = pictures.path_of(hand.daemon, hand.id, id)
    assert label is not None and "prompt" not in json.loads(Path(f"{label}.json").read_text("utf-8"))


def test_words_alone_do_not_send_a_picture_of_ones_own_away(hand: Hand, drawer: Drawer, model: Model) -> None:
    hand.bring(own())
    model.next["talk"] = [{"reply": "A wolf.", "draw": True, "from": 1, "wish": "as a wolf"}] * 2
    hand.say("make this one a wolf")
    assert drawer.asks == [] and hand.lines[-1] == "makings.says.leaves"
    hand.say("yes, send it")
    assert len(drawer.asks) == 4 and drawer.asks[0].like == hand.pictures()[0]


def test_what_is_no_picture_is_refused(hand: Hand, disk: Daemon) -> None:
    for data, code in ((b"", "unread"), (b"GIF89a....", "unread"), (b"\x89PNG\r\n\x1a\n", "unread")):
        with pytest.raises(Refused) as no:
            hand.bring(data)
        assert no.value.code == f"makings.picture.{code}"
    with pytest.raises(Refused) as no:
        hand.bring(own() + b"x" * MAKING_UPLOAD_MAX)
    assert (no.value.status, no.value.code) == (413, "makings.picture.big")
    with pytest.raises(Refused) as no:
        hand.bring(own(), lids=True)
    assert no.value.code == "makings.picture.first"
    hand.bring(own())
    hand.kept()
    with pytest.raises(Refused) as no:
        hand.bring(own(), lids=True)
    assert no.value.code == "makings.picture.same"
    assert len(list((disk.data_dir / "spaces" / hand.id / "files" / "pictures").glob("*.json"))) == 1  # type: ignore[operator]


# --- alive -----------------------------------------------------------------------------------------------


def test_what_the_package_says_of_her_is_not_believed(hand: Hand) -> None:
    hand.drawn()
    with pytest.raises(Refused) as no:
        hand.alive()
    assert no.value.code == "makings.picture.first"
    hand.kept()
    hand.alive(
        her(hand.now, name="Somebody else", line="Hello", by="A stranger", day=True, id="x-000000000001")
    )
    card = hand.now["card"]
    assert card["name"] == "Your Athena" and card["id"] != "x-000000000001"
    assert "line" not in card and "by" not in card and "licence" not in card
    assert card["made"]["colour"] == hand.now["rounds"][0]["pictures"][0]["chosen"]["colour"]
    raw = hand.client.get(ROUTES["athena_file"].format(id=card["id"], file="manifest.json")).json()
    assert raw["day"] is False


def test_a_package_is_read_as_a_strangers(hand: Hand) -> None:
    import athenas_kit

    hand.drawn()
    hand.kept()
    for raw, code in (
        (athenas_kit.packed(**{"being.js": b"alert(1)"}), "athenas.refused.code"),
        (athenas_kit.signed(), "athenas.refused.key"),
        (b"PK", None),
    ):
        with pytest.raises(Refused) as no:
            hand.alive(raw)
        assert code is None or no.value.code.startswith("athenas.refused")
    assert "card" not in hand.see() and hand.now["step"] == "alive"


def test_a_name_is_cleaned_and_never_cut(hand: Hand) -> None:
    hand.drawn()
    for name in ("day", "finish"):
        with pytest.raises(Refused) as no:
            hand.do(name, want=True, name="Mira")
        assert no.value.code == "makings.alive_first"
    hand.kept()
    hand.alive()
    for name in ("", "  \u200b ", None, 4, "x" * 41):
        with pytest.raises(Refused) as no:
            hand.do("finish", name=name)
        assert no.value.code == "makings.nameless"
    hand.do("finish", name="x" * 40, line="\u202eLa\nla")
    assert hand.now["card"]["line"] == "La la"
    hand.do("finish", name="Mira")
    assert hand.now["card"]["line"] == "La la"  # not said again, it stays
