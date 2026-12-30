"""What a person picks from besides the next question (ADR 0101, docs/features/think-lab.md): the ideas they
ask for in their own words, those they take or refuse in words, the idea of hers that is due by rule, and the
question they ask for."""

from __future__ import annotations

from typing import Any

import pytest

from athena import pictures
from athena.app import Daemon
from athena.contracts import Lab, LabMoved
from athena.engine import EngineError
from athena.errors import ApiError
from athena.lab import changes as lab
from athena.lab import prompts, reading, session, think
from athena.lab.lists import followed, homed, taken
from athena.lab.store import Labs
from lab_kit import (
    NOTHING,
    Change,
    Model,
    Restless,
    area,
    asked,
    begun,
    bring,
    choice,
    design,
    grown,
    model,
    option,
    out,
    pick,
    point,
    reword,
    see,
    setting,
    text,
)
from lab_kit import ask as question

__all__ = ["model"]


LOOK = "how the bakery looks"


def idea(name: str, *changes: Change) -> dict[str, Any]:
    made = changes or (point(f"p_{name.lower()}", f"{name} it is"),)
    return {"name": name, "text": "Others bake at noon. This one rings.", "changes": list(made)}


def say(daemon: Daemon, space: str, words: str = "Something.", ask_id: str | None = None) -> LabMoved:
    return think.say(daemon, space, words, [], ask_id)


def waiting(daemon: Daemon) -> str:
    """One area and two points, kept, and as many questions as there is room for."""
    space = grown(daemon)
    bring(daemon, space, choice("Salt?", 1), choice("Yeast?", 2))
    return space


def ideas(now: Lab) -> list[str]:
    return [i["name"] for i in now["ideas"]]


# --- ideas the person asks for --------------------------------------------------------------------------


def test_ideas_asked_for_in_words_stand_beside_the_design_and_are_told(daemon: Daemon, model: Model) -> None:
    space = waiting(daemon)
    was, before = see(daemon, space), text(daemon, space)
    made = {"said": "I would take the bell.", "changes": [], "ideas": [idea("Bell"), idea("Moon")]}
    model.next["words"] = [made]
    moved = say(daemon, space, "Give me ideas.", was["asks"][0]["id"])
    now, told = moved["lab"], moved["round"]
    assert ideas(now) == ["Bell", "Moon"] and now["points"] == was["points"]
    assert told["changed"] == [{"id": "i_1", "what": "new"}, {"id": "i_2", "what": "new"}]
    assert told["reply"] == "I would take the bell." and "ask" not in told
    assert asked(now) == ["Salt?", "Yeast?"]  # neither the one it was said to nor the one behind it
    assert model.told("asks") == []  # nothing was decided, so no question is written again

    taken = session.idea(daemon, space, "i_1", take=True)
    assert taken["round"]["changed"] == [{"id": "p_bell", "what": "new"}]
    back = session.undo(daemon, space)
    assert back["round"]["changed"] == [{"id": "p_bell", "what": "out"}, {"id": "i_1", "what": "new"}]
    assert ideas(back["lab"]) == ["Bell", "Moon"]
    back = session.undo(daemon, space)
    assert back["round"]["changed"] == [{"id": "i_1", "what": "out"}, {"id": "i_2", "what": "out"}]
    assert back["lab"]["ideas"] == [] and text(daemon, space) == before


def test_ideas_beside_changes_stand_on_the_design_those_leave(daemon: Daemon, model: Model) -> None:
    space = waiting(daemon)
    first = see(daemon, space)["asks"][0]["id"]
    rings = idea("Bell", reword("p_bread", "At five, when it rings."), reword("p_lamp", "It rings."))
    made = {
        "said": "A lamp, and one idea.",
        "changes": [reword("p_bread", "At five."), point("p_lamp", "Lamp")],
    }
    model.next["words"] = [{**made, "ideas": [rings], "still_open": True}]
    moved = say(daemon, space, "Put up a lamp, and give me an idea.", first)
    told = [(c["id"], c["what"]) for c in moved["round"]["changed"]]
    assert told == [("p_bread", "changed"), ("p_lamp", "new"), ("i_1", "new")]
    assert see(daemon, space)["asks"][0]["id"] == first
    taken = session.idea(daemon, space, "i_1", take=True)  # what those words changed is not newer than it
    assert "dropped" not in taken["round"]
    said = {p["id"]: p["text"] for p in taken["lab"]["points"]}
    assert (said["p_bread"], said["p_lamp"]) == ("At five, when it rings.", "It rings.")
    session.undo(daemon, space)
    assert ideas(session.undo(daemon, space)["lab"]) == []


