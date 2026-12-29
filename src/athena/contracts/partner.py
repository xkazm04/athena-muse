"""Group `partner`: the conversation outside any project, where the person talks with Athena all day: what
the talk is about, what she offers to begin, and the words she says first."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase
from athena.contracts.stream import TurnStamp

BEGIN_TEXT_MAX = 600  # the sentence a one-off page or a project would start from
HAND_TASK_MAX = 4000  # a task handed over to a project

#: What an exchange is about: just talking, all the projects, one project, or something new.
FocusKind = Literal["free", "projects", "project", "new"]
#: Why a project is closed to the conversation outside it: the person closed it, or it runs on a model on
#: this computer while that conversation does not (its words would leave the computer).
SightClosed = Literal["off", "local"]
#: What `begin` would open: a page that answers once and is forgotten, or a project's build-up.
BeginWhat = Literal["page", "project"]
#: Why she spoke first during the day: a project gone quiet, or a card that has waited.
NudgeWhy = Literal["silent", "waiting", "day"]


class Focus(TypedDict):
    kind: FocusKind
    space_id: NotRequired[str]  # with `project` only


class PartnerView(TypedDict):
    """GET /partner."""

    #: What the talk was last about, while that still holds (the setting partner_focus_minutes); omitted
    #: when nothing was said lately, or she was not sure.
    focus: NotRequired[Focus]
    opened_today: bool  # the day's opening was said


class FocusBody(TypedDict):
    """POST /partner/focus: the person says what an exchange was about. `turn_id` is either of its two
    turns; its memory moves with it. Answers her reply's Turn. 404 for a turn that is not in this
    conversation or a project closed to it, 409 while the reply still runs."""

    turn_id: str
    focus: Focus


class SightBody(TypedDict):
    """POST /spaces/{id}/partner-sight: whether the conversation outside the project may read it."""

    on: bool


class FocusEvent(TurnStamp):
    """A turn outside any project only: what she took it to be about, at most once, before her first
    words. Without it she was not sure, and the exchange stays between her and the person."""

    type: Literal["focus"]
    focus: Focus


class BeginEvent(TurnStamp):
    """A turn outside any project only: something new she offers to begin, before `done`; at most one a
    turn, the last. Nothing opens until the person presses it."""

    type: Literal["begin"]
    what: BeginWhat
    text: str  # what it starts from, in the person's own sense; at most BEGIN_TEXT_MAX


class BeginPart(TypedDict):
    """The `begin` event, kept with the turn."""

    kind: Literal["begin"]
    what: BeginWhat
    text: str
    at_ms: NotRequired[int]


class OpeningLine(TypedDict):
    """One line of the day's opening, computed by the daemon."""

    line: str
    line_code: Phrase
    space_id: NotRequired[str]  # the project it is about; omitted for a line about the day


class OpeningPart(TypedDict):
    """The day's opening: where the projects stand and what she would take up first. No model wrote it."""

    kind: Literal["opening"]
    lines: list[OpeningLine]
    at_ms: NotRequired[int]


class NudgePart(TypedDict):
    """One line she said first during the day. No model wrote it."""

    kind: Literal["nudge"]
    why: NudgeWhy
    line: str
    line_code: Phrase
    space_id: str
    at_ms: NotRequired[int]


class HandedPart(TypedDict):
    """What came of a task handed over to a project: the daemon's own words, never the project's."""

    kind: Literal["handed"]
    line: str
    line_code: Phrase
    space_id: str
    ok: bool  # its turn ran to its end
    at_ms: NotRequired[int]
