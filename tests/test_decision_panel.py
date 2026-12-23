"""The decision panel's questions (COMPOSITION.md 2, 3; ADR NEXT-h, needs.md): the options a careful planner
would give, each with a note, the approach it stands for and its cost; a picture for an option that is seen,
asked of `pictures.generate` only while a generator is named; the caps the settings `asks_max` and
`options_max`; ids the daemon's, from the question's words."""

from __future__ import annotations

from typing import Any

import pytest

from athena import pictures, turn
from athena.app import Daemon
from athena.contracts import PictureRef
from athena.engine import TextDelta, ToolCall
from athena.engine.scripted import ScriptedEngine
from athena.memory import Source
from athena.needs import lifecycle, threads
from athena.needs import offer as offers
from athena.needs import turn as need_turn
from athena.usage.params import Params
from test_need_threads import OUTLINE, Threaded, _of, _turn

CAKE = {
    "id": "cake/style",  # a model's own id may hold a slash, which no route segment can carry
    "ask": "Which cake suits the day?",
    "why": "It sets the baker and a sixth of the sweets budget",
    "kind": "detail",
    "options": [
        {
            "id": "tiered",
            "label": "Three-tier white",
            "note": "The usual centrepiece for 90 guests",
            "approach": "usual",
            "cost": 650,
            "currency": "eur",
            "picture": "a three-tier white wedding cake with fresh flowers",
        },
        {
            "id": "sheet",
            "label": "Cutting cake and sheet cakes",
            "note": "One small cake to cut, the rest served from the kitchen",
            "approach": "economic",
            "cost": 280,
            "currency": "EUR",
        },
        {"id": "naked", "label": "Naked cake", "approach": "bold", "cost": 400},  # no currency, no approach
    ],
}


def _shape(daemon: Daemon, need: str, args: dict[str, Any]) -> list[dict[str, Any]]:
    with need_turn.drawing() as drawn:
        drawn.serves("turn_x")
        done = turn.dispatch(
            daemon, need, ToolCall("c1", "shape_need", args), source=Source(turn_id="turn_x")
        )
        assert not done.refused, done.result
        return drawn.events()


def test_an_option_carries_its_note_approach_and_cost() -> None:
    shaped = offers.asks([CAKE], asks_max=5, options_max=6)
    [ask] = shaped.asks
    assert ask["id"] == offers.ask_id("Which cake suits the day?") and "/" not in ask["id"]
    assert ask["kind"] == "detail" and ask["why"].startswith("It sets the baker")
    tiered, sheet, naked = ask["options"]
    assert tiered == {
        "id": "tiered",
        "label": "Three-tier white",
        "note": "The usual centrepiece for 90 guests",
        "approach": "usual",
        "cost": 650.0,
        "currency": "EUR",
    }
    assert sheet["approach"] == "economic" and sheet["cost"] == 280.0
    assert naked == {"id": "naked", "label": "Naked cake"}  # a cost with no currency is no figure
    assert shaped.pictures == {(ask["id"], "tiered"): "a three-tier white wedding cake with fresh flowers"}


def test_the_caps_follow_the_settings_and_a_question_is_asked_once(daemon: Daemon) -> None:
    many = [{"ask": f"Question {n}?", "options": [{"label": f"o{k}"} for k in range(9)]} for n in range(9)]
    shaped = offers.asks([*many[:1], *many], asks_max=4, options_max=3)
    assert [a["ask"] for a in shaped.asks] == ["Question 0?", "Question 1?", "Question 2?", "Question 3?"]
    assert {len(a["options"]) for a in shaped.asks} == {3}
    need = lifecycle.start(daemon, "Plan our wedding")["id"]
    params = Params(daemon.settings)
    params.set("asks_max", 2)
    params.set("options_max", 4)
    [shape, *_] = _shape(daemon, need, {"asks": many, "recurrence": "one_off", "horizon": "hours"})
    assert [len(a["options"]) for a in shape["asks"]] == [4, 4]
    tool = need_turn.shape_need_tool(daemon)["function"]["parameters"]["properties"]["asks"]
    assert tool["maxItems"] == 2 and tool["items"]["properties"]["options"]["maxItems"] == 4
    assert offers.ask_id("Which  CAKE suits the day?") == offers.ask_id("which cake suits the day?")


