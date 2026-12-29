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


class ManyMadeOf(TypedDict):
    """What the files of a folder are, counted."""

    texts: int
    tables: int
    slides: int
    pictures: int
    code: int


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
    unread: NotRequired[Literal[True]]  # its history of versions cannot be read; the dates are its files'
    space_id: NotRequired[str]  # it is a project of Athena's already


class ManyName(TypedDict):
    folder: str
    name: str


class ManyLeft(TypedDict):
    """What is not in the list, for one reason."""

    kind: ManyLeftKind
    n: int
    names: list[ManyName]  # at most MANY_NAMES_MAX of them


#: How many names one reason carries.
MANY_NAMES_MAX = 60


class Many(TypedDict):
    """GET /many: the last look, and the list as the person left it. POST /many looks over a folder,
    POST /many/stop ends a look with what is there, DELETE /many forgets the list."""

    state: ManyState
    folder: NotRequired[str]  # the folder looked over, as the person named it
    at: NotRequired[str]  # when it was looked over
    seen: NotRequired[int]  # while looking: how many folders are done, of `of`
    of: NotRequired[int]
    slow: NotRequired[Literal[True]]  # while looking: nothing has come for some seconds
    projects: list[ManyProject]  # what happened last comes first
    left: list[ManyLeft]
    files: NotRequired[int]  # files that lie beside the folders, not looked at
    reason: NotRequired[str]  # with `problem`: why, in plain words
    reason_code: NotRequired[Phrase]


class ManyBody(TypedDict):
    """POST /many."""

    path: str


ManyAct = Literal["group", "name", "tick", "out", "take", "join", "split"]


class ManyChange(TypedDict):
    """POST /many/change: one thing the person does with the list. It answers the list."""

    act: ManyAct
    ids: NotRequired[list[str]]  # the projects it is about; for `join` the first one keeps its name
    group: NotRequired[ManyGroup]  # group
    name: NotRequired[str]  # name
    ticked: NotRequired[bool]  # tick
    folder: NotRequired[str]  # take: a folder that was left out
