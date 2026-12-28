"""Group `automation`: the sketch a shaping conversation draws, and the words it may hold (ADR 0010)."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

Slot = Literal["need", "apps", "inputs", "steps", "hand", "output", "never"]
SketchKind = Literal["source", "app", "step", "gate", "output", "never"]
NodeOrigin = Literal["you", "athena"]
SketchOpName = Literal["add", "change", "remove", "link"]

FOLLOW_UPS_MAX = 2  # questions per slot after the first
SKETCH_NODES_MAX = 60
LABEL_MAX = 80  # a node's label and a suggested answer
DETAIL_MAX = 240  # a node's optional second line
ASK_TEXT_MAX = 240  # one question, shown whole on the stage
SUGGESTIONS_MIN = 2
SUGGESTIONS_MAX = 4
NEED_MAX = 2000

# The sketch is the person's picture of what is being set up. Coverage is computed from it, never claimed by
# a model.

CoverageValue = float | Literal["skipped"]  # 0, 0.5 or 1; "skipped" = left open with a stated default


class SketchNode(TypedDict):
    id: str
    kind: SketchKind
    slot: Slot
    label: str  # <= LABEL_MAX
    origin: NodeOrigin  # "you": the person's own words, confirmed when added; "athena": a proposal
    confirmed: bool
    detail: NotRequired[str]
    quote: NotRequired[str]  # on the person's nodes: their own words it was drawn from, verbatim


# `from` is a Python keyword, so this one is spelled the functional way.
SketchEdge = TypedDict("SketchEdge", {"from": str, "to": str})


class Sketch(TypedDict):
    nodes: list[SketchNode]
    edges: list[SketchEdge]


class SketchOp(TypedDict):
    """One change to the sketch, as applied. `add` and `change` carry the whole node after the change;
    `remove` carries the node or the edge removed; `link` carries the edge."""

    op: SketchOpName
    node: NotRequired[SketchNode]
    edge: NotRequired[SketchEdge]


class Ask(TypedDict):
    slot: Slot
    text: str
    suggestions: list[str]
    follow_up: int  # 0 for the first question on a slot, up to FOLLOW_UPS_MAX
