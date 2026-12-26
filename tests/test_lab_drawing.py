"""The pictures of a design (ADR NEXT-a, docs/features/think-lab.md): which are drawn and when, what stands
meanwhile, and what happens when one is not drawn; and the question whether to connect a tool that is missing.

The drawer writes flat labelled pictures, each of its own colour, and remembers what it was asked."""

from __future__ import annotations

import json
import threading
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest

from athena import pictures
from athena.app import Daemon
from athena.contracts import Lab
from athena.engine import EngineError
from athena.export import bundle
from athena.lab import calls, drawing, pictured, prompts, session, think
from athena.lab.store import Labs
from test_lab_session import OVEN, SENTENCE, Change, area, ask, asked, bring, option, point
from test_lab_think import NOTHING, Model, at_once, choice, pick, see, setting

DIM, LOUD = "Dim and blue, pencil lines.", "Loud paper cuts in red."


class Drawer:
    """Draws what it is asked, unless told to fail; `during` is done once, while it draws."""

    def __init__(self) -> None:
        self.asked: list[str] = []
        self.fails: list[Exception | None] = []
        self.during: Callable[[], object] = lambda: None

    def __call__(self, prompt: str, n: int) -> list[bytes]:
        self.asked.append(prompt)
        during, self.during = self.during, lambda: None
        during()
        if self.fails and (why := self.fails.pop(0)) is not None:
            raise why
        return pictures.scripted(prompt, n)

    @property
    def scenes(self) -> list[str]:
        return [p.partition(". How it looks: ")[0] for p in self.asked]


@pytest.fixture
def disk(tmp_path: Path) -> Iterator[Daemon]:
    d = Daemon.open(tmp_path / "data")
    setting(d, "lab_asks_ready", 1)
    yield d
    d.store.close()


@pytest.fixture
def model(monkeypatch: pytest.MonkeyPatch) -> Model:
    made = Model()
    monkeypatch.setattr(calls, "engine_for", lambda _daemon, _space_id: made)
    monkeypatch.setattr(think, "RUNNER", at_once)
    return made


@pytest.fixture
def drawer(monkeypatch: pytest.MonkeyPatch) -> Drawer:
    made = Drawer()
    monkeypatch.setattr(pictures, "DRAW", made)
    return made


def drawn(key: str, name: str) -> Change:
    return {**area(key, name), "draw": f"A picture of {name.lower()}"}


def started(daemon: Daemon, *areas: str) -> str:
    """A lab whose first answer opened these areas, each with its scene and a point."""
    space = session.start(daemon, SENTENCE)["space_id"]
    made = [c for a in areas for c in (drawn(f"a_{a}", a), point(f"p_{a}", f"In {a}", f"a_{a}"))]
    (first,) = bring(daemon, space, ask("Like this?", option("yes", *made), option("no")))
    session.answer(daemon, space, first, "yes")
    bring(daemon, space, choice("Salt?", 1), choice("Yeast?", 2))
    return space


def shown(lab: Lab) -> dict[str, str]:
    """Each area's picture, by the prompt it was drawn from."""
    return {a["id"]: a["picture"]["prompt"] for a in lab["areas"] if "picture" in a}


def look(words: str) -> Change:
    return {"do": "look", "words": words}


# --- one for each area ----------------------------------------------------------------------------------


def test_each_kept_area_gets_its_picture_in_turn_and_the_design_does_not_move(
    disk: Daemon, model: Model, drawer: Drawer
) -> None:
    space = started(disk, "Oven", "Door")
    session.add(disk, space, "draft", [drawn("a_roof", "Roof")])  # a draft of hers waits for the person
    rev, rounds = see(disk, space)["rev"], see(disk, space)["rounds"]
    heard: list[Any] = []
    disk.events.listen(heard.append)
    seen: list[Any] = []
    drawer.during = lambda: seen.extend(see(disk, space)["doing"])
    think.after(disk, space)
    now = see(disk, space)
    assert drawer.scenes == ["A picture of oven", "A picture of door"]
    assert pictured.PLAIN_LOOK in drawer.asked[0] and "no letters, no numbers" in drawer.asked[0]
    picture = now["areas"][0]["picture"]
    assert (picture["origin"], picture["alt"]) == ("generated", "A picture of oven")
    assert (picture["width"], picture["height"]) == (48, 32) and "picture" not in now["areas"][2]
    assert (now["rev"], now["rounds"]) == (rev, rounds) and now["tools"]["pictures"] == {"on": True}
    assert [(d["what"], d["about"]) for d in seen] == [("picture", "Oven")] and now["doing"] == []
    assert {e["lab_rev"] for e in heard if e["type"] == "lab_changed"} == {rev}
    think.after(disk, space)
    assert len(drawer.asked) == 2  # nothing is drawn twice
    session.keep(disk, space, ["a_roof"], keep=True)
    think.after(disk, space)
    assert "draw" not in str(see(disk, space)["areas"])  # the scene is the daemon's own


