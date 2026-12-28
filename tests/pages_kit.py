"""What the tests of a page of her own share: a project to ask about, and an engine that asks nobody."""

from __future__ import annotations

import threading
from collections.abc import Iterator
from typing import Any

from athena.app import Daemon
from athena.calls import Call
from athena.contracts import EngineId
from athena.engine import Probe, TextDelta, ToolCall, Usage
from athena.engine.cli import CallLimits, current_limits
from athena.spend import Budget

ACT = {"n": 1, "says": "Read 8 pages", "put": [{"kind": "exam", "key": "law", "fields": {"done": 8}}]}


def project(daemon: Daemon, name: str = "Exams") -> str:
    return daemon.spaces.create({"name": name})["id"]


class Fake:
    """An engine that answers with the model it was asked on, and keeps what it was sent and the limits it
    ran inside. Nothing leaves this computer."""

    simulated = False
    cost_estimated = True

    def __init__(self, id: EngineId = "claude_code", model: str = "haiku") -> None:
        self.id: EngineId = id
        self.model = model
        #: Shared with the copies made for a part of the work.
        self.sent: list[tuple[str, str, CallLimits]] = []

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        words = "\n".join(str(m["content"]) for m in messages)
        self.sent.append((self.model, words, current_limits()))
        yield TextDelta(f"{self.model}: {words}")
        yield Usage(100, 20, 0.02)

    def probe(self) -> Probe:
        raise AssertionError("nobody asks")


def call(daemon: Daemon, space: str, fake: Fake, cancel: threading.Event | None = None) -> Call:
    return Call(daemon, space, fake, Budget(space), CallLimits(timeout_s=900, cancel=cancel))


def surfaces(daemon: Daemon) -> list[str]:
    """What the calls so far were for, in their order."""
    return [str(r[0]) for r in daemon.store.query("SELECT surface FROM ledger ORDER BY id")]
