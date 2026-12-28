"""The shaping conversation (ADR 0010) on two invented rubrics: a dinner with three places and kinds of its
own runs a design turn end to end through `run_turn`, ledgered on its own surface; an errand holds the
rules of a frame (one line, one question, whose words a node is in, what a reply that fails leaves behind)."""

from __future__ import annotations

from typing import Any, ClassVar, cast

import pytest

from athena.app import Daemon
from athena.contracts import FOLLOW_UPS_MAX, SketchOp, Surface
from athena.engine import ToolCall
from athena.sketching.design import SketchDesign
from athena.sketching.rubric import Rubric
from athena.sketching.sketch import SketchError, apply, empty
from athena.turn import run_turn
from sketching_kit import NEED as ERRAND_NEED
from sketching_kit import Errand, Stage, asks, drawn, draws, of

TOY = Rubric(
    places=("dish", "pantry", "guests"),
    required={"dish": 1, "pantry": 0.5, "guests": 0},
    meaning={
        "dish": "what to cook, in the person's words",
        "pantry": "what is already in the cupboard",
        "guests": "who comes to eat",
    },
    kinds=("idea", "item", "person"),
    allowed={"dish": ("idea",), "pantry": ("item",), "guests": ("person", "idea")},
)
NEED = "Cook a green curry for six friends"


class Dinner(SketchDesign):
    """The toy's design: kept in memory, settled into a coverage line over its own places."""

    surface: ClassVar[Surface] = "twin"
    rules: ClassVar[str] = "## Planning a dinner with the person"
    subject: ClassVar[str] = "the person's dinner"

    def settle(self) -> list[dict[str, Any]]:
        cov = self.rubric.coverage(self.sketch, self.skipped)
        return [{"type": "coverage", "coverage": cov, "agreed": self.rubric.agreed(cov)}]


def node(node_id: str, slot: str, kind: str) -> SketchOp:
    raw = {"id": node_id, "kind": kind, "slot": slot, "label": "Rice", "origin": "athena", "confirmed": False}
    return cast("SketchOp", {"op": "add", "node": raw})