def test_a_picture_waits_for_everything_else_and_lets_it_pass(
    disk: Daemon, model: Model, drawer: Drawer
) -> None:
    space = started(disk, "Oven", "Door", "Roof")
    order: list[str] = []
    model.during["drafts"] = lambda: order.append(f"drafts, {len(drawer.asked)} drawn")

    def person() -> None:
        """Answers while the first is drawn: the question and the drafts that follow come before the next."""
        pick(disk, space)
        order.append(f"answered, {len(drawer.asked)} drawn, {[k for k, _ in model.calls][-2:]}")

    drawer.during = person
    think.after(disk, space)
    assert order[0] == "drafts, 0 drawn" and order[1] == "answered, 1 drawn, ['asks', 'drafts']"
    assert len(shown(see(disk, space))) == 3


def test_none_begins_while_a_question_is_written(
    disk: Daemon, model: Model, drawer: Drawer, monkeypatch: pytest.MonkeyPatch
) -> None:
    works: list[threading.Thread] = []

    def run(work: Callable[[], None]) -> None:
        works.append(threading.Thread(target=work))
        works[-1].start()

    space = started(disk, "Oven")
    session.answer(disk, space, see(disk, space)["asks"][0]["id"], skip=True)
    monkeypatch.setattr(think, "RUNNER", run)
    gate, writing = threading.Event(), threading.Event()

    def slowly() -> None:
        writing.set()
        gate.wait(10)

    model.during["asks"] = slowly
    think.after(disk, space)
    writing.wait(10)
    works[1].join()  # the drafts have ended
    assert drawer.asked == [] and [d["what"] for d in see(disk, space)["doing"]] == ["asks"]
    gate.set()
    for thread in iter(lambda: next((t for t in works if t.is_alive()), None), None):
        thread.join()
    assert len(drawer.asked) == 1 and see(disk, space)["doing"] == []


def test_an_undo_or_their_words_do_not_end_a_picture_and_a_stop_does(
    disk: Daemon, model: Model, drawer: Drawer
) -> None:
    space = started(disk, "Oven", "Door", "Roof")
    model.next["words"] = [{"said": "Kept.", "changes": [point("p_x", "Bread is free", "a_oven")]}]
    drawer.during = lambda: think.say(disk, space, "Free bread.", [], None)
    think.after(disk, space)
    assert len(drawer.asked) == 3
    setting(disk, "lab_pictures", False)
    pick(disk, space)
    more = [drawn("a_a", "Yard"), drawn("a_b", "Shed")]
    (yes,) = bring(disk, space, ask("More?", option("yes", *more), option("no")))
    while see(disk, space)["asks"][0]["id"] != yes:
        session.answer(disk, space, see(disk, space)["asks"][0]["id"], skip=True)
    session.answer(disk, space, yes, "yes")
    setting(disk, "lab_pictures", True)
    drawer.during = lambda: think.stop(disk, space)
    think.after(disk, space)
    assert len(drawer.asked) == 4 and see(disk, space)["doing"] == []
    assert "a_a" in shown(see(disk, space))  # it was there when they stopped her; no other began


# --- the look -------------------------------------------------------------------------------------------