def test_an_idea_never_goes_over_what_changed_while_it_was_written(daemon: Daemon, model: Model) -> None:
    space = waiting(daemon)
    (salt,) = bring(daemon, space, question("Bread?", option("rye", reword("p_bread", "Rye.")), option("no")))
    model.next["words"] = [{"said": "One.", "changes": [], "ideas": [idea("Oat", reword("p_bread", "Oat."))]}]
    model.during["words"] = lambda: session.answer(daemon, space, salt, "rye")
    say(daemon, space, "Give me ideas.")
    assert session.idea(daemon, space, "i_1", take=True)["round"]["dropped"] == 1


def test_no_idea_that_stands_is_asked_for_once_more(daemon: Daemon, model: Model) -> None:
    space = waiting(daemon)
    lost = {"said": "One.", "changes": [], "ideas": [idea("Lost", reword("p_none", "x"))]}
    model.next["words"] = [lost, {**lost, "ideas": [idea("Bell")]}]
    assert ideas(say(daemon, space)["lab"]) == ["Bell"]
    assert "there is no point p_none" in model.told("words")[1]


def test_her_waiting_ideas_are_told_with_their_words_and_leave_the_last_steps_alone(
    daemon: Daemon, model: Model
) -> None:
    space = waiting(daemon)
    session.add(daemon, space, "draft", [], [idea("Bell")])
    say(daemon, space, "Which would you take?")
    told = model.told("words")[0]
    waits = "YOUR IDEAS THAT WAIT FOR THEM\ni_1 Bell: Others bake at noon. This one rings.\n  its changes: ["
    assert waits + '{"do": "point_add", "id": "p_bell", ' in told
    now = session.stand(daemon, space)
    assert now.rounds[1]["changed"] == [{"id": "i_1", "what": "new"}]  # her own round tells it the same way
    assert prompts.near(now.kept["design"], now.rounds) == {"a_oven"}  # an idea stands in no area
    model.next["words"] = [{"said": "One.", "changes": [], "ideas": [idea("Moon")]}]
    say(daemon, space, "More ideas.")
    pick(daemon, space)
    assert 'They said: "More ideas.". (your ideas: Moon)' in model.told("asks")[-1]
    assert "YOUR IDEAS" not in model.told("asks")[-1] and "YOUR IDEAS" not in model.told("drafts")[-1]


# --- an idea that waits, taken or refused in words ------------------------------------------------------


def judged(**more: Any) -> dict[str, Any]:
    return {"said": "It rings now.", "changes": [], **more}


def offered(daemon: Daemon) -> str:
    """Two questions, and three ideas that wait: one rewords a point, one only adds, one opens an area."""
    space = waiting(daemon)
    bell = idea("Bell", reword("p_bread", "When it rings."), point("p_bell", "Bell it is"))
    sea = idea("Sea", area("a_sea", "The sea"), point("p_boat", "A boat bakes", "a_sea"))
    session.add(daemon, space, "draft", [], [bell, idea("Moon"), sea])
    return space


def said_of(daemon: Daemon, space: str) -> dict[str, str]:
    return {p["id"]: p["text"] for p in see(daemon, space)["points"]}


def test_an_idea_taken_in_words_is_one_round_with_its_own_changes(daemon: Daemon, model: Model) -> None:
    space = offered(daemon)
    before = text(daemon, space)
    model.next["words"] = [judged(took=["i_1"])]
    moved = say(daemon, space, "Take the one that rings.", see(daemon, space)["asks"][0]["id"])
    now, told = moved["lab"], moved["round"]
    assert ideas(now) == ["Moon", "Sea"] and said_of(daemon, space)["p_bread"] == "When it rings."
    assert [(c["id"], c["what"]) for c in told["changed"]] == [
        ("p_bread", "changed"),
        ("p_bell", "new"),
        ("i_1", "kept"),
    ]
    assert (told["source"], told["reply"], "ask" in told) == ("words", "It rings now.", False)
    assert [p["origin"] for p in now["points"] if p["id"] == "p_bell"] == ["athena"]  # as when it is clicked
    assert asked(now) == ["Salt?", "Yeast?"]  # it was no answer to the question
    assert session.rounds(daemon, space)[0]["id"] == told["id"]
    back = session.undo(daemon, space)
    assert text(daemon, space) == before
    assert back["round"]["changed"][-1] == {"id": "i_1", "what": "new"}


