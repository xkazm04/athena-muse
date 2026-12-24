"""A need's reply in three threads (ADR NEXT-e, needs.md): her words, the page's outline and its parts, at
once, merged into one stream; the single run where threads cannot serve the turn."""

from __future__ import annotations

import json
import re
import threading
import time
from collections.abc import Iterator
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.buildup import golden
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.engine.cli import STOPPED, current_limits
from athena.engine.scripted import ScriptedEngine
from athena.needs import lifecycle, scripted_threads, threads
from athena.needs import scripted as need_scripted
from athena.needs import turn as need_turn
from athena.usage.params import Params

TRIP = "Plan two weeks in Japan in April for us and our two kids, aged 7 and 10."
SHAPE = {
    "asks": [
        {
            "id": "pace",
            "ask": "How packed should the days be?",
            "options": [{"id": "slow", "label": "Slow"}, {"id": "full", "label": "Full"}],
        }
    ],
    "recurrence": "one_off",
    "horizon": "months",
}
OUTLINE = {
    "slots": [
        {
            "kind": "timeline",
            "title": "The route",
            "holds": "Where you sleep each night",
            "lines": 5,
            "variant": "route",
        },
        {"kind": "checklist", "title": "Book first", "holds": "What sells out before April", "lines": 3},
    ],
    "character": {"preset": "journey", "hue": 200, "why": "A trip reads as a route, warm and unhurried."},
}
ROUTE = {"steps": [{"when": "Days 1-4", "text": "Tokyo"}, {"when": "Days 5-8", "text": "Kyoto"}]}
BOOK = {"items": [{"text": "Flights"}, {"text": "Ryokan in Hakone"}, {"text": "Ghibli Museum tickets"}]}
_FILL = re.compile(r"Fill the (\w+) “(.+)” now\.")


class Threaded:
    """A scripted engine that can make a call with no tools: the outline and each part answer from a table,
    by the frame they are sent; the talk plays its rounds."""

    id = "scripted"
    model = "scripted"
    simulated = True
    cost_estimated = False

    def __init__(self, outline: Any = OUTLINE, parts: dict[str, Any] | None = None, *talk: Any) -> None:
        self.outline = outline
        self.parts = parts if parts is not None else {"The route": ROUTE, "Book first": BOOK}
        self.talk = list(talk) or [
            [TextDelta("Two weeks fit Tokyo, Kyoto and Hakone."), ToolCall("c1", "shape_need", SHAPE)],
            "  ",
        ]
        self.sent: list[tuple[str, list[dict[str, Any]], list[str]]] = []
        self.live = 0
        self.most = 0
        self._lock = threading.Lock()
        self.cost: float | None = None

    def _usage(self) -> Usage:
        return Usage(1, 1, self.cost)

    def plain(self, messages: list[dict[str, Any]]) -> Iterator[TextDelta | Usage]:
        system = messages[0]["content"]
        with self._lock:
            self.live += 1
            self.most = max(self.most, self.live)
        try:
            if system.startswith("You plan the page"):
                self.sent.append(("outline", messages, []))
                answer = self.outline
            else:
                found = _FILL.search(messages[-1]["content"])
                assert found is not None
                self.sent.append((found.group(2), messages, []))
                answer = self.parts[found.group(2)]
                time.sleep(0.02)  # long enough for the parts to overlap
            if isinstance(answer, Exception):
                raise answer
            if callable(answer):
                answer = answer()
            yield TextDelta(answer if isinstance(answer, str) else json.dumps(answer))
            yield self._usage()
        finally:
            with self._lock:
                self.live -= 1

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.sent.append(("talk", [dict(m) for m in messages], [t["function"]["name"] for t in tools]))
        step = self.talk.pop(0) if self.talk else ""
        if isinstance(step, Exception):
            raise step
        if isinstance(step, str):
            yield TextDelta(step)
        else:
            yield from step
        yield self._usage()

    def probe(self) -> Any:
        return {"ok": True}


def _turn(
    daemon: Daemon, engine: Any, text: str = TRIP, need: str | None = None, **extra: Any
) -> tuple[str, list[dict[str, Any]]]:
    need = need or lifecycle.start(daemon, text)["id"]
    return need, list(turn.run_turn(daemon, engine, text, need, **extra))


def _of(events: list[dict[str, Any]], kind: str) -> list[dict[str, Any]]:
    return [e for e in events if e["type"] == kind]


