"""A long memory is whole: the window reads every word of it, and her instructions and `recall` carry
whole words inside one stated budget, saying when a memory is cut."""

from __future__ import annotations

import re

from starlette.testclient import TestClient

from athena import turn
from athena.app import Daemon
from athena.engine import ToolCall
from athena.memory import LINE_MAX
from athena.usage.params import Params

LONG = (
    "The boiler log.\n"
    + "Each morning the gauge was read and written down. " * 9
    + "\nLast: valve seven sticks."
)


def _frame(daemon: Daemon, text: str, space: str = "") -> str:
    daemon.conversation.append(space, "person", text)
    return str(turn._messages(daemon, space, text)[0]["content"])


def _recall(daemon: Daemon, query: str, space: str = "") -> str:
    return turn.dispatch(daemon, space, ToolCall("c1", "recall", {"query": query})).result


def _held(frame: str, mem_id: str) -> str:
    """What one memory's entry says, its continuation lines included."""
    found = re.search(rf"^- \[{mem_id}\] \(kept [0-9-]+\) (.*(?:\n  .*)*)", frame, re.MULTILINE)
    assert found, frame
    return found.group(1)


def test_one_memory_is_read_whole(daemon: Daemon, client: TestClient) -> None:
    assert len(LONG) > LINE_MAX
    kept = daemon.memory.write_fact("", LONG)
    got = client.get(f"/spaces/core/memory/{kept['id']}")
    assert got.status_code == 200
    assert got.json()["text"] == LONG
    assert got.json()["row"] == kept
    assert len(got.json()["row"]["line"]) <= LINE_MAX
    space = daemon.spaces.create({"name": "Cellar"})["id"]
    assert client.get(f"/spaces/{space}/memory/{kept['id']}").status_code == 404
    assert client.get("/spaces/core/memory/mem_000000000000").status_code == 404


def test_one_word_changed_keeps_the_rest(daemon: Daemon, client: TestClient) -> None:
    kept = daemon.memory.write_fact("", LONG)
    url = f"/spaces/core/memory/{kept['id']}"
    words = client.get(url).json()["text"].replace("valve seven", "valve nine")
    assert client.post(url, json={"text": words}).status_code == 200
    assert client.get(url).json()["text"] == LONG.replace("valve seven", "valve nine")


def test_her_instructions_and_recall_hold_words_past_the_line_and_their_breaks(daemon: Daemon) -> None:
    kept = daemon.memory.write_fact("", LONG)
    episode = daemon.memory.append_episode("", "Person: " + "the sluice, " * 40 + "\nAthena: Gate four.")
    frame = _frame(daemon, "what about the sluice")
    assert _held(frame, kept["id"]) == LONG.replace("\n", "\n  ")
    assert _held(frame, episode["id"]).endswith("\n  Athena: Gate four.")
    assert "[cut" not in frame
    assert LONG.replace("\n", "\n  ") in _recall(daemon, "boiler")


def test_a_fact_is_whole_or_left_out_and_counted_and_pushes_no_other_out(daemon: Daemon) -> None:
    daemon.settings.set("usage.memory_frame_chars", "2000")
    assert Params(daemon.settings).number("memory_frame_chars") == 2000
    others = [daemon.memory.write_fact("", f"Short note {i}: " + "amber " * 30) for i in range(5)]
    huge = daemon.memory.write_fact("", "Huge: " + "lantern " * 3000)
    frame = _frame(daemon, "hello")
    for row in others:
        assert _held(frame, row["id"]).endswith("amber")  # whole
    assert huge["id"] not in frame and "[cut" not in frame
    assert "### Kept (the newest 5 of 6 facts; `recall` finds the others)" in frame
    found = _recall(daemon, "lantern")
    assert "[cut]" in found and len(found) < 2100
    words = found.split(" ", 5)[-1].split(" …")[0]
    assert set(words.split()) <= {"Huge:", "lantern"}  # never half a word


def test_an_exchange_may_be_cut_and_says_so(daemon: Daemon) -> None:
    daemon.settings.set("usage.memory_frame_chars", "2000")
    long = daemon.memory.append_episode("", "Person: the heron?\nAthena: " + "heron " * 1000)
    words = _held(_frame(daemon, "about the heron"), long["id"])
    assert "[cut: ask recall for it]" in words and 1500 <= len(words) <= 2000


def test_one_unbroken_word_is_still_bounded(daemon: Daemon) -> None:
    daemon.settings.set("usage.memory_frame_chars", "2000")
    huge = daemon.memory.write_fact("", "heron " + "x" * 9000)
    assert huge["id"] not in _frame(daemon, "hello")
    assert len(_recall(daemon, "heron")) <= 2100
