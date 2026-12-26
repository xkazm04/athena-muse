"""What is done to a lab (ADR NEXT-a, docs/features/think-lab.md): a pick changes the design at once, every
step can be taken back exactly, also after a restart, and a question that no longer fits is not asked.

No model runs here: the questions, drafts and ideas are written by the tests, as Athena would bring them."""

from __future__ import annotations

import json
import os
import random
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import LAB_SENTENCE_MAX, AppEvent, Lab
from athena.errors import ApiError
from athena.lab import changes as lab
from athena.lab import session
from athena.lab.store import PERSONS, Labs
from athena.usage.params import Params

SENTENCE = "A bakery that bakes at night. People find it warm in the morning."
Change = dict[str, Any]


def area(key: str, name: str) -> Change:
    return {"do": "area_add", "id": key, "name": name, "about": f"about {name.lower()}"}


def point(key: str, name: str, where: str = "a_oven") -> Change:
    return {"do": "point_add", "id": key, "area": where, "name": name, "text": f"{name}, decided."}


def reword(key: str, text: str) -> Change:
    return {"do": "point_change", "id": key, "text": text}


def out(key: str) -> Change:
    return {"do": "point_out", "id": key, "why": "not wanted"}


def option(key: str, *changes: Change) -> dict[str, Any]:
    return {"id": key, "label": f"Take {key}", "says": f"It means {key}.", "changes": list(changes)}


def ask(words: str, *options: dict[str, Any], **more: Any) -> dict[str, Any]:
    return {"kind": "choice", "ask": words, "why": "It decides a lot.", "options": list(options), **more}


OVEN = [area("a_oven", "The oven"), point("p_bread", "Bread at five"), point("p_rolls", "Rolls at six")]
FIRST = ask("What is baked?", option("both", *OVEN), option("bread", *OVEN[:2]))


def design(daemon: Daemon, space: str) -> lab.Design:
    made: lab.Design = Labs(daemon.store).get(space)["design"]
    return made


def text(daemon: Daemon, space: str) -> str:
    """The design as it is kept, to the letter: every row, its place and its revisions."""
    return json.dumps(design(daemon, space))


def bring(daemon: Daemon, space: str, *asks: dict[str, Any]) -> list[str]:
    """Athena's questions for the design as it stands."""
    return session.ready(daemon, space, asks, Labs(daemon.store).get(space)["rev"])


def begun(daemon: Daemon, sentence: str = SENTENCE) -> str:
    """A lab with one area and two points, by its first answer."""
    space = session.start(daemon, sentence)["space_id"]
    (first,) = bring(daemon, space, FIRST)
    session.answer(daemon, space, first, "both")
    return space


def asked(now: Lab) -> list[str]:
    return [a["ask"] for a in now["asks"]]


# --- a lab from one sentence ----------------------------------------------------------------------------


def test_a_lab_is_a_project_named_by_its_first_words(daemon: Daemon) -> None:
    made = session.start(daemon, f"  {SENTENCE} ")
    assert (made["name"], made["sentence"], made["rev"]) == ("A bakery that bakes at night", SENTENCE, 1)
    assert not (made["areas"] or made["points"] or made["asks"] or made["doing"] or made["rounds"])
    assert "last" not in made and "trouble" not in made and "order" not in made
    summary = daemon.spaces.get(made["space_id"])
    assert summary["lab"] is True and summary["brief"] == SENTENCE and "life" not in summary
    plain = daemon.spaces.create({"name": "Plain"})["id"]
    listed = {s["id"]: s.get("lab") for s in daemon.spaces.list()}
    assert listed == {made["space_id"]: True, plain: None}
    daemon.spaces.update(made["space_id"], {"name": "Night bread"})  # the person's name for it is the lab's
    assert session.view(daemon, made["space_id"])["name"] == "Night bread"


@pytest.mark.parametrize(
    ("sentence", "name"),
    [
        ("I want a small shop for old maps that people bring", "I want a small shop for old maps that…"),
        ("Version 2.0 of our garden. It needs water.", "Version 2.0 of our garden"),
        ("x" * 50, "x" * 39 + "…"),
        ("?", "?"),
        ("Line one\nline two", "Line one"),
    ],
)  # fmt: skip
def test_the_first_name_is_short_and_never_cut_inside_a_word(sentence: str, name: str) -> None:
    assert session.name_of(sentence) == name and len(name) <= session.NAME_MAX


