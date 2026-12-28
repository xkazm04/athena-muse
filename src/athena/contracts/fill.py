"""What goes into a project's page before anybody has written in it."""

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase

FillPartState = Literal["waiting", "working", "filled", "drafted", "ask", "failed", "stopped"]


#: The first values that leave a signed figure not known.
class FillAsk(TypedDict):
    value: str
    label: str
    by: list[Literal["type", "file"]]


class FillPart(TypedDict):
    kind: str
    state: FillPartState
    lines: int
    assumed: int
    reason_code: NotRequired[Phrase]


class Fill(TypedDict):
    space_id: str
    state: Literal["running", "done", "stopped", "undone"]
    parts: list[FillPart]
    asks: list[FillAsk]
    change: NotRequired[int]
    started: str
    ended: NotRequired[str]
    cost_usd: NotRequired[float]
    simulated: NotRequired[bool]