def test_a_new_look_is_drawn_again_from_the_newest_and_the_old_one_stands_until_then(
    disk: Daemon, model: Model, drawer: Drawer
) -> None:
    space = started(disk, "Oven", "Door")
    think.after(disk, space)
    before = shown(see(disk, space))
    dim, loud = option("dim", look(DIM)), option("loud", look(LOUD))
    bring(disk, space, ask("How does it look?", dim, loud))
    while see(disk, space)["asks"][0]["ask"] != "How does it look?":
        session.answer(disk, space, see(disk, space)["asks"][0]["id"], skip=True)
    session.answer(disk, space, see(disk, space)["asks"][0]["id"], "dim")
    assert shown(see(disk, space)) == before  # and never an empty place
    drawer.asked.clear()
    seen: list[Any] = []
    drawer.during = lambda: seen.append(shown(see(disk, space)))
    think.after(disk, space)
    assert drawer.scenes == ["A picture of door", "A picture of oven"] and seen == [before]
    assert all(DIM.rstrip(".") in p for p in drawer.asked)
    assert all(DIM.rstrip(".") in p for p in shown(see(disk, space)).values())
    session.undo(disk, space)
    think.after(disk, space, undone=True)
    assert shown(see(disk, space)) == before and len(drawer.asked) == 2  # the first ones are still there


def test_each_look_a_question_offers_is_drawn_while_it_waits(
    disk: Daemon, model: Model, drawer: Drawer
) -> None:
    space = started(disk, "Oven")
    scene = "The bakery at night"
    options = [{**option(k, look(w)), "draw": scene} for k, w in (("dim", DIM), ("loud", LOUD))]
    bring(disk, space, {**ask("How does it look?", *options), "kind": "look"})
    seen: list[Any] = []
    drawer.during = lambda: seen.extend(see(disk, space)["doing"])
    think.after(disk, space)
    assert drawer.scenes == [scene, scene, "A picture of oven"] and seen[0]["about"] == "Take dim"
    assert "pencil" in drawer.asked[0] and "paper cuts" in drawer.asked[1]
    last = see(disk, space)["asks"][-1]
    assert [o["picture"]["prompt"] for o in last["options"]] == drawer.asked[:2]
    for a in see(disk, space)["asks"][:-1]:
        session.answer(disk, space, a["id"], skip=True)
    session.answer(disk, space, last["id"], "dim")
    think.after(disk, space)
    now = see(disk, space)
    assert now["look"] == DIM and drawer.scenes[3:] == [
        "A picture of oven"
    ]  # the words count, not its picture
    assert scene not in str(now["areas"])


def test_a_look_can_be_chosen_before_its_pictures_are_there(
    disk: Daemon, model: Model, drawer: Drawer
) -> None:
    space = started(disk)
    options = [{**option(k, look(w)), "draw": "The bakery"} for k, w in (("dim", DIM), ("loud", LOUD))]
    for a in see(disk, space)["asks"]:
        session.answer(disk, space, a["id"], skip=True)
    (key,) = bring(disk, space, {**ask("How does it look?", *options), "kind": "look"})
    drawer.during = lambda: session.answer(disk, space, key, "loud")
    think.after(disk, space)
    assert see(disk, space)["look"] == LOUD and len(drawer.asked) == 1  # nobody needs the other one now


# --- what stays beside the design -----------------------------------------------------------------------


def test_an_area_that_comes_back_has_its_picture_again(disk: Daemon, model: Model, drawer: Drawer) -> None:
    space = started(disk, "Oven", "Door")
    think.after(disk, space)
    before = shown(see(disk, space))
    model.next["words"] = [
        {"said": "Gone.", "changes": [{"do": "area_out", "id": "a_Door", "why": "They said so."}]},
        {"said": "Gone.", "changes": [{"do": "area_out", "id": "a_door", "why": "They said so."}]},
    ]
    think.say(disk, space, "No door.", [], None)
    assert list(shown(see(disk, space))) == ["a_oven"]
    session.undo(disk, space)
    think.after(disk, space, undone=True)
    assert shown(see(disk, space)) == before and len(drawer.asked) == 2


