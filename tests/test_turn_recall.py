"""What a turn recalls on its own is never an exchange the same request already sends as history."""

from __future__ import annotations

import re
from collections.abc import Iterator
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.memory import LINE_MAX
from athena.memory_frame import EXCHANGES
from athena.usage.params import Params
from taint_kit import live

QUESTIONS = (
    "what did we say about the garden beds",
    "which seeds did the garden need",
    "when do the garden beds get water",
)
TOPICS = ("beds", "seeds", "water", "fence", "compost")


class Says:
    """An engine that answers each call with the next reply and keeps what it was sent."""

    id = "scripted"
    model = "test"
    simulated = True
    cost_estimated = False

    def __init__(self, *replies: str | None) -> None:
        self.replies = list(replies)
        self.sent: list[list[dict[str, Any]]] = []

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.sent.append([dict(m) for m in messages])
        reply = self.replies.pop(0)
        if reply is None:
            raise EngineError("the line dropped")
        yield TextDelta(reply)

    def probe(self) -> Any:
        return {"ok": True}


def say(
    daemon: Daemon, text: str, reply: str | None, space: str = "", picked: bool = False
) -> list[dict[str, Any]]:
    """One whole turn; answers the messages its engine was sent."""
    engine = Says(reply)
    list(turn.run_turn(daemon, engine, text, space, picked=picked))  # type: ignore[arg-type]
    return engine.sent[0]


def recalled(messages: list[dict[str, Any]]) -> list[str]:
    """The ids under "From memory" in the frame, in order."""
    _, _, section = str(messages[0]["content"]).partition("### From memory")
    return re.findall(r"^- \[(mem_[0-9a-f]{12})\]", section, re.MULTILINE)


def stored(daemon: Daemon, mem_id: str) -> str:
    return str(daemon.store.query("SELECT text FROM memory WHERE id = ?", (mem_id,))[0]["text"])


def only_episode(daemon: Daemon, word: str) -> str:
    rows = daemon.store.query(
        "SELECT id FROM memory WHERE kind = 'episode' AND text LIKE ? ORDER BY rowid", (f"%{word}%",)
    )
    assert len(rows) == 1
    return str(rows[0]["id"])


def in_history(text: str, messages: list[dict[str, Any]]) -> bool:
    """Both halves of an episode went out in this request, word for word."""
    person, _, athena = text.removeprefix("Person: ").partition("\nAthena: ")
    said = [(m["role"], str(m["content"])) for m in messages[1:]]
    return any(r == "user" and c.startswith(person) for r, c in said) and any(
        r == "assistant" and c.startswith(athena) for r, c in said
    )


def seed(daemon: Daemon, n: int) -> None:
    for i in range(n):
        topic = TOPICS[i % len(TOPICS)]
        say(daemon, f"Note {i:02d}: the garden {topic} need a look", f"Noted {i:02d}, the garden {topic}.")


@pytest.fixture(params=["fts", "like"])
def branch(request: pytest.FixtureRequest, daemon: Daemon) -> str:
    """Both ways recall searches: the full-text index, and the fallback without it."""
    if request.param == "fts":
        assert daemon.store.fts
    else:
        daemon.store.fts = False
    return str(request.param)


@pytest.mark.parametrize("n", [3, 6, 9, 15, 30, 60])
def test_the_history_is_not_recalled_and_older_rows_take_its_places(
    daemon: Daemon, branch: str, n: int
) -> None:
    seed(daemon, n)
    overlap = older = reachable = 0
    for question in QUESTIONS:
        ranked = [r["id"] for r in daemon.memory.recall("", question, limit=1000)]
        before = [r["id"] for r in daemon.memory.recall("", question)]
        daemon.conversation.append("", "person", question)
        messages = turn._messages(daemon, "", question)
        daemon.store.run("DELETE FROM turns WHERE rowid = (SELECT MAX(rowid) FROM turns)")
        got = recalled(messages)
        want = [i for i in ranked if not in_history(stored(daemon, i), messages)]
        overlap += sum(in_history(stored(daemon, i), messages) for i in got)
        older += sum(i in want for i in got)
        reachable += len(want[:EXCHANGES])
        assert {i for i in before if i in want} <= set(got)  # no older row is lost
    assert overlap == 0
    assert older == reachable