def test_a_lab_is_used_when_the_person_took_a_step_in_it(client: TestClient, daemon: Daemon) -> None:
    """Home puts the projects the person uses first: their own steps count, what Athena drafts does not."""
    space = begun(daemon)
    session.add(daemon, space, "draft", [point("p_lamp", "A lamp")])
    daemon.store.run("UPDATE spaces SET updated = '2000-01-01T00:00:00Z'")
    for source, at in (("answer", "2026-12-01"), ("draft", "2026-12-05")):
        daemon.store.run("UPDATE lab_rounds SET created = ? WHERE source = ?", (f"{at}T10:00:00Z", source))
    assert client.get(f"/spaces/{space}").json()["used"] == "2026-12-01T10:00:00Z"
    assert [s["used"] for s in client.get("/spaces").json()["spaces"]] == ["2026-12-01T10:00:00Z"]
    turn = daemon.conversation.append(space, "person", "hello")
    daemon.store.run("UPDATE turns SET created = '2026-12-02T10:00:00Z' WHERE id = ?", (turn["id"],))
    assert client.get(f"/spaces/{space}").json()["used"] == "2026-12-02T10:00:00Z"


@pytest.mark.parametrize("sentence", ["", "   ", None, 7, "x" * (LAB_SENTENCE_MAX + 1)])
def test_a_sentence_is_needed_and_has_a_limit(daemon: Daemon, sentence: Any) -> None:
    with pytest.raises(ApiError) as refused:
        session.start(daemon, sentence)
    assert refused.value.error == "bad_request" and refused.value.code
    assert daemon.spaces.list() == []


def test_no_lab_is_made_when_the_projects_are_full(daemon: Daemon) -> None:
    Params(daemon.settings).set("projects_max", 10)
    for n in range(10):
        daemon.spaces.create({"name": f"p{n}"})
    with pytest.raises(ApiError, match="10 projects are open"):
        session.start(daemon, SENTENCE)
    assert session.listed(daemon) == []


def test_what_a_design_cannot_use_yet_says_why(daemon: Daemon) -> None:
    tools = session.start(daemon, SENTENCE)["tools"]
    for tool in (tools["pictures"], tools["search"]):
        assert tool["on"] is False and tool["why"] and tool["why_code"]["code"]


def test_the_windows_are_told_after_the_commit_and_with_its_revision(daemon: Daemon) -> None:
    told: list[tuple[AppEvent, int]] = []

    def hear(event: AppEvent) -> None:
        if event["type"] == "lab_changed":
            told.append((event, Labs(daemon.store).get(event["space_id"])["rev"]))

    daemon.events.listen(hear)
    space = begun(daemon)
    session.undo(daemon, space)
    with pytest.raises(ApiError):
        session.undo(daemon, space)  # a refusal moves nothing and tells nobody
    assert [(e["lab_rev"], kept) for e, kept in told] == [(1, 1), (2, 2), (3, 3), (4, 4)]


# --- answering ------------------------------------------------------------------------------------------


def test_a_pick_changes_the_design_at_once_and_is_kept_as_a_round(daemon: Daemon) -> None:
    space = session.start(daemon, SENTENCE)["space_id"]
    nowhere = ask("Salt?", option("yes", point("p_salt", "Salt")), option("no"))
    (first,) = bring(daemon, space, FIRST, nowhere)  # with no area yet, the second would do nothing
    moved = session.answer(daemon, space, first, "both")
    now, told = moved["lab"], moved["round"]
    assert [a["id"] for a in now["areas"]] == ["a_oven"]
    assert [(p["id"], p["state"], p["origin"]) for p in now["points"]] == [
        ("p_bread", "kept", "person"),
        ("p_rolls", "kept", "person"),
    ]
    assert (told["n"], told["source"], told["ask"]) == (1, "answer", "What is baked?")
    assert told["answer"] == "Take both" and "dropped" not in told
    assert {c["id"] for c in told["changed"]} == {"a_oven", "p_bread", "p_rolls"}
    assert now["last"] == told and now["rounds"] == 1 and now["asks"] == [] and now["rev"] == 3


