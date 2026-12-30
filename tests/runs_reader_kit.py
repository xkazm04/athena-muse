"""A stand-in for the project's own engine where it reads a run's work (`athena.runs.reading`)."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from typing import Any

from athena.engine import EngineError, TextDelta, ToolCall, Usage


@dataclass
class Reader:
    """The project's engine: what it says of each version, one after another, the last for all after it."""

    says: list[tuple[str, str]]
    seen: list[list[dict[str, Any]]] = field(default_factory=list)
    before: Callable[[], None] = lambda: None
    simulated: bool = False
    broken: bool = False
    id: str = "muse"
    model: str = "stand-in"
    cost_estimated: bool = False

    def probe(self) -> dict[str, Any]:
        return {"ok": True}

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        assert not tools
        self.before()
        if self.broken:
            raise EngineError("it is out")
        verdict, remarks = self.says[min(len(self.seen), len(self.says) - 1)]
        self.seen.append(messages)
        yield TextDelta(json.dumps({"verdict": verdict, "remarks": remarks}))
        yield Usage(input_tokens=10, output_tokens=1)
