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

#: What waits on the person, the most urgent kind first.
HomeWaitKind = Literal[
    "overdue",  # a request or a promise past its due time
    "unknown",  # an action that may have happened: nobody heard whether it went
    "draft",  # a twin's message or note, held for a signature
    "card",  # anything else that waits for a signature
    "paper",  # a talk about a new project is over, and its paper waits for the signature
    "ask",  # a question of hers that is open, in a need or a project
    "blocked",  # a routine that goes on only when the person does something (`reason`)
    "failing",  # a routine whose newest finished run failed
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


class HomeOwed(TypedDict):
    """Who asked for something that has a day, or who promised it and to whom: the names the record has, each
    at most HOME_TITLE_MAX characters. The person themself is ""."""

    by: str
    to: NotRequired[str]  # only of a promise


class HomeWait(TypedDict):
    """One thing that waits on the person. What it is stands in `kind`; the window words it."""

    kind: HomeWaitKind
    space_id: str
    ref: str  # the card, receipt, build-up, turn, record or routine it is about
    #: Its own name, at most HOME_TITLE_MAX characters: a card's label, her question, what was asked or
    #: promised, a routine's name. Never a message's body.
    title: str
    title_code: NotRequired[Phrase]  # the same in the app's language, where the app wrote it
    since: NotRequired[str]  # when it began to wait: filed, asked, due or run
    #: The day it was due, YYYY-MM-DD, where only a day was given: `since` is then the end of that day, which
    #: is the next one's midnight.
    day: NotRequired[str]
    owed: NotRequired[HomeOwed]  # of what is overdue
    n: NotRequired[int]  # how many, where several are told as one
    reason: NotRequired[SkipReason]  # why a routine is blocked, so the window can say where to end it
    tried: NotRequired[bool]  # signing it tries a second time: it may have happened already
    options: NotRequired[list[HomeOption]]  # the options of her question, at most HOME_OPTIONS_MAX
    #: Her question's own id, for kind `ask`: what a pick names, `{ask: option}` in a turn's `answers`. There
    #: only where a pick is taken, which is in a need: in a project kept from one the answer is words.
    ask: NotRequired[str]


class HomeFind(TypedDict):
    """What the schedules of one project found or saw change, and nobody has looked at. It is news and waits
    on nobody, so no number of what waits counts it."""

    space_id: str
    n: int
    at: str  # when the newest of it came


class HomeMark(TypedDict):
    """One thing on the line of time: it happened, it is going on, or it comes."""

    kind: HomeMarkKind
    space_id: str
    at: str  # when it ended, began, or comes: in `next` never before the view's own `at`
    #: The day of an event or of what comes due, YYYY-MM-DD, where only a day was given and no hour: `at` is
    #: then the day's beginning for an event, and its end for what comes due.
    day: NotRequired[str]
    #: As HomeWait's: a routine's name, a twin's, a goal, what was asked, what was signed, a need's name for
    #: what she answers there. "" where a connected app asked: its words are not the person's.
    title: str
    #: What came of it, in its own words: how her answer begins, or what was found and its figure. Omitted
    #: where nothing says it. Of an answer never a draft, a quoted message, an address or a key.
    came: NotRequired[str]
    owed: NotRequired[HomeOwed]  # of what comes due
    title_code: NotRequired[Phrase]
    n: NotRequired[int]
    how: NotRequired[HomeHow]
    night: NotRequired[bool]  # a night's work, not something the person started


class HomeDays(TypedDict):
    """How much was done in each project on each day: what was said, kept, run and signed there.

    What the person does with her counts each time: every message and every answer, every run on a goal, every
    signature, every step in a Think lab, and what is kept, once for each minute something was kept in (a list
    of twenty lines is one piece of work). What goes on without the person counts once on each day it did
    something: a schedule by the pages it kept something from, a connected app by its questions, and each of a
    twin, a routine, an agent and Athena herself by what it sent or read out in the world. So a schedule that
    finds something every hour weighs less than one message and its answer, and never hides a day's work."""

    until: str  # the last day, YYYY-MM-DD on this computer's clock; HOME_DAYS of them, this one with them
    #: By project: `[days before until, how much]`, the oldest first. A day without anything is left out, and
    #: so is a project without a day. Core is "".
    spaces: dict[str, list[list[int]]]


class HomeView(TypedDict):
    """GET /home?since=<ISO 8601>&seen=<ISO 8601>: everything at one moment, read together.

    `since` is the moment `done` goes back to; omitted, the beginning of this day. `seen` is the last moment
    the person was here, as the window knows it, and `news` counts what came after it: a window shows half a
    day also to who was away for an hour. Needs that are not kept yet are in it like projects.

    `done` and `next` list HOME_MARKS_MAX. Where there is more, each kind has its turn: the first of each, in
    the order of time, then the second of each, and so on; so twenty schedules do not hide tomorrow's one
    event. What is listed stands in the order of time."""

    at: str
    since: str  # what `done` goes back to: as asked, at most HOME_BACK_DAYS before `at`
    #: The most urgent first, over all projects: what is late, what may have happened, what waits for a yes,
    #: her questions, what stands still; of each what waits longest, then the second of each, and so on. The
    #: daemon ranks and a window never does it again.
    waits: list[HomeWait]
    waits_total: int
    #: By space, how much waits there, listed or not: together `waits_total`. "" is outside every project.
    waits_in: dict[str, int]
    finds: list[HomeFind]  # the newest first; all of it, one for each project that has any
    done: list[HomeMark]  # newest first
    done_total: int
    #: By project, how much of `done` is hers and came after `seen`, listed or not. Empty without `seen`.
    news: dict[str, int]
    going: list[HomeMark]  # the newest first; all of it
    next: list[HomeMark]  # the soonest first
    next_total: int
    days: HomeDays
    first: NotRequired[str]  # when the first of all this began; omitted while there is nothing