def test_a_picture_is_asked_for_only_while_a_generator_is_named(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    asked: list[tuple[str, int]] = []

    def generate(_d: Daemon, space_id: str, prompt: str, *, n: int) -> list[PictureRef]:
        asked.append((prompt, n))
        return [
            {
                "src": f"/spaces/{space_id}/pictures/pic_1",
                "alt": prompt,
                "origin": "generated",
                "prompt": prompt,
            }
        ]

    monkeypatch.setattr(pictures, "generate", generate)
    need = lifecycle.start(daemon, "Plan our wedding")["id"]
    args = {"asks": [CAKE], "recurrence": "one_off", "horizon": "months"}
    [plain, _] = _shape(daemon, need, args)
    assert asked == [] and all("picture" not in o for o in plain["asks"][0]["options"])
    Params(daemon.settings).set("pictures_generator", "openai")
    [drawn, _] = _shape(daemon, need, args)
    assert asked == [("a three-tier white wedding cake with fresh flowers", 1)]
    tiered, sheet, _naked = drawn["asks"][0]["options"]
    assert tiered["picture"]["origin"] == "generated" and "picture" not in sheet


def test_the_scripted_paths_ask_within_the_setting(daemon: Daemon) -> None:
    Params(daemon.settings).set("asks_max", 1)
    text = "We're getting married on 12 September with about 90 guests and \u20ac18,000. Help us plan it."
    need = lifecycle.start(daemon, text)["id"]
    events = list(turn.run_turn(daemon, ScriptedEngine(), text, need))
    [shape] = [e for e in events if e["type"] == "shape"]
    open_asks = [a for a in shape["asks"] if a.get("kind") != "keep"]
    assert len(open_asks) <= 1 and all(a["id"].startswith(offers.ASK_PREFIX) for a in open_asks)


# --- questions first (COMPOSITION.md 1): a project-like need starts with the questions that set its scope ---

WEDDING = "We're getting married on 12 September with about 90 guests and \u20ac18,000. Help us plan it."
SCOPE = {
    "asks": [
        {
            "id": "where",
            "ask": "Where will you marry?",
            "kind": "detail",
            "options": [{"id": "city", "label": "In the city"}, {"id": "country", "label": "In the country"}],
        },
        {
            "id": "style",
            "ask": "How formal is the day?",
            "options": [{"id": "formal", "label": "Formal"}, {"id": "relaxed", "label": "Relaxed"}],
        },
    ],
    "recurrence": "one_off",
    "horizon": "months",
}
ASKING = [
    TextDelta("A September wedding for 90 on \u20ac18,000. I'll ask a few things first."),
    ToolCall("c1", "shape_need", SCOPE),
]


def _sent(engine: Threaded, call: str) -> str:
    return next(m for name, m, _ in engine.sent if name == call)[0]["content"]


def test_questions_first_builds_no_part_until_an_answer_comes(daemon: Daemon) -> None:
    engine = Threaded({**OUTLINE, "mode": "questions"}, None, ASKING, "  ")
    need, events = _turn(daemon, engine, WEDDING)
    assert _of(events, "outline")[0]["mode"] == "questions"
    assert not _of(events, "slot") and not _of(events, "blocks")  # its slots stand, none is built
    assert {name for name, *_ in engine.sent} == {"outline", "talk"}
    asks = _of(events, "shape")[-1]["asks"]
    assert [a["kind"] for a in asks] == ["scope", "scope"]  # her own kind gives way while the page waits
    assert threads.OUTLINE_MODE in _sent(engine, "outline") and threads.TALK_QUESTIONS in _sent(
        engine, "talk"
    )
    [kept] = [p for p in daemon.conversation.list(need)[-1]["parts"] or [] if p["kind"] == "outline"]
    assert kept["mode"] == "questions" and "failed" not in kept

    # an answer comes: the page is drawn, answered first from now on
    ask, option = asks[0], asks[0]["options"][1]
    again = Threaded({**OUTLINE, "mode": "questions"})
    _, picked = _turn(
        daemon, again, f"{ask['ask']} {option['label']}", need, answers={ask["id"]: option["id"]}
    )
    assert "mode" not in _of(picked, "outline")[0] and len(_of(picked, "blocks")) == 2
    assert threads.OUTLINE_MODE not in _sent(again, "outline") and threads.TALK_QUESTIONS not in _sent(
        again, "talk"
    )


def test_questions_first_off_answers_first_and_builds_its_parts(daemon: Daemon) -> None:
    Params(daemon.settings).set("questions_first", False)
    engine = Threaded({**OUTLINE, "mode": "questions"}, None, ASKING, "  ")
    _, events = _turn(daemon, engine, WEDDING)
    assert "mode" not in _of(events, "outline")[0] and len(_of(events, "blocks")) == 2
    assert threads.OUTLINE_MODE not in _sent(engine, "outline") and threads.TALK_QUESTIONS not in _sent(
        engine, "talk"
    )
    assert [a.get("kind") for a in _of(events, "shape")[-1]["asks"]] == ["detail", None]
