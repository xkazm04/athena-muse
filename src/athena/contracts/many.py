"""Group `many`: every project that lies in one folder, seen in one look (ADR 0189)."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase

#: Something happened in the last so many days: going on. Longer ago: asleep.
MANY_GOING_DAYS = 45
#: Going on, asleep, or probably finished.
ManyGroup = Literal["going", "asleep", "done"]
#: What the group rests on: the dates of the folder alone, what she took for a sign of its end, or the person.
ManyBy = Literal["dates", "guess", "you"]
#: The sign: its README says so, its last version is named as one that ends something, or its newest file is.
ManySign = Literal["readme", "version", "file"]
#: Why a second folder stands with a project: the same thing copied, a second place where it is worked on,
#: the other half of one thing by its name (her guess), or the person put them together.
ManyWith = Literal["copy", "working", "half", "you"]
#: Why a folder is not in the list.
ManyLeftKind = Literal[
    "copy",  # a copy of a project that is in the list, or a second working place of one
    "backup",  # a copy kept for safety, by its name
    "others",  # somebody else's work, brought here
    "once",  # files that were put there in one go and never changed since
    "machine",  # what programs keep for themselves
    "nothing",  # nothing in it that she could read
    "empty",
    "elsewhere",  # a link that leads out of the folder
    "private",  # its name says it holds keys or passwords: never opened
    "late",  # not looked at in time
    "you",  # the person left it out
]
ManyState = Literal["none", "looking", "ready", "problem"]
#: How far her one reading of a project came: its turn has not come, it is being read, she says where it
#: stands, or she could not read it (`reason`).
ManyStanding = Literal["waiting", "reading", "read", "cannot"]


class ManyMadeOf(TypedDict):
    """What the files of a folder are, counted."""

    texts: int
    tables: int
    slides: int
    pictures: int
    code: int


class ManyNote(TypedDict):
    """One thing the names and documents of a folder show (ADR 0191). A member of a series is written 7,
    2026-11, --11 (a November of no year), 2026-Q3 or 2025."""

    #: Names that are not there between the others or would be by now; those left while others were worked on;
    #: the last of a series; a day its own document names.
    kind: Literal["gap", "still", "last", "day"]
    name: str  # what the series is called, "" when it has no name; with `day` the line it stands in
    of: list[str]  # with `day` that day
    unit: NotRequired[Literal["number", "month", "quarter", "year", "day"]]
    since: NotRequired[str]  # still, last: the day they were changed
    source: NotRequired[str]  # day: the document
    folders: NotRequired[Literal[True]]  # gap: it is folders that are named so


class SpaceLooked(TypedDict):
    """A project she looks after without working in it: what code sees in its folder, kept right by itself,
    and where it stands as a model told it once."""

    folder: str
    group: ManyGroup
    by: ManyBy
    last: str  # when something last happened in it
    unsaved: int  # files changed since its last version
    listed: int  # what its own documents list as still to do
    line: NotRequired[str]  # what it is, in its own words
    made_of: NotRequired[ManyMadeOf]
    newest: NotRequired[str]
    versions: bool  # it keeps versions, so she could be asked to work in it
    gone: NotRequired[Literal[True]]  # the folder is not there now
    began: NotRequired[str]  # the first day somebody worked there, as far back as its days are kept
    again: NotRequired[int]  # with `asleep`: the month (1-12) in which it comes again, where its days show it
    moved: NotRequired[Literal[True]]  # much was done there since she read it
    notes: NotRequired[list[ManyNote]]  # what its names show, two at most; omitted when they say nothing
    state: ManyStanding
    stands: NotRequired[str]  # with `read`: where it stands, one sentence of hers
    next: NotRequired[str]  # with `read`: one next step of hers; omitted when nothing is open
    read: NotRequired[str]  # when she read it
    simulated: NotRequired[Literal[True]]
    reason: NotRequired[Phrase]  # with `cannot`: why


class ManyPart(TypedDict):
    """A folder that stands with a project."""

    folder: str
    name: str
    why: ManyWith


class ManyProject(TypedDict):
    id: str
    name: str
    folder: str  # inside the folder that was looked over, with forward slashes
    #: What it is, in the words of its own README or manifest; omitted when it has none.
    line: NotRequired[str]
    made_of: NotRequired[ManyMadeOf]  # what its files are, when nothing says what it is
    newest: NotRequired[str]  # the name of the file changed last, beside `made_of`
    last: str  # when something last happened in it, by its own dates
    unsaved: int  # files changed since its last version
    listed: int  # what its own documents list as still to do
    group: ManyGroup
    by: ManyBy
    sign: NotRequired[ManySign]  # with `by` guess
    ticked: bool  # Athena should look after it
    parts: list[ManyPart]
    #: Asleep, and busy in the same months of several years: the month (1-12) in which it comes again.
    again: NotRequired[int]
    unread: NotRequired[Literal[True]]  # its history of versions cannot be read; the dates are its files'
    space_id: NotRequired[str]  # it is a project of Athena's already


class ManyName(TypedDict):
    folder: str
    name: str
    by: NotRequired[str]  # under `others`: the name most of it was made under


class ManyLeft(TypedDict):
    """What is not in the list, for one reason."""

    kind: ManyLeftKind
    n: int
    names: list[ManyName]  # at most MANY_NAMES_MAX of them


#: How many names one reason carries.
MANY_NAMES_MAX = 60


#: Her reading of the projects that were signed for: going on, waiting until the plan has room again, stopped
#: by the person or by a fault, or over.
ManyRoundState = Literal["running", "held", "stopped", "done"]


class ManyRound(TypedDict):
    """How far she is with the projects she looks after."""

    state: ManyRoundState
    n: int  # so many she looks after
    done: int  # of them read, or found that they cannot be
    now: NotRequired[str]  # the name of the one she reads
    reason: NotRequired[Phrase]  # why it is held or stopped, when the person did not stop it
    until: NotRequired[str]  # with `held`: when there is room again
    undo: NotRequired[int]  # so many came in today and nobody has used them since: one press takes them back
    offer: NotRequired[list[ManyName]]  # new folders beside the others, told once


class ManyLimit(TypedDict):
    """One limit of the plan her engine runs on."""

    label: str
    used_pct: float
    resets_at: NotRequired[str]


class ManyPaper(TypedDict):
    """GET /many/paper: what is signed."""

    n: int  # so many projects are ticked and not hers yet
    folder: str  # the folder they lie in
    engine: str  # who reads them, by its name
    model: str
    provider: NotRequired[str]  # to whom the words go; omitted when they stay on this computer
    calls: int
    tokens: int  # est.
    limits: list[ManyLimit]  # how much of the plan is used now; empty when that is not known
    held: NotRequired[Literal[True]]  # the plan is nearly used up: she begins when there is room again
    simulated: NotRequired[Literal[True]]
    reason: NotRequired[str]  # why nobody could read them now; they can come in all the same


class Many(TypedDict):
    """GET /many: the last look, and the list as the person left it. POST /many looks over a folder,
    POST /many/stop ends a look with what is there, DELETE /many forgets the list. POST /many/sign takes in
    what is ticked, POST /many/round steers her reading, POST /many/fresh looks again at what she looks
    after."""

    state: ManyState
    folder: NotRequired[str]  # the folder looked over, as the person named it
    at: NotRequired[str]  # when it was looked over
    seen: NotRequired[int]  # while looking: how many folders are done, of `of`
    of: NotRequired[int]
    slow: NotRequired[Literal[True]]  # while looking: nothing has come for some seconds
    projects: list[ManyProject]  # what happened last comes first
    left: list[ManyLeft]
    round: NotRequired[ManyRound]  # once something was signed for
    files: NotRequired[int]  # files that lie beside the folders, not looked at
    reason: NotRequired[str]  # with `problem`: why, in plain words
    reason_code: NotRequired[Phrase]
    near: NotRequired[str]  # with `none`: the folder most of the person's own projects lie in
    away: NotRequired[Literal[True]]  # with `none`: the list that was forgotten can still be brought back


class ManyBody(TypedDict):
    """POST /many."""

    path: str


ManyAct = Literal["group", "name", "tick", "out", "take", "join", "split", "mine", "back"]


class ManyChange(TypedDict):
    """POST /many/change: one thing the person does with the list. It answers the list."""

    act: ManyAct
    ids: NotRequired[list[str]]  # the projects it is about; for `join` the first one keeps its name
    group: NotRequired[ManyGroup]  # group
    name: NotRequired[str]  # name
    ticked: NotRequired[bool]  # tick
    folder: NotRequired[str]  # take: one that was left out; mine: one made under a name of theirs


ManyRoundAct = Literal["stop", "go", "again", "group", "undo", "accept", "decline"]


class ManyRoundBody(TypedDict):
    """POST /many/round. `stop` and `go`: the reading, which goes on where it was. `again`: one project is
    read once more. `group`: the person says how it goes. `undo`: all that came in today goes, but for what
    was used since. `accept`, `decline`: a new folder that was offered."""

    act: ManyRoundAct
    space_id: NotRequired[str]  # again, group
    group: NotRequired[ManyGroup]  # group
    folder: NotRequired[str]  # accept, decline