def test_an_option_may_do_two_things_to_one_point(daemon: Daemon) -> None:
    space = begun(daemon)
    move = {"do": "point_move", "id": "p_rolls", "area": "a_shop"}
    both = option("shop", area("a_shop", "The shop"), move, reword("p_rolls", "Rolls, sold warm."))
    (where,) = bring(daemon, space, ask("Where are rolls sold?", both, option("no")))
    moved = session.answer(daemon, space, where, "shop")
    assert "dropped" not in moved["round"]
    rolls = next(p for p in moved["lab"]["points"] if p["id"] == "p_rolls")
    assert (rolls["area"], rolls["text"]) == ("a_shop", "Rolls, sold warm.")


def test_a_question_put_away_is_a_round_that_changes_nothing(daemon: Daemon) -> None:
    space = begun(daemon)
    (salt,) = bring(daemon, space, ask("Salt?", option("yes", point("p_salt", "Salt")), option("no")))
    was = text(daemon, space)
    moved = session.answer(daemon, space, salt, skip=True)
    assert text(daemon, space) == was
    assert moved["round"]["changed"] == [] and moved["round"]["ask"] == "Salt?"
    assert "answer" not in moved["round"] and moved["lab"]["last"] == moved["round"]
    assert moved["lab"]["asks"] == []
    same = ask("  salt? ", option("yes", point("p_salt", "Salt")), option("no"))
    assert bring(daemon, space, same) == []  # not again in the same words
    back = session.undo(daemon, space)["lab"]
    assert [a["id"] for a in back["asks"]] == [salt] and text(daemon, space) == was
    session.answer(daemon, space, salt, "yes")
    assert bring(daemon, space, ask("Salt?", option("a", out("p_bread")), option("b"))) != []


def test_a_question_or_an_option_that_is_gone_is_not_found(daemon: Daemon) -> None:
    space = begun(daemon)
    (salt,) = bring(daemon, space, ask("Salt?", option("yes", point("p_salt", "Salt")), option("no")))
    was = Labs(daemon.store).get(space)
    for question, choice in (("q_none", "yes"), (salt, "maybe"), (salt, None)):
        with pytest.raises(ApiError) as gone:
            session.answer(daemon, space, question, choice)
        assert gone.value.error == "unknown_ref"
    assert Labs(daemon.store).get(space) == was


# --- a question behind another ---------------------------------------------------------------------------


def test_a_question_about_a_point_that_changed_leaves(daemon: Daemon) -> None:
    space = begun(daemon)
    bring(
        daemon,
        space,
        ask("When?", option("later", reword("p_bread", "Bread at seven.")), option("same")),
        ask("How much?", option("lots", reword("p_bread", "Eighty.")), option("few", point("p_few", "Few"))),
        ask("Rolls?", option("more", reword("p_rolls", "More rolls.")), option("stay")),
    )  # fmt: skip
    first = session.view(daemon, space)["asks"][0]
    moved = session.answer(daemon, space, first["id"], "later")["lab"]
    assert asked(moved) == ["Rolls?"]
    assert next(p for p in moved["points"] if p["id"] == "p_bread")["text"] == "Bread at seven."
    assert asked(session.undo(daemon, space)["lab"]) == ["When?", "How much?", "Rolls?"]


def test_a_question_keeps_the_options_that_still_fit(daemon: Daemon) -> None:
    space = begun(daemon)
    bring(
        daemon,
        space,
        ask("Which?", option("rye", point("p_rye", "Rye")), option("none")),
        ask("Next?", option("r", point("p_r", "Rye")), option("spelt", point("p_s", "Spelt")), option("wait"),
            advise="r", because="Rye keeps."),
        ask("Only?", option("only_rye", point("p_o", "Rye")), option("not_yet")),
    )  # fmt: skip
    first = session.view(daemon, space)["asks"][0]
    now = session.answer(daemon, space, first["id"], "rye")["lab"]
    (left,) = now["asks"]  # with "Not yet" alone, the third asks nothing any more
    assert [o["id"] for o in left["options"]] == ["spelt", "wait"]
    assert "advise" not in left and "because" not in left  # what she advised is not offered
    back = session.undo(daemon, space)["lab"]
    assert asked(back) == ["Which?", "Next?", "Only?"]
    assert len(back["asks"][1]["options"]) == 3 and back["asks"][1]["advise"] == "r"