def test_what_they_said_beside_it_comes_after_it_and_wins(daemon: Daemon, model: Model) -> None:
    space = offered(daemon)
    before, first = text(daemon, space), see(daemon, space)["asks"][0]["id"]
    beside = [
        point("p_bell", "Bell it is"),  # written again all the same: the idea's own
        reword("p_bell", "Only at night."),
        reword("p_bread", "At five, and it rings."),
        point("p_lamp", "A lamp"),
        out("p_rolls"),
    ]
    model.next["words"] = [judged(took=["i_1"], changes=beside, still_open=True)]
    moved = say(daemon, space, "Take the bell, but only at night. And a lamp, and no rolls.", first)
    told, now = moved["round"], said_of(daemon, space)
    assert len(model.told("words")) == 1 and "dropped" not in told
    assert now == {
        "p_bread": "At five, and it rings.",
        "p_bell": "Only at night.",
        "p_lamp": "A lamp, decided.",
    }
    assert {c["id"]: c["what"] for c in told["changed"]} == {
        "p_bread": "changed",
        "p_bell": "new",
        "p_lamp": "new",
        "p_rolls": "out",
        "i_1": "kept",
    }
    rows, rev = design(daemon, space)["points"], moved["lab"]["rev"]
    assert {rows[k]["at_rev"] for k in ("p_bread", "p_bell", "p_lamp")} == {rev}
    assert asked(moved["lab"])[0] == "Salt?"
    session.undo(daemon, space)
    assert text(daemon, space) == before


def test_what_only_the_idea_changed_is_as_new_as_the_round(daemon: Daemon, model: Model) -> None:
    space = offered(daemon)
    model.next["words"] = [judged(took="i_1", changes=[point("p_lamp", "A lamp")])]  # one key, bare
    moved = say(daemon, space)
    rows = design(daemon, space)["points"]
    assert rows["p_bread"]["at_rev"] == rows["p_bell"]["at_rev"] == moved["lab"]["rev"]


def test_a_difference_finds_the_point_the_idea_brought_under_another_id(daemon: Daemon, model: Model) -> None:
    space = offered(daemon)
    session.add(daemon, space, "draft", [point("p_bell", "A bell for the door")])
    model.next["words"] = [judged(took=["i_1"], changes=[reword("p_bell", "Only at night.")])]
    say(daemon, space)
    now = said_of(daemon, space)
    assert (now["p_bell"], now["p_bell_2"]) == ("A bell for the door, decided.", "Only at night.")


def test_a_difference_goes_with_the_idea_though_its_id_was_given_away_meanwhile(
    daemon: Daemon, model: Model
) -> None:
    space = offered(daemon)
    (door,) = bring(
        daemon, space, question("A door?", option("yes", point("p_bell", "Door bell")), option("no"))
    )
    model.next["words"] = [judged(took=["i_1"], changes=[reword("p_bell", "Only at night.")])]
    model.during["words"] = lambda: session.answer(daemon, space, door, "yes")
    assert "dropped" not in say(daemon, space)["round"]
    now = said_of(daemon, space)
    assert (now["p_bell"], now["p_bell_2"]) == ("Door bell, decided.", "Only at night.")


def test_what_the_idea_changed_need_not_be_looked_at_again(daemon: Daemon, model: Model) -> None:
    """As within one list: a point this very round spoke of is not told as one whose ground is gone."""
    space = waiting(daemon)
    link = {"do": "link", "point": "p_rolls", "on": "p_bread", "why": "One dough."}
    session.words(daemon, space, "x", "x", [link], session.stand(daemon, space).basis)
    session.add(daemon, space, "draft", [], [idea("Bell", reword("p_rolls", "When it rings."))])
    model.next["words"] = [judged(took=["i_1"], changes=[out("p_bread")])]
    told = {c["id"]: c["what"] for c in say(daemon, space)["round"]["changed"]}
    assert told == {"p_rolls": "changed", "p_bread": "out", "i_1": "kept"}


def test_what_is_being_written_hears_of_an_idea_taken_and_a_refusal_ends_nothing(
    daemon: Daemon, model: Model
) -> None:
    space = grown(daemon)
    bring(daemon, space, choice("Salt?", 1))
    session.add(daemon, space, "draft", [], [idea("Bell"), idea("Moon")])
    model.next["words"] = [judged(took=["i_1"])]
    model.next["asks"] = [{"asks": [choice("Old?", 5)]}, {"asks": [choice("New?", 6)]}]
    model.during["asks"] = lambda: say(daemon, space)
    think.after(daemon, space)
    assert asked(see(daemon, space)) == ["Salt?", "New?"]
    model.next["words"] = [judged(refused=["i_2"], over=[2])]
    say(daemon, space)
    assert asked(see(daemon, space))[0] == "Salt?" and "New?" not in asked(see(daemon, space))
    assert len(model.told("asks")) == 3  # one in the place of the one that is over


