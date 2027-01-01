"""Finished pieces that wait one on the other with something held against the first, and a reader that answers
what it is asked of all of them as one (`athena.runs.whole`)."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from typing import Any

import pytest

from athena.contracts import AgentRun
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.runs import reading
from puts_in_kit import Side
from runs_reader_kit import Reader

HELD = "a.txt says nothing."


class Whole(Reader):
    """Answers what it is asked of several pieces: a verdict and how each remark stands."""

    def __init__(self, *answers: dict[str, Any]) -> None:
        super().__init__([("accept", "")])
        self.answers = list(answers)
        self.during: Callable[[], object] = lambda: None

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.during()
        if self.broken:
            raise EngineError("it is out")
        said = self.answers[min(len(self.seen), len(self.answers) - 1)]
        self.seen.append(messages)
        yield TextDelta(json.dumps(said))
        yield Usage(input_tokens=10, output_tokens=1)


SETTLED = {"verdict": "accept", "remarks": "", "held": {"1": "settled"}}


def reads(monkeypatch: pytest.MonkeyPatch, *answers: dict[str, Any]) -> Whole:
    reader = Whole(*answers or (SETTLED,))
    monkeypatch.setattr(reading, "engine_for", lambda daemon, space_id: reader)
    return reader


def pile(side: Side, *names: str) -> list[AgentRun]:
    """Pieces one on the other, and something is held against the first."""
    runs = [side.build(name) for name in names]
    side.alter(runs[0], objections=[HELD], reading="open")
    return runs


def statuses(side: Side, runs: list[AgentRun]) -> list[str]:
    return [side.run(run)["status"] for run in runs]
