"""A signed forget does what it says (ADR NEXT-O): the card holds the whole memory and is refused once
it changed; signed, the words are in no card or receipt; after the day of restore they are in no byte,
the card that kept them, the lines and the recalled parts of the conversation included."""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.contracts import MEMORY_UNDO_S, Card
from athena.engine import TextDelta, ToolCall, Usage
from athena.engine.scripted import ScriptedEngine
from athena.errors import ApiError
from athena.memory import Source, memory_sha
from athena.routines import host
from memory_kit import Clock, holders, later, word

PAGE = "the page on example.com"


class Calls(ScriptedEngine):
    """Makes one call, then answers in words that name no memory."""

    def __init__(self, call: ToolCall) -> None:
        self.call = call

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        yield self.call if messages[-1].get("role") != "tool" else TextDelta("Done.")
        yield Usage(input_tokens=1, output_tokens=1)


@pytest.fixture
def daemon_here(tmp_path: Path) -> Daemon:
    d = Daemon.open(tmp_path)
    d.memory._now = Clock()
    d.gate.set_executor(lambda card: turn.execute(d, card))
    return d


def said_in_turn(d: Daemon, call: ToolCall, text: str = "about the safe", read: str | None = None) -> Card:
    events = list(turn.run_turn(d, Calls(call), text, "", read=read))
    return next(e["card"] for e in events if e["type"] == "card")


def stored(d: Daemon) -> str:
    """What cards, receipts and the conversation's parts hold."""
    rows = []
    for sql in (
        "SELECT label, args, label_code, outcome FROM cards",
        "SELECT summary, reason FROM receipts",
        "SELECT parts FROM turns WHERE parts IS NOT NULL",
    ):
        rows += [str(tuple(r)) for r in d.store.query(sql)]
    return "\n".join(rows)


def test_the_card_holds_the_whole_memory_and_its_digest(daemon_here: Daemon) -> None:
    long = "the gate code is 4411\n" + "and the alarm word is heron " * 20
    fact = daemon_here.memory.add("", long)
    card = said_in_turn(daemon_here, ToolCall("f", "forget", {"id": fact["id"]}))
    kept = daemon_here.memory.detail("", fact["id"])["text"]
    assert card["args"] == {"id": fact["id"], "text": kept, "sha": memory_sha(kept)}


def test_a_memory_changed_after_the_card_is_not_forgotten(daemon_here: Daemon) -> None:
    fact = daemon_here.memory.add("", "the gate code is 4411")
    card = said_in_turn(daemon_here, ToolCall("f", "forget", {"id": fact["id"]}))
    daemon_here.memory.edit("", fact["id"], "the gate code is 9020")
    with pytest.raises(ApiError, match="changed after"):
        daemon_here.gate.resolve(card["id"], "approve")
    assert daemon_here.memory.detail("", fact["id"])["text"] == "the gate code is 9020"
    assert daemon_here.gate.get(card["id"])["state"] == "waiting"


def test_a_card_filed_before_the_digest_is_never_run_blind(daemon_here: Daemon) -> None:
    fact = daemon_here.memory.add("", "the gate code is 4411")
    card = daemon_here.gate.file("", "forget", {"id": fact["id"]}, "Forget it")
    with pytest.raises(ApiError, match="ask again"):
        daemon_here.gate.resolve(card["id"], "approve")
    assert daemon_here.memory.get(fact["id"])


def test_a_memory_already_gone_is_signed_and_says_so(daemon_here: Daemon) -> None:
    fact = daemon_here.memory.add("", "the gate code is 4411")
    card = said_in_turn(daemon_here, ToolCall("f", "forget", {"id": fact["id"]}))
    daemon_here.memory.delete("", fact["id"])
    signed = daemon_here.gate.resolve(card["id"], "approve")
    assert signed["outcome"] == "It was already gone." and "4411" not in signed["label"]


