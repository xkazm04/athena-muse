"""The page of its own that a project added from a folder has (ADR 0240): which one stands, what it was given,
and what a press in it leads to."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase

FRONT_BYTES_MAX = 500_000  # one page, its fonts and pictures with it
FRONT_PATHS_MAX = 60  # paths one page may declare
FRONT_FILES_MAX = 400  # files it is given
FRONT_READ_MAX = 4_194_304  # bytes of them together: 4 MB

#: Which of the two a project opens on: its own page, or the work view (the plan and the runs).
FrontFirst = Literal["page", "work"]
#: What a page may ask the window to open. It changes nothing by asking.
FrontKind = Literal["run", "goal", "work"]


class FrontVersion(TypedDict):
    n: int
    by: str  # the connected app that put it there, by the name the person gave it
    made: str  # ISO 8601 UTC
    back_to: NotRequired[int]  # it is this earlier one, taken back


class FrontLeft(TypedDict):
    """A file the page names and was not given."""

    path: str
    why: str
    why_code: Phrase


class FrontView(TypedDict):
    """GET /spaces/{id}/front. Without `version` the project shows its work view, as before."""

    space_id: str
    first: FrontFirst
    version: NotRequired[FrontVersion]  # the one that stands
    before: NotRequired[FrontVersion]  # the one "Take the one before" brings; omitted: there is none
    taken_off: NotRequired[FrontVersion]  # none stands because this one was taken off: it can be put back


class FrontShowBody(TypedDict):
    """POST /spaces/{id}/front/show: a ticket for one look at the page that stands."""

    look: Literal["dark", "light"]
    calm: NotRequired[Literal[True]]  # the person wants nothing to move


class FrontTicket(TypedDict):
    ticket: str  # opens the page once, within 30 seconds (`page_shown`)
    n: int  # the version it shows
    stamp: str  # what it was given, as one word
    files: int  # how many files that is
    left_out: NotRequired[list[FrontLeft]]  # at most 20; omitted when there are none
    left_out_n: NotRequired[int]  # all of them, when they are more than are listed
    #: Nothing of the project could be read (its folder is not there): the page opens without its files.
    problem: NotRequired[str]
    problem_code: NotRequired[Phrase]


class FrontStamp(TypedDict):
    """GET /spaces/{id}/front/stamp: what the page would be given now. Another word than the one on its ticket
    means that there is something new to show."""

    n: int
    stamp: str


class FrontBackBody(TypedDict):
    """POST /spaces/{id}/front/back: an earlier page stands again. Without `n` the one before; 0 takes the
    page off, and the project shows its work view."""

    n: NotRequired[int]


class FrontFirstBody(TypedDict):
    """POST /spaces/{id}/front/first"""

    first: FrontFirst


class FrontLeads(TypedDict):
    """GET /spaces/{id}/front/leads?kind=run&id=...: where a press in the page leads. `card`: the signature
    that waits for that run; `run` and `goal`: its place in the work view."""

    kind: Literal["card", "run", "goal", "work"]
    id: str  # "" for the work view
