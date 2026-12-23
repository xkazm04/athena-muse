"""The decision panel's questions (COMPOSITION.md 2, 3; ADR NEXT-h, needs.md): the options a careful planner
would give, each with a note, the approach it stands for and its cost; a picture for an option that is seen,
asked of `pictures.generate` only while a generator is named; the caps the settings `asks_max` and
`options_max`; ids the daemon's, from the question's words."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import pictures, routes_planned, turn
from athena.app import Daemon
from athena.contracts import PictureRef
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.engine.scripted import ScriptedEngine
from athena.errors import ApiError
from athena.memory import Source
from athena.needs import asks, lifecycle, threads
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


# --- the decision panel (COMPOSITION.md 2): resolved questions fold and stay; a question's own thread ---


class Rounds:
    """One scripted round per model call (a turn's), keeping what it was sent: the needs tests' engine."""

    id = "scripted"
    model = "scripted"
    simulated = True
    cost_estimated = False

    def __init__(self, *rounds: Any) -> None:
        self.rounds = list(rounds)
        self.sent: list[list[dict[str, Any]]] = []

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.sent.append([dict(m) for m in messages])
        step = self.rounds.pop(0) if self.rounds else "Done."
        if isinstance(step, str):
            yield TextDelta(step)
        else:
            yield from step
        yield Usage(input_tokens=1, output_tokens=1)

    def probe(self) -> Any:
        return {"ok": True}


class Plain(Rounds):
    """An engine that makes one call with no tools, as a question's thread asks: its answers in turn."""

    id = "claude_api"
    model = "claude-sonnet-5-6"
    simulated = False

    def __init__(self, *answers: str) -> None:
        super().__init__()
        self.answers = list(answers)

    def plain(self, messages: list[dict[str, Any]]) -> Iterator[Any]:
        self.sent.append([dict(m) for m in messages])
        if not self.answers:
            raise EngineError("the model did not answer")
        answer = self.answers.pop(0)
        for n in range(0, len(answer), 7):  # in pieces, as a stream comes
            yield TextDelta(answer[n : n + 7])
        yield Usage(input_tokens=10, output_tokens=5, cost_usd=0.002)


def _asked(daemon: Daemon, need: str, engine: Any, text: str, **extra: Any) -> list[dict[str, Any]]:
    return list(turn.run_turn(daemon, engine, text, need, **extra))


def _shaped(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    [shape] = [e for e in events if e["type"] == "shape"] or [{"asks": []}]
    return list(shape["asks"])


def test_an_answered_question_folds_and_stays_and_can_be_answered_again(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, WEDDING)["id"]
    _asked(daemon, need, Rounds([ToolCall("c1", "shape_need", SCOPE)], "A first pass."), WEDDING)
    where, style = (offers.ask_id(a["ask"]) for a in SCOPE["asks"])
    asks = _shaped(
        _asked(
            daemon,
            need,
            Rounds("Redrawn."),
            "Where will you marry? In the country",
            answers={where: "country"},
        )
    )
    assert [(a["id"], a.get("resolved")) for a in asks] == [(where, "country"), (style, None)]
    # her words of their own: the folded one stays, the open one is hers to ask again
    engine = Rounds("Noted.")
    asks = _shaped(_asked(daemon, need, engine, "We'd like it outdoors"))
    assert [(a["id"], a.get("resolved")) for a in asks] == [(where, "country")]
    system = engine.sent[0][0]["content"]
    settled = "## Settled before\nAsked and answered; never ask them again:\n"
    assert settled + "- Where will you marry? → In the country" in system
    # reopened and answered again: the new pick folds it
    asks = _shaped(
        _asked(daemon, need, Rounds("Redrawn."), "Where will you marry? In the city", answers={where: "city"})
    )
    assert [(a["id"], a.get("resolved")) for a in asks] == [(where, "city")]


def test_a_word_in_a_questions_thread_is_answered_briefly_and_may_change_it(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, WEDDING)["id"]
    _asked(daemon, need, Rounds([ToolCall("c1", "shape_need", SCOPE)], "A first pass."), WEDDING)
    where, style = (offers.ask_id(a["ask"]) for a in SCOPE["asks"])
    changes = {
        "options": [
            {"id": "city", "label": "In the city"},
            {
                "id": "garden",
                "label": "A garden by the river",
                "note": "Outdoors, a tent if it rains",
                "approach": "special",
            },
        ],
        "resolved": "garden",
    }
    engine = Plain("A garden by the river, then: I'll look for one near you.\n" + json.dumps(changes))
    events = list(asks.say(daemon, engine, need, where, "  Somewhere outdoors,   by water "))
    kinds = [e["type"] for e in events]
    assert kinds[0] == "start" and kinds[-1] == "done" and "error" not in kinds
    assert all(e["turn_id"] == events[0]["turn_id"] for e in events) and [e["seq"] for e in events] == list(
        range(1, len(events) + 1)
    )
    words = "".join(e["delta"] for e in events if e["type"] == "text")
    assert words.strip() == "A garden by the river, then: I'll look for one near you." and "{" not in words
    [shape] = [e for e in events if e["type"] == "shape"]
    changed, kept = shape["asks"]
    assert (
        changed["id"] == where
        and changed["ask"] == "Where will you marry?"
        and changed["resolved"] == "garden"
    )
    assert [o["id"] for o in changed["options"]] == ["city", "garden"] and kept["id"] == style
    # told the question, its options and the need; kept in the conversation as a thread
    asked = engine.sent[0][1]["content"]
    assert (
        "## The question\nWhere will you marry?" in asked
        and "- country: In the country" in asked
        and WEDDING in asked
    )
    person, reply = daemon.conversation.list(need)[-2:]
    assert (person["role"], person["text"]) == ("person", "Somewhere outdoors, by water")
    first, text, stored = reply["parts"] or []
    assert first == {"kind": "tool", "name": "ask", "label": "Where will you marry?", "class": "auto"}
    assert text["text"] == words.strip() and stored["asks"] == shape["asks"]
    assert need_turn.is_thread(reply) and need_turn.newest_asks(daemon, need) == shape["asks"]
    assert reply["cost_usd"] == pytest.approx(0.002) and events[-1]["cost_usd"] == pytest.approx(0.002)
    # words that change nothing: her reply, no shape, the questions as they stood
    plain = list(asks.say(daemon, Plain("Water it is."), need, style, "Relaxed but smart"))
    assert (
        not [e for e in plain if e["type"] == "shape"]
        and need_turn.newest_asks(daemon, need) == shape["asks"]
    )
    # the next turn reads the thread, and carries the folded question
    engine = Rounds("Redrawn.")
    _asked(daemon, need, engine, "How formal is the day? Relaxed", answers={style: "relaxed"})
    history = " ".join(str(m["content"]) for m in engine.sent[0])
    assert "Somewhere outdoors, by water" in history and "Water it is." in history


def test_a_word_about_a_question_not_on_the_panel_is_refused(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, WEDDING)["id"]
    _asked(daemon, need, Rounds([ToolCall("c1", "shape_need", SCOPE)], "A first pass."), WEDDING)
    where = offers.ask_id("Where will you marry?")
    for ask_id, text, code in (
        ("ask-nothere00", "x", "unknown_ref"),
        (where, "   ", "bad_request"),
        (where, "x" * 601, "bad_request"),
    ):
        with pytest.raises(ApiError) as refused:
            asks.say(daemon, Plain("never"), need, ask_id, text)
        assert refused.value.error == code, (ask_id, refused.value.reason)
    project = daemon.spaces.create({"name": "Tea"})["id"]
    with pytest.raises(ApiError):
        asks.say(daemon, Plain("never"), project, where, "x")
    # an engine that fails: its error ends the thread's turn, and nothing of it is kept
    before = len(daemon.conversation.list(need))
    failed = list(asks.say(daemon, Plain(), need, where, "Outdoors"))  # no answer: the call raises
    assert [e["type"] for e in failed][-1] == "error" and len(daemon.conversation.list(need)) == before


def test_the_route_streams_a_questions_thread(client: TestClient, daemon: Daemon) -> None:
    need = client.post("/needs", json={"text": WEDDING}).json()["need"]["id"]
    _asked(daemon, need, Rounds([ToolCall("c1", "shape_need", SCOPE)], "A first pass."), WEDDING)
    where = offers.ask_id("Where will you marry?")
    r = client.post(f"/spaces/{need}/asks/{where}/say", json={"text": "Outdoors, by water"})
    assert r.status_code == 200, r.text
    events = [json.loads(line) for line in r.text.splitlines() if line]
    assert events[0]["type"] == "start" and events[-1]["type"] == "done"
    assert need_turn.is_thread(daemon.conversation.list(need)[-1])
    assert client.post(f"/spaces/{need}/asks/ask-nothere00/say", json={"text": "x"}).status_code == 404
    assert client.post(f"/spaces/{need}/asks/{where}/say", json={"words": "x"}).status_code == 400
    assert "space_ask_say" not in routes_planned.PLANNED


def test_keeping_a_need_after_a_thread_keeps_its_answer_not_the_thread(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, WEDDING)["id"]
    _asked(daemon, need, Rounds([ToolCall("c1", "shape_need", SCOPE)], "A first pass."), WEDDING)
    list(asks.say(daemon, Plain("Noted."), need, offers.ask_id("Where will you marry?"), "Outdoors"))
    kept = lifecycle.keep(daemon, need, {"life": "static"})
    answer = next(t for t in daemon.conversation.list(need) if t["id"] == kept["kept_turn"])
    assert answer["text"] == "A first pass."


def test_the_scripted_engine_answers_a_questions_thread_with_its_echo(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, WEDDING)["id"]
    _asked(daemon, need, Rounds([ToolCall("c1", "shape_need", SCOPE)], "A first pass."), WEDDING)
    events = list(
        asks.say(daemon, ScriptedEngine(), need, offers.ask_id("Where will you marry?"), "Outdoors")
    )
    assert events[0]["type"] == "start" and events[-1]["type"] == "done"
    assert "".join(e["delta"] for e in events if e["type"] == "text") and events[0]["simulated"] is True
    assert need_turn.is_thread(daemon.conversation.list(need)[-1])