def test_an_idea_refused_in_words_changes_nothing_else(daemon: Daemon, model: Model) -> None:
    space = offered(daemon)
    was, before = see(daemon, space), text(daemon, space)
    model.next["words"] = [judged(refused=["i_2"])]
    moved = say(daemon, space, "No, not the moon.", was["asks"][0]["id"])
    assert ideas(moved["lab"]) == ["Bell", "Sea"] and moved["lab"]["points"] == was["points"]
    assert moved["round"]["changed"] == [{"id": "i_2", "what": "out"}]
    assert asked(moved["lab"]) == ["Salt?", "Yeast?"] and "ask" not in moved["round"]
    session.undo(daemon, space)
    assert ideas(see(daemon, space)) == ["Bell", "Moon", "Sea"] and text(daemon, space) == before


def test_one_taken_and_one_refused_are_told_to_her_later_calls(daemon: Daemon, model: Model) -> None:
    space = offered(daemon)
    model.next["words"] = [judged(took=["i_3", "i_1"], refused=["i_2", "i_1"], over=[2])]
    moved = say(daemon, space, "Take the sea and the bell, not the moon.")
    assert ideas(moved["lab"]) == [] and [a["id"] for a in moved["lab"]["areas"]] == ["a_oven", "a_sea"]
    assert {c["id"]: c["what"] for c in moved["round"]["changed"] if c["id"].startswith("i_")} == {
        "i_3": "kept",
        "i_1": "kept",
        "i_2": "out",
    }
    assert "Yeast?" not in asked(moved["lab"])  # what they took settled it, she said
    told = model.told("asks")[-1]
    assert "your ideas they took: Sea, Bell; your ideas they refused: Moon" in told
    assert "your idea Moon" in told.partition("TAKEN OUT OR REFUSED")[2]


def test_a_key_that_does_not_wait_is_asked_for_once_more(daemon: Daemon, model: Model) -> None:
    space = offered(daemon)
    session.idea(daemon, space, "i_2", take=False)
    model.next["words"] = [judged(took=["Bell"]), judged(took=["i_1"])]
    assert ideas(say(daemon, space)["lab"]) == ["Sea"]
    assert '"took": none of your ideas that wait has the key Bell' in model.told("words")[1]
    lamp = {"changes": [point("p_lamp", "A lamp")]}
    model.next["words"] = [judged(refused=["i_2"], **lamp), judged(refused=["i_3"], **lamp)]
    assert ideas(say(daemon, space)["lab"]) == []  # also when there is something else to take
    model.next["words"] = [judged(refused=["i_2"]), judged(refused=["i_9"])]
    with pytest.raises(ApiError) as none:  # her reply would not be true
        say(daemon, space)
    assert none.value.code is not None and none.value.code["code"] == "lab.words.unread"


@pytest.mark.parametrize("take", [True, False])
def test_one_clicked_while_the_words_are_read_stays_as_it_was_clicked(
    daemon: Daemon, model: Model, take: bool
) -> None:
    space = offered(daemon)
    changes = [reword("p_bell", "Only at night."), point("p_lamp", "A lamp")]
    model.next["words"] = [judged(took=["i_1"], refused=["i_2"], changes=changes)]
    model.during["words"] = lambda: session.idea(daemon, space, "i_1", take=take)
    moved = say(daemon, space)
    assert ideas(moved["lab"]) == ["Sea"] and moved["round"]["dropped"] == 1
    assert ("p_bell" in said_of(daemon, space)) is take and "p_lamp" in said_of(daemon, space)
    assert design(daemon, space)["ideas"]["i_1"]["state"] == ("taken" if take else "refused")


def test_an_idea_taken_in_words_never_goes_over_what_is_newer_than_it(daemon: Daemon, model: Model) -> None:
    space = offered(daemon)
    session.add(daemon, space, "draft", [])
    (rye,) = bring(daemon, space, question("Bread?", option("rye", reword("p_bread", "Rye.")), option("no")))
    session.answer(daemon, space, rye, "rye")
    model.next["words"] = [judged(took=["i_1"])]
    moved = say(daemon, space)
    now = said_of(daemon, space)
    assert (now["p_bread"], now["p_bell"], moved["round"]["dropped"]) == ("Rye.", "Bell it is, decided.", 1)


