"""Group `conversation`: the lines every turn's stream is made of, whichever part of Athena streams it."""

from __future__ import annotations

from typing import Any, Literal, NotRequired, TypedDict

from athena.contracts.base import EngineId, ErrorWord, Phrase
from athena.contracts.trust import CATALOG, ActionName, Card, KeptMemory

# --- the turn stream (NDJSON, one object per line) ------------------------------------------------


class TurnStamp(TypedDict):
    """On every event of a turn's stream (ADR 0050): the turn it belongs to and its place in it, 1 for
    `start`. A window drawing a turn refuses an event of another turn, or one at or below the last
    `seq` it applied (`regions.turn_late`). The daemon always sends both; a window reads them as
    optional, so a recorded event without them still reads."""

    turn_id: str
    seq: int


class StartEvent(TurnStamp):
    type: Literal["start"]
    engine: EngineId
    simulated: bool


class TextEvent(TurnStamp):
    type: Literal["text"]
    delta: str


class ToolEvent(TurnStamp):
    type: Literal["tool"]
    name: ActionName
    label: str
    # `class` is a Python keyword; the wire key is "class" (see tool_event()).
    memory: NotRequired[KeptMemory]  # `remember`: what it kept, to be taken back with one press


class CardEvent(TurnStamp):
    type: Literal["card"]
    card: Card


class DoneEvent(TurnStamp):
    type: Literal["done"]
    waiting: bool
    cost_usd: NotRequired[float]


class ErrorEvent(TurnStamp):
    type: Literal["error"]
    error: ErrorWord
    reason: str
    reason_code: NotRequired[Phrase]


def tool_event(name: ActionName, label: str, memory: KeptMemory | None = None) -> dict[str, Any]:
    """The tool line of a turn stream: `{type, name, label, class}`, with `memory` on one that kept a fact."""
    event: dict[str, Any] = {"type": "tool", "name": name, "label": label, "class": CATALOG[name]}
    return event if memory is None else {**event, "memory": memory}
