"""Shared by the tests of the shaping conversation (`athena.sketching`): an invented errand with places of its
own, shaped by a design that keeps its sketch in memory, and a stand-in model that plays set rounds."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any, ClassVar

from athena.app import Daemon
from athena.contracts import EngineId, Probe, Sketch, SketchOp, Surface
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.sketching.design import SketchDesign
from athena.sketching.rubric import Rubric
from athena.sketching.sketch import empty
from athena.turn import run_turn

KINDS = ("step", "app", "source", "gate", "output", "never")
_USUAL = {
    "need": "step",
    "apps": "app",
    "steps": "step",
    "hand": "gate",
    "output": "output",
    "never": "never",
}
#: Six places; any kind may stand in any of them, the usual one first.
ERRAND = Rubric(
    places=tuple(_USUAL),
    required={"need": 1, "apps": 1, "steps": 0.5, "hand": 1, "output": 1, "never": 0.5},
    meaning={
        "need": "the errand, in the person's own words",
        "apps": "where it happens",
        "steps": "the order it goes in",
        "hand": "what waits for the person",
        "output": "what the person gets at the end",
        "never": "what must never be done",
    },
    kinds=KINDS,
    allowed={place: (usual, *(k for k in KINDS if k != usual)) for place, usual in _USUAL.items()},
)
NEED = (
    "Each month I check the after-school club's invoice against the days my kids actually went "
    "(the school portal has attendance) and dispute the extra days."
)


class Errand:
    """One shaping conversation, kept in memory between its turns."""

    def __init__(self, daemon: Daemon) -> None:
        self.daemon = daemon
        self.space: str = daemon.spaces.create({"name": "The club"})["id"]
        self.sketch: Sketch = empty()
        self.asked: dict[str, int] = {}

    def run(self, engine: Any, text: str = NEED, *, picked: bool = False) -> list[dict[str, Any]]:
        design = _Turn(self)
        return list(run_turn(self.daemon, engine, text, self.space, design=design, picked=picked))


class _Turn(SketchDesign):
    """A turn over an `Errand`: what a reply that counts changed goes back to it."""

    surface: ClassVar[Surface] = "twin"
    rules: ClassVar[str] = "## Drawing the errand with the person"
    subject: ClassVar[str] = "the person's errand"

    def __init__(self, errand: Errand) -> None:
        super().__init__(errand.daemon, ERRAND, errand.sketch, NEED, errand.space, asked=errand.asked)
        self.errand = errand

    def settle(self) -> list[dict[str, Any]]:
        self.errand.sketch, self.errand.asked = self.sketch, self.asked_after()
        cov = self.rubric.coverage(self.sketch, self.skipped)
        return [{"type": "coverage", "coverage": cov, "agreed": self.rubric.agreed(cov)}]


class Stage:
    """A stand-in model: one round per call (words, then calls); past the last, silence. It keeps what its
    last call was sent."""

    id: EngineId = "scripted"
    model = "stage"
    simulated = True
    cost_estimated = False

    def __init__(self, *rounds: tuple[str, list[ToolCall]], fail_at: int = 0) -> None:
        self.rounds = list(rounds)
        self.fail_at = fail_at
        self.calls = 0
        self.tools: list[str] = []
        self.system = ""
        self.results: list[str] = []

    def probe(self) -> Probe:
        return {"ok": True}

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.calls += 1
        self.tools = [t["function"]["name"] for t in tools]
        self.system = str(messages[0]["content"])
        self.results = [str(m["content"]) for m in messages if m.get("role") == "tool"]
        if self.calls == self.fail_at:
            raise EngineError("Claude Code stopped")
        if self.calls <= len(self.rounds):
            text, calls = self.rounds[self.calls - 1]
            if text:
                yield TextDelta(text)
            yield from calls
        yield Usage(input_tokens=10, output_tokens=5)


def draws(n: int, slot: str, kind: str, label: str, **more: str) -> ToolCall:
    """A call that adds one node."""
    return ToolCall(f"c{n}", "sketch", {"op": "add", "slot": slot, "kind": kind, "label": label, **more})


def asks(n: int, slot: str, text: str = "Where does it happen?", answers: str = "A | B") -> ToolCall:
    return ToolCall(f"c{n}", "ask", {"slot": slot, "text": text, "suggestions": answers})


def of(events: list[dict[str, Any]], kind: str) -> list[dict[str, Any]]:
    return [e for e in events if e["type"] == kind]


def drawn(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The nodes a turn added or changed, in order."""
    ops: list[SketchOp] = [op for e in of(events, "sketch") for op in e["ops"]]
    return [dict(op["node"]) for op in ops]
