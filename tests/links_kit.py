"""Shared by the connected-app tests (spark llm-tooling-wiring): a link made through the route and signed
through the window's route, its token read from the seal as the bridge reads it, calls through its door,
and an engine a test drives."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from typing import Any, get_args

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import LinkTool
from athena.engine import TextDelta, ToolCall, Usage
from athena.links import sealed

ALL: list[LinkTool] = list(get_args(LinkTool))
#: What a test's engine answers: words, or tools it calls.
Step = str | ToolCall


class Engine:
    """Answers each round with the next step of `script` (its last words again when it runs out), keeps
    every prompt it was sent, and calls `during` while a round is open."""

    id = "scripted"
    model = "scripted"
    simulated = True
    cost_estimated = False

    def __init__(self, *script: Step, during: Callable[[], None] | None = None) -> None:
        self.script = list(script) or ["All quiet."]
        self.during = during
        self.prompts: list[list[dict[str, Any]]] = []
        self.tools: list[list[str]] = []

    def probe(self) -> dict[str, Any]:
        return {"ok": True}

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.prompts.append([dict(m) for m in messages])
        self.tools.append([t["function"]["name"] for t in tools])
        step = self.script.pop(0) if len(self.script) > 1 else self.script[0]
        if isinstance(step, ToolCall):
            yield step
        else:
            half = len(step) // 2
            yield TextDelta(step[:half])
            if self.during is not None:
                self.during()
            yield TextDelta(step[half:])
        yield Usage(input_tokens=1, output_tokens=1, cost_usd=None)


def use(monkeypatch: pytest.MonkeyPatch, engine: Any) -> Any:
    """Every ask runs on `engine`."""
    monkeypatch.setattr("athena.engine.for_daemon", lambda *_a, **_k: engine)
    return engine


def made(client: TestClient, label: str = "Claude", tools: Any = None, **body: Any) -> dict[str, Any]:
    """A link whose card still waits."""
    got = client.post("/links", json={"label": label, "tools": ALL if tools is None else tools, **body})
    assert got.status_code == 201, got.text
    link: dict[str, Any] = got.json()
    return link


def decide(client: TestClient, card_id: str, verdict: str = "approve") -> dict[str, Any]:
    got = client.post(f"/decisions/{card_id}", json={"verdict": verdict})
    assert got.status_code == 200, got.text
    card: dict[str, Any] = got.json()
    return card


def token_of(daemon: Daemon, link_id: str) -> str:
    kept = sealed.get(daemon.links.seal(), link_id)
    assert kept is not None
    return kept.token


def linked(client: TestClient, daemon: Daemon, label: str = "Claude", **body: Any) -> tuple[str, str]:
    """A signed link: its id and its token."""
    link = made(client, label, **body)
    decide(client, link["card_id"])
    return link["id"], token_of(daemon, link["id"])


def post(client: TestClient, token: str, method: str, params: dict[str, Any] | None = None) -> Any:
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}
    return client.post("/links/mcp", json=body, headers={"Authorization": f"Bearer {token}"})


def tool(client: TestClient, token: str, name: str, /, **arguments: Any) -> dict[str, Any]:
    got = post(client, token, "tools/call", {"name": name, "arguments": arguments})
    assert got.status_code == 200, got.text
    result: dict[str, Any] = got.json()["result"]
    # A host may give its model the structured part alone, so its words are always there too.
    assert "structuredContent" not in result or result["structuredContent"]["said"] == text(result)
    return result


def data(result: dict[str, Any]) -> dict[str, Any]:
    """The structured part without its words."""
    return {k: v for k, v in result["structuredContent"].items() if k != "said"}


def text(result: dict[str, Any]) -> str:
    said: str = result["content"][0]["text"]
    return said


def refusal(result: dict[str, Any]) -> str:
    assert result["isError"] is True and "structuredContent" not in result, json.dumps(result)
    return text(result)