def test_words_outline_and_parts_come_in_one_stream(daemon: Daemon) -> None:
    engine = Threaded()
    need, events = _turn(daemon, engine)
    kinds = [e["type"] for e in events]
    assert "error" not in kinds
    [outline] = _of(events, "outline")
    route, book = outline["slots"]
    assert (route["id"], book["id"]) == (threads.slot_id("The route"), threads.slot_id("Book first"))
    assert route == {
        "id": route["id"],
        "kind": "timeline",
        "title": "The route",
        "holds": "Where you sleep each night",
        "lines": 5,
        "variant": "route",
    }
    # each part is a `blocks` event whose block id is its slot's, after the outline and before `done`
    filled = {e["shown"]["blocks"][0]["id"]: e["shown"] for e in _of(events, "blocks")}
    assert set(filled) == {route["id"], book["id"]}
    assert filled[route["id"]]["blocks"][0]["variant"] == "route"
    assert [i["text"] for i in filled[book["id"]]["values"][book["id"]]["checklist"]["items"]] == [
        "Flights",
        "Ryokan in Hakone",
        "Ghibli Museum tickets",
    ]
    building = [e["id"] for e in _of(events, "slot") if e["state"] == "building"]
    assert sorted(building) == sorted([route["id"], book["id"]])
    assert kinds.index("outline") < min(i for i, k in enumerate(kinds) if k == "blocks")
    assert max(i for i, k in enumerate(kinds) if k in ("blocks", "shape", "offer")) < kinds.index("done")
    words = "".join(e["delta"] for e in _of(events, "text"))
    assert words.strip() == "Two weeks fit Tokyo, Kyoto and Hakone."
    # the asks and the offer, once each: sent when shape_need landed, not again before `done`
    assert len(_of(events, "shape")) == 1 and _of(events, "offer")[0]["life"] == "static"
    # the talk is offered neither show_blocks nor record_put, and told the page is drawn beside it
    [(_, messages, tools)] = [s for s in engine.sent if s[0] == "talk"][:1]
    assert "shape_need" in tools and not {"show_blocks", "record_put"} & set(tools)
    assert threads.TALK_FRAME in messages[0]["content"] and need_turn.FRAME not in messages[0]["content"]
    # kept with the turn, so a reload draws the outline and its parts
    stored = daemon.conversation.list(need)[-1]["parts"] or []
    [kept] = [p for p in stored if p["kind"] == "outline"]
    assert kept["slots"] == outline["slots"] and "failed" not in kept
    assert sorted(p["kind"] for p in stored if p["kind"] in ("blocks", "shape", "offer")) == [
        "blocks",
        "blocks",
        "offer",
        "shape",
    ]


def test_the_outline_picks_the_pages_character_but_never_over_the_persons(daemon: Daemon) -> None:
    need, events = _turn(daemon, Threaded())
    look = _of(events, "outline")[0]["character"]
    assert look == {
        "preset": "journey",
        "warmth": "warm",
        "voice": "round",
        "density": "even",
        "shape": "soft",
        "material": "glass",
        "tempo": "even",
        "hue": 200,
        "by": "athena",
        "why": "A trip reads as a route, warm and unhurried.",
    }
    assert daemon.spaces.get(need)["character"] == look
    mine = {k: v for k, v in look.items() if k not in ("by", "why")} | {"preset": "ledger", "hue": 10}
    daemon.spaces.update(need, {"character": mine})
    _, again = _turn(daemon, Threaded(), "Shorter please", need)
    assert "character" not in _of(again, "outline")[0]
    assert daemon.spaces.get(need)["character"]["by"] == "person"  # type: ignore[index]
    # an axis named where the need differs from its preset; a value no axis takes is the preset's
    assert threads.character_of({"preset": "journey", "tempo": "calm", "voice": "loud", "hue": 999}) == {
        "preset": "journey",
        "warmth": "warm",
        "voice": "round",
        "density": "even",
        "shape": "soft",
        "material": "glass",
        "tempo": "calm",
        "hue": 190,
    }
    assert threads.character_of({"preset": "carnival"}) is None