def test_taken_in_words_is_what_a_click_and_then_the_words_make() -> None:
    """On lists of any kind, much of them unfit: the same design, and taken back in one step."""
    for seed in range(400):
        made = Restless(seed)
        start = [area("a_oven", "The oven"), *(made.change() for _ in range(6))]
        was = lab.apply(lab.empty(), start, "words", 3).design
        rows = [{"changes": [made.change() for _ in range(3)], "basis_rev": 3} for _ in range(2)]
        first = taken(was, rows, 4)
        words = [made.change() for _ in range(4)]
        one = followed(first, words, 4, basis_rev=3)
        two = lab.apply(first.design, homed(first.design, words), "words", 4)
        assert one.design == two.design and [*first.dropped, *two.dropped] == one.dropped
        assert lab.take_back(one.design, one.before) == was
        touched = {k for k in one.design["points"] if one.design["points"][k] != was["points"].get(k)}
        assert touched <= {c["id"] for c in one.changed}


def test_an_idea_whose_sum_rests_on_what_has_gone_is_taken_without_that_point() -> None:
    kept = [area("a_oven", "The oven"), {**point("p_pay", "The pay"), "figures": [{"key": "n", "n": 2}]}]
    was = lab.apply(lab.empty(), kept, "words", 1).design
    changes = [point("p_bell", "Bell"), {**point("p_waits", "It waits"), "sum": {"rule": "p_pay * 2"}}]
    later = lab.apply(was, [out("p_pay")], "words", 2).design
    first = taken(later, [{"changes": changes, "basis_rev": 1}], 3)
    made = followed(first, [reword("p_bell", "Only at night.")], 3, basis_rev=2)
    assert made.design["points"]["p_bell"]["text"] == "Only at night."
    assert "p_waits" not in made.design["points"] and len(made.dropped) == 1
    assert lab.take_back(made.design, made.before) == later


# --- an idea of hers, by rule ---------------------------------------------------------------------------


def three(daemon: Daemon, steps: int = 4) -> str:
    """Three kept areas, `steps` steps, and questions enough."""
    space = begun(daemon)
    more = (area("a_door", "The door"), area("a_yard", "The yard"))
    (one,) = bring(daemon, space, question("More?", option("yes", *more), option("no")))
    session.answer(daemon, space, one, "yes")
    step(daemon, space, steps - 2)
    return space


def step(daemon: Daemon, space: str, n: int = 1) -> None:
    """Steps that touch an area, with nothing prepared in between."""
    for _ in range(n):
        k = Labs(daemon.store).get(space)["rev"]
        yes = option("yes", point(f"p_n{k}", f"Point {k}"))
        (one,) = bring(daemon, space, question(f"Point {k}?", yes, option("no")))
        session.answer(daemon, space, one, "yes")


def due(daemon: Daemon, space: str) -> bool:
    now = session.stand(daemon, space)
    return think._idea_due(now.kept, now.rounds)


def test_an_idea_is_due_after_four_steps_and_with_three_areas(daemon: Daemon) -> None:
    assert not due(daemon, three(daemon, 3)) and due(daemon, three(daemon, 4))
    small = begun(daemon)
    step(daemon, small, 9)
    assert not due(daemon, small)  # one area
    space = three(daemon, 4)
    session.undo(daemon, space)
    assert not due(daemon, space)  # a step taken back is none
    step(daemon, space)
    assert due(daemon, space)
    session.add(daemon, space, "draft", [], [idea("Bell")])
    step(daemon, space, 3)
    assert not due(daemon, space)
    session.idea(daemon, space, "i_1", take=True)  # a step too, and one taken changes nothing of the count
    assert due(daemon, space)


def test_no_idea_is_due_while_three_wait(daemon: Daemon) -> None:
    space = three(daemon)
    session.add(daemon, space, "draft", [], [idea("Bell"), idea("Moon"), idea("Rain")])
    step(daemon, space, 6)
    assert not due(daemon, space)
    session.idea(daemon, space, "i_2", take=False)
    assert due(daemon, space)


def test_after_two_refused_in_a_row_the_next_one_waits_twice_as_long(daemon: Daemon) -> None:
    space = three(daemon)
    session.add(daemon, space, "draft", [], [idea("Bell"), idea("Moon"), idea("Rain")])
    session.idea(daemon, space, "i_1", take=False)
    session.idea(daemon, space, "i_2", take=False)
    step(daemon, space, 5)
    assert not due(daemon, space)
    step(daemon, space)
    assert due(daemon, space)
    session.idea(daemon, space, "i_3", take=True)
    session.add(daemon, space, "draft", [], [idea("Snow")])
    step(daemon, space, 4)
    assert due(daemon, space)  # the last two were not both refused any more


