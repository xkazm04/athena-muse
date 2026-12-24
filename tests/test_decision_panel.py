"""The decision panel's questions (COMPOSITION.md 2, 3; ADR NEXT-m, needs.md): the options a careful planner
would give, each with a note, the approach it stands for and its cost; a picture for an option that is seen,
asked of `pictures.generate` only while a generator is named; the caps the settings `asks_max` and
`options_max`; ids the daemon's, from the question's words."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any, cast

import pytest
from starlette.testclient import TestClient

from athena import pictures, routes_planned, turn
from athena.app import Daemon
from athena.contracts import OverviewSpec, PictureRef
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
    assert [a.get("kind") for a in _of(events, "shape")[-1]["asks"]] == ["detail", None, "keep"]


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
    assert [(a["id"], a.get("resolved")) for a in asks] == [(where, "country"), (style, None), ("keep", None)]
    # her words of their own: the folded one stays, the open one is hers to ask again
    engine = Rounds("Noted.")
    asks = _shaped(_asked(daemon, need, engine, "We'd like it outdoors"))
    assert [(a["id"], a.get("resolved")) for a in asks] == [(where, "country"), ("keep", None)]
    system = engine.sent[0][0]["content"]
    settled = "## Settled before\nAsked and answered; never ask them again:\n"
    assert settled + "- Where will you marry? → In the country" in system
    # reopened and answered again: the new pick folds it
    asks = _shaped(
        _asked(daemon, need, Rounds("Redrawn."), "Where will you marry? In the city", answers={where: "city"})
    )
    assert [(a["id"], a.get("resolved")) for a in asks] == [(where, "city"), ("keep", None)]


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
    changed, kept, closing = shape["asks"]
    assert (
        changed["id"] == where
        and changed["ask"] == "Where will you marry?"
        and changed["resolved"] == "garden"
    )
    assert [o["id"] for o in changed["options"]] == ["city", "garden"] and kept["id"] == style
    assert closing["id"] == "keep"  # keeping stays the closing question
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


# --- keeping is the closing question (COMPOSITION.md 3, ADR NEXT-m) ---


def test_keeping_is_the_panels_closing_question_and_keeps_with_the_life_chosen(
    client: TestClient, daemon: Daemon
) -> None:
    need = client.post("/needs", json={"text": WEDDING}).json()["need"]["id"]
    events = _asked(daemon, need, Rounds([ToolCall("c1", "shape_need", SCOPE)], "A first pass."), WEDDING)
    *questions, keep = _shaped(events)
    assert [a["id"] for a in questions] == [offers.ask_id(a["ask"]) for a in SCOPE["asks"]]
    assert (keep["id"], keep["kind"], keep["ask"]) == ("keep", "keep", "Shall I keep this as a project?")
    assert [(o["id"], o["life"]) for o in keep["options"]] == [
        ("static", "static"),
        ("open", "open"),
        ("none", "none"),
    ]
    assert all(o["note"] for o in keep["options"]) and keep["why"]
    assert [e["life"] for e in events if e["type"] == "offer"] == ["static"]  # drawn as this question
    # it stays, last, until it is answered: through a turn that made no offer, and after a pick
    where = offers.ask_id("Where will you marry?")
    shown = _shaped(_asked(daemon, need, Rounds("Noted."), "We'd like it outdoors"))
    assert [a["id"] for a in shown] == ["keep"]
    _asked(daemon, need, Rounds([ToolCall("c2", "shape_need", SCOPE)], "Again."), "Start over")
    picked = _shaped(
        _asked(daemon, need, Rounds("Redrawn."), "Where will you marry? Country", answers={where: "country"})
    )
    assert (picked[0]["id"], picked[0].get("resolved")) == (where, "country") and picked[-1]["id"] == "keep"
    # her words about it are no thread: it is answered by keeping or not
    with pytest.raises(ApiError) as refused:
        asks.say(daemon, Plain("never"), need, "keep", "Yes")
    assert refused.value.error == "bad_request"
    # picking one keeps it with the life it carries, by the keep route
    life = next(o["life"] for o in keep["options"] if o["id"] == "open")
    kept = client.post(f"/needs/{need}/keep", json={"life": life})
    assert kept.status_code == 200 and daemon.spaces.get(need).get("life") == "open"


def test_a_draft_asks_its_keeping_once_its_page_is_drawn(daemon: Daemon) -> None:
    engine = Threaded({**OUTLINE, "mode": "questions"}, None, ASKING, "  ")
    need, events = _turn(daemon, engine, WEDDING)
    asks = _of(events, "shape")[-1]["asks"]
    assert [a["kind"] for a in asks] == ["scope", "scope"] and _of(events, "offer")  # offered, not asked yet
    first, second = asks
    pick = {first["id"]: first["options"][0]["id"]}
    _, drawn = _turn(daemon, Threaded(), f"{first['ask']} x", need, answers=pick)
    last = _of(drawn, "shape")[-1]["asks"]
    assert [a["id"] for a in last][:2] == [first["id"], second["id"]] and last[0]["resolved"]
    assert (
        last[-1]["id"] == "keep" and last[-1]["options"][0]["life"] == "static"
    )  # last, the open one above it


FLAT_WORTH = "What is my flat worth? 68 m², three rooms, in Karlín, Prague."
WORTH_OUTLINE = {
    "slots": [
        {
            "kind": "table",
            "title": "What sets its price",
            "holds": "Size, rooms, place and similar listings",
            "lines": 6,
        }
    ],
    "worth": "flat",
}


def test_her_words_point_to_the_figure_the_page_shows_and_give_no_number_for_it() -> None:
    # she talks while the parts are drawn again, so the figure she could read is the last turn's: she is
    # told what the page's figure is, never its number (UI night: her "EUR 66.70" beside the redrawn €67.40)
    estimate = {"id": "estimate", "label": "Your flat", "price": 11111391.0, "currency": "CZK"}
    dashboard = cast("OverviewSpec", {"kind": "dashboard", "title": "Worth", "tiles": [estimate]})
    framed = threads.talk_frame(need_turn.FRAME, None, drawn=dashboard)
    assert "The page shows the estimate from asking prices read" in framed
    assert "11,1" not in framed and "never give a figure or range" in framed
    collage = cast(
        "OverviewSpec",
        {"kind": "collage", "title": "Budget", "tiles": [], "total": 18000.0, "currency": "EUR"},
    )
    framed = threads.talk_frame(need_turn.FRAME, None, drawn=collage)
    assert "the total of the page's lines" in framed and "18,000" not in framed
    # nothing drawn yet, or nothing to point to: no figure is named
    assert "The page shows" not in threads.talk_frame(need_turn.FRAME, None)
    board = cast("OverviewSpec", {"kind": "board", "title": "Steps", "tiles": []})
    assert "The page shows" not in threads.talk_frame(need_turn.FRAME, None, drawn=board)


def test_a_flats_worth_is_answered_first_and_closes_with_keeping_it_to_sell(daemon: Daemon) -> None:
    ranged = [
        TextDelta("About 7.9 to 8.6 million CZK; I'm reading similar listings for it."),
        ToolCall("c1", "shape_need", {"asks": [], "recurrence": "one_off", "horizon": "weeks"}),
    ]
    table = {"rows": [{"factor": "Size", "value": "68 m²"}], "source": "you"}
    engine = Threaded(WORTH_OUTLINE, {"What sets its price": table}, ranged, "  ")
    need, events = _turn(daemon, engine, FLAT_WORTH)
    assert "mode" not in _of(events, "outline")[0]  # answered first, on its first turn too
    outline, talk = _sent(engine, "outline"), _sent(engine, "talk")
    assert (
        threads.OUTLINE_WORTH in outline and "What sets its price" in outline and threads.TALK_WORTH in talk
    )
    # the dashboard's estimate from asking prices read is the one figure the page shows: her words give none
    # of their own beside it (UI night: her "8.5 to 10.5 million" beside the page's estimate)
    assert "no figure or range of your own" in threads.TALK_WORTH and "asking prices" in threads.TALK_WORTH
    [keep] = [a for a in _of(events, "shape")[-1]["asks"] if a["kind"] == "keep"]
    assert keep["id"] == "keep-sell" and keep["ask"] == "Shall I keep this as a project to sell your flat?"
    assert (
        keep["why"]
        == "I'd keep the listings I read, build the steps to sell with their costs, and watch the prices."
    )
    assert [(o["id"], o["label"], o["life"]) for o in keep["options"]] == [
        ("sell", "Yes, plan the sale", "static"),
        ("watch", "Keep watching the prices", "open"),
        ("no", "No, the estimate is enough", "none"),
    ]
    assert [o.get("note") for o in keep["options"]] == [
        "Steps to sell, the price dashboard, deadlines",
        "The dashboard read again now and then",
        None,
    ]
    # the next turn's outline need not say it again: the need values a flat until it is kept
    _, later = _turn(daemon, Threaded({"slots": []}), "And if I sell in spring?", need)
    assert [a["id"] for a in _of(later, "shape")[-1]["asks"]][-1] == "keep-sell"


def test_words_that_settle_the_last_question_of_a_pages_scope_ask_its_keeping(daemon: Daemon) -> None:
    need, events = _turn(daemon, Threaded({**OUTLINE, "mode": "questions"}, None, ASKING, "  "), WEDDING)
    first, second = _of(events, "shape")[-1]["asks"]

    def settle(ask: dict[str, Any]) -> list[dict[str, Any]]:
        settles = Plain("Noted.\n" + json.dumps({"resolved": ask["options"][1]["id"]}))
        [shape] = [e for e in asks.say(daemon, settles, need, ask["id"], "This one") if e["type"] == "shape"]
        return list(shape["asks"])

    assert [a["kind"] for a in settle(first)] == ["scope", "scope"]  # one still sets its scope
    now = settle(second)
    assert [a["id"] for a in now] == [first["id"], second["id"], "keep"] and all(
        a.get("resolved") for a in now[:2]
    )


def test_the_last_questions_a_reply_in_threads_sent_are_those_that_stand(daemon: Daemon) -> None:
    """Played on Sonnet (23 Dec 2026): after the first answer the carried questions were sent with the
    outline and hers again later, both kept in the turn, and the page read the first."""
    need = lifecycle.start(daemon, WEDDING)["id"]
    where, style = offers.asks(SCOPE["asks"], asks_max=5, options_max=6).asks
    sent = [{"kind": "shape", "asks": [where]}, {"kind": "shape", "asks": [where, style]}]
    daemon.conversation.append(need, "athena", "Redrawn.", parts=sent)  # type: ignore[arg-type]
    assert need_turn.newest_asks(daemon, need) == [where, style]
