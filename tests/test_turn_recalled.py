"""A remembered answer is shown before it is used (ADR 0048): a chat turn says which memories went into
her instructions (`recalled`) before her reply streams, and keeps them in its parts; a turn may leave
memories out by id ("not this one"), and their words then reach the engine nowhere: not in her
instructions, not through her recall tool in that turn, not through that turn's MCP lease."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import turn
from athena.app import Daemon
from athena.contracts import RECALL_EXCLUDE_MAX, ROUTES
from athena.engine import TextDelta, ToolCall, Usage


class Engine:
    """Answers each call in turn: a reply's words, or a tool call (then the words of the next call).
    Keeps every message list it was sent."""

    id = "scripted"
    model = "test"
    simulated = True
    cost_estimated = False

    def __init__(self, *rounds: str | ToolCall) -> None:
        self.rounds = list(rounds) or ["Noted."]
        self.sent: list[list[dict[str, Any]]] = []

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.sent.append([dict(m) for m in messages])
        step = self.rounds.pop(0) if self.rounds else "Done."
        if isinstance(step, ToolCall):
            yield step
        else:
            yield TextDelta(step)
        yield Usage(input_tokens=1, output_tokens=1)

    def probe(self) -> Any:
        return {"ok": True}

    def everything(self) -> str:
        """Every word the engine was sent, in every call of the turn."""
        return json.dumps(self.sent)


def run(daemon: Daemon, engine: Engine, text: str, space: str, exclude: Any = None) -> list[dict[str, Any]]:
    return list(turn.run_turn(daemon, engine, text, space, exclude=exclude))  # type: ignore[arg-type]


@pytest.fixture
def space(daemon: Daemon) -> str:
    made = daemon.spaces.create({"name": "Garden"})["id"]
    return str(made)


def test_the_memories_in_her_instructions_are_said_before_her_reply(daemon: Daemon, space: str) -> None:
    fact = daemon.memory.add(space, "The garden beds face south")
    episode = daemon.memory.append_episode(space, "Person: which seeds?\nAthena: Basil seeds for the beds")
    core = daemon.memory.add("", "The person waters at dawn")  # core's facts come in (ADR 0038)
    engine = Engine("They face south.")
    events = run(daemon, engine, "what about the beds, the seeds and dawn", space)

    assert [e["type"] for e in events][:3] == ["start", "recalled", "text"]
    items = events[1]["items"]
    by_id = {i["id"]: i for i in items}
    assert by_id[fact["id"]] == {
        "id": fact["id"],
        "line": "The garden beds face south",
        "kind": "fact",
        "space_id": space,
        "how": "kept",
        "by": "person",
    }
    assert by_id[episode["id"]]["how"] == "found" and by_id[episode["id"]]["kind"] == "episode"
    assert by_id[episode["id"]]["by"] == "athena"
    # every item is in her instructions, by id; nothing listed that she was not given
    system = str(engine.sent[0][0]["content"])
    assert all(f"[{i['id']}]" in system for i in items)
    assert (by_id[core["id"]]["space_id"], by_id[core["id"]]["how"]) == ("", "found")

    athena = daemon.conversation.list(space)[-1]
    first = athena["parts"][0]
    assert first["kind"] == "recalled" and first["items"] == items and isinstance(first["at_ms"], int)


def test_a_turn_with_nothing_remembered_says_nothing_of_it(daemon: Daemon, space: str) -> None:
    events = run(daemon, Engine("Hello."), "hello", space)
    assert "recalled" not in [e["type"] for e in events]
    assert all(p["kind"] != "recalled" for p in daemon.conversation.list(space)[-1]["parts"])


def test_a_memory_left_out_reaches_the_engine_nowhere_and_the_next_takes_its_place(
    daemon: Daemon, space: str
) -> None:
    daemon.settings.set("usage.memory_frame_chars", "2000")
    facts = [daemon.memory.add(space, f"Bed {n:02d} holds " + "tomatoes " * 21) for n in range(12)]
    secret = daemon.memory.add(space, "The spare key is under the blue pot")
    episode = daemon.memory.append_episode(space, "Person: the key?\nAthena: under the blue pot")
    engine = Engine("Fine.")
    events = run(daemon, engine, "where is the blue pot key", space, exclude=[secret["id"], episode["id"]])

    assert "under the blue pot" not in engine.everything()  # neither the fact nor the exchange
    listed = {i["id"] for i in events[1]["items"]}
    assert secret["id"] not in listed and episode["id"] not in listed
    kept = [i["id"] for i in events[1]["items"] if i["how"] == "kept"]
    # six fit in two thirds of the room, the left-out one's place taken by the next; then three older ones
    assert kept == [f["id"] for f in (*facts[6:], *facts[3:6])]
    # only for this turn: the next one has it again
    again = Engine("Fine.")
    run(daemon, again, "where is the blue pot key", space)
    assert "under the blue pot" in again.everything()


def test_her_recall_tool_does_not_find_a_memory_left_out_in_that_turn(daemon: Daemon, space: str) -> None:
    secret = daemon.memory.add(space, "The alarm code is kingfisher")
    other = daemon.memory.add(space, "The alarm is in the shed")
    engine = Engine(ToolCall("t1", "recall", {"query": "alarm code"}), "I cannot find it.")
    run(daemon, engine, "remind me", space, exclude=[secret["id"]])
    tool_answer = next(m for m in engine.sent[1] if m["role"] == "tool")
    assert "kingfisher" not in engine.everything()
    assert other["id"] in tool_answer["content"]  # what is not left out is still found


def test_a_turns_mcp_lease_leaves_out_what_its_turn_left_out(
    daemon: Daemon, client: TestClient, space: str
) -> None:
    secret = daemon.memory.add(space, "The alarm code is kingfisher")
    daemon.mcp_url = "http://127.0.0.1:9/mcp"
    lease = daemon.mcp.mint(space, tools=frozenset({"recall"}), hidden=frozenset({secret["id"]}))
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "recall", "arguments": {}}}
    body["params"]["arguments"] = {"query": "alarm code"}
    got = client.post("/mcp", json=body, headers={"Authorization": f"Bearer {lease.token}"})
    assert got.status_code == 200 and "kingfisher" not in got.text
    plain = daemon.mcp.mint(space, tools=frozenset({"recall"}))
    got = client.post("/mcp", json=body, headers={"Authorization": f"Bearer {plain.token}"})
    assert "kingfisher" in got.text


def test_the_run_route_takes_the_memories_to_leave_out(
    client: TestClient, daemon: Daemon, space: str
) -> None:
    secret = daemon.memory.add(space, "The spare key is under the blue pot")
    kept = daemon.memory.add(space, "The gate sticks in the rain")
    r = client.post(
        ROUTES["run"], json={"text": "the key and the gate", "space_id": space, "exclude": [secret["id"]]}
    )
    assert r.status_code == 200, r.text
    events = [json.loads(line) for line in r.text.splitlines() if line]
    (recalled,) = [e for e in events if e["type"] == "recalled"]
    assert [i["id"] for i in recalled["items"]] == [kept["id"]]

    for bad, said in (
        ("one id", "list of memory ids"),
        ([1], "list of memory ids"),
        ([f"mem_{n:012x}" for n in range(RECALL_EXCLUDE_MAX + 1)], f"at most {RECALL_EXCLUDE_MAX}"),
    ):
        refused = client.post(ROUTES["run"], json={"text": "hi", "space_id": space, "exclude": bad})
        assert refused.status_code == 400 and said in refused.json()["reason"]
    assert daemon.conversation.list(space)[-1]["role"] == "athena"  # a refused turn stored nothing