def test_pictures_are_exported_and_erased_with_the_project(
    disk: Daemon, model: Model, drawer: Drawer
) -> None:
    space = started(disk, "Oven")
    think.after(disk, space)
    src = see(disk, space)["areas"][0]["picture"]["src"]
    assert pictures.path_of(disk, space, src.rpartition("/")[2]) is not None
    made = bundle(disk.store.db)  # names it, and says that a project's files are copied by their folder
    assert src.rpartition("/")[2] in json.dumps(made["data"]["labs"])
    assert "a project's files" in str(made["manifest"]["left_out"])
    disk.spaces.erase(space)
    assert disk.data_dir is not None and not (disk.data_dir / "spaces" / space / "files").exists()


# --- an area nobody said a scene for --------------------------------------------------------------------


def unconnected(daemon: Daemon, *names: str) -> str:
    """A lab whose areas were kept and drafted for while nothing could draw."""
    setting(daemon, "lab_pictures", False)
    space = session.start(daemon, SENTENCE)["space_id"]
    more = [area(f"a_{n}", n) for n in names]
    (first,) = bring(daemon, space, ask("What?", option("both", *OVEN, *more), option("no")))
    session.answer(daemon, space, first, "both")
    bring(daemon, space, choice("Salt?", 1), choice("Yeast?", 2))
    think.after(daemon, space)
    return space


def scenes(**said: str) -> dict[str, Any]:
    return {"draw": {f"a_{k}": v for k, v in said.items()}}


@pytest.mark.parametrize("ahead", [True, False])
def test_a_drawer_connected_later_gets_a_scene_for_each_kept_area_from_one_small_call(
    disk: Daemon, model: Model, drawer: Drawer, ahead: bool
) -> None:
    setting(disk, "lab_ahead", ahead)
    space = unconnected(disk, "door")
    session.add(disk, space, "draft", [area("a_roof", "Roof"), point("p_lamp", "A lamp hangs")])
    assert "PICTURES" not in str(model.calls) and drawer.asked == []
    off = see(disk, space)["tools"]["pictures"]
    assert off["on"] is False and off["why_code"]["code"] == "lab.pictures.off"
    think.think(disk, space)
    assert model.told("scenes") == []  # it costs nothing while nothing can draw

    setting(disk, "lab_pictures", True)
    n, rev = len(model.calls), see(disk, space)["rev"]
    model.next["scenes"] = [scenes(oven="An oven glowing", door="A door ajar", roof="A roof")]
    doing: list[Any] = []
    model.during["scenes"] = lambda: doing.extend(see(disk, space)["doing"])
    think.think(disk, space)
    assert [k for k, _ in model.calls[n:]] == ["scenes"] and see(disk, space)["rev"] == rev
    (told,) = model.told("scenes")
    assert 'AREA a_oven "The oven": ' in told and "Bread at five: " in told and SENTENCE in told
    assert "a_oven, a_door." in told and "Roof" not in told and "A lamp" not in told  # what is kept, alone
    assert [(d["what"], d.get("about")) for d in doing] == [("picture", None)]
    assert drawer.scenes == ["An oven glowing", "A door ajar"]
    assert set(shown(see(disk, space))) == {"a_oven", "a_door"}
    rows = disk.store.query("SELECT surface, tag FROM ledger WHERE tag LIKE 'lab-%' ORDER BY rowid DESC")
    assert (rows[0]["surface"], rows[0]["tag"]) == ("design", "lab-scenes")
    think.think(disk, space)
    assert len(model.told("scenes")) == 1


def test_many_are_asked_for_in_more_than_one_call_after_what_can_be_drawn(
    disk: Daemon, model: Model, drawer: Drawer
) -> None:
    space = unconnected(disk, *(f"n{n}" for n in range(prompts.SCENES_ASKED)))
    session.scenes(disk, space, {"a_n0": "A room"})
    setting(disk, "lab_pictures", True)
    first = scenes(oven="An oven", **{f"n{n}": f"Room {n}" for n in range(1, prompts.SCENES_ASKED)})
    model.during["scenes"] = lambda: drawer.asked.append("asked")
    model.next["scenes"] = [first]
    think.think(disk, space)
    assert drawer.scenes[:3] == ["A room", "asked", "An oven"] and len(model.told("scenes")) == 1
    session.answer(disk, space, see(disk, space)["asks"][0]["id"], "one")  # opens an area, without a scene
    model.next["scenes"] = [scenes(one1="A yard")]
    model.during["scenes"] = lambda: seen.extend(see(disk, space)["doing"])
    seen: list[Any] = []
    think.after(disk, space)
    assert drawer.scenes[-1] == "A yard" and seen[0]["about"] == "Section one1"