def test_an_older_question_never_goes_over_newer_words(daemon: Daemon) -> None:
    """A question that lands late, written before another answer changed its point."""
    space = begun(daemon)
    written = Labs(daemon.store).get(space)["rev"]
    (when,) = bring(
        daemon, space, ask("When?", option("later", reword("p_bread", "At seven.")), option("no"))
    )
    session.answer(daemon, space, when, "later")
    late = [
        ask("How much?", option("lots", reword("p_bread", "Eighty.")), option("few", point("p_few", "Few"))),
        ask("Sweet?", option("yes", reword("p_rolls", "Sweet rolls.")), option("no")),
    ]
    session.ready(daemon, space, late, written)
    assert asked(session.view(daemon, space)) == ["Sweet?"]
    assert design(daemon, space)["points"]["p_bread"]["text"] == "At seven."


def test_an_older_question_never_renames_an_area_again(daemon: Daemon) -> None:
    space = begun(daemon)
    rename = {"do": "area_change", "id": "a_oven", "name": "The stove"}
    bring(
        daemon,
        space,
        ask("Its name?", option("night", {**rename, "name": "Night oven"}), option("same")),
        ask("Or this?", option("stove", rename), option("same")),
        ask("Salt?", option("yes", point("p_salt", "Salt")), option("no")),
    )
    first = session.view(daemon, space)["asks"][0]
    assert asked(session.answer(daemon, space, first["id"], "night")["lab"]) == ["Salt?"]


def test_an_idea_taken_late_leaves_newer_words_alone(daemon: Daemon) -> None:
    space = begun(daemon)
    more = [reword("p_bread", "Bread from the idea."), point("p_bell", "A bell rings")]
    session.add(daemon, space, "draft", [], [{"name": "A bell", "text": "It rings.", "changes": more}])
    (when,) = bring(
        daemon, space, ask("When?", option("later", reword("p_bread", "At seven.")), option("no"))
    )
    session.answer(daemon, space, when, "later")
    moved = session.idea(daemon, space, "i_1", take=True)
    assert moved["round"]["dropped"] == 1
    assert design(daemon, space)["points"]["p_bread"]["text"] == "At seven."


def test_what_a_question_touches_is_counted_for_the_design_as_it_stands(daemon: Daemon) -> None:
    space = begun(daemon)
    bring(daemon, space, ask("Bread?", option("go", out("p_bread")), option("word", reword("p_rolls", "x"))))
    (now,) = session.view(daemon, space)["asks"]
    assert now["touches"] == ["p_bread", "p_rolls"]
    assert [o["touches"] for o in now["options"]] == [["p_bread"], ["p_rolls"]]


# --- a clash ---------------------------------------------------------------------------------------------


def clashing(**more: Any) -> Change:
    ways = [option("drop", out("p_rolls")), option("later", reword("p_rolls", "Rolls at noon."))]
    return {
        "do": "clash",
        "a": "p_bread",
        "b": "p_rolls",
        "why": "One oven is not enough.",
        "ways": ways,
        **more,
    }


def opened(daemon: Daemon, change: Change) -> tuple[str, Lab]:
    """A lab whose second answer opens that clash, with another question waiting behind."""
    space = begun(daemon)
    bring(
        daemon,
        space,
        ask("More?", option("yes", reword("p_bread", "Eighty loaves."), change), option("no")),
        ask("Salt?", option("yes", point("p_salt", "Salt")), option("no")),
    )
    first = session.view(daemon, space)["asks"][0]
    return space, session.answer(daemon, space, first["id"], "yes")["lab"]


def test_a_clash_with_ways_out_is_asked_first_and_settled_by_its_answer(daemon: Daemon) -> None:
    space, now = opened(daemon, clashing(ask="Which one goes?"))
    first = now["asks"][0]
    assert asked(now) == ["Which one goes?", "Salt?"]
    assert (first["kind"], first["clash"], first["why"]) == ("clash", "c_1", "One oven is not enough.")
    assert [c["id"] for c in now["clashes"]] == ["c_1"]
    was = text(daemon, space)

    settled = session.answer(daemon, space, first["id"], "later")["lab"]
    assert settled["clashes"] == [] and asked(settled) == ["Salt?"]

    again = session.undo(daemon, space)["lab"]
    assert text(daemon, space) == was
    assert [c["id"] for c in again["clashes"]] == ["c_1"]
    assert again["asks"][0]["id"] == first["id"] and asked(again) == ["Which one goes?", "Salt?"]

    before = session.undo(daemon, space)["lab"]  # the answer that opened it
    assert before["clashes"] == [] and asked(before) == ["More?", "Salt?"]


def test_a_clash_without_words_of_its_own_asks_with_its_why(daemon: Daemon) -> None:
    _, now = opened(daemon, clashing())
    assert (now["asks"][0]["ask"], now["asks"][0]["why"]) == ("One oven is not enough.", "")


