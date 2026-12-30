"""What Athena prepares behind a lab (ADR 0101, docs/features/think-lab.md): questions kept ready, drafts
that rest, the person's own words, and everything that may happen while a model is still writing.

The model here answers what the test gives it; `during` is what the person does while it writes."""

from __future__ import annotations

import json
import os
import random
import threading
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import engine as engine_mod
from athena import pictures, web
from athena.app import Daemon
from athena.codes import said
from athena.contracts import ROUTES, Lab
from athena.engine import EngineError
from athena.engine.cli import STOPPED, check_stopped, current_limits
from athena.errors import ApiError
from athena.lab import calls, pictured, prompts, session, think
from athena.lab.store import Labs
from lab_kit import (
    NOTHING,
    OVEN,
    PAGE,
    SENTENCE,
    Model,
    Restless,
    area,
    ask,
    asked,
    at_once,
    bring,
    choice,
    clashing,
    grown,
    lab_of,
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

__all__ = ["model"]


# --- the next questions ---------------------------------------------------------------------------------


def test_the_first_questions_come_with_the_projects_name(daemon: Daemon, model: Model) -> None:
    told: list[Any] = []
    daemon.events.listen(told.append)
    space = lab_of(daemon)
    told.clear()
    model.next["asks"] = [{"name": "Night bakery", "asks": [choice("Who bakes?", 1), choice("For whom?", 2)]}]
    think.think(daemon, space)
    now = see(daemon, space)
    assert (now["name"], asked(now)) == ("Night bakery", ["Who bakes?", "For whom?"])
    assert now["doing"] == [] and "trouble" not in now and now["rounds"] == 0
    kinds = [(e["type"], e.get("lab_rev")) for e in told if e["type"] in ("lab_changed", "space_changed")]
    assert kinds == [("lab_changed", 1), ("lab_changed", 2), ("space_changed", None), ("lab_changed", 2)]
    pick(daemon, space)
    assert '"name" beside "asks"' in model.told("asks")[0]
    assert '"name" beside "asks"' not in model.told("asks")[1]  # once


def test_a_name_the_person_gave_stays(daemon: Daemon, model: Model) -> None:
    space = lab_of(daemon)
    model.next["asks"] = [{"name": "Night bakery", "asks": [choice("Who bakes?", 1), choice("For whom?", 2)]}]
    model.during["asks"] = lambda: daemon.spaces.update(space, {"name": "Ours"})
    think.think(daemon, space)
    assert see(daemon, space)["name"] == "Ours" and len(see(daemon, space)["asks"]) == 2


@pytest.mark.parametrize(("ready", "calls"), [(1, 2), (2, 2), (4, 3)])
def test_as_many_questions_wait_behind_the_first_as_the_person_set(
    daemon: Daemon, model: Model, ready: int, calls: int
) -> None:
    space = lab_of(daemon)
    setting(daemon, "lab_asks_ready", ready)
    think.think(daemon, space)
    think.think(daemon, space)  # one is ready, so this changes nothing
    assert len(see(daemon, space)["asks"]) == 1 + ready
    assert len(model.told("asks")) == calls  # one alone while the person waits for it, then two at most
    assert "Write 1 question." in model.told("asks")[0]
    pick(daemon, space)
    assert len(see(daemon, space)["asks"]) == 1 + ready and "Write 1 question." in model.told("asks")[-1]


def test_a_question_overtaken_while_it_was_written_is_asked_for_again(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    (salt,) = bring(daemon, space, ask("Salt?", option("yes", reword("p_bread", "Salted.")), option("no")))
    old = ask(
        "Which bread?", option("rye", reword("p_bread", "Rye.")), option("oat", reword("p_bread", "Oat."))
    )

    def meanwhile() -> None:
        session.answer(daemon, space, salt, "yes")
        think.after(daemon, space)

    model.next["asks"] = [{"asks": [old]}, {"asks": [choice("Fresh?", 1), choice("And?", 2)]}]
    model.during["asks"] = meanwhile
    think.after(daemon, space)
    assert asked(see(daemon, space)) == ["Fresh?", "And?"] and len(model.told("asks")) == 2


def test_what_was_written_before_an_undo_is_dropped_whole(daemon: Daemon, model: Model) -> None:
    """Rows an undo gives back have their old revision, so nothing in the design says they changed."""
    space = grown(daemon)
    (salt,) = bring(daemon, space, ask("Salt?", option("yes", reword("p_bread", "Salted.")), option("no")))
    session.answer(daemon, space, salt, "yes")
    model.next["asks"] = [{"asks": [choice("Late?", 1)]}, {"asks": [choice("New?", 2), choice("Too?", 3)]}]
    model.next["drafts"] = [{"changes": [point("p_late", "Late")], "ideas": []}, NOTHING]

    def back() -> None:
        session.undo(daemon, space)
        think.after(daemon, space, undone=True)

    model.during["asks"] = back
    think.after(daemon, space)
    now = see(daemon, space)
    assert asked(now) == ["Salt?", "New?"] and "trouble" not in now
    # and without the desk's help, a call that ended a moment too late:
    basis = session.stand(daemon, space).basis
    session.undo(daemon, space)
    late = {"undone": basis.undone}
    assert session.ready(daemon, space, [choice("Late?", 1)], basis.rev, **late) == []
    assert session.add(daemon, space, "draft", [area("a_late", "Late")], basis_rev=basis.rev, **late) is None


def test_an_answer_that_does_not_read_is_asked_for_once_more(tmp_path: Path, model: Model) -> None:
    daemon = Daemon.open(tmp_path)
    space = lab_of(daemon)
    lone = ask("Alone?", option("one", *OVEN))
    model.next["asks"] = [{"asks": [lone]}, {"asks": [choice("Better?", 1), choice("And?", 2)]}]
    think.think(daemon, space)
    assert asked(see(daemon, space)) == ["Better?", "And?"]
    repair = model.told("asks")[1]
    assert "question 1: it needs 2 options" in repair and "Alone?" in str(model.calls[1][1][-2]["content"])
    kept = list((tmp_path / "spaces" / space / "lab").glob("failed-*.txt"))
    assert [json.loads(p.read_text(encoding="utf-8")) for p in kept] == [{"asks": [lone]}]
    daemon.store.close()


def test_two_answers_that_do_not_read_are_a_trouble_and_trying_again_ends_it(
    daemon: Daemon, model: Model
) -> None:
    space = lab_of(daemon)
    model.next["asks"] = ["Which way?", '{"asks": []}']
    think.think(daemon, space)
    trouble = see(daemon, space)["trouble"]
    assert trouble["what"] == "asks" and trouble["reason_code"]["code"] == "lab.trouble.asks"
    assert see(daemon, space)["rev"] == 1 and len(model.calls) == 2  # it does not go on by itself
    think.think(daemon, space)
    assert "trouble" not in see(daemon, space) and see(daemon, space)["asks"]


def test_an_engine_that_fails_says_why_and_the_next_step_tries_again(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    (salt,) = bring(daemon, space, choice("Salt?", 1))
    model.next["asks"] = [EngineError("Not signed in.")]
    model.next["drafts"] = [EngineError("Not signed in either.")]
    think.after(daemon, space)
    now = see(daemon, space)
    assert now["trouble"] == {"what": "asks", "reason": "Not signed in."}  # the person waits for the question
    assert [a["id"] for a in now["asks"]] == [salt] and now["doing"] == []
    pick(daemon, space)
    assert "trouble" not in see(daemon, space) and len(see(daemon, space)["asks"]) == 2


def test_a_fault_of_our_own_is_a_trouble_and_leaves_nothing_under_way(
    daemon: Daemon, model: Model, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = lab_of(daemon)

    def broken(*_: Any, **__: Any) -> Any:
        raise KeyError("a_gone")

    with monkeypatch.context() as m:
        m.setattr(prompts, "asks", broken)
        think.think(daemon, space)
    assert see(daemon, space)["trouble"]["what"] == "asks" and see(daemon, space)["doing"] == []


def test_a_clash_with_no_ways_out_gets_its_question_before_the_others(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    bring(daemon, space, choice("Who bakes?", 1), choice("For whom?", 2))
    clash = {"do": "clash", "a": "p_bread", "b": "p_rolls", "why": "One oven."}
    model.next["drafts"] = [{"changes": [clash]}]
    ways = option("bread", reword("p_rolls", "Later.")), option("rolls", reword("p_bread", "Later."))
    model.next["asks"] = [{"asks": [ask("Bread or rolls first?", *ways, clash="c_1")]}]
    think.after(daemon, space)
    think.after(daemon, space)  # the person's next step; two wait, yet the clash has no question
    now = see(daemon, space)
    assert asked(now) == ["Bread or rolls first?", "Who bakes?", "For whom?"]
    assert (now["asks"][0]["kind"], now["asks"][0]["clash"]) == ("clash", "c_1")
    assert 'the clash c_1: put that id in "clash"' in model.told("asks")[0]
    session.answer(daemon, space, now["asks"][0]["id"], skip=True)
    think.after(daemon, space)
    assert len(model.told("asks")) == 1  # put away: two others wait, and it is not asked again
    assert [c["id"] for c in see(daemon, space)["clashes"]] == ["c_1"]  # it is open all the same


def test_a_clash_she_does_not_ask_about_is_not_told_twice_in_a_row(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    session.add(daemon, space, "draft", [{"do": "clash", "a": "p_bread", "b": "p_rolls", "why": "One oven."}])
    think.after(daemon, space)
    told = ["is about the clash c_1" in t for t in model.told("asks")]
    assert len(see(daemon, space)["asks"]) == 2 and told == [True, False]


def test_a_question_a_later_step_settled_is_named_by_the_next_call_and_leaves(
    daemon: Daemon, model: Model
) -> None:
    """Written ahead, it could not know the newest answer, and no rule can tell: both only add."""
    space = grown(daemon)
    setting(daemon, "lab_asks_ready", 3)
    bring(daemon, space, choice("Read now?", 1), choice("Who bakes?", 2), choice("Overtaken?", 3))
    model.next["asks"] = [{"asks": [choice("New?", 4)], "over": [1, 2, 7]}]
    pick(daemon, space)
    now = asked(see(daemon, space))
    assert now[:2] == ["Who bakes?", "New?"] and "Overtaken?" not in now  # never the one they are reading
    assert "from number 2 on" in model.told("asks")[0]
    assert "from number 2 on" not in model.told("asks")[1]  # the others know the last step already


def test_a_question_about_a_clash_is_never_settled_in_passing(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    (salt, _) = bring(
        daemon, space, ask("Salt?", option("yes", point("p_salt", "Salt")), option("no")), choice("Bakes?", 2)
    )
    session.answer(daemon, space, salt, "yes")
    for a, b, words in (("p_bread", "p_rolls", "Which first?"), ("p_salt", "p_rolls", "And which then?")):
        ways = [{"id": k, "label": k, "says": "", "changes": [reword(k, "Later.")]} for k in (a, b)]
        clash = {"do": "clash", "a": a, "b": b, "why": "One oven.", "ask": words, "ways": ways}
        session.add(daemon, space, "draft", [clash])
    setting(daemon, "lab_asks_ready", 3)
    session.answer(daemon, space, see(daemon, space)["asks"][2]["id"], skip=True)
    bring(daemon, space, choice("Read last?", 3))
    model.next["asks"] = [{"asks": [choice("New?", 4)], "over": [1, 2, 3]}]
    think.after(daemon, space)
    assert asked(see(daemon, space))[:2] == ["And which then?", "Which first?"]


# --- stop, close, erase, hold ---------------------------------------------------------------------------


def test_stop_ends_what_runs_and_nothing_starts_until_the_person_moves(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    (salt,) = bring(daemon, space, choice("Salt?", 1))

    def stopped() -> None:
        assert [d["what"] for d in see(daemon, space)["doing"]] == ["asks", "drafts"]
        think.stop(daemon, space)
        assert current_limits().pressed()
        check_stopped()

    model.during["asks"] = stopped
    think.after(daemon, space)
    now = see(daemon, space)
    assert [a["id"] for a in now["asks"]] == [salt] and now["doing"] == [] and "trouble" not in now
    assert [k for k, _ in model.calls] == ["asks"]  # nor was a draft written
    pick(daemon, space)
    assert len(see(daemon, space)["asks"]) == 2 and model.told("drafts")


def test_a_call_overtaken_by_the_persons_next_step_says_so_on_the_ledger(
    daemon: Daemon, model: Model
) -> None:
    """Their own words, a step back or something they want to decide end what is being written; only a Stop of
    theirs says that they stopped her."""
    space = grown(daemon)

    def words(answer: dict[str, Any]) -> None:
        model.next["words"] = [answer]
        think.say(daemon, space, "Something.", [], None)

    def back() -> None:
        session.undo(daemon, space)
        think.after(daemon, space, undone=True)

    overtaken = said("lab.overtaken").text
    ways: list[tuple[Callable[[], None], str]] = [
        (lambda: words({"said": "A lamp.", "changes": [point("p_lamp", "A lamp")]}), overtaken),
        (lambda: words({"said": "Next.", "changes": [], "decide": "the salt"}), overtaken),
        (back, overtaken),
        (lambda: think.stop(daemon, space), STOPPED),
    ]
    for step, reason in ways:
        bring(daemon, space, choice(f"{len(model.calls)}?", len(model.calls) + 50))
        with session.noting(daemon, space) as kept:
            kept["asks"] = kept["asks"][:1]  # so there is room for one more

        def meanwhile(step: Callable[[], None] = step) -> None:
            step()
            check_stopped()  # an engine ends here

        model.during["asks"] = meanwhile
        mark = daemon.ledger.page(1)["rows"][0]["id"] if daemon.ledger.page(1)["rows"] else 0
        think.after(daemon, space)
        ended = [r for r in daemon.ledger.page(50)["rows"] if r["id"] > mark and not r["ok"]]
        assert [(r.get("tag"), r.get("error")) for r in ended] == [("lab-asks", reason)]
        codes = [r["error_code"]["code"] for r in ended if "error_code" in r]
        assert codes == (["lab.overtaken"] if reason == overtaken else [])  # so the window marks no failure
        assert "trouble" not in see(daemon, space) and see(daemon, space)["doing"] == []


@pytest.mark.parametrize("end", ["erase", "close"])
def test_a_project_that_ended_meanwhile_takes_nothing(tmp_path: Path, model: Model, end: str) -> None:
    daemon = Daemon.open(tmp_path)
    space = lab_of(daemon)

    def ended() -> None:
        if end == "erase":
            daemon.spaces.erase(space)
        else:
            daemon.spaces.set_phase(space, "delivered")
            daemon.spaces.set_phase(space, "closed")

    model.during["asks"] = ended
    model.next["asks"] = ["not a question", "nor this"]
    think.think(daemon, space)
    assert not (tmp_path / "spaces" / space / "lab").exists()
    assert daemon.lab.doing(space) == []
    if end == "close":
        assert see(daemon, space)["asks"] == [] and Labs(daemon.store).get(space)["rev"] == 1
    daemon.store.close()


def test_nothing_is_prepared_while_the_plan_is_held(
    daemon: Daemon, model: Model, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = lab_of(daemon)
    hold = {"reason": "plan_low", "source": "claude_code", "words": "nearly used up"}
    with monkeypatch.context() as m:
        m.setattr(daemon.usage.acting, "hold", lambda *_: hold)
        think.think(daemon, space)
        now = see(daemon, space)
        assert model.calls == [] and now["asks"] == [] and now["doing"] == []
        assert now["held"]["reason_code"]["code"] == "lab.held.plan" and "trouble" not in now
        assert now["held"]["reason"].startswith("Your plan is nearly used up")
        model.next["words"] = [{"said": "An oven.", "changes": OVEN}]  # their own words are read all the same
        assert len(think.say(daemon, space, "Bread and rolls.", [], None)["lab"]["points"]) == 2
        assert [k for k, _ in model.calls] == ["words"] and "held" in see(daemon, space)
        bring(daemon, space, choice("Salt?", 1), choice("Yeast?", 2))
        setting(daemon, "lab_ahead", False)
        think.think(daemon, space)  # nothing is needed now, so nothing is held back
        assert "held" not in see(daemon, space)
        pick(daemon, space)
        assert "held" in see(daemon, space) and len(see(daemon, space)["asks"]) == 1
    pick(daemon, space)  # no `think` in between: there is room again, and the next step finds it
    now = see(daemon, space)
    assert "held" not in now and "trouble" not in now and len(now["asks"]) == 2


def test_an_engines_reason_has_its_code_where_the_registry_knows_it(daemon: Daemon, model: Model) -> None:
    space = lab_of(daemon)
    known = engine_mod.NOT_INSTALLED["codex"]
    model.next["asks"] = [EngineError(known), EngineError("Nobody ever wrote this down.")]
    think.think(daemon, space)
    trouble = see(daemon, space)["trouble"]
    assert trouble["reason"] == known and trouble["reason_code"]["code"].startswith("engines.")
    think.think(daemon, space)
    assert see(daemon, space)["trouble"] == {"what": "asks", "reason": "Nobody ever wrote this down."}


def test_one_call_of_each_kind_runs_whatever_is_asked_at_once(
    daemon: Daemon, model: Model, monkeypatch: pytest.MonkeyPatch
) -> None:
    works: list[threading.Thread] = []

    def run(work: Callable[[], None]) -> None:
        works.append(threading.Thread(target=work))
        works[-1].start()

    gate = threading.Event()
    monkeypatch.setattr(think, "RUNNER", run)
    model.during["asks"] = lambda: gate.wait(10)
    space = lab_of(daemon)
    many = [threading.Thread(target=think.think, args=(daemon, space)) for _ in range(8)]
    for t in many:
        t.start()
    for t in many:
        t.join()
    assert [d["what"] for d in see(daemon, space)["doing"]] == ["asks"]
    gate.set()
    for t in works:
        t.join()
    assert len(works) == 1 and len(see(daemon, space)["asks"]) == 2 and see(daemon, space)["doing"] == []


def test_a_step_taken_as_a_call_ends_is_never_missed(daemon: Daemon, model: Model) -> None:
    """The last look at the lab said it needs nothing; then the person moved, and nobody else looks since
    the call is still under way."""
    space = grown(daemon)
    desk, end = daemon.lab, daemon.lab.end
    late = [True]

    def slow(space_id: str, call: Any, seen: int | None = None) -> bool:
        if seen is not None and call.doing["what"] == "drafts" and late:
            late.clear()
            pick(daemon, space)
        return end(space_id, call, seen)

    desk.end = slow  # type: ignore[method-assign]
    think.after(daemon, space)
    told = model.told("drafts")
    assert len(told) == 2 and "Section one" in told[1].partition("Draft for these areas:")[2]


# --- drafting ahead -------------------------------------------------------------------------------------


def areas_told(model: Model) -> list[str]:
    return [t.rpartition("Draft for these areas: ")[2] for t in model.told("drafts")]


def test_she_drafts_for_what_the_person_touched_and_rests(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    smell = {
        "changes": [
            point("p_smell", "The smell"),
            area("a_door", "The door"),
            point("p_bell", "A bell", "a_door"),
        ]
    }
    model.next["drafts"] = [smell]
    think.after(daemon, space)
    assert areas_told(model) == ['a_oven "The oven".']  # and not for the area she drafted herself
    now = see(daemon, space)
    assert [(p["id"], p["state"]) for p in now["points"]][2:] == [("p_smell", "draft"), ("p_bell", "draft")]
    think.think(daemon, space)
    assert len(areas_told(model)) == 1
    pick(daemon, space)  # opens a section
    assert len(areas_told(model)) == 2 and areas_told(model)[1].count(' "Section one') == 1
    assert "a_oven" not in areas_told(model)[1]
    session.answer(daemon, space, see(daemon, space)["asks"][0]["id"], skip=True)
    think.after(daemon, space)
    session.keep(daemon, space, ["p_bell"], keep=False)
    think.after(daemon, space)
    assert len(areas_told(model)) == 2  # neither touched an area
    session.keep(daemon, space, ["p_smell"], keep=True)
    think.after(daemon, space)
    assert areas_told(model)[2:] == ['a_oven "The oven".']


def test_an_area_touched_while_she_drafted_gets_its_turn(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    (salt,) = bring(daemon, space, ask("Salt?", option("yes", point("p_salt", "Salt")), option("no")))

    def meanwhile() -> None:
        session.answer(daemon, space, salt, "yes")
        think.after(daemon, space)

    model.during["drafts"] = meanwhile
    think.after(daemon, space)
    assert len(areas_told(model)) == 2 and "p_salt [kept]" in model.told("drafts")[1]


def test_drafting_can_be_off_and_can_have_a_limit(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    setting(daemon, "lab_ahead", False)
    think.after(daemon, space)
    assert model.told("drafts") == [] and see(daemon, space)["asks"]
    setting(daemon, "lab_ahead", True)
    setting(daemon, "lab_drafts_max", 1)
    model.next["drafts"] = [{"changes": [point("p_smell", "The smell")]}]
    think.after(daemon, space)
    pick(daemon, space)
    assert len(model.told("drafts")) == 1  # one waits
    session.keep(daemon, space, ["p_smell"], keep=True)
    think.after(daemon, space)
    assert "Section one" in areas_told(model)[1] and "The oven" in areas_told(model)[1]


def test_she_withdraws_a_draft_of_hers_and_never_what_is_kept(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    session.add(daemon, space, "draft", [point("p_smell", "The smell"), point("p_lamp", "A lamp")])
    model.next["drafts"] = [{"changes": [out("p_smell"), reword("p_lamp", "A red lamp."), out("p_bread")]}]
    think.after(daemon, space)
    now = {p["id"]: p for p in see(daemon, space)["points"]}
    assert set(now) == {"p_bread", "p_rolls", "p_lamp"} and now["p_lamp"]["text"] == "A red lamp."


# --- the person's own words -----------------------------------------------------------------------------


def test_their_words_change_the_design_and_answer_the_question(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    clash = {"do": "clash", "a": "p_bread", "b": "p_rolls", "why": "One oven.", "ask": "Which first?"}
    ways = [
        {"id": k, "label": k, "says": "", "changes": [reword(k, "Later.")]} for k in ("p_bread", "p_rolls")
    ]
    session.add(daemon, space, "draft", [{**clash, "ways": ways}])
    (first,) = see(daemon, space)["asks"]
    model.next["words"] = [{"said": "Rolls are gone.", "changes": [out("p_rolls")]}]
    seen: list[Any] = []
    model.during["words"] = lambda: seen.append([d["what"] for d in see(daemon, space)["doing"]])
    moved = think.say(daemon, space, "  No rolls at all. ", ["p_rolls", "a_oven"], first["id"])
    told, now = moved["round"], moved["lab"]
    assert (told["source"], told["said"], told["reply"]) == ("words", "No rolls at all.", "Rolls are gone.")
    assert told["ask"] == "Which first?" and [p["id"] for p in now["points"]] == ["p_bread"]
    assert "Which first?" not in asked(now) and seen == [["words"]] and now["last"] == told
    assert Labs(daemon.store).get(space)["design"]["clashes"]["c_1"]["state"] == "settled"
    said = model.told("words")[0]
    assert 'THE PERSON SAYS: "No rolls at all."' in said and 'They point at: p_rolls "Rolls at six"' in said
    assert model.told("asks") and model.told("drafts")  # and she goes on from there
    assert "Which first?" in asked(session.undo(daemon, space)["lab"])


def test_a_question_their_words_overtook_leaves_and_comes_back_with_an_undo(
    daemon: Daemon, model: Model
) -> None:
    """It only adds, so no rule could tell; and what was being written had not heard them."""
    space = grown(daemon)
    pays = ask(
        "Who pays?", option("all", point("p_all", "All pay")), option("few", point("p_few", "Few pay"))
    )
    bring(daemon, space, choice("Who bakes?", 1), pays)
    model.next["words"] = [
        {"said": "Bread is free now.", "changes": [reword("p_bread", "Free.")], "over": [2, 9]}
    ]
    model.next["asks"] = [{"asks": [choice("Written before?", 2)]}, {"asks": [choice("After?", 3)]}]
    model.during["asks"] = lambda: think.say(daemon, space, "Nobody pays.", [], None)
    setting(daemon, "lab_asks_ready", 2)
    think.after(daemon, space)
    assert '2. "Who pays?" (Take all / Take few)' in model.told("words")[0]
    now = asked(see(daemon, space))
    assert "Who pays?" not in now and "Written before?" not in now and now[:2] == ["Who bakes?", "After?"]
    assert "Who pays?" in asked(session.undo(daemon, space)["lab"])


def test_a_question_that_lands_while_their_words_are_read_has_not_heard_them(
    daemon: Daemon, model: Model
) -> None:
    space = grown(daemon)
    bring(daemon, space, choice("Before?", 1))
    model.next["words"] = [{"said": "Bread is free.", "changes": [reword("p_bread", "Free.")]}]
    model.during["words"] = lambda: bring(daemon, space, choice("Meanwhile?", 2))
    lab = think.say(daemon, space, "Nobody pays.", [], None)["lab"]
    assert asked(lab)[0] == "Before?" and "Meanwhile?" not in asked(see(daemon, space))
    model.during["words"] = lambda: bring(daemon, space, choice("Meanwhile again?", 3))
    think.say(daemon, space, "Why free?", [], None)  # nothing was decided, so nothing leaves
    assert "Meanwhile again?" in asked(see(daemon, space))


def test_a_trouble_with_drafts_ends_when_they_are_tried_again(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    model.next["drafts"] = ["Hm.", "Hm."]
    think.after(daemon, space)
    trouble = see(daemon, space)["trouble"]
    assert (trouble["what"], trouble["reason_code"]["code"]) == ("drafts", "lab.trouble.drafts")
    seen: list[Any] = []
    model.during["drafts"] = lambda: seen.append(see(daemon, space))
    think.think(daemon, space)
    assert "trouble" not in see(daemon, space) and "trouble" not in seen[0]
    assert seen[0]["doing"][0]["about"] == "The oven"


def test_asking_back_leaves_the_question_open(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    (salt,) = bring(daemon, space, choice("Salt?", 1))
    model.next["words"] = [{"said": "It keeps longer.", "changes": [], "still_open": True}]
    moved = think.say(daemon, space, "Why salt?", [], salt)
    assert moved["lab"]["asks"][0]["id"] == salt and moved["round"]["changed"] == []
    moved = think.say(daemon, space, "Leave it open then.", [], salt)
    assert salt not in [a["id"] for a in moved["lab"]["asks"]]


def test_her_steps_hold_only_what_stands_once_their_words_are_in(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    nothing: dict[str, Any] = {"ids": [], "near": "near"}

    def shown(*steps: dict[str, Any], changes: tuple[Any, ...] = ()) -> Any:
        said_ = {"said": "One. Two. Three.", "changes": list(changes), "steps": list(steps)}
        model.next["words"] = [said_]
        return think.say(daemon, space, "Show me.", [], None)["round"].get("steps")

    lamp = {"ids": ["p_lamp", "p_rolls", "p_none"], "near": "whole"}
    # the point she has just added is there, the one she took out and the one that never was are not
    added = (point("p_lamp", "A lamp"), out("p_rolls"))
    gone = {"ids": ["p_none"], "near": "whole"}
    oven = {"ids": ["a_oven"], "near": "area"}
    assert shown(gone, lamp, oven, changes=added) == [nothing, {"ids": ["p_lamp"], "near": "whole"}, oven]
    assert see(daemon, space)["last"].get("steps")
    afar = {"ids": [], "near": "whole"}
    assert shown(oven, nothing, afar) == [oven, nothing, afar] and shown(oven, gone) == [oven]
    assert shown(gone, nothing) is None and shown() is None
    # all of it from above needs no name, a place to step into does
    above: dict[str, Any] = {"ids": [], "near": "above"}
    assert shown(oven, above) == [oven, above] and shown(oven, {"ids": [], "near": "into"}) == [oven]


def test_words_that_partly_fit_are_read_once_more(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    half = {"said": "Both changed.", "changes": [reword("p_bread", "Rye."), reword("p_cake", "None.")]}
    whole = {"said": "Bread is rye.", "changes": [reword("p_bread", "Rye.")]}
    model.next["words"] = [half, whole]
    moved = think.say(daemon, space, "Rye bread.", [], None)
    assert moved["round"]["reply"] == "Bread is rye." and "dropped" not in moved["round"]
    assert "there is no point p_cake" in model.told("words")[1]


@pytest.mark.parametrize(
    ("body", "status", "code"),
    [
        ({"text": "x", "about": ["p_none"]}, 404, "lab.about_gone"),
        ({"text": "x", "ask_id": "q_none"}, 404, "lab.ask_gone"),
    ],
)
def test_words_about_what_is_gone_are_refused(
    client: TestClient, daemon: Daemon, model: Model, body: Any, status: int, code: str
) -> None:
    r = client.post(ROUTES["lab_say"].format(id=grown(daemon)), json=body)
    assert (r.status_code, r.json()["reason_code"]["code"]) == (status, code) and model.calls == []


def test_a_second_word_waits_for_the_first(client: TestClient, daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    came: list[Any] = []
    model.during["words"] = lambda: came.append(
        client.post(ROUTES["lab_say"].format(id=space), json={"text": "And cakes."})
    )
    r = client.post(ROUTES["lab_say"].format(id=space), json={"text": "No rolls."})
    assert r.status_code == 200 and r.json()["round"]["said"] == "No rolls."
    assert came[0].status_code == 409 and came[0].json()["error"] == "space_busy"


@pytest.mark.parametrize(
    ("end", "status", "code"),
    [
        ("stop", 503, "lab.words.stopped"),
        ("undo", 409, "lab.words.overtaken"),
        (None, 503, "lab.words.unread"),
    ],
)
def test_words_that_were_not_taken_leave_the_design_as_it_was(
    client: TestClient, daemon: Daemon, model: Model, end: str | None, status: int, code: str
) -> None:
    space = grown(daemon)
    if end is None:
        model.next["words"] = ["Hm.", "Hm."]
    else:
        model.during["words"] = lambda: client.post(ROUTES[f"lab_{end}"].format(id=space))
        model.next["words"] = [{"said": "Gone.", "changes": [out("p_bread")]}]
    r = client.post(ROUTES["lab_say"].format(id=space), json={"text": "No bread."})
    assert (r.status_code, r.json()["reason_code"]["code"]) == (status, code)
    now = see(daemon, space)
    assert len(now["points"]) == (0 if end == "undo" else 2) and "words" not in [
        d["what"] for d in now["doing"]
    ]
    assert "trouble" not in now  # they were told: it was their own words


# --- anything, at any moment ----------------------------------------------------------------------------


@pytest.mark.parametrize("seed", range(int(os.environ.get("LAB_SEEDS", "12"))))
def test_whatever_happens_while_she_writes_the_lab_comes_to_rest_whole(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, seed: int
) -> None:
    """The person answers, talks, keeps, takes back and stops, also in the middle of her calls. After each
    step every question fits, nothing is left under way, and she has prepared all she should or says why
    not; at the end every step is taken back to an empty design."""
    daemon = Daemon.open(tmp_path)
    model, dice = Restless(seed), random.Random(seed + 1000)
    if model.tools:
        monkeypatch.setattr(web, "no_search", lambda *_: None)
        monkeypatch.setattr(web, "search", model.search)
        monkeypatch.setattr(web, "read", model.read)
        monkeypatch.setattr(pictures, "DRAW", model.draw)
    monkeypatch.setattr(calls, "engine_for", lambda _daemon, _space_id: model)
    monkeypatch.setattr(think, "RUNNER", at_once)
    space = grown(daemon)
    talks = seed % 3 == 0
    if talks:
        setting(daemon, "lab_asks_ready", 0)
    stopped = False

    def step() -> None:
        nonlocal stopped
        now, was = see(daemon, space), stopped
        doings = ["pick", "pick", "pick", "skip", "keep", "idea", "undo", "say", "stop"]
        do = dice.choice([*doings, "say", "sheet"] if talks else doings)
        if do == "stop":
            think.stop(daemon, space)
            stopped = True
            return
        stopped = False  # before it is done: what happens in the middle of it may stop her again
        try:
            if do == "say":
                think.say(daemon, space, "Something.", [], None, first=talks and dice.random() < 0.2)
            elif do == "sheet":
                think.sheet(daemon, space)
            else:
                first, drafts = now["asks"][:1], [p["id"] for p in now["points"] if p["state"] == "draft"]
                if do == "pick" and first:
                    session.answer(daemon, space, first[0]["id"], dice.choice(first[0]["options"])["id"])
                elif do == "skip" and first:
                    session.answer(daemon, space, first[0]["id"], skip=True)
                elif do == "keep" and drafts:
                    session.keep(daemon, space, drafts[:2], keep=dice.random() < 0.7)
                elif do == "idea" and now["ideas"]:
                    session.idea(daemon, space, now["ideas"][0]["id"], take=dice.random() < 0.7)
                elif do == "undo":
                    session.undo(daemon, space)
                else:
                    stopped = was
                    return
                think.after(daemon, space, undone=do == "undo")
        except ApiError as e:
            assert e.error in ("unknown_ref", "space_busy", "engine_unavailable", "bad_request"), e
            stopped = stopped or (was and do != "say")

    deep = 0

    def meanwhile() -> None:
        nonlocal deep
        if deep < 3 and dice.random() < 0.4:
            deep += 1
            step()
            deep -= 1

    model.meanwhile = meanwhile
    think.think(daemon, space)
    for _ in range(25):
        step()
        now = see(daemon, space)
        kept = Labs(daemon.store).get(space)
        assert now["doing"] == []
        for a in kept["asks"]:
            assert session._fitted(kept["design"], kept["design"], a) is a and len(a["options"]) >= 2
        if talks:
            due = think._turn_due(daemon, session.stand(daemon, space))
            assert stopped or "trouble" in now or due is None, "a lab at rest where it was her turn"
            waits = session.unput(kept) or kept.get("sheet_due")
            assert stopped or "trouble" in now or not waits, "a lab at rest with words not on the map"
        else:
            assert stopped or "trouble" in now or now["asks"], "a lab at rest with no question says why"
        if not stopped and now["tools"]["pictures"]["on"]:  # each has one, or was tried and will be again
            undrawn = [s for s in pictured.to_draw(kept) if (space, s.draw, s.look) not in daemon.lab._tries]
            assert not undrawn, "a lab at rest with a picture nobody tried to draw"
            unsaid = [k for k in pictured.bare(kept) if kept["design"]["areas"][k]["state"] == "kept"]
            assert all((space, "scene", k) in daemon.lab._tries for k in unsaid)
        wishes = [w for w in kept.get("wishes", []) if not w.get("failed")]
        assert stopped or "trouble" in now or not wishes, "a lab at rest with a question they still wait for"
        if not stopped and now["tools"]["search"]["on"]:
            assert all(x.get("failed") or x["area"] not in alive_in(now) for x in kept.get("lookups", []))
        for p in (p for p in now["points"] if p["origin"] == "page"):
            assert p["sources"] and p["sources"][0]["url"].startswith("https://a.example/")
    model.meanwhile = lambda: None
    for _ in range(200):
        if "last" not in see(daemon, space):
            break
        session.undo(daemon, space)
    end = Labs(daemon.store).get(space)
    assert not any(end["design"][k] for k in ("areas", "points", "links", "clashes"))
    assert not end.get("lookups") and not end.get("wishes") and see(daemon, space)["ideas"] == []
    daemon.store.close()


def alive_in(now: Lab) -> set[str]:
    return {a["id"] for a in now["areas"]}


# --- the scripted engine --------------------------------------------------------------------------------


def test_the_scripted_engine_walks_a_lab_through_every_door(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Twelve answers, the person's own words among them, on the engine a build without a model has."""
    monkeypatch.setattr(think, "RUNNER", at_once)
    assert engine_mod.would_run(daemon, engine_mod.KeyStore(daemon.data_dir))[0] == "scripted"
    made = client.post(ROUTES["labs"], json={"sentence": SENTENCE}).json()
    lab, space = client.post(ROUTES["lab_think"].format(id=made["space_id"])).json(), made["space_id"]
    for n in range(12):
        assert lab["asks"] and "trouble" not in lab, n
        first = lab["asks"][0]
        assert first["ask"].startswith("(Simulated)")
        if n % 4 == 3:
            body = {"text": "I want it calm.", "ask_id": first["id"]}
            lab = client.post(ROUTES["lab_say"].format(id=space), json=body).json()["lab"]
        else:
            body = {"ask_id": first["id"], "option_id": first["options"][0]["id"]}
            lab = client.post(ROUTES["lab_answer"].format(id=space), json=body).json()["lab"]
    assert lab["order"] and any(p["state"] == "draft" for p in lab["points"])
    assert all("dropped" not in r for r in client.get(ROUTES["lab_rounds"].format(id=space)).json()["rounds"])
    assert STOPPED  # the words a Stop ends a call with, which no lab shows as a trouble


@pytest.mark.parametrize("words", ["Tell me about it.", "خذيني في جولة"])
def test_the_scripted_engine_leads_in_three_sentences(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch, words: str
) -> None:
    monkeypatch.setattr(think, "RUNNER", at_once)
    space = grown(daemon)
    told = think.say(daemon, space, words, [], None)["round"]
    assert [s["near"] for s in told["steps"]] == ["area", "near", "whole"] and told["changed"] == []
    assert told["steps"][0]["ids"] == ["a_oven"] and told["steps"][2]["ids"] == []


def test_a_lab_that_is_gone_is_not_prepared(daemon: Daemon, model: Model) -> None:
    space = lab_of(daemon)
    daemon.spaces.erase(space)
    with pytest.raises(ApiError):
        think.think(daemon, space)
    assert model.calls == []


# --- what a step leaves behind ----------------------------------------------------------------------------

TIE = {"do": "link", "point": "p_rolls", "on": "p_bread", "why": "They wait for the bread."}


def tied(daemon: Daemon) -> str:
    space = grown(daemon)
    session.hand(daemon, space, [TIE])
    return space


def reasons(daemon: Daemon, space: str) -> list[str]:
    return [x["why"] for x in see(daemon, space)["links"]]


@pytest.mark.parametrize("way", ["do", "ask"])
def test_a_reason_overtaken_by_new_words_is_written_again(daemon: Daemon, model: Model, way: str) -> None:
    space = tied(daemon)
    session.way(daemon, space, way)
    session.hand(daemon, space, [reword("p_bread", "There is no bread any more.")])
    model.next["drafts"] = [{"changes": [{**TIE, "why": "They share the oven."}]}]
    think.after(daemon, space)
    assert "p_rolls>p_bread: They wait for the bread." in model.told("drafts")[0]
    assert reasons(daemon, space) == ["They share the oven."] and "offer" not in see(daemon, space)
    think.after(daemon, space)
    first, then = model.told("drafts")  # once, by itself, and then the drafts
    assert "Only go over" not in then and "add nothing new" in first and "add nothing new" not in then


def test_reasons_are_looked_at_also_when_she_drafts_nothing_ahead(daemon: Daemon, model: Model) -> None:
    space = tied(daemon)
    setting(daemon, "lab_ahead", False)
    session.hand(daemon, space, [reword("p_bread", "There is no bread any more.")])
    model.next["drafts"] = [{"changes": [point("p_new", "Something new")], "holds": ["p_rolls > p_bread"]}]
    think.after(daemon, space)
    assert len(see(daemon, space)["points"]) == 2 and len(model.told("drafts")) == 1
    think.after(daemon, space)
    assert len(model.told("drafts")) == 1  # it holds, and nothing else is owed


def test_a_reason_she_says_nothing_of_is_asked_for_once_more_and_not_for_ever(
    daemon: Daemon, model: Model
) -> None:
    space = tied(daemon)
    session.hand(daemon, space, [reword("p_bread", "There is no bread any more.")])
    model.next["drafts"] = [{"changes": []}, {"changes": []}]
    think.after(daemon, space)
    assert "nothing is said of the reasons p_rolls>p_bread" in model.told("drafts")[1]
    think.after(daemon, space)
    assert ["add nothing new" in t for t in model.told("drafts")] == [
        True,
        False,
        False,
    ]  # again, then drafts


def test_a_clash_later_words_settled_is_over_with_what_settled_it(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    session.hand(daemon, space, [clashing(ways=[])])
    think.after(daemon, space)
    session.hand(daemon, space, [reword("p_rolls", "Rolls at noon, when the oven is free.")])
    over = {"do": "clash_over", "id": "c_1", "why": "The rolls wait until noon."}
    model.next["drafts"] = [{"changes": []}, {"changes": [over]}]
    think.after(daemon, space)
    now = see(daemon, space)
    assert now["clashes"] == [] and [a for a in now["asks"] if a.get("clash")] == []
    told = model.told("drafts")
    assert any('AGAINST Rolls at six: "Rolls at noon, when the oven is free."' in t for t in told)
    assert any("nothing is said of the clashes c_1" in t for t in told)
    (ended,) = next(r["ended"] for r in session.rounds(daemon, space) if "ended" in r)
    assert ended == {"a": "p_bread", "b": "p_rolls", "why": "The rolls wait until noon."}
    session.undo(daemon, space)
    assert [c["id"] for c in see(daemon, space)["clashes"]] == ["c_1"]


def test_a_clash_that_still_holds_stays_and_one_that_is_not_open_cannot_end(
    daemon: Daemon, model: Model
) -> None:
    space = grown(daemon)
    session.hand(daemon, space, [clashing(ways=[])])
    session.hand(daemon, space, [reword("p_rolls", "Rolls at five past five.")])
    model.next["drafts"] = [
        {"changes": [{"do": "clash_over", "id": "c_9", "why": "It was never there."}], "holds": ["c_1"]}
    ]
    think.after(daemon, space)
    assert len(see(daemon, space)["clashes"]) == 1


def test_a_kept_point_that_only_served_what_they_took_out_goes_with_it(daemon: Daemon, model: Model) -> None:
    space = grown(daemon)
    think.after(daemon, space)
    model.next["drafts"] = [{"changes": [{**out("p_rolls"), "follows": "p_bread"}]}] * 2
    session.hand(daemon, space, [reword("p_bread", "Bread at six.")])
    think.after(daemon, space)
    assert len(see(daemon, space)["points"]) == 2  # what is still there took nothing with it
    session.hand(daemon, space, [out("p_bread")])
    model.next["drafts"] = [{"changes": [{**out("p_rolls"), "follows": "p_bread"}]}]
    think.after(daemon, space)
    assert see(daemon, space)["points"] == []
    assert "which said" in model.told("drafts")[-2] or "which said" in model.told("drafts")[-1]


def test_a_kept_line_left_behind_gets_its_words_only_for_what_the_person_changed(
    daemon: Daemon, model: Model
) -> None:
    space = tied(daemon)
    think.after(daemon, space)
    session.hand(daemon, space, [out("p_bread")])
    follows = {**reword("p_rolls", "Without the bread, at five."), "follows": "p_bread"}
    model.next["drafts"] = [{"changes": [follows]}]
    think.after(daemon, space)
    (rolls,) = see(daemon, space)["points"]
    assert (rolls["text"], rolls["state"]) == ("Without the bread, at five.", "kept")
    (bread,) = [x for x in session.rounds(daemon, space)[0]["changed"] if x["id"] == "p_rolls"]
    assert bread["was"]["text"] != rolls["text"]  # the person sees what it said before


# --- she talks, and asks on the canvas what is ripe --------------------------------------------------------


def talking(daemon: Daemon) -> str:
    space = lab_of(daemon)
    setting(daemon, "lab_asks_ready", 0)
    return space


def last_words(daemon: Daemon, space: str) -> str:
    return see(daemon, space)["turn"]["reply"]


def test_she_answers_the_first_sentence_and_then_puts_what_it_says_on_the_canvas(
    daemon: Daemon, model: Model
) -> None:
    space = talking(daemon)
    model.next["talk"] = [
        {
            "said": "It turns on the night.",
            "wants": ["Who bakes?", "What may it cost?"],
            "name": "Night bakery",
        }
    ]
    before: list[Lab] = []
    model.during["onto"] = lambda: before.append(see(daemon, space))
    think.think(daemon, space)
    think.think(daemon, space)
    (early,) = before  # her answer is there to read while the map is still being drawn
    assert early["turn"]["reply"].startswith("It turns") and early["points"] == []
    assert "map" in [d["what"] for d in early["doing"]]
    now = see(daemon, space)
    assert (now["name"], now["asks"], len(now["points"])) == ("Night bakery", [], 2)
    assert now["turn"]["reply"] == "It turns on the night.\nWho bakes?\nWhat may it cost?"
    assert now["turn"]["wants"] == ["Who bakes?", "What may it cost?"] and now["turn"]["said"] == SENTENCE
    assert [kind for kind, _ in model.calls][:3] == ["talk", "onto", "drafts"]
    assert model.told("asks") == model.told("words") == []
    assert "It turns on the night." in model.told("onto")[0]


def test_several_things_told_at_once_are_answered_and_what_she_said_is_known_to_her(
    daemon: Daemon, model: Model
) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    think.say(daemon, space, "It costs 900 a month. My aunt bakes.", [], None)
    told = model.told("talk")[1]
    assert "WHAT YOU SAID LAST" in told and "What does it cost?" in told
    assert last_words(daemon, space) == "I see." and "wants" not in see(daemon, space)["turn"]
    think.say(daemon, space, "And now?", [], None)
    told = model.told("onto")[2]
    nowhere = told.partition("TOLD, AND NOT ON THE CANVAS")[2]
    assert "It costs 900 a month." in nowhere and "My aunt" not in nowhere.partition("\n\n")[0]


def test_what_they_said_goes_on_the_map_in_a_step_that_undo_takes_back_with_the_words(
    daemon: Daemon, model: Model
) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    before = text(daemon, space)
    model.next["onto"] = [{"changes": [point("p_salt", "Salted")]}]
    think.say(daemon, space, "With salt.", [], None)
    assert "p_salt" in {p["id"] for p in see(daemon, space)["points"]}
    assert [r["source"] for r in session.rounds(daemon, space)][:2] == ["put", "words"]
    session.undo(daemon, space)
    assert text(daemon, space) == before and not Labs(daemon.store).get(space)["unput"]


def test_words_said_while_the_map_is_drawn_are_answered_and_put_there_too(
    daemon: Daemon, model: Model
) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    n = len(model.told("onto"))
    model.during["onto"] = lambda: think.say(daemon, space, "And rye.", [], None)
    model.next["onto"] = [
        {"changes": [point("p_salt", "Salted")]},
        {"changes": [point("p_rye", "Rye")]},
    ]
    think.say(daemon, space, "With salt.", [], None)
    assert {"p_salt", "p_rye"} <= {p["id"] for p in see(daemon, space)["points"]}
    told = model.told("onto")[n:]
    assert len(told) == 2 and 'THE PERSON SAYS: "And rye."' in told[1]
    assert not Labs(daemon.store).get(space)["unput"] and see(daemon, space)["doing"] == []


def test_what_could_not_be_put_on_the_map_is_kept_said_and_tried_again(daemon: Daemon, model: Model) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    model.next["onto"] = [EngineError("It broke.")]
    think.say(daemon, space, "With salt.", [], None)
    now = see(daemon, space)
    assert last_words(daemon, space) == "I see." and "trouble" in now
    model.next["onto"] = [{"changes": [point("p_salt", "Salted")]}]
    think.think(daemon, space)
    assert "p_salt" in {p["id"] for p in see(daemon, space)["points"]}
    assert "trouble" not in see(daemon, space)


def test_words_with_nothing_for_the_map_cost_no_second_call(daemon: Daemon, model: Model) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    n = len(model.told("onto"))
    model.next["talk"] = [{"said": "Because of the night.", "nothing": True}]
    think.say(daemon, space, "Why is that?", [], None)
    assert len(model.told("onto")) == n and last_words(daemon, space) == "Because of the night."


def test_asked_first_what_they_said_waits_as_an_offer(daemon: Daemon, model: Model) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    model.next["onto"] = [{"changes": [point("p_salt", "Salted")]}]
    think.say(daemon, space, "With salt.", [], None, first=True)
    now = see(daemon, space)
    assert "p_salt" not in {p["id"] for p in now["points"]} and now["offer"]["parts"]


def test_ideas_they_ask_for_come_with_the_map(daemon: Daemon, model: Model) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    ideas = [
        {"name": f"Idea {n}", "text": "Else.", "changes": [point(f"p_i{n}", f"Idea {n}")]} for n in range(2)
    ]
    model.next["talk"] = [{"said": "They are coming.", "ideas": 2, "nothing": True}]
    model.next["onto"] = [{"changes": [], "ideas": ideas}]
    think.say(daemon, space, "Give me two ideas.", [], None)
    assert "They asked for 2 ideas." in model.told("onto")[-1]
    assert [i["name"] for i in see(daemon, space)["ideas"]] == ["Idea 0", "Idea 1"]


def test_she_adds_no_more_drafts_after_a_step_than_the_setting_says(daemon: Daemon, model: Model) -> None:
    space = talking(daemon)
    setting(daemon, "lab_drafts_step", 1)
    model.next["drafts"] = [
        {
            "changes": [
                point("p_one", "One"),
                area("a_more", "More"),
                point("p_two", "Two", "a_more"),
                {"do": "link", "point": "p_two", "on": "p_one", "why": "It needs it."},
            ]
        }
    ]
    think.think(daemon, space)
    now = see(daemon, space)
    assert {p["id"] for p in now["points"]} == {"p_bread", "p_rolls", "p_one"}
    assert "a_more" not in alive_in(now) and "at most 1 drafts" in model.told("drafts")[0]


def test_a_ripe_fork_becomes_a_question_and_a_pick_is_followed_by_a_turn(
    daemon: Daemon, model: Model
) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    model.next["talk"] = [
        {"said": "Now it can be decided.", "fork": "day or night", "nothing": True},
        {"said": "Then the night it is.", "wants": ["From when?"]},
    ]
    think.say(daemon, space, "I am ready.", [], None)
    assert '"day or night"' in model.told("asks")[0] and "ripe to decide" in model.told("asks")[0]
    (one,) = see(daemon, space)["asks"]
    assert "asked_for" not in one
    puts = len(model.told("onto"))
    pick(daemon, space)
    now = see(daemon, space)
    assert now["asks"] == [] and now["turn"]["reply"] == "Then the night it is.\nFrom when?"
    assert len(model.told("onto")) == puts and now["turn"]["source"] == "draft"  # the pick moved the map
    think.think(daemon, space)
    assert len(model.told("talk")) == 3  # one turn after one step


def test_an_option_picked_and_words_beside_it_are_one_go(daemon: Daemon, model: Model) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    (salt,) = bring(daemon, space, ask("Salt?", option("yes", reword("p_bread", "Salted.")), option("no")))
    model.next["onto"] = [{"changes": [point("p_cost", "It costs 900")]}]
    think.say(daemon, space, "And it costs 900.", [], salt, "yes")
    now = see(daemon, space)
    assert now["asks"] == [] and "Salted." in {p["text"] for p in now["points"]}
    sources = [r["source"] for r in session.rounds(daemon, space)][:3]
    assert sources == ["put", "words", "answer"] and "they chose" in model.told("talk")[-1]
    with pytest.raises(ApiError):
        think.say(daemon, space, "Again.", [], salt, "yes")
    assert see(daemon, space)["doing"] == []


def test_her_last_words_are_those_before_when_a_step_is_taken_back(daemon: Daemon, model: Model) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    first = last_words(daemon, space)
    think.say(daemon, space, "More.", [], None)
    assert last_words(daemon, space) == "I see."
    session.undo(daemon, space)
    think.after(daemon, space, undone=True)
    assert last_words(daemon, space) == first and len(model.told("talk")) == 2


def test_a_turn_overtaken_by_their_words_is_not_said(daemon: Daemon, model: Model) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    (salt,) = bring(daemon, space, ask("Salt?", option("yes", reword("p_bread", "Salted.")), option("no")))
    model.next["talk"] = [{"said": "Late."}, {"said": "Heard."}]
    session.answer(daemon, space, salt, "yes")
    model.during["talk"] = lambda: session.hand(daemon, space, [reword("p_rolls", "At noon.")])
    think.after(daemon, space)
    assert last_words(daemon, space) != "Late."


def test_a_sum_is_worked_out_as_she_says_it_and_a_wrong_word_for_it_goes_back_once(
    daemon: Daemon, model: Model
) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    model.next["talk"] = [
        {"said": "You have {=45000 - 48200} left."},
        {"said": "It is {=40000 + 8200}, {=48200 - 45000} too much.", "wants": ["Is {=6 * 7} so?"]},
    ]
    think.say(daemon, space, "I have 45,000.", [], None)
    assert last_words(daemon, space) == "It is 48,200, 3,200 too much.\nIs 42 so?"
    assert "say it the other way round" in model.told("talk")[-1]


# --- the design on one page ------------------------------------------------------------------------------


def test_the_page_is_written_when_they_ask_and_says_when_the_design_has_moved_on(
    daemon: Daemon, model: Model
) -> None:
    space = talking(daemon)
    with pytest.raises(ApiError):
        think.sheet(daemon, space)
    think.think(daemon, space)
    assert "sheet" not in see(daemon, space) and model.told("sheet") == []
    think.sheet(daemon, space)
    now = see(daemon, space)
    assert now["sheet"]["first"] == "You bake at night." and now["sheet"]["behind"] is False
    assert "of" not in now["sheet"] and SENTENCE in model.told("sheet")[0]
    session.hand(daemon, space, [reword("p_rolls", "At noon.")])
    assert see(daemon, space)["sheet"]["behind"] is True
    session.undo(daemon, space)
    assert see(daemon, space)["sheet"]["behind"] is False


def test_words_said_to_a_question_that_left_meanwhile_count_all_the_same(
    daemon: Daemon, model: Model
) -> None:
    space = talking(daemon)
    session.hand(daemon, space, [area("a_oven", "The oven"), point("p_rolls", "Rolls")])
    (one,) = bring(daemon, space, ask("Which oven?", option("old"), option("new", out("p_rolls"))))
    model.next["onto"] = [{"changes": [out("p_rolls")]}]  # what they said before settles it as it lands
    think.say(daemon, space, "No rolls.", [], None)
    assert one not in {a["id"] for a in see(daemon, space)["asks"]}
    model.next["talk"] = [{"said": "The old one it is."}]
    moved = think.say(daemon, space, "The old one will do.", [], one)
    assert moved["round"]["reply"] == "The old one it is."
    assert 'They answer your question "Which oven?"' in model.told("talk")[-1]
    with pytest.raises(ApiError):  # a pick needs the option, and that is gone
        think.say(daemon, space, "Yes.", [], one, "new")


def test_she_is_told_what_she_named_as_counted_on_and_not_what_was_taken_back(
    daemon: Daemon, model: Model
) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    for n, what in enumerate(("That they come at noon", "That flour costs the same", "")):
        model.next["talk"] = [{"said": f"Well {n}.", "counts_on": what}]
        think.say(daemon, space, f"Number {n}.", [], None)
    model.next["talk"] = [{"said": "Good."}]
    think.say(daemon, space, "And now?", [], None)
    head = "YOU NAMED THIS AS COUNTED ON"
    first, second, _, last = model.told("talk")[-4:]
    assert head not in first and "- That they come at noon" in second
    assert "- That they come at noon\n- That flour costs the same\n" in last
    think.sheet(daemon, space)
    assert "- That flour costs the same" in model.told("sheet")[0]
    for _ in range(3):  # back to before the second was named
        session.undo(daemon, space)
    think.say(daemon, space, "Again.", [], None)
    assert "- That they come at noon" in model.told("talk")[-1]
    assert "That flour costs the same" not in model.told("talk")[-1]


def test_the_page_waits_for_what_was_said_to_be_on_the_map(daemon: Daemon, model: Model) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    model.during["onto"] = lambda: think.sheet(daemon, space)
    model.next["onto"] = [{"changes": [point("p_salt", "Salted")]}]
    think.say(daemon, space, "With salt.", [], None)
    (told,) = model.told("sheet")
    assert "Salted, decided." in told and see(daemon, space)["sheet"]["behind"] is False


def test_the_page_waits_for_her_drafts_also_when_they_fail(daemon: Daemon, model: Model) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    model.during["drafts"] = lambda: think.sheet(daemon, space)
    mended = {**reword("p_bread", "Bread at eleven."), "follows": "p_rolls"}
    model.next["drafts"] = [{"changes": [mended]}]
    session.hand(daemon, space, [reword("p_rolls", "At noon.")])
    think.after(daemon, space)
    assert "Bread at eleven." in model.told("sheet")[0] and see(daemon, space)["sheet"]["behind"] is False
    model.during["drafts"] = lambda: think.sheet(daemon, space)
    model.next["drafts"] = [EngineError("It broke.")]
    session.hand(daemon, space, [reword("p_rolls", "At one.")])
    think.after(daemon, space)
    assert len(model.told("sheet")) == 2


def test_a_page_under_way_begins_again_when_they_speak(daemon: Daemon, model: Model) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    model.during["sheet"] = lambda: think.say(daemon, space, "With salt.", [], None)
    model.next["sheet"] = [{**PAGE, "first": "Too early."}]
    model.next["onto"] = [{"changes": [point("p_salt", "Salted")]}]
    think.sheet(daemon, space)
    now = see(daemon, space)
    assert now["sheet"]["first"] == "You bake at night." and now["sheet"]["behind"] is False
    assert "Salted, decided." in model.told("sheet")[1]


def test_a_page_with_a_number_from_nowhere_or_no_steps_goes_back_once(daemon: Daemon, model: Model) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    wrong = {"first": "It costs 7,300.", "parts": [p for p in PAGE["parts"] if p["kind"] != "steps"]}
    model.next["sheet"] = [wrong]
    think.sheet(daemon, space)
    again = model.told("sheet")[-1]
    assert "It costs 7,300." in again and "steps" in again
    assert see(daemon, space)["sheet"]["first"] == "You bake at night."


def test_a_page_that_could_not_be_written_says_so_and_is_not_tried_by_itself(
    daemon: Daemon, model: Model
) -> None:
    space = talking(daemon)
    think.think(daemon, space)
    model.next["sheet"] = [EngineError("It broke.")]
    think.sheet(daemon, space)
    assert "trouble" in see(daemon, space) and "sheet" not in see(daemon, space)
    think.think(daemon, space)
    assert len(model.told("sheet")) == 1