def test_a_toy_rubric_runs_a_design_turn_end_to_end(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Dinner"})["id"]
    design = Dinner(daemon, TOY, empty(), NEED, space)
    tools = design.tools()
    assert tools[0]["function"]["parameters"]["properties"]["kind"]["description"].startswith(
        "idea, item or person"
    )
    assert tools[1]["function"]["parameters"]["properties"]["slot"]["description"] == "dish, pantry or guests"

    first = Stage(
        (
            "Where do we stand?",
            [
                draws(1, "dish", "idea", NEED, quote=NEED),
                asks(2, "pantry", "What about what is already in the cupboard?", "Rice | Nothing"),
            ],
        )
    )
    events = list(run_turn(daemon, first, NEED, space, design=design))
    assert events[0]["type"] == "start" and events[-1]["type"] == "done"
    (dish,) = drawn(events)
    assert (dish["slot"], dish["kind"], dish["origin"], dish["confirmed"]) == (
        "dish",
        "idea",
        "you",
        True,
    )
    assert dish["quote"] == NEED  # proved verbatim against the person's own words
    ask = of(events, "ask")[0]["ask"]
    assert ask["slot"] == "pantry" and ask["text"] == "What about what is already in the cupboard?"
    (covered,) = of(events, "coverage")
    assert (covered["coverage"], covered["agreed"]) == ({"dish": 1, "pantry": 0, "guests": 0}, False)
    assert covered["turn_id"] == events[0]["turn_id"]  # ADR 0050: every line names its turn
    rows = daemon.ledger.page(10)["rows"]
    assert rows and {r["surface"] for r in rows} == {"twin"} and {r["space_id"] for r in rows} == {space}

    # The next turn proposes the pantry in pencil on its usual kind; guests may stay empty, so it is done.
    after = Dinner(daemon, TOY, design.sketch, NEED, space, asked=design.asked_after())
    events = list(
        run_turn(
            daemon,
            Stage(("Noted.", [draws(1, "pantry", "item", "Rice")])),
            "Rice, I think",
            space,
            design=after,
        )
    )
    guess = of(events, "sketch")[0]["ops"][0]["node"]
    assert (guess["slot"], guess["kind"], guess["origin"], guess["confirmed"]) == (
        "pantry",
        "item",
        "athena",
        False,
    )
    assert of(events, "coverage")[0]["coverage"] == {"dish": 1, "pantry": 0.5, "guests": 0}
    assert of(events, "coverage")[0]["agreed"] is True


def test_the_toy_rubric_checks_kinds_and_places() -> None:
    with pytest.raises(SketchError, match="the kind must be one of idea, item, person"):
        apply(empty(), [node("a", "dish", "step")], TOY)
    with pytest.raises(SketchError, match="the slot must be one of dish, pantry, guests"):
        apply(empty(), [node("a", "need", "idea")], TOY)
    with pytest.raises(SketchError, match="a node in dish is one of idea, not item"):
        apply(empty(), [node("a", "dish", "item")], TOY)
    sketch, _ = apply(empty(), [node("a", "guests", "idea")], TOY)
    moved = cast("SketchOp", {"op": "change", "node": {"id": "a", "slot": "pantry"}})
    with pytest.raises(SketchError, match="a node in pantry is one of item, not idea"):
        apply(sketch, [moved], TOY)


def test_what_each_place_requires() -> None:
    done = {"dish": 1, "pantry": 0.5, "guests": 0}
    assert TOY.agreed(done) and TOY.missing(done) == []
    assert TOY.agreed({**done, "pantry": "skipped"})  # left open meets a 0.5
    assert not TOY.agreed({**done, "dish": "skipped"})  # but never a 1
    assert TOY.missing({**done, "dish": 0.5, "pantry": 0}) == ["dish", "pantry"]
    assert TOY.open_places(done) == ["pantry", "guests"]


def test_a_rubric_names_each_place_once_in_every_table() -> None:
    with pytest.raises(ValueError, match="meaning"):
        Rubric(TOY.places, TOY.required, {"dish": "x"}, TOY.kinds, TOY.allowed)
    with pytest.raises(ValueError, match=r"0, 0\.5 or 1"):
        Rubric(TOY.places, {**TOY.required, "guests": 0.7}, TOY.meaning, TOY.kinds, TOY.allowed)
    with pytest.raises(ValueError, match="kinds"):
        Rubric(TOY.places, TOY.required, TOY.meaning, TOY.kinds, {**TOY.allowed, "dish": ("dragon",)})


# --- the rules of a frame ---------------------------------------------------------------------------


def seeded(daemon: Daemon) -> Errand:
    """An errand past its first frame (the need is drawn), so an asked frame ends the turn."""
    errand = Errand(daemon)
    errand.run(Stage(("Drawn.", [draws(1, "need", "step", "Check")])))
    return errand


def test_a_design_turn_offers_recall_sketch_and_ask_only_and_frames_the_rubric(daemon: Daemon) -> None:
    engine = Stage(("Hello.", []))
    Errand(daemon).run(engine)
    assert engine.tools == ["recall", "sketch", "ask"]
    for line in ("## Drawing the errand", "- need: 0", "- hand: what waits for the person", ERRAND_NEED):
        assert line in engine.system


def test_a_quote_not_in_the_persons_words_is_her_proposal(daemon: Daemon) -> None:
    calls = [
        draws(1, "need", "step", "Dispute", quote="dispute every invoice"),
        draws(2, "apps", "app", "Portal", quote="THE SCHOOL portal has"),
        draws(3, "steps", "step", "Short", quote="extra days"),
    ]
    nodes = drawn(Errand(daemon).run(Stage(("Drawn.", calls))))
    assert [(n["origin"], n["confirmed"]) for n in nodes] == [
        ("athena", False),  # not what the person said
        ("you", True),  # verbatim, case-insensitive
        ("athena", False),  # too short to prove anything
    ]
    assert [n["id"] for n in nodes] == ["n1", "n2", "n3"]


def test_a_picked_suggestion_is_agreed_but_never_the_persons_words(daemon: Daemon) -> None:
    # ADR 0028: her suggested answer, picked, confirms her wording; it does not become theirs
    errand = Errand(daemon)
    words = "the club's parent website"
    errand.run(Stage(("Where?", [asks(1, "apps")])))
    calls = [
        draws(1, "apps", "app", "Club site", quote=words),
        draws(2, "apps", "app", "The club's parent website", quote=words),
    ]
    nodes = drawn(errand.run(Stage(("Drawn.", calls)), "On the club's parent website", picked=True))
    assert [(n["origin"], n["confirmed"], "quote" in n) for n in nodes] == [
        ("athena", False, False),  # her label, not the picked words
        ("athena", True, False),  # the picked words: agreed, still hers
    ]
    assert daemon.conversation.persons(errand.space)[1] == ["On the club's parent website"]


def test_a_true_quote_never_inks_her_own_label_or_detail(daemon: Daemon) -> None:
    # ADR 0028: a quote proves only the words it holds
    quote = "the school portal has"
    engine = Stage(
        (
            "Drawn.",
            [
                draws(1, "never", "never", "Pay every invoice", quote=quote),
                draws(2, "apps", "app", "School portal", detail="pays the club", quote=quote),
                draws(3, "apps", "app", "the school portal", quote=quote),
            ],
        )
    )
    nodes = drawn(Errand(daemon).run(engine))
    assert [(n["id"], n["origin"], n["confirmed"]) for n in nodes] == [
        ("n1", "athena", False),
        ("n2", "athena", False),
        ("n3", "you", True),
    ]
    assert "not the quoted words" in engine.results[0] and "own words" in engine.results[2]


def test_an_empty_reply_is_an_error_and_changes_nothing(daemon: Daemon) -> None:
    errand = Errand(daemon)
    events = errand.run(Stage(("", [])))
    assert events[-1] == {
        "type": "error",
        "error": "engine_unavailable",
        "reason": "She did not answer; try again.",
        "turn_id": events[0]["turn_id"],  # ADR 0050: every event names its turn and its place
        "seq": len(events),
    }
    assert not of(events, "coverage") and errand.sketch == empty()
    assert [t["role"] for t in daemon.conversation.list(errand.space)] == ["person"]


def test_a_reply_that_fails_after_drawing_leaves_the_sketch_as_it_was(daemon: Daemon) -> None:
    errand = seeded(daemon)
    before = errand.sketch
    # draws without asking, so a second round runs and fails (an asked frame ends the turn)
    events = errand.run(Stage(("", [draws(1, "apps", "app", "Portal")]), fail_at=2), "next")
    assert of(events, "sketch")  # streamed as applied, then voided by the error
    assert events[-1]["type"] == "error" and events[-1]["error"] == "engine_unavailable"
    assert not of(events, "coverage") and not of(events, "done")
    assert errand.sketch == before and errand.asked == {}
    assert daemon.ledger.page(10)["rows"][0]["ok"] is False


def test_words_alone_are_a_frame(daemon: Daemon) -> None:
    events = Errand(daemon).run(Stage(("Tell me more about the club.", [])))
    assert of(events, "coverage") and events[-1]["type"] == "done"


def test_ops_without_words_are_a_frame_with_her_question_as_the_line(daemon: Daemon) -> None:
    errand = Errand(daemon)
    events = errand.run(Stage(("", [draws(1, "apps", "app", "Portal"), asks(2, "apps")])))
    (line,) = of(events, "text")
    assert line["delta"] == "Where does it happen?" and line["turn_id"] == events[0]["turn_id"]
    assert daemon.conversation.list(errand.space)[-1]["text"] == "Where does it happen?"


def test_one_line_per_frame_a_later_rounds_words_are_not_shown_or_kept(daemon: Daemon) -> None:
    errand = seeded(daemon)
    engine = Stage(
        ("I drew the job.", [draws(1, "need", "step", "Check the bill")]),
        ("I drew the job. I am waiting for your answer.", [asks(2, "apps")]),
    )
    events = errand.run(engine, "next")
    assert engine.calls == 2  # the frame was not whole after round one: no question yet
    assert "".join(e["delta"] for e in of(events, "text")) == "I drew the job."
    assert of(events, "ask") and of(events, "done")
    assert not any("waiting" in t["text"] for t in daemon.conversation.list(errand.space, 10))


def test_the_first_frame_takes_one_silent_round_to_draw_the_rest_of_a_long_need(daemon: Daemon) -> None:
    engine = Stage(
        ("Where does it happen?", [draws(1, "need", "step", "Check"), asks(2, "apps")]),
        ("I also drew the portal.", [draws(3, "apps", "app", "Portal")]),
        ("Still going.", [draws(4, "steps", "step", "Never drawn")]),
    )
    events = Errand(daemon).run(engine)
    assert engine.calls == 2  # one extra round after the ask, then the frame is whole
    assert [n["label"] for n in drawn(events)] == ["Check", "Portal"]
    assert "".join(e["delta"] for e in of(events, "text")) == "Where does it happen?"


def test_an_asked_frame_ends_the_turn_with_that_round(daemon: Daemon) -> None:
    engine = Stage(
        ("Where does it happen?", [draws(1, "need", "step", "Check"), asks(2, "apps")]),
        ("Restating myself.", []),
    )
    events = seeded(daemon).run(engine, "next")
    assert engine.calls == 1
    assert "Restating" not in "".join(e["delta"] for e in of(events, "text"))


def test_a_second_ask_and_one_past_the_cap_are_refused(daemon: Daemon) -> None:
    errand = Errand(daemon)
    events = errand.run(Stage(("Q.", [asks(1, "apps"), asks(2, "hand", "Who signs?")])))
    assert [e["ask"]["slot"] for e in of(events, "ask")] == ["apps"]
    for n in range(FOLLOW_UPS_MAX):
        events = errand.run(Stage(("Q.", [asks(1, "apps")])), f"answer {n}")
        assert of(events, "ask")[0]["ask"]["follow_up"] == n + 1
    assert not of(errand.run(Stage(("Q.", [asks(1, "apps")])), "and again"), "ask")
    assert errand.asked == {"apps": FOLLOW_UPS_MAX + 1}


def test_ask_needs_two_to_four_answers(daemon: Daemon) -> None:
    errand = Errand(daemon)
    for answers in ("Only one", "a | b | c | d | e", "same | Same"):
        events = errand.run(Stage(("Q.", [asks(1, "apps", answers=answers)])), "hi")
        assert not of(events, "ask"), answers


def test_a_refused_sketch_call_tells_the_model_why_and_streams_nothing(daemon: Daemon) -> None:
    link = ToolCall("c1", "sketch", {"op": "link", "link_from": "x", "link_to": "y"})
    engine = Stage(("Hm.", [link]), ("Sorry.", []))
    events = Errand(daemon).run(engine)
    assert not of(events, "sketch")
    assert "there is no node 'x'" in engine.results[0] and "unchanged" in engine.results[0]
