"""ADR NEXT-uk: Athena opens the field and learns what came of it. Nobody else opens it: no app, no outside
agent, no host, and not she when the turn read something from outside."""

from __future__ import annotations

from typing import Any

import pytest
from starlette.testclient import TestClient

from agents_kit import connect, names, project, rpc
from athena import mcp, turn
from athena.app import Daemon
from athena.engine import ToolCall
from athena.memory import Source
from keys_kit import MARK, MODEL, OPENAI, answers
from links_kit import Engine, linked, post, use
from taint_kit import live, waiting

ASK = {"provider": "anthropic", "kind": "model"}


@pytest.fixture
def window(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    """A window that listens."""
    out: list[Any] = []
    monkeypatch.setattr(daemon.events, "heard", lambda: True)
    daemon.events.listen(lambda e: out.append(e) if e["type"] == "keys" else None)
    return out


def call(daemon: Daemon, source: Source, space: str = "", **args: Any) -> Any:
    return turn.dispatch(daemon, space, ToolCall("k1", "ask_for_key", args or ASK), source=source)


def test_a_clean_turn_of_hers_opens_the_field(client: TestClient, daemon: Daemon, window: list[Any]) -> None:
    with live() as source:
        done = call(daemon, source)
    assert done.result.startswith("The field is shown.") and not done.refused and done.card is None
    assert window == [{"type": "keys"}]
    assert client.get("/keys").json()["asked"] == ASK


def test_a_turn_that_read_from_outside_opens_nothing(daemon: Daemon, window: list[Any]) -> None:
    with live() as source:
        turn.dispatch(daemon, "", ToolCall("a1", "no_such_tool", {}), source=source)
        done = call(daemon, source)
    assert done.refused and "/key-add" in done.result
    assert window == [] and daemon.keydesk.asked() is None and waiting(daemon) == []


def test_nobody_else_opens_it(client: TestClient, daemon: Daemon, window: list[Any]) -> None:
    space = project(daemon)
    agent = connect(client, space)["token"]
    assert "ask_for_key" not in names(client, agent)
    asked = {"name": "ask_for_key", "arguments": ASK}
    assert "result" not in (got := rpc(client, agent, "tools/call", asked).json()) or got["result"]["isError"]
    _, host = linked(client, daemon)
    listed = post(client, host, "tools/list").json()["result"]["tools"]
    assert "ask_for_key" not in [t["name"] for t in listed]
    got = post(client, host, "tools/call", asked).json()
    assert "result" not in got or got["result"]["isError"]
    offered = [t["function"]["name"] for t in mcp.chat_tools(daemon, space, hers=False)]
    assert "ask_for_key" not in offered
    # a lease of hers whose turn is over
    assert call(daemon, Source(turn_id="turn_0000000000t9")).refused
    assert window == [] and daemon.keydesk.asked() is None


def test_with_no_window_there_is_no_field(daemon: Daemon) -> None:
    with live() as source:
        assert "no window is there" in call(daemon, source).result
    assert daemon.keydesk.asked() is None


@pytest.mark.usefixtures("window")
def test_there_is_no_field_for_a_key_nobody_has(daemon: Daemon) -> None:
    with live() as source:
        for args in ({"provider": "meta", "kind": "admin"}, {"provider": "acme", "kind": "model"}):
            assert call(daemon, source, **args).refused


def test_she_is_told_what_came_and_nothing_of_the_key(
    client: TestClient, daemon: Daemon, window: list[Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    space = daemon.spaces.create({"name": "Studio"})["id"]
    engine = use(monkeypatch, Engine())

    def told(space_id: str = space) -> str:
        assert client.post("/run", json={"text": "And now?", "space_id": space_id}).status_code == 200
        system: str = engine.prompts[-1][0]["content"]
        assert MARK not in str(engine.prompts)
        return system.partition("## The key you asked for\n")[2].partition("\n\n")[0]

    def ask() -> None:
        with live() as source:
            call(daemon, source, space)

    assert told() == ""
    assert "ask_for_key" in engine.tools[-1]
    ask()
    answers(daemon)
    client.post("/keys/model/anthropic", json={"key": MODEL})
    assert told().endswith("saved, and it works") and told("") == ""
    ask()
    answers(daemon, None)
    held = client.post("/keys/model/anthropic", json={"key": MODEL}).json()["held"]
    client.post("/keys/keep", json={"held": held})
    assert told().endswith("saved, but it could not be checked")
    ask()
    client.post("/keys/close")
    client.post("/keys/close")  # a field nobody asked for tells her nothing
    assert told().endswith("closed the field without a key")
    ask()
    answers(daemon, 401)
    client.post("/keys/model/anthropic", json={"key": MODEL})
    client.post("/keys/close")
    assert told().endswith("none was saved")
    ask()
    answers(daemon)
    client.post("/keys/model/openai", json={"key": OPENAI})
    assert told().endswith("Anthropic, model key: the person closed the field without a key")
