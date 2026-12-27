"""The conversation outside any project (ADR NEXT-pa): a few projects, an engine that answers what a test
gives it and keeps what it was sent, and the time pinned by hand."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.contracts import Focus, HandedPart, NudgePart, OpeningPart, Turn
from athena.engine import EngineError, TextDelta, ToolCall, Usage

#: What one round of an engine answers: words, or words, calls and a failure in order.
Round = str | list[str | ToolCall | EngineError]

T0 = datetime(2026, 12, 1, 12, 0, 0, tzinfo=UTC)


class Script:
    """An engine that answers each call with the next round it was given, `size` characters at a time, and
    keeps the messages it was sent and the tools it was offered. After the last round it says "Fine."."""

    id = "scripted"
    model = "test"
    simulated = True
    cost_estimated = False

    def __init__(self, *rounds: Round, size: int = 5) -> None:
        self.rounds = list(rounds)
        self.size = size
        self.sent: list[list[dict[str, Any]]] = []
        self.tools: list[list[dict[str, Any]]] = []

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.sent.append([dict(m) for m in messages])
        self.tools.append(tools)
        now = self.rounds.pop(0) if self.rounds else "Fine."
        for part in [now] if isinstance(now, str) else now:
            if isinstance(part, EngineError):
                raise part
            if isinstance(part, ToolCall):
                yield part
                continue
            for at in range(0, len(part), self.size):
                yield TextDelta(part[at : at + self.size])

    def probe(self) -> Any:
        return {"ok": True}

    def system(self, call: int = 0) -> str:
        """Her instructions, as that call held them."""
        return str(self.sent[call][0]["content"])


def say(daemon: Daemon, engine: Script, text: str, space: str = "", **options: Any) -> list[dict[str, Any]]:
    """One whole turn; answers its events. `options` are `turn.run_turn`'s."""
    return list(turn.run_turn(daemon, engine, text, space, **options))  # type: ignore[arg-type]


def shown(events: list[dict[str, Any]]) -> str:
    """The words a window drew."""
    return "".join(e["delta"] for e in events if e["type"] == "text")


def last(daemon: Daemon, space: str = "") -> tuple[Turn, Turn]:
    """The last exchange: what was asked and her reply."""
    asked, reply = daemon.conversation.list(space, 2)
    return asked, reply


def project(daemon: Daemon, name: str, **body: Any) -> str:
    return str(daemon.spaces.create({"name": name, **body})["id"])


def heard(monkeypatch: pytest.MonkeyPatch, daemon: Daemon) -> list[dict[str, Any]]:
    """The app events the daemon publishes from now on, as they come."""
    out: list[dict[str, Any]] = []
    monkeypatch.setattr(daemon.events, "publish", lambda event: out.append(dict(event)))
    return out


class Hands:
    """The wall clock, moved by hand: what a turn, a memory and `clock.now` read."""

    def __init__(self, at: datetime) -> None:
        self.at = at

    def later(self, **delta: float) -> datetime:
        self.at += timedelta(**delta)
        return self.at

    def now(self) -> datetime:
        return self.at

    def iso(self) -> str:
        return self.at.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def pin(monkeypatch: pytest.MonkeyPatch, at: datetime = T0) -> Hands:
    """The time stands still at `at` until the test moves it."""
    hands = Hands(at)
    monkeypatch.setattr("athena.clock.now", hands.now)
    for reads in ("athena.clock", "athena.conversation", "athena.memory"):
        monkeypatch.setattr(f"{reads}.now_iso", hands.iso)
    return hands


def opening(space_id: str, name: str) -> OpeningPart:
    """What she says first, naming a project: the day's opening."""
    line = f"{name}: 1 thing waits for your signature."
    return {"kind": "opening", "lines": [{"line": "Good morning."}, {"line": line, "space_id": space_id}]}


def nudge(space_id: str, name: str) -> NudgePart:
    line = f"{name} has been quiet for 6 days. Shall we look at it?"
    return {"kind": "nudge", "why": "silent", "line": line, "space_id": space_id}


def handed(space_id: str, name: str) -> HandedPart:
    return {
        "kind": "handed",
        "line": f"{name} finished what you handed over.",
        "space_id": space_id,
        "ok": True,
    }


ABOUT_FREE: Focus = {"kind": "free"}
ABOUT_ALL: Focus = {"kind": "projects"}


def about(space_id: str) -> Focus:
    return {"kind": "project", "space_id": space_id}