def test_a_slot_it_cannot_use_is_dropped_and_an_unread_outline_means_words_alone(daemon: Daemon) -> None:
    slots, dropped = threads.slots_of(
        [
            {"kind": "stat", "title": "Cost", "holds": "x"},
            {"kind": "table", "title": "Day 1", "holds": "x"},
            {"kind": "table", "title": "Costs", "holds": ""},
            {"kind": "table", "title": "Costs", "holds": "What it costs", "variant": "route", "lines": 99},
            {"kind": "table", "title": " costs ", "holds": "Again"},
            {"kind": "checklist", "title": "Pack", "holds": "Clothes"},
            {"kind": "timeline", "title": "Days", "holds": "Days"},
            {"kind": "timeline", "title": "More", "holds": "One too many"},
        ]
    )
    assert [s["title"] for s in slots] == ["Costs", "Pack", "Days"]
    assert slots[0]["lines"] == 30 and "variant" not in slots[0]
    assert len(dropped) == 6  # five dropped, and one drawn plain
    for answer in ("Here is the plan: a table and a checklist.", EngineError("Claude Code stopped")):
        _, events = _turn(daemon, Threaded(outline=answer))
        assert not _of(events, "outline") and not _of(events, "blocks") and not _of(events, "error")
        assert "Tokyo" in "".join(e["delta"] for e in _of(events, "text")) and _of(events, "shape")
    # a plain ask: an outline of no slots, and her words; a look it chose is not worn (played on Sonnet)
    look = {"preset": "study", "why": "A quick sum."}
    asked, plain = _turn(daemon, Threaded(outline={"slots": [], "character": look}), "What does APR mean?")
    assert "character" not in daemon.spaces.get(asked)
    assert _of(plain, "outline") == [
        {
            "type": "outline",
            "slots": [],
            "turn_id": plain[0]["turn_id"],
            "seq": _of(plain, "outline")[0]["seq"],
        }
    ]
    assert not _of(plain, "blocks")


def test_a_slot_says_how_much_it_matters_and_the_page_has_one_primary() -> None:
    # ADR NEXT-n: the model weighs each part; the window sizes and places it from that and its lines
    slots, dropped = threads.slots_of(
        [
            {"kind": "checklist", "title": "To book", "holds": "x", "weight": "primary"},
            {"kind": "timeline", "title": "Road", "holds": "x", "weight": "primary"},
            {"kind": "table", "title": "Notes", "holds": "x", "weight": "huge"},
        ]
    )
    assert [s.get("weight") for s in slots] == ["primary", None, None]  # a second primary is supporting
    assert not dropped
    # the outline is told to weigh them, and that a checklist with its costs is the budget already
    assert '"weight"' in threads.OUTLINE_FRAME
    assert "never add a table of the same money" in threads.OUTLINE_FRAME


def test_a_part_that_cannot_be_built_is_its_slots_failed(daemon: Daemon) -> None:
    parts = {"The route": EngineError("the model was busy"), "Book first": "nothing to see"}
    need, events = _turn(daemon, Threaded(parts=parts))
    failed = {e["id"]: e for e in _of(events, "slot") if e["state"] == "failed"}
    route, book = threads.slot_id("The route"), threads.slot_id("Book first")
    assert failed[route]["reason"] == "The model could not build it: the model was busy"
    assert failed[route]["reason_code"]["code"] == "needs.slot.engine"
    assert failed[book]["reason_code"]["code"] == "needs.slot.unread"
    assert not _of(events, "blocks") and not _of(events, "error") and _of(events, "done")
    [kept] = [p for p in daemon.conversation.list(need)[-1]["parts"] or [] if p["kind"] == "outline"]
    assert sorted(kept["failed"]) == sorted([route, book])
    # lines the kit cannot take are said too
    _, refused = _turn(daemon, Threaded(parts={"The route": {"steps": []}, "Book first": BOOK}))
    [why] = [e for e in _of(refused, "slot") if e["state"] == "failed"]
    assert why["reason_code"]["code"] == "needs.slot.refused" and "brings its steps" in why["reason"]


def test_an_engine_error_in_the_talk_is_the_turns_error(daemon: Daemon) -> None:
    need, events = _turn(daemon, Threaded(OUTLINE, None, EngineError("Claude Code is not signed in")))
    [error] = _of(events, "error")
    assert error["reason"] == "Claude Code is not signed in" and not _of(events, "done")
    assert daemon.conversation.list(need)[-1]["stopped"] == "Claude Code is not signed in"


def test_with_talk_waits_her_words_start_after_the_outline_and_name_its_parts(daemon: Daemon) -> None:
    Params(daemon.settings).set("reply_talk_waits", True)
    engine = Threaded()
    _, events = _turn(daemon, engine)
    order = [s[0] for s in engine.sent]
    assert order.index("outline") < order.index("talk")
    system = next(s[1] for s in engine.sent if s[0] == "talk")[0]["content"]
    assert "## The parts beside your words\n- “The route”: Where you sleep each night" in system
    kinds = [e["type"] for e in events]
    assert kinds.index("outline") < kinds.index("text")