def test_an_answer_that_brings_no_scene_does_not_go_round(disk: Daemon, model: Model, drawer: Drawer) -> None:
    space = unconnected(disk, "door")
    setting(disk, "lab_pictures", True)
    model.next["scenes"] = [scenes(door="A door ajar"), "I would rather not.", "No.", EngineError("Broke.")]
    think.think(disk, space)
    assert drawer.scenes == ["A door ajar"] and len(model.told("scenes")) == 1
    for calls_ in (3, 4, 4):  # not read, and once more with what was wrong; then a fault; then no more
        think.think(disk, space)
        assert len(model.told("scenes")) == calls_
    assert "trouble" not in see(disk, space) and see(disk, space)["doing"] == []
    assert (
        "a_oven, " not in model.told("scenes")[1] and "of each of these: a_oven." in model.told("scenes")[1]
    )


def test_what_pictures_show_gives_way_stops_and_waits_like_what_she_prepares(
    disk: Daemon, model: Model, drawer: Drawer, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = unconnected(disk, "door")
    setting(disk, "lab_pictures", True)
    model.next["scenes"] = [scenes(oven="An oven", door="A door")]
    model.during["scenes"] = lambda: think.stop(disk, space)
    think.think(disk, space)
    assert drawer.asked == [] and see(disk, space)["doing"] == [] and "a_oven" in pictured_bare(disk, space)

    hold = {"reason": "plan_low", "source": "claude_code", "words": "nearly used up"}
    with monkeypatch.context() as m:
        m.setattr(disk.usage.acting, "hold", lambda *_: hold)
        for _ in range(2):
            think.think(disk, space)
            now = see(disk, space)
            assert len(model.told("scenes")) == 1 and drawer.asked == []
            assert now["held"]["reason_code"]["code"] == "lab.held.plan" and now["doing"] == []
    order: list[str] = []
    model.next["scenes"] = [scenes(oven="An oven", door="A door")]
    model.during["scenes"] = lambda: pick(disk, space)
    model.during["asks"] = lambda: order.append(f"asks, {len(drawer.asked)} drawn")
    think.think(disk, space)
    assert order == ["asks, 0 drawn"] and drawer.scenes == ["An oven", "A door"]
    assert "held" not in see(disk, space)


def pictured_bare(daemon: Daemon, space: str) -> list[str]:
    return pictured.bare(Labs(daemon.store).get(space))


def test_the_next_drafts_say_a_scene_too_and_the_first_one_stands(
    disk: Daemon, model: Model, drawer: Drawer
) -> None:
    space = unconnected(disk)
    setting(disk, "lab_pictures", True)
    model.next["drafts"] = [{**NOTHING, "draw": {"a_oven": "An oven glowing", "a_none": "Nothing"}}]
    pick(disk, space)
    told = model.told("drafts")[-1]
    assert 'These have no scene yet: a_oven "The oven"' in told and 'Add "draw" to each area_add' in told
    assert drawer.scenes == ["An oven glowing"] and "a_oven" in shown(see(disk, space))
    session.scenes(disk, space, {"a_oven": "Another oven"})
    pick(disk, space)
    assert "a_oven" not in model.told("drafts")[-1].partition("PICTURES")[2].partition("NOW")[0]
    assert drawer.scenes == ["An oven glowing"]


# --- when one is not drawn ------------------------------------------------------------------------------


def test_one_that_fails_is_no_trouble_and_is_tried_twice_more(
    disk: Daemon, model: Model, drawer: Drawer
) -> None:
    space = started(disk, "Oven", "Door")
    drawer.fails = [EngineError("No."), None, EngineError("No."), EngineError("No.")]
    think.after(disk, space)
    now = see(disk, space)
    assert drawer.scenes == ["A picture of oven", "A picture of door"]  # not the same one again at once
    assert "trouble" not in now and list(shown(now)) == ["a_door"] and now["tools"]["pictures"]["on"]
    for tries in (3, 4, 4):
        think.think(disk, space)
        assert len(drawer.asked) == tries
    assert "trouble" not in see(disk, space)


def test_a_drawer_that_fails_every_time_says_so_and_gets_another_chance_when_the_person_is_back(
    disk: Daemon, model: Model, drawer: Drawer
) -> None:
    space = started(disk, *(f"Room {n}" for n in range(6)))
    drawer.fails = [EngineError("The line broke.")] * 4
    think.after(disk, space)
    off = see(disk, space)["tools"]["pictures"]
    assert len(drawer.asked) == 3 and off["on"] is False and "The line broke." in off["why"]
    assert "trouble" not in see(disk, space)
    pick(disk, space)
    assert len(drawer.asked) == 3
    think.think(disk, space)
    assert len(drawer.asked) == 4 and not see(disk, space)["tools"]["pictures"]["on"]  # once, and it failed
    think.think(disk, space)
    assert see(disk, space)["tools"]["pictures"] == {"on": True} and len(shown(see(disk, space))) == 6


def test_a_design_has_as_many_as_the_person_allows(disk: Daemon, model: Model, drawer: Drawer) -> None:
    space = started(disk, "Oven", "Door", "Roof")
    setting(disk, "lab_pictures_max", 2)
    think.after(disk, space)
    now = see(disk, space)
    assert len(drawer.asked) == 2 and len(shown(now)) == 2
    assert now["tools"]["pictures"]["why"] == (
        "This design has had the 2 pictures you allow. The limit is in Settings."
    )
    setting(disk, "lab_pictures_max", 3)
    think.think(disk, space)
    assert len(shown(see(disk, space))) == 3


def test_drawing_waits_for_room_in_the_plan_that_draws(
    disk: Daemon, model: Model, drawer: Drawer, monkeypatch: pytest.MonkeyPatch
) -> None:
    space, full = started(disk, "Oven"), [True]
    hold = {"reason": "plan_low", "source": "codex", "words": "nearly used up"}
    monkeypatch.setattr(pictures, "generator", lambda _: "codex")
    monkeypatch.setattr(
        disk.usage.acting, "hold", lambda _d, engine, _m: hold if full and engine == "codex" else None
    )
    think.after(disk, space)
    now = see(disk, space)
    assert drawer.asked == [] and "held" not in now  # she thinks on another plan, and goes on
    assert now["tools"]["pictures"]["why_code"]["code"] == "lab.pictures.held"
    full.clear()
    pick(disk, space)
    assert drawer.scenes[0] == "A picture of oven" and see(disk, space)["tools"]["pictures"]["on"]


def test_a_closed_project_is_not_drawn_for(disk: Daemon, model: Model, drawer: Drawer) -> None:
    space = started(disk, "Oven", "Door")

    def close() -> None:
        disk.spaces.set_phase(space, "delivered")
        disk.spaces.set_phase(space, "closed")

    drawer.during = close
    think.after(disk, space)
    assert len(drawer.asked) == 1 and shown(see(disk, space)) == {} and see(disk, space)["doing"] == []


def test_the_prompt_says_the_scene_the_look_and_what_is_never_in_it() -> None:
    told = drawing.prompt(pictured.Scene("A shed at dusk.", "Pencil.", "The shed", "a_shed"))
    assert told.startswith("A shed at dusk. How it looks: Pencil. Nothing is written in it")


# --- a tool that is not here ----------------------------------------------------------------------------


def connect(tool: str = "pictures", **more: Any) -> dict[str, Any]:
    yes = {"id": "yes", "label": "Connect it", "says": "You see it.", "opens": tool, "changes": []}
    no = {"id": "no", "label": "Go on without", "says": "Words are enough.", "changes": []}
    asks = {"ask": f"Shall something for {tool} be connected?", "why": "It is about how it looks."}
    return {**asks, "tool": tool, "options": [yes, no], **more}


@pytest.fixture
def bare(daemon: Daemon, model: Model) -> str:
    """A lab where neither tool is connected, one question ready behind the first."""
    setting(daemon, "lab_asks_ready", 1)
    space = session.start(daemon, SENTENCE)["space_id"]
    bring(daemon, space, choice("Salt?", 1))
    return space


def test_she_may_ask_once_whether_to_connect_what_is_missing(daemon: Daemon, model: Model, bare: str) -> None:
    model.next["asks"] = [{"asks": [connect()]}]
    think.think(daemon, bare)
    first = see(daemon, bare)["asks"][-1]
    assert first["kind"] == "tool" and [o.get("opens") for o in first["options"]] == ["pictures", None]
    assert [o["changes"] for o in first["options"]] == [[], []]
    told = model.told("asks")[0]
    assert '"opens":"pictures"' in told and '"opens":"search"' in told
    session.answer(daemon, bare, see(daemon, bare)["asks"][0]["id"], skip=True)
    session.answer(daemon, bare, first["id"], first["options"][1]["id"])
    again = connect(ask="Would pictures help after all?")
    model.next["asks"] = [{"asks": [again]}, {"asks": [again]}, {"asks": [connect("search")]}]
    think.after(daemon, bare)
    assert '"opens":"pictures"' not in model.told("asks")[1] and "tool" not in str(asked(see(daemon, bare)))
    assert "a tool you may not ask about" in model.told("asks")[2]
    assert Labs(daemon.store).get(bare)["offered"] == ["pictures"]


def test_it_is_not_asked_before_the_first_question_nor_about_what_the_person_switched_off(
    daemon: Daemon, model: Model, bare: str
) -> None:
    empty = session.start(daemon, SENTENCE)["space_id"]
    think.think(daemon, empty)
    assert "A TOOL THAT IS NOT HERE" not in model.told("asks")[0]
    assert "A TOOL THAT IS NOT HERE" in model.told("asks")[1]
    setting(daemon, "lab_pictures", False)
    setting(daemon, "lab_lookups_max", 0)
    think.think(daemon, bare)
    assert "A TOOL THAT IS NOT HERE" not in model.told("asks")[-1]
    setting(daemon, "lab_pictures", True)
    daemon.settings.set_local_only(True)  # there is nothing to connect then
    pick(daemon, bare)
    assert "A TOOL THAT IS NOT HERE" not in model.told("asks")[-1]


def test_the_question_leaves_once_the_tool_is_there(
    daemon: Daemon, model: Model, bare: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    model.next["asks"] = [{"asks": [connect()]}]
    think.think(daemon, bare)
    assert any(a["kind"] == "tool" for a in see(daemon, bare)["asks"])
    think.think(daemon, bare)
    assert any(a["kind"] == "tool" for a in see(daemon, bare)["asks"])  # it is still missing
    monkeypatch.setattr(session.tools, "no_pictures", lambda *_: None)
    think.think(daemon, bare)
    assert not any(a["kind"] == "tool" for a in see(daemon, bare)["asks"])


@pytest.mark.parametrize(
    "wrong",
    [
        connect("mail"),
        connect(options=connect()["options"][:1]),
        connect(options=[connect()["options"][0], {**connect()["options"][0], "id": "two"}]),
        connect(options=[*connect()["options"], {"label": "A third", "changes": []}]),
    ],
)
def test_a_question_about_a_tool_has_one_shape(
    daemon: Daemon, model: Model, bare: str, wrong: dict[str, Any]
) -> None:
    model.next["asks"] = [{"asks": [wrong]}, {"asks": [wrong]}]
    think.think(daemon, bare)
    assert asked(see(daemon, bare)) == ["Salt?"]


def test_a_pick_of_it_changes_nothing_of_the_design(daemon: Daemon, model: Model, bare: str) -> None:
    changing = connect()
    changing["options"][0]["changes"] = [area("a_x", "Sneaked in")]
    model.next["asks"] = [{"asks": [changing]}]
    think.think(daemon, bare)
    tool = see(daemon, bare)["asks"][-1]
    moved = session.answer(daemon, bare, tool["id"], tool["options"][0]["id"])
    assert moved["round"]["changed"] == [] and moved["lab"]["areas"] == []