def test_signed_forgetting_leaves_no_word_and_restores_whole(daemon_here: Daemon, tmp_path: Path) -> None:
    secret = word()
    # Kept by a signed card, so that card holds the words too.
    source = Source(turn_id="turn_1", read="the page on example.com")
    turn.dispatch(
        daemon_here, "", ToolCall("r", "remember", {"text": f"the safe code is {secret}"}), source=source
    )
    [asked] = daemon_here.gate.list("waiting")
    daemon_here.gate.resolve(asked["id"], "approve")
    [fact] = daemon_here.memory.kept("")
    before = daemon_here.memory.detail("", fact["id"])
    card = said_in_turn(daemon_here, ToolCall("f", "forget", {"id": fact["id"]}), "forget the safe code")
    signed = daemon_here.gate.resolve(card["id"], "approve")
    assert "restore it for a day" in signed["outcome"]
    assert secret not in str(signed)
    rows = daemon_here.store.query(
        "SELECT label, args, summary FROM cards c JOIN receipts r ON r.card_id = c.id WHERE c.id = ?",
        (card["id"],),
    )
    assert rows and secret not in str([tuple(r) for r in rows])
    assert daemon_here.memory.restore("", fact["id"]) and daemon_here.memory.detail("", fact["id"]) == before

    card = said_in_turn(daemon_here, ToolCall("f", "forget", {"id": fact["id"]}), "forget the safe code")
    daemon_here.gate.resolve(card["id"], "approve")
    assert secret in stored(daemon_here)  # the day of restore: the card that kept it, the recalled part
    later(daemon_here, timedelta(seconds=MEMORY_UNDO_S + 1))
    host.sweep(daemon_here)
    assert secret not in stored(daemon_here)
    assert holders(tmp_path, secret) == []


def test_a_replaced_fact_leaves_no_word_either(daemon_here: Daemon, tmp_path: Path) -> None:
    secret = word()
    old = daemon_here.memory.add("", f"the safe code is {secret}")
    asked = {"text": "the safe code is on paper now", "replaces": old["id"], "because": "was_wrong"}
    call = ToolCall("r", "remember", asked)
    card = said_in_turn(daemon_here, call, "the safe code changed", read=PAGE)
    assert secret in card["label"]  # while it waits the card names both
    assert card["args"]["old"] == f"the safe code is {secret}"
    lines = [
        json.loads(r[0]) for r in daemon_here.store.query("SELECT parts FROM turns WHERE parts IS NOT NULL")
    ]
    assert secret not in str([p for parts in lines for p in parts if p["kind"] == "tool"])
    signed = daemon_here.gate.resolve(card["id"], "approve")
    assert secret not in str(signed) and "on paper now" in signed["label"]
    assert "old" not in signed["args"]
    assert secret not in str([tuple(r) for r in daemon_here.store.query("SELECT summary FROM receipts")])
    later(daemon_here, timedelta(seconds=MEMORY_UNDO_S + 1))
    host.sweep(daemon_here)
    assert secret not in stored(daemon_here)
    assert holders(tmp_path, secret) == []


def test_a_declined_card_keeps_its_words_while_the_memory_exists(daemon_here: Daemon) -> None:
    fact = daemon_here.memory.add("", "the gate code is 4411")
    card = said_in_turn(daemon_here, ToolCall("f", "forget", {"id": fact["id"]}))
    daemon_here.gate.resolve(card["id"], "decline")
    other = daemon_here.memory.add("", "another thing")
    daemon_here.memory.delete("", other["id"])
    later(daemon_here, timedelta(seconds=MEMORY_UNDO_S + 1))
    host.sweep(daemon_here)
    assert "4411" in daemon_here.gate.get(card["id"])["label"]


def test_a_replacement_card_holds_the_old_fact_whole_until_it_is_signed_or_gone(daemon_here: Daemon) -> None:
    long = "the gate code is 4411\n" + "and the alarm word is heron " * 20
    old = daemon_here.memory.add("", long)
    call = ToolCall("r", "remember", {"text": "the gate code is on paper", "replaces": old["id"]})
    card = said_in_turn(daemon_here, call, "the gate code changed", read=PAGE)
    kept = daemon_here.memory.detail("", old["id"])["text"]
    assert card["args"]["old"] == kept
    daemon_here.gate.resolve(card["id"], "decline")
    assert daemon_here.gate.get(card["id"])["args"]["old"] == kept  # the fact still exists
    daemon_here.memory.delete("", old["id"])
    later(daemon_here, timedelta(seconds=MEMORY_UNDO_S + 1))
    host.sweep(daemon_here)
    assert "old" not in daemon_here.gate.get(card["id"])["args"]
    assert "4411" not in stored(daemon_here)