def test_refusals_count_whichever_way_they_were_said(daemon: Daemon, model: Model) -> None:
    def after_two(*said_: dict[str, Any]) -> bool:
        """Whether an idea is due with the fourth step, these among them; {} is a refusal by a click."""
        space = three(daemon)
        session.add(daemon, space, "draft", [], [idea("Bell"), idea("Moon"), idea("Rain")])
        for n, one in enumerate(said_, 1):
            if one:
                model.next["words"] = [judged(**one)]
                say(daemon, space)
            else:
                session.idea(daemon, space, f"i_{n}", take=False)
        step(daemon, space, 4 - len(said_))
        assert ideas(see(daemon, space)) != []
        return due(daemon, space)

    setting(daemon, "lab_ahead", False)
    assert not after_two({"refused": ["i_1", "i_2"]})
    assert not after_two({"refused": ["i_1"]}, {"refused": ["i_2"]})
    assert not after_two({}, {"refused": ["i_2"]})
    assert after_two({"refused": ["i_1"], "took": ["i_2"]})
    assert after_two({"refused": ["i_1"]}, {"took": ["i_2"]})  # and what they said is a step, never an offer


def test_the_drafts_call_hears_of_ideas_only_when_one_is_due(daemon: Daemon, model: Model) -> None:
    space = three(daemon, 3)
    unasked = {"changes": [], "ideas": [idea("Bell")]}
    model.next["drafts"] = [unasked, {"changes": [], "ideas": [idea("Moon"), idea("Rain")]}]
    think.after(daemon, space)
    assert "idea" not in prompts.DRAFTS and "idea" not in model.told("drafts")[0]
    assert see(daemon, space)["ideas"] == []
    pick(daemon, space)
    told = model.told("drafts")[1]
    assert "one idea is due now" in told and '"ideas":[{"name"' in told
    now = see(daemon, space)
    assert ideas(now) == ["Moon"]  # one
    assert session.rounds(daemon, space)[0]["changed"] == [{"id": "i_1", "what": "new"}]
    pick(daemon, space)
    assert "idea is due" not in model.told("drafts")[2]


def test_when_she_has_none_it_is_asked_for_again_after_the_next_step(daemon: Daemon, model: Model) -> None:
    space = three(daemon)
    think.after(daemon, space)
    assert "idea is due" in model.told("drafts")[0] and not due(daemon, space)
    n = len(model.calls)
    think.think(daemon, space)
    assert len(model.calls) == n  # not at once
    session.undo(daemon, space)
    think.after(daemon, space, undone=True)
    assert not due(daemon, space)
    for _ in range(2):
        pick(daemon, space)
        assert "idea is due" in model.told("drafts")[-1]
    session.add(daemon, space, "draft", [], [idea("Bell")])
    session.undo(daemon, space)
    model.next["drafts"] = [{**NOTHING, "ideas": [idea("Bell")]}]
    pick(daemon, space)
    told = model.told("drafts")[-1]
    assert ideas(see(daemon, space)) == ["Bell"] and "YOUR IDEAS" not in told


# --- what the person asks to decide ---------------------------------------------------------------------


def wanted(what: str = LOOK, **more: Any) -> dict[str, Any]:
    return {"said": "That question comes next.", "changes": [], "decide": what, **more}


def wishes(daemon: Daemon, space: str) -> list[str]:
    return [w["what"] for w in Labs(daemon.store).get(space).get("wishes", [])]


def test_what_they_want_to_decide_is_the_next_question(daemon: Daemon, model: Model) -> None:
    space = waiting(daemon)
    model.next["words"] = [wanted()]
    model.next["asks"] = [{"asks": [choice("Which look?", 7), choice("And then?", 8)], "over": []}]
    moved = say(daemon, space, "Let us decide how it looks.", see(daemon, space)["asks"][0]["id"])
    assert moved["round"]["changed"] == [] and moved["round"]["reply"] == "That question comes next."
    told = model.told("asks")[-1]
    assert f'The person asked to decide this next: "{LOOK}". So the question is that one' in told
    assert "Write 1 question." in told
    now = see(daemon, space)
    assert asked(now) == ["Which look?", "Salt?", "Yeast?"]  # before those that wait, and alone
    assert [a.get("asked_for") for a in now["asks"]] == [True, None, None]
    assert wishes(daemon, space) == [] and len(model.told("asks")) == 1  # once
    pick(daemon, space)
    assert asked(see(daemon, space)) == ["Salt?", "Yeast?"]
    session.undo(daemon, space)
    assert asked(see(daemon, space)) == ["Which look?", "Salt?", "Yeast?"]
    session.undo(daemon, space)  # the words themselves: what came of them goes too
    assert asked(see(daemon, space)) == ["Salt?", "Yeast?"]


