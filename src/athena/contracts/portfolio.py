"""Group `projects`: how each project stands in her reading, her journal, and what she did on her own."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase

READING_STEPS_MAX = 6  # steps one reading holds, at most
CATEGORY_MAX = 32  # letters of a category's name
STEP_MAX = 60  # letters of a step
#: Where a step of a project's road stands. At most one is `now`.
RoadState = Literal["done", "now", "ahead"]
#: Whose word a reading is: hers, or the person's, which she never writes over.
ReadingBy = Literal["athena", "person"]


class ReadingStep(TypedDict):
    text: str
    state: RoadState


class ProjectReading(TypedDict):
    """How a project stands, as she read it: a judgement, never a count, and shown as hers."""

    category: str  # what kind of project it is, in her words: a few names over all projects
    category_by: ReadingBy
    stand: str  # one sentence: where it is now
    steps: list[ReadingStep]  # its road in order, the oldest first; empty when she could not tell one
    steps_by: ReadingBy
    #: The steps are the project's own goals and what is done of them (an open-ended one), not her reading.
    goals: bool
    at: str  # when she read it (ISO 8601 UTC)
    stale: bool  # the project changed since, and she has not read it again


class ReadingBody(TypedDict):
    """POST /spaces/{id}/reading: the person's word on it; an omitted key is kept as it is. A category or
    steps given here stay until DELETE gives them back to her."""

    category: NotRequired[str]
    steps: NotRequired[list[ReadingStep]]


class ReadingAnswer(TypedDict):
    """POST and DELETE /spaces/{id}/reading, POST /spaces/{id}/reading/again."""

    reading: NotRequired[ProjectReading]  # omitted when she has not read the project yet


class Category(TypedDict):
    name: str
    projects: int  # how many are in it, closed ones not counted


class CategoryList(TypedDict):
    """How the projects are grouped, the most projects first: what she reads before she names one."""

    categories: list[Category]
    unread: int  # projects without a reading, closed ones not counted


class JournalDay(TypedDict):
    """One page of her journal: what she wrote at the end of a day, out of what was done and said on it."""

    day: str  # YYYY-MM-DD, in the person's time
    page: str  # her words; a blank line parts two paragraphs
    at: str  # when she wrote it (ISO 8601 UTC)
    projects: list[str]  # the ids of the projects it speaks of


class JournalHours(TypedDict):
    """When a page is written, and so what it tells of: from the hour of the page before it to its own."""

    hour: int  # the setting `journal_hour`
    starts: int  # the hour the person's day begins at: until then it is the day before


class JournalPages(TypedDict):
    """GET /journal?before=<day>&limit=: the newest first. A day without a page is not listed."""

    days: list[JournalDay]
    more: bool
    hours: JournalHours


class JournalRemoved(TypedDict):
    """DELETE /journal/{day}"""

    ok: bool


#: What she did without being asked at that moment: a night's run, a schedule's look, something kept or
#: tidied in her memory, a step in a project.
AloneKind = Literal["run", "schedule", "memory", "action"]
AloneOutcome = Literal["ok", "nothing", "waiting", "failed", "unknown"]


class AloneUndo(TypedDict):
    """What takes it back: POST /spaces/{space_id}/memory/{mem_id}/undo."""

    space_id: str
    mem_id: str


class AloneItem(TypedDict):
    id: str
    kind: AloneKind
    at: str  # when it ended, or began while it still goes on (ISO 8601 UTC)
    what: str  # in plain words
    what_code: NotRequired[Phrase]  # the same in the app's language, where the app wrote it
    why: NotRequired[str]  # what had her do it: a schedule's name, a goal; omitted when nothing says it
    space_id: NotRequired[str]  # omitted for what belongs to no project
    outcome: AloneOutcome
    undo: NotRequired[AloneUndo]  # omitted when it cannot be taken back here


class AloneList(TypedDict):
    """GET /alone?before=<ISO time>&limit=&day=<YYYY-MM-DD>: the newest first, read out of what each part of
    her keeps; with `day`, only what the page of that day tells of: from journal hour to journal hour."""

    items: list[AloneItem]
    more: bool


class AloneCount(TypedDict):
    """How many things came to what in one project on one day; an outcome none came to is omitted. `unknown`
    still goes on, or may have gone."""

    space_id: NotRequired[str]  # omitted for what belongs to no project
    ok: NotRequired[int]
    waiting: NotRequired[int]
    failed: NotRequired[int]
    unknown: NotRequired[int]


class AloneDay(TypedDict):
    day: str  # YYYY-MM-DD, as her journal names it
    projects: list[AloneCount]  # the one she did something in last comes first


class AloneDays(TypedDict):
    """GET /alone/days?before=<YYYY-MM-DD>&limit=: the days before `before`, the newest first. A day on which
    nothing came of what she did is left out, and what came to nothing is not counted."""

    days: list[AloneDay]
    more: bool
