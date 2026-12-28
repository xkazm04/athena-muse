"""What goes into a project's page before anybody has written in it."""

from typing import Any, Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase

FillPartState = Literal["waiting", "working", "filled", "drafted", "ask", "failed", "stopped"]


#: The first values that leave a signed figure not known.
class FillAsk(TypedDict):
    value: str
    label: str
    by: list[Literal["type", "file"]]


#: What the person said, by the place `OwnSource.at` names ("t3.2").
class FillSaid(TypedDict):
    at: str
    words: str  # as they said it
    asked: NotRequired[str]  # what she had asked


#: What others rely on, or what a file says otherwise than the person: it does not stand on the page before
#: they say so themselves.
class FillSure(TypedDict):
    record: str  # "kind:key"
    field: str
    says: Any
    origin: str  # "person", "file:fil_..."
    at: NotRequired[str]  # the line of the talk, or the place in the file
    why: Literal["relied", "differs"]
    name: str  # what the record is called
    label: str  # what the field is called
    now: NotRequired[Any]  # what stands there, when it says something else
    file: NotRequired[str]  # the name of the file


#: Their answer to one of them.
class FillSureBody(TypedDict):
    record: str
    field: str
    origin: str
    take: bool  # it is so: it stands as their word; False: it does not go in, and is asked no more


class FillPart(TypedDict):
    kind: str  # `value`: what holds for the whole project
    state: FillPartState
    lines: int
    assumed: int  # of them, how many hold a draft of hers
    read: NotRequired[int]  # of them, how many hold something read in a file
    reason_code: NotRequired[Phrase]


class Fill(TypedDict):
    space_id: str
    state: Literal["running", "done", "stopped", "undone"]
    parts: list[FillPart]
    asks: list[FillAsk]
    sure: NotRequired[list[FillSure]]
    said: NotRequired[list[FillSaid]]
    reason_code: NotRequired[Phrase]  # why it ended early, or what was not read
    change: NotRequired[int]
    started: str
    ended: NotRequired[str]
    cost_usd: NotRequired[float]
    simulated: NotRequired[bool]
