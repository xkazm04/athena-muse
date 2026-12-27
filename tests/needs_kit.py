"""A need worked by several threads: an outline and an engine that fills it."""

from __future__ import annotations

import json
import re
import threading
import time
from collections.abc import Iterator
from typing import Any

from athena import turn
from athena.app import Daemon
from athena.engine import TextDelta, ToolCall, Usage
from athena.needs import lifecycle

TRIP = "Plan two weeks in Japan in April for us and our two kids, aged 7 and 10."


SHAPE = {
    "asks": [
        {
            "id": "pace",
            "ask": "How packed should the days be?",
            "options": [{"id": "slow", "label": "Slow"}, {"id": "full", "label": "Full"}],
        }
    ],
    "recurrence": "one_off",
    "horizon": "months",
}


OUTLINE = {
    "slots": [
        {
            "kind": "timeline",
            "title": "The route",
            "holds": "Where you sleep each night",
            "lines": 5,
            "variant": "route",
        },
        {"kind": "checklist", "title": "Book first", "holds": "What sells out before April", "lines": 3},
    ],
    "character": {"preset": "journey", "hue": 200, "why": "A trip reads as a route, warm and unhurried."},
}


ROUTE = {"steps": [{"when": "Days 1-4", "text": "Tokyo"}, {"when": "Days 5-8", "text": "Kyoto"}]}


BOOK = {"items": [{"text": "Flights"}, {"text": "Ryokan in Hakone"}, {"text": "Ghibli Museum tickets"}]}


_FILL = re.compile(r"Fill the (\w+) “(.+)” now\.")


class Threaded:
    """A scripted engine that can make a call with no tools: the outline and each part answer from a table,
    by the frame they are sent; the talk plays its rounds."""

    id = "scripted"
    model = "scripted"
    simulated = True
    cost_estimated = False

    def __init__(self, outline: Any = OUTLINE, parts: dict[str, Any] | None = None, *talk: Any) -> None:
        self.outline = outline
        self.parts = parts if parts is not None else {"The route": ROUTE, "Book first": BOOK}
        self.talk = list(talk) or [
            [TextDelta("Two weeks fit Tokyo, Kyoto and Hakone."), ToolCall("c1", "shape_need", SHAPE)],
            "  ",
        ]
        self.sent: list[tuple[str, list[dict[str, Any]], list[str]]] = []
        self.live = 0
        self.most = 0
        self._lock = threading.Lock()
        self.cost: float | None = None

    def _usage(self) -> Usage:
        return Usage(1, 1, self.cost)

    def plain(self, messages: list[dict[str, Any]]) -> Iterator[TextDelta | Usage]:
        system = messages[0]["content"]
        with self._lock:
            self.live += 1
            self.most = max(self.most, self.live)
        try:
            if system.startswith("You plan the page"):
                self.sent.append(("outline", messages, []))
                answer = self.outline
            else:
                found = _FILL.search(messages[-1]["content"])
                assert found is not None
                self.sent.append((found.group(2), messages, []))
                answer = self.parts[found.group(2)]
                time.sleep(0.02)  # long enough for the parts to overlap
            if isinstance(answer, Exception):
                raise answer
            if callable(answer):
                answer = answer()
            yield TextDelta(answer if isinstance(answer, str) else json.dumps(answer))
            yield self._usage()
        finally:
            with self._lock:
                self.live -= 1

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.sent.append(("talk", [dict(m) for m in messages], [t["function"]["name"] for t in tools]))
        step = self.talk.pop(0) if self.talk else ""
        if isinstance(step, Exception):
            raise step
        if isinstance(step, str):
            yield TextDelta(step)
        else:
            yield from step
        yield self._usage()

    def probe(self) -> Any:
        return {"ok": True}


def _turn(
    daemon: Daemon, engine: Any, text: str = TRIP, need: str | None = None, **extra: Any
) -> tuple[str, list[dict[str, Any]]]:
    need = need or lifecycle.start(daemon, text)["id"]
    return need, list(turn.run_turn(daemon, engine, text, need, **extra))


def _of(events: list[dict[str, Any]], kind: str) -> list[dict[str, Any]]:
    return [e for e in events if e["type"] == kind]


class Engine:
    """One scripted round per model call, keeping what it was sent."""

    id = "scripted"
    model = "scripted"
    simulated = True
    cost_estimated = False

    def __init__(self, *rounds: str | list[ToolCall]) -> None:
        self.rounds = list(rounds)
        self.sent: list[tuple[list[dict[str, Any]], list[str]]] = []

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.sent.append(([dict(m) for m in messages], [t["function"]["name"] for t in tools]))
        step = self.rounds.pop(0) if self.rounds else "Done."
        if isinstance(step, str):
            yield TextDelta(step)
        else:
            yield from step
        yield Usage(input_tokens=1, output_tokens=1)

    def probe(self) -> Any:
        return {"ok": True}
