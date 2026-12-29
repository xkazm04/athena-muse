"""What she did with her memory by herself, once a day (ADR 0180)."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

#: How often she asks a model for it in one day, at most. Settings says the number beside the switch.
TIDY_CALLS_A_DAY = 6
#: The days with something in them that the page shows, the last first.
TIDY_DAYS_SHOWN = 14

#: `kept`: a fact out of what was said; `changed`: a fact another one took the place of; `ended`: one that
#: holds no more, with nothing in its place; `joined`: two that said the same.
TidiedWhat = Literal["kept", "changed", "ended", "joined"]


class TidiedSaid(TypedDict):
    """The exchange a line comes from: the person's words on one line."""

    id: str
    line: str
    created: str


class TidiedLine(TypedDict):
    id: str
    what: TidiedWhat
    line: str  # the fact that stands; for `ended`, the one that does not any more
    was: NotRequired[str]  # `changed`: what held before; `joined`: the one that went into it
    always: NotRequired[Literal[True]]
    said: NotRequired[TidiedSaid]  # omitted for `joined`, and once that exchange is not kept any more
    undone: NotRequired[Literal[True]]  # the person took it back


class TidiedDay(TypedDict):
    day: str  # the person's day, YYYY-MM-DD
    lines: list[TidiedLine]


class TidiedOlder(TypedDict):
    """The exchanges from before she began to do this: how many she has gone over, of how many."""

    read: int
    of: int


class TidiedPage(TypedDict):
    """GET /spaces/{id}/tidied: exactly this space's, core's under `core`."""

    on: bool  # the setting `memory_tidy`
    days: list[TidiedDay]
    older: NotRequired[TidiedOlder]  # while some of them are left


class TidiedUndone(TypedDict):
    """POST /spaces/{id}/tidied/{line_id}/undo answers one line, 409 when it was changed since;
    POST /spaces/{id}/tidied/days/{day}/undo a whole day. `stayed`: the lines left as they are because they
    were changed since."""

    undone: int
    stayed: int