def test_an_exchange_half_out_of_the_history_is_recalled(daemon: Daemon, branch: str) -> None:
    """The history ends mid-exchange: her oldest reply goes out without its question."""
    space = daemon.spaces.create({"name": "Weir"})["id"]
    say(daemon, "The kingfisher nests by the weir", "Kingfisher noted.", space)
    half = only_episode(daemon, "kingfisher")
    for i in range(turn.HISTORY_TURNS // 2 - 1):
        say(daemon, f"filler {i}", f"fine {i}", space)
    messages = say(daemon, "where is the kingfisher", "By the weir.", space)
    assert messages[1] == {"role": "assistant", "content": "Kingfisher noted."}
    assert recalled(messages) == [half]


def test_outside_any_project_the_history_is_longer_and_starts_with_a_question(
    daemon: Daemon, branch: str
) -> None:
    """ADR 0119: `partner_history_turns` there; her oldest reply never goes out without its question."""
    held = int(Params(daemon.settings).number("partner_history_turns"))
    assert held > turn.HISTORY_TURNS
    say(daemon, "The kingfisher nests by the weir", "Kingfisher noted.")
    half = only_episode(daemon, "kingfisher")
    for i in range(held // 2 - 1):
        say(daemon, f"filler {i}", f"fine {i}")
    messages = say(daemon, "where is the kingfisher", "By the weir.")
    assert messages[1] == {"role": "user", "content": "filler 0"}
    assert len(messages) == held  # the instructions, and the turns without the reply left alone
    assert recalled(messages) == [half]


def test_outside_any_project_the_history_ends_where_its_characters_do(daemon: Daemon, branch: str) -> None:
    """A few long turns do not fill the request: the newest that fit go out, and always the question asked."""
    limit = int(Params(daemon.settings).number("partner_history_chars"))
    say(daemon, "a long one", "a" * limit)
    say(daemon, "a short one", "Short.")
    assert [m["content"] for m in say(daemon, "and now", "Yes.")[1:]] == ["a short one", "Short.", "and now"]
    asked = daemon.conversation.list("", 1)
    assert turn._within(asked, 0) == asked


def test_a_project_turn_never_sees_core_exchanges(daemon: Daemon, branch: str) -> None:
    """ADR 0038: core's raw chat stays in core; a project recalls its own exchanges."""
    space = daemon.spaces.create({"name": "Pond"})["id"]
    say(daemon, "The heron likes the pond", "Heron, pond.")
    core = only_episode(daemon, "heron")
    say(daemon, "The pond needs a pump", "Pump, pond.", space)
    assert recalled(say(daemon, "tell me about the pond", "Yes.", space)) == []
    for i in range(turn.HISTORY_TURNS // 2):
        say(daemon, f"filler {i}", f"fine {i}", space)
    pump = only_episode(daemon, "pump")
    found = recalled(say(daemon, "what does the pond need", "Yes.", space))
    assert pump in found and core not in found


def test_a_paired_devices_exchange_stays_unless_its_words_are_already_sent(
    daemon: Daemon, branch: str
) -> None:
    """A memory line names no device and no time, so a copy with the same words would add nothing."""
    say(daemon, "The ferry leaves at nine", "Nine, the ferry.")
    same = stored(daemon, only_episode(daemon, "ferry"))
    for mem_id, text in (
        ("mem_0000000000a1", same),
        ("mem_0000000000a2", "Person: The ferry leaves at nine\nAthena: From the north pier."),
    ):
        daemon.memory.receive(
            {"id": mem_id, "kind": "episode", "text": text, "created": "2026-12-01T09:00:00Z"}
        )
    assert recalled(say(daemon, "when is the ferry", "Nine.")) == ["mem_0000000000a2"]


def test_long_exchanges_compare_by_what_is_stored_not_by_the_shown_line(daemon: Daemon, branch: str) -> None:
    opening = "The orchard plan, " + "row after row of trees, " * 12
    assert len(opening) > LINE_MAX
    older = daemon.memory.append_episode("", f"Person: {opening} with pears\nAthena: Pears.")
    say(daemon, opening + "with plums " + "x" * turn.EPISODE_PART_MAX, "Plums. " * 200)
    assert recalled(say(daemon, "the orchard plan", "Which?")) == [older["id"]]


def test_stopped_picked_empty_and_background_lines(daemon: Daemon, branch: str) -> None:
    say(daemon, "The lantern is green", None)  # stopped: no episode, and no reply in the history
    say(daemon, "The lantern is green", "Green lantern.")
    say(daemon, "A lantern for the porch", "Porch lantern.", picked=True)
    say(daemon, "And the lantern oil", "")  # she said nothing: the stand-in words are kept in both
    assert recalled(say(daemon, "the lantern", "Yes.")) == []

    # A background job's line can land between a question and its reply.
    daemon.conversation.append("", "person", "The lantern wick")
    daemon.conversation.append("", "athena", "I finished writing.")
    daemon.conversation.append("", "athena", "Wick, lantern.")
    daemon.memory.append_episode("", "Person: The lantern wick\nAthena: Wick, lantern.")
    assert recalled(say(daemon, "the lantern again", "Yes.")) == []


def test_facts_are_untouched(daemon: Daemon, branch: str) -> None:
    """Only an exchange is left out: a fact is recalled even with an exchange's very words."""
    space = daemon.spaces.create({"name": "Tea"})["id"]
    say(daemon, "I like oolong", "Oolong it is.", space)
    words = stored(daemon, only_episode(daemon, "oolong"))
    core = daemon.memory.write_fact("", words)
    kept = daemon.memory.write_fact(space, "oolong is the favourite")
    messages = say(daemon, "which oolong", "That one.", space)
    assert recalled(messages) == [core["id"]]
    assert (
        f"### Kept for this project\n\n- [{kept['id']}] (kept {kept['created'][:10]}) oolong is the favourite"
        in (messages[0]["content"])
    )


def test_the_recall_tool_still_finds_a_recent_exchange_and_names_it_for_forget(
    daemon: Daemon, branch: str
) -> None:
    """Asked for outright, memory answers whole; its ids are how she can file a `forget` for an
    exchange the frame no longer lists."""
    say(daemon, "The spare key is under the pot", "Under the pot.")
    mem_id = only_episode(daemon, "spare key")
    assert recalled(say(daemon, "forget about the spare key", "Let me look.")) == []
    with live() as source:  # a turn of hers: nobody else finds an exchange of core (ADR 0119)
        found = turn.dispatch(daemon, "", ToolCall("c1", "recall", {"query": "spare key pot"}), source=source)
        filed = turn.dispatch(daemon, "", ToolCall("c2", "forget", {"id": mem_id}), source=source)
    assert re.search(rf"- \[{mem_id}\] \(kept [0-9-]+\) Person: The spare key", found.result)
    assert filed.card is not None