def test_it_stands_behind_an_open_clash(daemon: Daemon, model: Model) -> None:
    space = waiting(daemon)
    ways = [option(k, reword(k, "Later.")) for k in ("p_bread", "p_rolls")]
    clash = {"do": "clash", "a": "p_bread", "b": "p_rolls", "why": "One oven.", "ask": "Which first?"}
    session.add(daemon, space, "draft", [{**clash, "ways": ways}])
    model.next["words"] = [wanted()]
    model.next["asks"] = [{"asks": [choice("Which look?", 7)]}]
    say(daemon, space)
    assert asked(see(daemon, space)) == ["Which first?", "Which look?", "Salt?", "Yeast?"]


def test_it_takes_the_place_of_one_that_waits_about_the_same(daemon: Daemon, model: Model) -> None:
    space = waiting(daemon)
    model.next["words"] = [wanted("the salt")]
    model.next["asks"] = [{"asks": [choice("How much salt?", 7)], "over": [1]}]
    say(daemon, space)
    assert "yours takes its place" in model.told("asks")[-1]
    assert asked(see(daemon, space)) == ["How much salt?", "Yeast?"]
    session.answer(daemon, space, see(daemon, space)["asks"][0]["id"], skip=True)
    model.next["words"] = [wanted("the salt")]
    model.next["asks"] = [{"asks": [choice("How much salt?", 7)]}]
    say(daemon, space)  # in the words they put away before: now they asked for it
    assert asked(see(daemon, space)) == ["How much salt?", "Yeast?"]


