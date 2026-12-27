"""Group `home`: everything at one moment, for the page the window opens on (GET /home)."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase
from athena.contracts.routines import SkipReason

#: What Home lists of each kind at most; the totals beside the lists count all of it.
HOME_WAITS_MAX = 12
HOME_MARKS_MAX = 12
#: How many days of work `days` goes back, today with them.
HOME_DAYS = 84
#: How far `next` looks ahead, and how far back `done` goes at most.
HOME_NEXT_DAYS = 7
HOME_BACK_DAYS = 28
#: Her question's options that come along, and the longest title.
HOME_OPTIONS_MAX = 4
HOME_TITLE_MAX = 160

#: What waits on the person, the most urgent kind first. It is the one order of urgency for everything
#: that ranks: the daemon sorts by it, and a window never sorts again.
HomeWaitKind = Literal[
    "draft",  # a twin's message or note, held for a signature
    "card",  # anything else that waits for a signature
    "unknown",  # an action that may have happened: nobody heard whether it went
    "ask",  # a question of hers that is open, in a need or a project
    "overdue",  # a request or a promise past its due time
    "blocked",  # a routine that goes on only when the person does something (`reason`)
    "failing",  # a routine whose newest finished run failed
    "found",  # what schedules found or saw change, and nobody has looked at (`n`)
]

#: What stands on the line of time. The first group is hers, the second the person's own.
HomeMarkKind = Literal[
    "found",  # a schedule found something new, or saw a figure change (`n`)
    "answered",  # she answered, or finished a page (`n`: how many answers)
    "worked",  # a run on a goal of an open-ended project came to its end (`how`)
    "sent",  # a twin sent something by itself, inside the person's rules (`n`)
    "failed",  # a routine's run failed, or read nothing
    "answering",  # she is answering there right now
    "working",  # a run on a goal is going
    "looking",  # a routine is running
    "looks",  # a routine runs next
    "night",  # a night's work can begin (`n`: how many goals it would take)
    "signed",  # the person signed it, and it was done
    "event",  # an event the project knows begins
    "due",  # a request or a promise comes due
    "forgets",  # a need that was not kept is forgotten
]

#: How a run on a goal ended: it waits for the signature, it is in, it failed, or it was stopped.
HomeHow = Literal["review", "done", "failed", "stopped"]


class HomeOption(TypedDict):
    id: str
    label: str


class HomeWait(TypedDict):
    """One thing that waits on the person. What it is stands in `kind`; the window words it."""

    kind: HomeWaitKind
    space_id: str
    ref: str  # the card, receipt, turn, record or routine it is about; the project's id for `found`
    #: Its own name, at most HOME_TITLE_MAX characters: a card's label, her question, what was asked or
    #: promised, a routine's name. "" for `found`. Never a message's body.
    title: str
    title_code: NotRequired[Phrase]  # the same in the app's language, where the app wrote it
    since: NotRequired[str]  # when it began to wait: filed, asked, due, run or found
    n: NotRequired[int]  # how many, where several are told as one
    reason: NotRequired[SkipReason]  # why a routine is blocked, so the window can say where to end it
    tried: NotRequired[bool]  # signing it tries a second time: it may have happened already
    options: NotRequired[list[HomeOption]]  # the options of her question, at most HOME_OPTIONS_MAX


class HomeMark(TypedDict):
    """One thing on the line of time: it happened, it is going on, or it comes."""

    kind: HomeMarkKind
    space_id: str
    at: str  # when it ended, began, or comes
    title: str  # as HomeWait's: a routine's name, a goal, what was asked, what was signed
    title_code: NotRequired[Phrase]
    n: NotRequired[int]
    how: NotRequired[HomeHow]
    night: NotRequired[bool]  # a night's work, not something the person started


class HomeDays(TypedDict):
    """How much was done in each project on each day: what was said, kept, run and signed there."""

    until: str  # the last day, YYYY-MM-DD on this computer's clock; HOME_DAYS of them, this one with them
    #: By project: `[days before until, how much]`, the oldest first. A day without anything is left out, and
    #: so is a project without a day. Core is "".
    spaces: dict[str, list[list[int]]]


class HomeView(TypedDict):
    """GET /home?since=<ISO 8601>: everything at one moment, read together.

    `since` is the last moment the person was here, as the window knows it: what `done` tells came after it.
    Omitted, it is the beginning of this day. Needs that are not kept yet are in it like projects."""

    at: str
    since: str  # what `done` goes back to: as asked, at most HOME_BACK_DAYS before `at`
    waits: list[HomeWait]  # by the order of HomeWaitKind, the longest waiting first within a kind
    waits_total: int
    done: list[HomeMark]  # newest first
    done_total: int
    going: list[HomeMark]  # the newest first; all of it
    next: list[HomeMark]  # the soonest first
    next_total: int
    days: HomeDays
    first: NotRequired[str]  # when the first of all this began; omitted while there is nothing