@pytest.mark.parametrize(
    "ways",
    [None, [], "both", [option("drop", out("p_rolls"))], [option("drop", out("p_rolls")), {"id": "x"}, "y"],
     [option("drop", out("p_rolls")), option("gone", out("p_nothing"))]],
)  # fmt: skip
def test_a_clash_with_fewer_than_two_ways_that_stand_brings_no_question(daemon: Daemon, ways: Any) -> None:
    _, now = opened(daemon, clashing(ways=ways))
    assert asked(now) == ["Salt?"] and len(now["clashes"]) == 1


def test_a_clash_settled_another_way_is_not_asked_about(daemon: Daemon) -> None:
    space, now = opened(daemon, clashing(ask="Which one goes?"))
    salt = now["asks"][1]
    session.answer(daemon, space, now["asks"][0]["id"], skip=True)  # put away, and still a clash
    assert len(session.view(daemon, space)["clashes"]) == 1
    session.undo(daemon, space)
    session.add(daemon, space, "draft", [point("p_draft", "A draft")])
    assert asked(session.view(daemon, space)) == ["Which one goes?", "Salt?"]
    bring(daemon, space, ask("Rolls?", option("no", out("p_rolls")), option("yes")))
    rolls = session.view(daemon, space)["asks"][-1]
    now = session.answer(daemon, space, rolls["id"], "no")["lab"]
    assert now["clashes"] == [] and [a["id"] for a in now["asks"]] == [salt["id"]]


# --- drafts and ideas ------------------------------------------------------------------------------------


def test_drafts_are_kept_or_left_out_and_nothing_else_is(daemon: Daemon) -> None:
    space = begun(daemon)
    drafted = session.add(
        daemon, space, "draft", [point("p_a", "One"), point("p_b", "Two"), {"do": "look", "words": "x"}]
    )
    assert drafted and drafted["dropped"] == 1 and "last" in session.view(daemon, space)
    assert session.view(daemon, space)["last"]["source"] == "answer"  # her round is not the person's
    kept = session.keep(daemon, space, ["p_a"], keep=True)
    assert kept["round"]["changed"] == [{"id": "p_a", "what": "kept"}]
    gone = session.keep(daemon, space, ["a_oven"], keep=False)["lab"]  # an area: all of its drafts
    assert {p["id"]: p["state"] for p in gone["points"]} == {
        "p_bread": "kept",
        "p_rolls": "kept",
        "p_a": "kept",
    }
    assert [o["id"] for o in gone["out"]] == ["p_b"]
    with pytest.raises(ApiError) as nothing:
        session.keep(daemon, space, ["p_a", "p_none"], keep=True)
    assert nothing.value.error == "unknown_ref"


def test_nothing_that_fits_is_no_round(daemon: Daemon) -> None:
    space = begun(daemon)
    was = Labs(daemon.store).get(space)
    assert session.add(daemon, space, "draft", []) is None
    assert session.add(daemon, space, "draft", [reword("p_bread", "Hers.")]) is None
    assert Labs(daemon.store).get(space) == was


def test_an_idea_is_taken_or_refused_once_and_both_can_be_taken_back(daemon: Daemon) -> None:
    space = begun(daemon)
    bell = {
        "name": "A bell",
        "text": "It rings.",
        "changes": [point("p_bell", "A bell rings"), out("p_rolls")],
    }
    scent = {"name": "A scent", "text": "People follow it.", "changes": [point("p_scent", "A scent")]}
    session.add(daemon, space, "draft", [], [bell, scent])
    now = session.view(daemon, space)
    assert [(i["id"], i["state"], i["touches"]) for i in now["ideas"]] == [
        ("i_1", "open", ["p_rolls"]),
        ("i_2", "open", []),
    ]
    assert all("basis_rev" not in i for i in now["ideas"])
    was = text(daemon, space)

    taken = session.idea(daemon, space, "i_1", take=True)
    told = taken["round"]
    assert (told["source"], told["idea"], told["taken"]) == ("idea", "A bell", True)
    assert [i["id"] for i in taken["lab"]["ideas"]] == ["i_2"]
    assert {p["id"]: p["origin"] for p in taken["lab"]["points"]}["p_bell"] == "athena"
    with pytest.raises(ApiError) as again:
        session.idea(daemon, space, "i_1", take=False)
    assert again.value.error == "unknown_ref"
    assert session.undo(daemon, space)["lab"]["ideas"] == now["ideas"] and text(daemon, space) == was

    refused = session.idea(daemon, space, "i_2", take=False)
    assert refused["round"]["changed"] == [] and [i["id"] for i in refused["lab"]["ideas"]] == ["i_1"]
    assert session.undo(daemon, space)["lab"]["ideas"] == now["ideas"] and text(daemon, space) == was