def test_what_was_being_written_goes_after_it(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    bring(daemon, space, choice("Salt?", 1))
    model.next["words"] = [wanted()]
    model.next["asks"] = [
        {"asks": [choice("Old?", 5)]},
        {"asks": [choice("Which look?", 7)]},
        {"asks": [choice("New?", 8)]},
    ]
    model.during["asks"] = lambda: say(daemon, space)
    think.after(daemon, space)
    assert asked(see(daemon, space)) == ["Which look?", "Salt?"] and wishes(daemon, space) == []


def test_the_one_they_asked_for_last_is_read_first(daemon: Daemon, model: Model) -> None:
    space = waiting(daemon)
    model.next["words"] = [wanted(), wanted("who bakes")]
    model.next["asks"] = [{"asks": [choice("Which look?", 7)]}, {"asks": [choice("Who bakes?", 8)]}]
    model.during["asks"] = lambda: say(daemon, space, "And who bakes?")
    say(daemon, space)
    assert asked(see(daemon, space)) == ["Who bakes?", "Which look?", "Salt?", "Yeast?"]


def test_one_that_does_not_come_is_said_and_asked_for_again_only_by_the_person(
    daemon: Daemon, model: Model
) -> None:
    space = waiting(daemon)
    model.next["words"] = [wanted()]
    model.next["asks"] = ["Hm.", '{"asks": []}']
    say(daemon, space)
    now = see(daemon, space)
    assert now["trouble"]["what"] == "asks" and asked(now) == ["Salt?", "Yeast?"]
    assert len(model.told("asks")) == 2  # the answer, and once more with what was wrong
    model.next["asks"] = [{"asks": [choice("Which look?", 7)]}]
    think.think(daemon, space)
    now = see(daemon, space)
    assert asked(now)[0] == "Which look?" and "trouble" not in now

    model.next["words"], model.next["asks"] = [wanted("who bakes")], ["Hm.", "Hm."]
    say(daemon, space)
    pick(daemon, space)  # they moved on, and it is forgotten
    now = see(daemon, space)
    assert "trouble" not in now and wishes(daemon, space) == []
    assert "who bakes" not in str(model.told("asks")[-1]).partition("NOW")[2]


def test_an_engine_that_failed_is_tried_again_with_the_next_step(daemon: Daemon, model: Model) -> None:
    space = waiting(daemon)
    model.next["words"], model.next["asks"] = [wanted()], [EngineError("Not signed in.")]
    say(daemon, space)
    assert see(daemon, space)["trouble"]["reason"] == "Not signed in." and wishes(daemon, space) == [LOOK]
    model.next["asks"] = [{"asks": [choice("Which look?", 7)]}]
    pick(daemon, space)
    assert asked(see(daemon, space))[0] == "Which look?"


def test_words_that_settle_it_meanwhile_end_it_and_an_undo_gives_it_back(
    daemon: Daemon, model: Model
) -> None:
    space = waiting(daemon)
    model.next["words"] = [
        wanted(),
        {"said": "Pencil.", "changes": [{"do": "look", "words": "Pencil."}], "over": [3]},
    ]
    model.next["asks"] = [{"asks": [choice("Which look?", 7)]}, {"asks": [choice("Whose?", 8)]}]
    model.during["asks"] = lambda: say(daemon, space, "In pencil.")
    say(daemon, space)
    told = model.told("words")[1]
    assert f'3. one about "{LOOK}", which they asked for and you are still writing' in told
    assert asked(see(daemon, space)) == ["Salt?", "Yeast?"] and wishes(daemon, space) == []
    session.undo(daemon, space)
    assert wishes(daemon, space) == [LOOK]
    session.undo(daemon, space)
    assert wishes(daemon, space) == []


def test_a_step_back_or_a_stop_while_it_is_written_ends_it(daemon: Daemon, model: Model) -> None:
    space = waiting(daemon)

    def back() -> None:
        session.undo(daemon, space)
        think.after(daemon, space, undone=True)

    for ends in (back, lambda: think.stop(daemon, space)):
        model.next["words"] = [wanted()]
        model.next["asks"] = [{"asks": [choice("Which look?", 7)]}]
        model.during["asks"] = ends
        say(daemon, space)
        assert asked(see(daemon, space)) == ["Salt?", "Yeast?"] and wishes(daemon, space) == []
        assert see(daemon, space)["doing"] == []


def test_it_is_written_though_the_plan_holds_back_what_she_prepares(
    daemon: Daemon, model: Model, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = waiting(daemon)
    hold = {"reason": "plan_low", "source": "claude_code", "words": "nearly used up"}
    monkeypatch.setattr(daemon.usage.acting, "hold", lambda *_: hold)
    model.next["words"], model.next["asks"] = [wanted()], [{"asks": [choice("Which look?", 7)]}]
    say(daemon, space)
    assert asked(see(daemon, space))[0] == "Which look?" and [k for k, _ in model.calls] == ["words", "asks"]
    pick(daemon, space)
    pick(daemon, space)
    assert len(model.calls) == 2 and "held" in see(daemon, space)


# --- on the engine a build without a model has ----------------------------------------------------------


def test_the_scripted_engine_tells_the_three_apart(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch, tmp_path: Any
) -> None:
    monkeypatch.setattr(think, "RUNNER", lambda work: work())
    monkeypatch.setattr(pictures, "DRAW", pictures.scripted)
    disk = Daemon.open(tmp_path)
    setting(disk, "lab_asks_ready", 1)
    space = grown(disk)
    think.think(disk, space)
    added = say(disk, space, "Add a lamp.")
    assert any(p["name"].startswith("In your words") for p in added["lab"]["points"])
    offered = say(disk, space, "Give me a few wild ideas.")
    assert ideas(offered["lab"]) == ["An idea by rule 1"] and offered["round"]["reply"].startswith(
        "(Simulated)"
    )
    say(disk, space, "Let us decide how the bakery looks. Show me a few directions.")
    first = see(disk, space)["asks"][0]
    assert (first["kind"], first.get("asked_for"), len(first["options"])) == ("look", True, 3)
    assert first["ask"] == "(Simulated) You decide: how the bakery looks?"
    assert all("picture" in o for o in first["options"])
    more = say(disk, space, "Three more ideas.")
    assert ideas(more["lab"]) == ["An idea by rule 1", "An idea by rule 2"]
    settled = say(disk, space, "Take an idea by rule 2, but only at night. Not an idea by rule 1.")
    assert ideas(settled["lab"]) == [] and "dropped" not in settled["round"]
    assert [c["what"] for c in settled["round"]["changed"]] == ["new", "kept", "out"]
    assert any(
        p["text"] == "(Simulated) But only at night. Not an idea by rule 1." for p in settled["lab"]["points"]
    )
    say(disk, space, "Let us decide who bakes.")
    assert see(disk, space)["asks"][0]["ask"] == "(Simulated) You decide: who bakes?"
    disk.store.close()


def test_the_scripted_engine_brings_an_idea_when_one_is_due(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(think, "RUNNER", lambda work: work())
    space = three(daemon)
    think.think(daemon, space)
    (one,) = see(daemon, space)["ideas"]
    assert [c["area"] for c in one["changes"]] == ["a_oven", "a_door"]  # type: ignore[typeddict-item]
    assert reading.IDEAS_ASKED_MAX == 4 and one["name"] == "An idea by rule 1"
