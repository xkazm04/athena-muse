"""Shared by the tests of her readings and her journal (ADR NEXT-sp): an engine that is no stand-in, answers
what a test gives it and can do something while it is asked."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from typing import Any

import pytest

from athena.app import Daemon
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.memory import Source

READ: dict[str, Any] = {
    "category": "Home",
    "stand": "Two flats are left to see.",
    "steps": [{"text": "The bank's offer", "state": "done", "seen": "the bank answered on Monday"}],
}


class Model:
    """Answers each call with the next of `answers`, and the last one from then on."""

    id = "local"
    model = "test"
    simulated = False
    cost_estimated = False

    def __init__(self, *answers: dict[str, Any] | str | EngineError) -> None:
        self.answers = list(answers) or [READ]
        self.sent: list[list[dict[str, Any]]] = []
        self.meanwhile: Callable[[], object] = lambda: None

    def probe(self) -> dict[str, Any]:
        return {"ok": True}

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        assert tools == []
        self.sent.append(messages)
        self.meanwhile()
        now = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        if isinstance(now, EngineError):
            raise now
        yield TextDelta(now if isinstance(now, str) else json.dumps(now, ensure_ascii=False))

    def system(self, call: int = -1) -> str:
        return str(self.sent[call][0]["content"])

    def user(self, call: int = -1) -> str:
        return str(self.sent[call][1]["content"])


def runs_on(monkeypatch: pytest.MonkeyPatch, engine: Any) -> None:
    """Every project, and she outside them, works on this engine."""
    monkeypatch.setattr("athena.portfolio.ask.engine_for", lambda _daemon, _space_id: engine)


def flat(daemon: Daemon, name: str = "Flat") -> str:
    """A project with something to read: a brief, a fact, and an exchange."""
    space_id: str = daemon.spaces.create({"name": name, "brief": "Find a flat for two."})["id"]
    daemon.memory.write_fact(space_id, "The bank answered on Monday", source=Source(by="person"))
    asked = daemon.conversation.append(space_id, "person", "Two flats are left to see this week.")
    daemon.conversation.append(space_id, "athena", "I will watch both of them.", answers=asked["id"])
    return space_id
