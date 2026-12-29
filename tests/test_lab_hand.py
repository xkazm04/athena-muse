"""What the person changes by hand in a lab: the same checked list as an option's, at once, without a model,
and taken back like any other step."""

from __future__ import annotations

import pytest

from athena.app import Daemon
from athena.contracts import LAB_LOOSE, ROUTES
from athena.errors import ApiError
from athena.lab import changes as lab_changes
from athena.lab import prompts, session, think
from athena.lab.changes import headline
from athena.lab.store import Labs
from lab_kit import ask, asked, begun, bring, design, option, out, point, reword


@pytest.fixture
def drawn(daemon: Daemon) -> str:
    return begun(daemon)


def names(daemon: Daemon, space: str) -> list[str]:
    return [p["name"] for p in session.view(daemon, space)["points"]]


def test_a_change_by_hand_is_one_step_of_the_person_and_can_be_taken_back(daemon: Daemon, drawn: str) -> None:
    before, was = names(daemon, drawn), design(daemon, drawn)
    first = session.view(daemon, drawn)["points"][0]
    moved = session.hand(
        daemon,
        drawn,
        [
            point("p_mine", "Mine", first["area"]),
            {"do": "link", "point": "p_mine", "on": first["id"], "why": "It needs it."},
        ],
    )
    made = next(p for p in moved["lab"]["points"] if p["name"] == "Mine")
    assert (made["state"], made["origin"], moved["round"]["source"]) == ("kept", "person", "hand")
    assert moved["lab"]["last"]["id"] == moved["round"]["id"]  # what Undo takes
    assert any(k["point"] == made["id"] and k["on"] == first["id"] for k in moved["lab"]["links"])
    session.undo(daemon, drawn)
    assert names(daemon, drawn) == before and design(daemon, drawn)["points"] == was["points"]


def test_tying_two_points_is_a_change_though_it_marks_neither(daemon: Daemon, drawn: str) -> None:
    a, b = (p["id"] for p in session.view(daemon, drawn)["points"][:2])
    linked = {(k["point"], k["on"]) for k in session.view(daemon, drawn)["links"]}
    change = (
        {"do": "unlink", "point": a, "on": b}
        if (a, b) in linked
        else {"do": "unlink", "point": b, "on": a}
        if (b, a) in linked
        else {"do": "link", "point": a, "on": b, "why": "By hand."}
    )
    moved = session.hand(daemon, drawn, [change])
    assert moved["round"]["changed"] == []
    assert {(k["point"], k["on"]) for k in moved["lab"]["links"]} != linked


def test_what_does_not_fit_is_refused_and_changes_nothing(daemon: Daemon, drawn: str) -> None:
    rev = session.view(daemon, drawn)["rev"]
    with pytest.raises(ApiError):
        session.hand(daemon, drawn, [reword("p_nobody", "There is no such point.")])
    assert session.view(daemon, drawn)["rev"] == rev


def test_her_next_prompt_says_what_the_person_changed(daemon: Daemon, drawn: str) -> None:
    gone = session.view(daemon, drawn)["points"][0]
    session.hand(daemon, drawn, [out(gone["id"])])
    steps = prompts._steps(design(daemon, drawn), Labs(daemon.store).rounds(drawn))
    assert any("changed the design by hand" in s and gone["name"] in s for s in steps)