def test_an_ideas_number_is_never_given_again(daemon: Daemon) -> None:
    space = begun(daemon)
    one = {"name": "A bell", "text": "It rings.", "changes": [point("p_bell", "A bell rings")]}
    session.add(daemon, space, "draft", [], [one])
    session.undo(daemon, space)  # the first answer, and the idea that came after it
    assert session.view(daemon, space)["ideas"] == []
    (first,) = [a["id"] for a in session.view(daemon, space)["asks"]]
    session.answer(daemon, space, first, "both")
    session.add(daemon, space, "draft", [], [one])
    assert [i["id"] for i in session.view(daemon, space)["ideas"]] == ["i_2"]


# --- taking back -----------------------------------------------------------------------------------------


def test_taking_back_goes_to_the_persons_round_and_takes_hers_after_it(daemon: Daemon) -> None:
    space = begun(daemon)
    (salt,) = bring(daemon, space, ask("Salt?", option("yes", point("p_salt", "Salt")), option("no")))
    was = text(daemon, space)
    session.answer(daemon, space, salt, "yes")
    session.add(daemon, space, "draft", [point("p_draft", "A draft")])
    later = ask("Candles?", option("yes", point("p_wax", "Candles")), option("no"))  # fits either design
    bring(daemon, space, ask("About salt?", option("less", reword("p_salt", "Less.")), option("no")), later)
    moved = session.undo(daemon, space)
    assert text(daemon, space) == was
    assert asked(moved["lab"]) == ["Salt?"]  # those written for the design with salt left
    listed = session.rounds(daemon, space)
    assert [(r["n"], r["source"], r.get("taken_back", False)) for r in listed] == [
        (4, "undo", False),
        (3, "draft", True),
        (2, "answer", True),
        (1, "answer", False),
    ]
    assert moved["round"]["of"] == listed[2]["id"]
    assert moved["round"]["changed"] == [{"id": "p_salt", "what": "out"}, {"id": "p_draft", "what": "out"}]
    assert moved["lab"]["last"]["id"] == listed[3]["id"] and moved["lab"]["rounds"] == 4


def test_with_nothing_left_to_take_back_it_says_so(daemon: Daemon) -> None:
    space = session.start(daemon, SENTENCE)["space_id"]
    session.add(daemon, space, "draft", [area("a_oven", "The oven")])  # hers is not the person's to take back
    with pytest.raises(ApiError) as nothing:
        session.undo(daemon, space)
    assert nothing.value.error == "bad_request" and nothing.value.code


@pytest.fixture
def disk(tmp_path: Path) -> Iterator[Path]:
    yield tmp_path / "data"


STEPS = ["ask", "ask", "answer", "answer", "answer", "skip", "draft", "keep", "idea", "undo", "again"]


@pytest.mark.parametrize("seed", range(int(os.environ.get("LAB_SEEDS", "12"))))
def test_over_random_steps_every_undo_gives_the_design_before_that_step(disk: Path, seed: int) -> None:
    _play(disk, seed)


def test_the_random_steps_are_of_every_kind(tmp_path: Path) -> None:
    did = set().union(*(_play(tmp_path / f"d{seed}", seed) for seed in range(4)))
    assert did == set(STEPS), did