def test_parts_are_built_at_most_so_many_at_once_and_every_call_is_counted(daemon: Daemon) -> None:
    three = {"slots": [*OUTLINE["slots"], {"kind": "table", "title": "Costs", "holds": "What it costs"}]}  # type: ignore[list-item]
    parts = {
        "The route": ROUTE,
        "Book first": BOOK,
        "Costs": {"columns": ["What", "€"], "rows": [["Rail pass", 900]]},
    }
    engine = Threaded(three, parts)
    engine.cost = 0.01
    need, events = _turn(daemon, engine)
    assert engine.most >= 2  # the outline is done before the parts start: two or three of them at once
    assert len(_of(events, "blocks")) == 3
    calls = len(engine.sent)  # the outline, three parts and the talk's two rounds
    assert calls == 6 and _of(events, "done")[0]["cost_usd"] == pytest.approx(0.01 * calls)
    lists = {i["body"]["list"] for i in daemon.records.every(need, "item")}
    assert lists == {"The route", "Book first", "Costs"} and len(daemon.records.every(need, "item")) == 6
    Params(daemon.settings).set("reply_parts_at_once", 1)
    one = Threaded(three, parts)
    _turn(daemon, one)
    assert one.most == 1


def test_a_redraw_keeps_a_part_by_its_title_and_a_ticked_line_keeps_its_tick(daemon: Daemon) -> None:
    need, first = _turn(daemon, Threaded())
    asks = _of(first, "shape")[0]["asks"]
    flights = next(i for i in daemon.records.every(need, "item") if i["body"]["text"] == "Flights")
    daemon.records.tick(flights["id"], {"done": True})
    engine = Threaded()
    _, again = _turn(
        daemon, engine, "How packed should the days be? Slow", need, answers={asks[0]["id"]: "slow"}
    )
    outline_sent = next(s[1] for s in engine.sent if s[0] == "outline")[1]["content"]
    assert "## The page now\n- timeline “The route”: Where you sleep each night" in outline_sent
    assert "- How packed should the days be? → Slow" in outline_sent
    assert "## Its look now\njourney:" in outline_sent
    build_sent = next(s[1] for s in engine.sent if s[0] == "Book first")[1]["content"]
    assert "## Its lines now" in build_sent and "- Flights" in build_sent
    assert [s["id"] for s in _of(again, "outline")[0]["slots"]] == [
        s["id"] for s in _of(first, "outline")[0]["slots"]
    ]
    ticked = next(i for i in daemon.records.every(need, "item") if i["body"]["text"] == "Flights")
    assert ticked["body"].get("done") is True


def test_stop_ends_every_threads_call(daemon: Daemon) -> None:
    seen = threading.Event()

    def blocked() -> str:
        cancel = current_limits().cancel
        assert cancel is not None
        assert cancel.wait(5), "the part's call was never told to stop"
        seen.set()
        raise EngineError(STOPPED)

    engine = Threaded(OUTLINE, {"The route": blocked, "Book first": blocked})
    need = lifecycle.start(daemon, TRIP)["id"]
    stream = turn.run_turn(daemon, engine, TRIP, need)
    for event in stream:
        if event["type"] == "slot":
            break
    stream.close()  # the window's Stop: the request's stream is closed
    assert seen.wait(5)


@pytest.mark.parametrize(
    "why",
    ["off", "no_plain", "link", "app"],
)
def test_the_single_run_stays_where_threads_cannot_serve_the_turn(daemon: Daemon, why: str) -> None:
    from test_needs import Engine

    text = TRIP + (" Use https://example.com/plan" if why == "link" else "")
    need = lifecycle.start(daemon, text)["id"]
    engine: Any = Threaded() if why != "no_plain" else Engine("A first pass.")
    if why == "off":
        Params(daemon.settings).set("reply_threads", False)
    if why == "app":
        daemon.store.run(
            "UPDATE spaces SET apps = ? WHERE id = ?", (json.dumps(["https://example.com"]), need)
        )
    assert not threads.able(daemon, engine, text, need)
    events = list(turn.run_turn(daemon, engine, text, need))
    assert not _of(events, "outline")
    talked = [s for s in getattr(engine, "sent", []) if (s[0] == "talk" if isinstance(s[0], str) else True)]
    tools = talked[0][2] if isinstance(talked[0][0], str) else talked[0][1]
    assert "show_blocks" in tools and "record_put" in tools