def test_the_route_takes_a_list_and_nothing_else(
    daemon: Daemon, drawn: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(think, "_prepare", lambda _daemon, _space_id: None)
    from starlette.testclient import TestClient

    from athena.server import create_app

    client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
    at = ROUTES["lab_hand"].format(id=drawn)
    first = session.view(daemon, drawn)["points"][0]
    done = client.post(at, json={"changes": [reword(first["id"], "Said better.")]})
    assert done.status_code == 200 and done.json()["round"]["source"] == "hand"
    assert client.post(at, json={"changes": []}).status_code == 400
    assert client.post(at, json={}).status_code == 400


def test_what_is_done_by_hand_asks_her_for_no_drafts(daemon: Daemon, drawn: str) -> None:
    labs = Labs(daemon.store)
    kept = labs.get(drawn)
    assert kept is not None
    before = set(think._owed(daemon, kept))
    moved = session.hand(
        daemon,
        drawn,
        [
            {"do": "area_add", "id": "a_pile", "name": "Not sorted yet", "about": "Not sorted yet"},
            point("p_cat", "The cat stays outside", "a_pile"),
        ],
    )
    pile = next(a["id"] for a in moved["lab"]["areas"] if a["name"] == "Not sorted yet")
    kept = labs.get(drawn)
    assert kept is not None and pile not in think._owed(daemon, kept)
    assert set(think._owed(daemon, kept)) == before


def rested(daemon: Daemon, space: str) -> tuple[str, str]:
    """One point that rests on another, both standing."""
    first, second = session.view(daemon, space)["points"][:2]
    session.hand(
        daemon, space, [{"do": "link", "point": first["id"], "on": second["id"], "why": "It needs it."}]
    )
    return first["id"], second["id"]


def test_that_something_still_holds_is_a_step_too(daemon: Daemon, drawn: str) -> None:
    point, _ = rested(daemon, drawn)
    was = design(daemon, drawn)
    moved = session.hand(daemon, drawn, [{"do": "hold", "id": point}])
    assert moved["round"]["changed"] == [{"id": point, "what": "kept"}]
    assert design(daemon, drawn) == was  # nothing written for it is older now
    assert moved["lab"]["last"]["id"] == moved["round"]["id"]
    told = prompts._steps(design(daemon, drawn), Labs(daemon.store).rounds(drawn))[-1]
    assert "it still holds" in told and "by hand" not in told
    session.undo(daemon, drawn)
    assert next(r for r in Labs(daemon.store).rounds(drawn) if r["id"] == moved["round"]["id"])["taken_back"]


def test_only_the_person_says_that_something_still_holds(daemon: Daemon, drawn: str) -> None:
    from athena.lab import changes

    point, _ = rested(daemon, drawn)
    for source in ("answer", "words", "idea", "draft", "page"):
        made = changes.apply(design(daemon, drawn), [{"do": "hold", "id": point}], source, 99)
        assert not made.changed and "may not do hold" in made.dropped[0]["why"]


def test_what_was_taken_back_stands_again_with_its_questions(daemon: Daemon, drawn: str) -> None:
    first = session.view(daemon, drawn)["points"][0]
    session.hand(daemon, drawn, [out(first["id"])])
    session.hand(daemon, drawn, [point("p_mine", "Mine", first["area"])])
    whole, asks = design(daemon, drawn), session.view(daemon, drawn)["asks"]
    session.undo(daemon, drawn)
    assert "Mine" not in names(daemon, drawn)
    moved = session.stand_again(daemon, drawn)
    assert (moved["round"]["source"], design(daemon, drawn)) == ("again", whole)
    assert session.view(daemon, drawn)["asks"] == asks
    assert "Mine" in names(daemon, drawn)
    session.undo(daemon, drawn)  # and it can be taken back once more, then what was before it
    session.undo(daemon, drawn)
    assert first["name"] in names(daemon, drawn) and "Mine" not in names(daemon, drawn)
    steps = prompts._steps(design(daemon, drawn), Labs(daemon.store).rounds(drawn))
    assert sum("took back" in s for s in steps) == 2  # the step back that was undone is not told


def test_a_question_that_comes_back_does_not_pass_the_one_being_read(daemon: Daemon, drawn: str) -> None:
    """A question about the point that was taken out leaves with it, and the next is read meanwhile."""
    bread = session.view(daemon, drawn)["points"][0]
    bring(daemon, drawn, ask("How warm?", option("a", reword(bread["id"], "Warm.")), option("b")))
    bring(
        daemon, drawn, ask("Who bakes?", option("a", point("p_son", "The son", bread["area"])), option("b"))
    )
    assert asked(session.view(daemon, drawn)) == ["How warm?", "Who bakes?"]
    session.hand(daemon, drawn, [out(bread["id"])])
    assert asked(session.view(daemon, drawn)) == ["Who bakes?"]
    session.undo(daemon, drawn)
    assert asked(session.view(daemon, drawn)) == ["Who bakes?", "How warm?"]


def test_nothing_stands_again_once_something_came_after(daemon: Daemon, drawn: str) -> None:
    first = session.view(daemon, drawn)["points"][0]
    with pytest.raises(ApiError):
        session.stand_again(daemon, drawn)  # nothing was taken back
    session.hand(daemon, drawn, [out(first["id"])])
    session.undo(daemon, drawn)
    session.hand(daemon, drawn, [reword(first["id"], "Said better.")])
    with pytest.raises(ApiError):
        session.stand_again(daemon, drawn)


def test_the_list_of_rounds_tells_what_a_point_said_before(daemon: Daemon, drawn: str) -> None:
    first, second = session.view(daemon, drawn)["points"][:2]
    session.hand(daemon, drawn, [{"do": "point_change", "id": first["id"], "text": "Other words now."}])
    session.hand(daemon, drawn, [out(second["id"])])
    gone, reworded = session.rounds(daemon, drawn)[:2]
    told = {c["id"]: c.get("was") for r in (gone, reworded) for c in r["changed"]}
    assert told[first["id"]] == {"name": first["name"], "text": first["text"]}
    assert told[second["id"]] == {"name": second["name"], "text": second["text"]}
    last = session.view(daemon, drawn)["last"]  # the newest round beside the design is told without them
    assert last is not None and all("was" not in c for c in last["changed"])


def test_new_words_for_a_thought_leave_none_of_the_old_ones(daemon: Daemon, drawn: str) -> None:
    area = session.view(daemon, drawn)["areas"][0]["id"]
    long = "The night baker trains one person before anybody leaves for good"
    session.hand(
        daemon,
        drawn,
        [
            {"do": "point_add", "id": "p_cut", "area": area, "name": headline(long), "text": long},
            {
                "do": "point_add",
                "id": "p_short",
                "area": area,
                "name": "One is trained",
                "text": "One is trained",
            },
            {
                "do": "point_add",
                "id": "p_more",
                "area": area,
                "name": "No lease yet",
                "text": "The permit first.",
            },
        ],
    )
    assert headline(long) == "The night baker trains one person before…"

    def after(key: str, **new: str) -> tuple[str, str]:
        moved = session.hand(daemon, drawn, [{"do": "point_change", "id": key, **new}])
        row = next(p for p in moved["lab"]["points"] if p["id"] == key)
        return row["name"], row["text"]

    assert after("p_short", name="Two are trained") == ("Two are trained", "Two are trained")
    two = long.replace("one person", "two people")
    assert after("p_cut", text=two) == ("The night baker trains two people before…", two)
    assert after("p_cut", name="Two people are trained") == (
        "Two people are trained",
        "Two people are trained",
    )
    # a text that says more than its name is a text of its own
    assert after("p_more", name="No lease before May") == ("No lease before May", "The permit first.")


LONG = (
    "Nobody leaves the lamp alone in a storm, and whoever is on watch wakes the next one before going to bed"
)


def test_a_name_too_long_for_one_stands_whole_as_the_text(daemon: Daemon, drawn: str) -> None:
    area = {"do": "area_add", "id": "a_long", "name": LONG, "about": LONG}
    made = session.hand(daemon, drawn, [area])["lab"]["areas"][-1]
    assert len(made["name"]) <= 30 and made["name"].endswith("…") and made["about"] == LONG
    thought = {**point("p_long", LONG, made["id"]), "text": "And a word more."}
    lab = session.hand(daemon, drawn, [thought])["lab"]
    one = next(p for p in lab["points"] if p["text"] == f"{LONG} And a word more.")
    assert one["name"] == headline(LONG)
    session.hand(daemon, drawn, [{"do": "area_change", "id": made["id"], "name": f"Now {LONG}"}])
    assert session.view(daemon, drawn)["areas"][-1]["about"] == f"Now {LONG}"
    # what else it said stays below it
    session.hand(
        daemon, drawn, [{"do": "area_change", "id": made["id"], "name": "Watch", "about": "At night."}]
    )
    session.hand(daemon, drawn, [{"do": "area_change", "id": made["id"], "name": LONG}])
    assert session.view(daemon, drawn)["areas"][-1]["about"] == f"{LONG} At night."


def test_what_the_person_writes_keeps_its_length_and_the_same_words_twice(daemon: Daemon, drawn: str) -> None:
    first = session.view(daemon, drawn)["areas"][0]
    about = "What a keeper does between dusk and dawn, hour by hour. " * 20
    lab = session.hand(
        daemon,
        drawn,
        [{"do": "area_add", "id": "a_two", "name": first["name"], "about": about.strip()}],
    )["lab"]
    assert (lab["areas"][-1]["name"], lab["areas"][-1]["about"]) == (f"{first['name']} 2", about.strip())
    twice = [point("p_x1", "x" * 44, "a_two"), point("p_x2", "x" * 44, "a_two")]
    lab = session.hand(daemon, drawn, twice)["lab"]
    assert {p["name"] for p in lab["points"] if p["area"] == "a_two"} == {"x" * 44, "x" * 42 + " 2"}


def loosely(n: int) -> list[dict[str, str]]:
    place = {"do": "area_add", "id": LAB_LOOSE, "name": "Not sorted yet", "about": "Not sorted yet"}
    return [place, point(f"p_loose{n}", f"Loose {n}", LAB_LOOSE)]


def test_a_thought_that_belongs_nowhere_yet_has_a_place_of_its_own(daemon: Daemon, drawn: str) -> None:
    areas = [a["id"] for a in session.view(daemon, drawn)["areas"]]
    for n in range(3):
        lab = session.hand(daemon, drawn, loosely(n))["lab"]
    assert [a["id"] for a in lab["areas"]] == [*areas, LAB_LOOSE]
    ids = [p["id"] for p in lab["points"] if p["area"] == LAB_LOOSE]
    assert len(ids) == 3 and session.listed(daemon)[0]["areas"] == len(areas)
    # nothing is drafted for it, and she is told what it is
    kept = Labs(daemon.store).get(drawn)
    assert kept is not None and LAB_LOOSE not in think._owed(daemon, kept)
    assert "has not sorted yet" in prompts.design_text(kept["design"], [])[0]
    # empty it is gone, and it comes back with the next one
    lab = session.hand(daemon, drawn, [{"do": "point_move", "id": k, "area": areas[0]} for k in ids])["lab"]
    assert [a["id"] for a in lab["areas"]] == areas and not any(o["id"] == LAB_LOOSE for o in lab["out"])
    assert LAB_LOOSE in [a["id"] for a in session.hand(daemon, drawn, loosely(7))["lab"]["areas"]]


def test_she_offers_places_for_all_of_them_and_does_nothing_unasked(daemon: Daemon, drawn: str) -> None:
    for n in range(2):
        lab = session.hand(daemon, drawn, loosely(n))["lab"]
    ids = [p["id"] for p in lab["points"] if p["area"] == LAB_LOOSE]
    lab = think.say(daemon, drawn, "Where do these belong?", ids, None, first=True)["lab"]
    assert lab.get("way") != "ask"
    assert [c["do"] for p in lab["offer"]["parts"] for c in p["changes"]] == ["point_move", "point_move"]
    assert {p["area"] for p in lab["points"] if p["id"] in ids} == {LAB_LOOSE}


def test_nobody_else_puts_anything_there(daemon: Daemon, drawn: str) -> None:
    session.hand(daemon, drawn, loosely(1))
    kept = Labs(daemon.store).get(drawn)
    assert kept is not None
    out_ = {"do": "area_out", "id": LAB_LOOSE, "why": "It is empty."}
    made = lab_changes.apply(kept["design"], [point("p_hers", "Hers", LAB_LOOSE), out_], "words", 99)
    assert len(made.dropped) == 2 and not made.changed