def _play(disk: Path, seed: int) -> set[str]:
    """Whatever the person and Athena did in between, and with the daemon made again now and then: an undo
    gives back the design and the question of the person's newest step, and every question that waits fits.
    Answers which kinds of step there were."""
    rng = random.Random(seed)
    daemon = Daemon.open(disk)
    space = session.start(daemon, SENTENCE)["space_id"]
    stack: list[
        tuple[str, str | None, set[str]]
    ] = []  # before each standing step: the design, and what waited
    did: set[str] = set()

    def names() -> list[str]:
        return [k for k, p in design(daemon, space)["points"].items() if lab.alive(p)] or ["p_none"]

    def some(n: int) -> list[Change]:
        """A few changes; now and then a clash with its ways out."""
        areas = [k for k, a in design(daemon, space)["areas"].items() if lab.alive(a)]
        if not areas:
            return [area(f"a_{n}", f"Area {n}"), point(f"p_{n}", f"Point {n}", f"a_{n}")]
        a, b = rng.choice(names()), rng.choice(names())
        ways = [option("w1", out(a)), option("w2", reword(b, f"Way {n}"))]
        return rng.sample(
            [
                point(f"p_{n}", f"Point {n}", rng.choice(areas)),
                reword(a, f"Words {n}"),
                out(b),
                area(f"a_{n}", f"Area {n}"),
                {"do": "clash", "a": a, "b": b, "why": f"Clash {n}", "ways": ways},
                {"do": "link", "point": a, "on": b, "why": "it rests there"},
            ],
            rng.randint(1, 4),
        )

    for n in range(60):
        now = session.view(daemon, space)
        does = rng.choice(STEPS)
        was, waited = text(daemon, space), {a["id"] for a in now["asks"]}
        if does == "ask":
            bring(
                daemon,
                space,
                ask(
                    f"Question {n}?",
                    option("a", *some(100 * n)),
                    option("b", *some(100 * n + 1)),
                    option("no"),
                ),
            )
        elif does in ("answer", "skip") and now["asks"]:
            first = now["asks"][0]
            if does == "skip":
                session.answer(daemon, space, first["id"], skip=True)
            else:
                session.answer(daemon, space, first["id"], rng.choice(first["options"])["id"])
            stack.append((was, first["id"], waited))
        elif does == "draft":
            idea = {"name": f"Idea {n}", "text": "Something else.", "changes": some(100 * n + 2)}
            session.add(daemon, space, "draft", some(100 * n + 3), [idea] if rng.random() < 0.5 else [])
        elif does == "keep" and any(p["state"] == "draft" for p in now["points"]):
            drafts = [p["id"] for p in now["points"] if p["state"] == "draft"]
            session.keep(daemon, space, drafts[:2], keep=rng.random() < 0.6)
            stack.append((was, None, waited))
        elif does == "idea" and now["ideas"]:
            session.idea(daemon, space, now["ideas"][0]["id"], take=rng.random() < 0.7)
            stack.append((was, None, waited))
        elif does == "undo" and stack:
            before, question, waited = stack.pop()
            back = session.undo(daemon, space)["lab"]
            assert text(daemon, space) == before
            assert question is None or back["asks"][0]["id"] == question
            assert waited <= {a["id"] for a in back["asks"]}
        elif does == "again":
            daemon.store.close()
            daemon = Daemon.open(disk)
        else:
            continue
        did.add(does)
        now = session.view(daemon, space)
        assert (now.get("last") is not None) == bool(stack)
        points, open_ = design(daemon, space)["points"], {c["id"] for c in now["clashes"]}
        for a in now["asks"]:
            assert len(a["options"]) >= 2
            assert all(points[p]["at_rev"] <= a["basis_rev"] for p in a["touches"])
            assert "clash" not in a or a["clash"] in open_
    while stack:
        before, _, _ = stack.pop()
        session.undo(daemon, space)
        assert text(daemon, space) == before
    with pytest.raises(ApiError):
        session.undo(daemon, space)
    standing = [r for r in session.rounds(daemon, space) if not r.get("taken_back")]
    assert not [r for r in standing if r["source"] in PERSONS]
    daemon.store.close()
    return did


# --- at the same moment ----------------------------------------------------------------------------------


@pytest.mark.parametrize("_", range(5))
def test_two_answers_at_the_same_moment_make_one_round(daemon: Daemon, _: int) -> None:
    space = begun(daemon)
    (salt,) = bring(
        daemon, space, ask("Salt?", option("a", point("p_a", "A")), option("b", point("p_b", "B")))
    )
    gate = threading.Barrier(2)
    came: list[str] = []

    def pick(choice: str) -> None:
        gate.wait()
        try:
            session.answer(daemon, space, salt, choice)
            came.append("round")
        except ApiError as e:
            came.append(e.error)

    both = [threading.Thread(target=pick, args=(c,)) for c in ("a", "b")]
    for t in both:
        t.start()
    for t in both:
        t.join()
    assert sorted(came) == ["round", "unknown_ref"]
    assert len(session.rounds(daemon, space)) == 2 and len(design(daemon, space)["points"]) == 3