def test_her_answer_said_again_after_shape_need_is_not_shown(daemon: Daemon) -> None:
    """Played on Sonnet (23 Dec 2026): she wrote her answer, called shape_need, and once it answered wrote
    the same answer again in other words; the page showed it twice."""
    first = "Book flights and family rooms now: early April is cherry blossom season."
    again = "Book flights and family rooms now. Early April is cherry blossom season, so rooms go."
    engine = Threaded(OUTLINE, None, [TextDelta(first), ToolCall("c1", "shape_need", SHAPE)], again)
    need, events = _turn(daemon, engine)
    assert "".join(e["delta"] for e in _of(events, "text")) == first
    assert daemon.conversation.list(need)[-1]["text"] == first
    # told, in what shape_need answers, that her words are on the page already
    talk = [s for s in engine.sent if s[0] == "talk"]
    assert talk[1][1][-1] == {"role": "tool", "tool_call_id": "c1", "content": need_turn.SET_AFTER}
    # a line of something new is said
    more = Threaded(
        OUTLINE, None, [TextDelta(first), ToolCall("c1", "shape_need", SHAPE)], " Ask me about trains."
    )
    _, events = _turn(daemon, more)
    assert "".join(e["delta"] for e in _of(events, "text")) == first + " Ask me about trains."
    assert threads.repeats(again, first, 0.6) and not threads.repeats("Ask me about trains.", first, 0.6)


@pytest.mark.parametrize("path_id", sorted(scripted_threads.played()))
def test_the_scripted_engine_replays_a_path_played_on_sonnet_in_threads(daemon: Daemon, path_id: str) -> None:
    path = golden.by_id(path_id)
    assert path is not None
    play = scripted_threads.played()[path_id]
    _, events = _turn(daemon, ScriptedEngine(), path["request"])
    outline = _of(events, "outline")[0]
    titles = [s["title"] for s in json.loads(play["outline"])["slots"]]
    assert [s["title"] for s in outline["slots"]] == titles and set(play["parts"]) == set(titles)
    blocks = [e["shown"]["blocks"][0] for e in _of(events, "blocks")]
    assert sorted(b["id"] for b in blocks) == sorted(s["id"] for s in outline["slots"])
    assert outline["character"]["why"].startswith("(Simulated)")
    lines = [v for e in _of(events, "blocks") for v in e["shown"]["values"].values()]
    assert all(_labelled(v) for v in lines), lines
    assert not _of(events, "slot") or all(e["state"] == "building" for e in _of(events, "slot"))
    words = "".join(e["delta"] for e in _of(events, "text"))
    assert words.startswith("(Simulated)") and path["title"] in words
    assert [e["life"] for e in _of(events, "offer")] == ["static"] and _of(events, "shape")


def _labelled(value: dict[str, Any]) -> bool:
    rows = [r["cells"][0] for r in value.get("table", {}).get("rows", [])]
    items = [i["text"] for i in value.get("checklist", {}).get("items", [])]
    steps = [s["text"] for s in value.get("timeline", {}).get("steps", [])]
    return all(str(t).startswith("(Simulated)") for t in rows + items + steps)


def test_the_scripted_engine_answers_a_plain_ask_in_threads_with_words_alone(daemon: Daemon) -> None:
    ask = "What does APR mean?"
    _, events = _turn(daemon, ScriptedEngine(), ask)
    assert [e["slots"] for e in _of(events, "outline")] == [[]]
    assert not {"blocks", "slot", "shape", "offer"} & {e["type"] for e in events}
    assert "".join(e["delta"] for e in _of(events, "text")) == need_scripted.PLAIN[ask]


def test_the_scripted_engine_answers_other_words_in_one_run(daemon: Daemon) -> None:
    sell = golden.by_id("sell-flat")
    assert sell is not None and not ScriptedEngine().threads_for(sell["request"])
    _, events = _turn(daemon, ScriptedEngine(), sell["request"])
    assert not _of(events, "outline") and _of(events, "blocks")


def test_the_scripted_engine_redraws_the_trip_after_a_pick_as_sonnet_did(daemon: Daemon) -> None:
    trip = golden.by_id("family-trip")
    assert trip is not None
    need, first = _turn(daemon, ScriptedEngine(), trip["request"])
    ask = _of(first, "shape")[-1]["asks"][0]
    picked = f"{ask['ask']} {ask['options'][0]['label']}"
    _, again = _turn(daemon, ScriptedEngine(), picked, need, answers={ask["id"]: ask["options"][0]["id"]})
    before = [s["id"] for s in _of(first, "outline")[0]["slots"]]
    assert [s["id"] for s in _of(again, "outline")[0]["slots"]] == before  # the same parts, by title
    assert sorted(e["shown"]["blocks"][0]["id"] for e in _of(again, "blocks")) == sorted(before)
    assert "Redrawn" in "".join(e["delta"] for e in _of(again, "text"))
