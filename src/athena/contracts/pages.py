"""A project's own page: what it promises, its versions, what a press does, what became of a sentence."""

from typing import Any, Literal, NotRequired, TypedDict

from athena.contracts.base import ChangeWay, Phrase
from athena.contracts.own import OwnFieldType, OwnFigureValue, OwnListed, OwnSet, OwnSource

PAGE_BYTES_MAX = 200_000
PAGE_BRIDGE = 1


class PageLeaves(TypedDict):
    label: str
    does: Literal["ask", "propose", "take"]
    to: NotRequired[str]


#: What is known not to be counted yet; the page says it beside the answer it changes.
class PageOpen(TypedDict):
    what: str
    changes: str


class PageViewName(TypedDict):
    """A view of the page: its first one, or one that opens over the whole window (never a sidebar)."""

    name: str
    of: NotRequired[str]  # the kind whose record opens it; without one a place or a day may, or nothing


class PageKeptFrom(TypedDict):
    """Somebody who must not know of something. Only out of the talk, and signed with
    the rest."""

    who: str  # as the project's records call them
    what: str
    until: NotRequired[str]  # the day from which they may know


class PagePromise(TypedDict):
    bridge: int
    question: str
    answer: str  # the key of the figure or of the list that answers it
    reads: dict[str, list[str]]  # own kind -> the fields the page is given, and no other
    figures: list[str]  # keys out of OwnSet
    lists: list[str]
    #: Own kind -> fields a press may change, "+" a new one, "-" take one out; "value" -> keys of values.
    changes: dict[str, list[str]]
    leaves: list[PageLeaves]
    open: list[PageOpen]
    views: NotRequired[list[PageViewName]]  # the first is what the page opens with; none: it has one view
    kept_from: NotRequired[list[PageKeptFrom]]
    papers: NotRequired[list[str]]  # the sheets and messages the frame shows whole, to print or to copy


#: What she is doing. What is SHOWN is `version`, and without one the plain view.
PageState = Literal["none", "plain", "writing", "checking", "reading", "in_use"]
PageBy = Literal["athena", "person", "file", "back"]


class PageFinding(TypedDict):
    check: str
    ok: Literal["yes", "no", "not_tried"]
    line: NotRequired[str]  # as she is told it, to mend by
    line_code: NotRequired[Phrase]


PageDay = Literal["today", "first", "tomorrow", "week", "two weeks"]


#: What the reader of two weeks found, and what became of it.
class PageRead(TypedDict):
    day: PageDay
    where: str
    what: str
    should: str
    weight: Literal["high", "low"]
    mended: NotRequired[bool]


#: What sort of page it is. Others come beside it: nothing may take a scene, places or months for granted.
PageKind = Literal["picture"]


#: The faces a page can be written in; all lie in the app, under a free licence (`pages/frame/fonts`).
ThemeFace = Literal[
    "Archivo",
    "Archivo Narrow",
    "Barlow",
    "Barlow Condensed",
    "Bricolage Grotesque",
    "Figtree",
    "Fraunces",
    "Geist",
    "Geist Mono",
    "Hanken Grotesk",
    "IBM Plex Mono",
    "IBM Plex Sans",
    "Instrument Serif",
    "Newsreader",
    "Source Serif 4",
    "Work Sans",
    "Zilla Slab",
]
ThemeCorners = Literal["square", "soft", "round"]


class ThemeFaces(TypedDict):
    say: ThemeFace  # headings and the large facts
    read: ThemeFace  # everything else
    figure: ThemeFace  # numbers in columns, days, units


#: The colours somebody chose for one light, as "#1c2523". The rest is worked out of them.
class ThemeLight(TypedDict):
    ground: str
    ink: str
    accent: str  # what is chosen, and the one next step
    waits: str  # "this waits for you"
    panel: NotRequired[str]  # a surface on the ground
    sorts: NotRequired[list[str]]  # at most six, for the sorts of things this project has


#: The look a project wears on its page (`pages/theme.py`). Kept are these choices, never what was worked out.
class PageTheme(TypedDict):
    name: str  # two or three words for it, in the page's language
    faces: ThemeFaces
    corners: ThemeCorners
    weight: int  # of headings, 400 to 800
    size: float  # 1 to 1.25: how much larger than usual every letter is
    day: ThemeLight
    night: ThemeLight
    rules: int  # the arithmetic it was made for


class PageVersion(TypedDict):
    n: int
    kind: PageKind
    drawn: NotRequired[Literal[True]]  # its scene is there: it may come after the page is shown
    look: NotRequired[str]  # the folder under pages/looks whose sheet it wears, for pages of that look only
    theme: NotRequired[PageTheme]  # the project's own look; without one it wears the window's
    day: str
    by: PageBy
    asked: str
    code: str  # sha256 of page.html
    bytes: int
    promise: PagePromise
    found: list[PageFinding]
    read: list[PageRead]
    used: bool


#: What Athena says on a page, written for one day and for what the records hold on it. The page gives it
#: room (`data-says="today"` or `"kind:key"`) and writes no such sentence itself.
class PageWord(TypedDict):
    text: str  # keeps {left}; the window puts the numbers in, in the page's language
    about: list[str]  # "kind:key": it may stand beside these too


#: Words of hers about a month, a card or a fact, written in the service and never into the page's code. They
#: stand only while everything they rest on is as it was.
class PageLine(TypedDict):
    id: str  # "month:2026-09", "card:<kind>:<key>", "fact:<name>"
    name: str
    line: str
    rests_on: list[str]  # "kind:key.field", "kind:key", "value:key" or "figure:key"
    held: dict[str, Any]  # what each of them was when it was written; null: not there


#: One record that was found, by what it holds.
class PageFound(TypedDict):
    of: str  # "kind:key"
    title: str
    kind: str  # in the project's words
    field: NotRequired[str]  # where the words stand, when that is not its name
    text: NotRequired[str]
    opens: bool  # whether the page shown holds this record


class PageSays(TypedDict):
    day: str
    turn: int  # the last change she knew of: behind the records', and she is asked anew
    words: list[PageWord]  # at most three; none: there is nothing to say today


#: What a record held before, as it stood from that change on. Its fields lie apart: a project may well have
#: one of its own called `day`.
class PageWas(TypedDict):
    day: str
    turn: int  # that change's place among all of the project, as `PageRecord.turn`
    fields: dict[str, Any]


#: A record as the page and its rules get it, made of all its revisions.
class PageRecord(TypedDict):
    kind: str  # `value`: a value of the project, fields {value: x}
    key: str
    fields: dict[str, Any]
    guessed: NotRequired[list[str]]
    usual: NotRequired[dict[str, str]]
    source: OwnSource  # where it came from first
    sources: NotRequired[dict[str, OwnSource]]  # field -> where that came from: another place, or its `at`
    changed: str  # the day of its last change; the rules read this one
    asked: NotRequired[str]  # the day its passed day was answered for (`OwnBody.asked`); `passed` skips it
    turn: int  # that change's place among all of the project: a day holds many, a told total counts by it
    was: NotRequired[list[PageWas]]  # what it held before, the oldest first, at most OWN_WAS_MAX


#: Where the writing of a page stands: there from the signature on, and kept when it has ended.
class PageRun(TypedDict):
    id: str
    #: `trying` is the window's part: it opens version `n`, unseen, and tells `space_page_checked`.
    step: Literal["waiting", "writing", "trying", "mending", "done", "stopped", "failed"]
    n: NotRequired[int]
    first: NotRequired[Literal[True]]  # nobody knows yet whether it opens (`PageCheckedBody.first`)
    #: The version that may take the place of what is shown (`space_page_use`), as soon as nobody types there,
    #: nothing is open and nothing waits.
    ready: NotRequired[int]
    minutes: NotRequired[
        int
    ]  # until it can be used, then until she is through; none: longer than it took so far
    waits: NotRequired[Literal[True]]  # no window has tried it for a while: it goes on once one is open
    line: NotRequired[int]  # the change under which a mended page took the place last, for its Undo
    absent: NotRequired[list[str]]  # what her answer said is on the page, and is not: done, and told so
    simulated: NotRequired[Literal[True]]


#: A page that is being written, whichever project the person looks at.
class PageAtWork(TypedDict):
    space_id: str
    language: str
    shown: int  # the version in use, 0 for the plain view
    run: PageRun


class PagesAtWork(TypedDict):
    """POST /pages/runs"""

    runs: list[PageAtWork]


#: One field of what she would change, as it stands and as it would. A side that holds nothing is left out.
class PagePartField(TypedDict):
    label: str
    type: OwnFieldType
    unit: NotRequired[str]
    before: NotRequired[Any]  # a link is given by the name of what it points to
    after: NotRequired[Any]
    draft: NotRequired[Literal[True]]  # nobody told her: it would stand there as her draft


#: One thing she would do, taken or left by itself.
class PagePart(TypedDict):
    id: str
    #: `stand`: what the page keeps and counts; `page`: the page itself, tried before it is shown.
    does: Literal["new", "change", "out", "stand", "page"]
    of: NotRequired[str]  # "kind:key"
    name: str  # what the record is called; "" for the page itself
    fields: NotRequired[list[PagePartField]]
    lines: NotRequired[list[str]]  # `stand`: what is new to keep or to count, a line each
    needs: NotRequired[list[str]]  # taken with it: this one cannot stand without those


#: What she would change while the person wants to be asked first. Nothing of it stands on the page. One at a
#: time: the next takes its place.
class PageProposal(TypedDict):
    id: str
    day: str
    words: str  # what the person had typed; "" when it follows from an entry
    say: str  # with its numbers in it, as they are once all of it is taken
    parts: list[PagePart]


#: Words the page could not follow, back for the box: what was wished did not open.
class PageBack(TypedDict):
    id: str
    words: str
    why: str
    why_code: NotRequired[Phrase]


#: Something with a day that is due or was missed.
class PageNearRow(TypedDict):
    of: str  # "kind:key"
    title: str  # what it is called; of one whose day has passed and that asks, the question
    day: str
    how: Literal["today", "tomorrow", "near", "late", "asks"]
    drafted: NotRequired[Literal[True]]  # she put that day there, and the person has not touched it since
    who: NotRequired[str]  # the name of what it is linked to first: whose turn it is, which exam


#: What is due today and tomorrow, then what is behind and still open, the latest first: the same days that
#: call on Home. One that she only drafted is told as hers and is never behind.
class PageNear(TypedDict):
    day: str  # today
    rows: list[PageNearRow]
    more: int  # so many are not named
    rest: NotRequired[list[str]]  # "kind:key" of those: whether the page shows them is asked of the page


class PageView(TypedDict):
    space_id: str
    state: PageState
    own: OwnSet
    figures: list[OwnFigureValue]
    lists: list[OwnListed]
    passed: list[str]  # "kind:key" of those whose passed day asks today
    #: While no version is shown: the window draws the plain view itself. A page of hers is given its records
    #: by the frame, and no list of them goes over the wire.
    records: NotRequired[list[PageRecord]]
    version: NotRequired[PageVersion]
    new: NotRequired[PageVersion]
    run: NotRequired[PageRun]
    says: NotRequired[PageSays]
    near: NotRequired[PageNear]  # beside a page of hers, on a day that has something
    change_mode: NotRequired[ChangeWay]  # left out: `do`, she changes it at once
    proposal: NotRequired[PageProposal]
    #: So long the person has entered nothing when an entry is carried on; left out: it is not.
    back: NotRequired[PageBack]
    carry_ms: NotRequired[int]
    began: NotRequired[str]  # day and hour of its first page: what lay before is neither late nor missed
    reason: NotRequired[str]
    reason_code: NotRequired[Phrase]
    cost_usd: NotRequired[float]
    simulated: NotRequired[bool]


#: What a press changes of a record, or what is to be put there.
class PageRow(TypedDict):
    kind: str
    key: str  # the frame makes a new one, so that the same act can point to it; one that is taken is refused
    fields: NotRequired[dict[str, Any]]
    empty: NotRequired[list[str]]  # fields to empty: made of every null, for null never stands on the wire
    was: NotRequired[dict[str, Any]]  # how it was counted while it had no name: not counted a second time


#: One press, one call, one Undo, however many rows and whatever is done to them: a new name is both, rows
#: put and a row taken out. Each record stands in it once, as it is at the end of the act.
class PageActBody(TypedDict):
    n: int  # the version it was pressed on
    says: NotRequired[str]  # what it did, in the page's words; stands beside Undo
    put: NotRequired[list[PageRow]]
    keep: NotRequired[list[PageRow]]  # "That's right": these fields are no drafts any more
    remove: NotRequired[list[str]]  # "kind:key"
    sure: NotRequired[Literal[True]]  # the frame asked about a `careful` field; without it: 409


#: What stands after a press, or after an Undo.
class PageActed(TypedDict):
    change: int  # what Undo takes back, 0: all of it stood so already; after an Undo: the line taken back
    rows: list[PageRecord]
    removed: list[str]
    figures: list[OwnFigureValue]
    lists: list[OwnListed]
    passed: list[str]
    anew: NotRequired[Literal[True]]  # rules or the page itself went back too: it is shown anew


#: The entries the person has just made, once they have stopped for a moment.
class PageCarryBody(TypedDict):
    changes: list[int]


#: What she carried on from them to every other place they change: a line of its own, so that Undo takes
#: it back alone.
class PageCarried(TypedDict):
    change: NotRequired[int]  # left out when nothing else changes
    say: NotRequired[str]
    rows: list[PageRecord]
    removed: list[str]
    figures: list[OwnFigureValue]
    lists: list[OwnListed]
    passed: list[str]
    proposal: NotRequired[PageProposal]  # the person is asked first: nothing was changed


#: One line of what was done to the page or its records. `of`: hers was carried on from these; taking one
#: of them back takes hers back too.
class PageChange(TypedDict):
    n: int
    day: str
    by: PageBy
    words: str
    touched: list[str]  # "kind:key"
    of: NotRequired[list[int]]
    undone: NotRequired[Literal[True]]


#: What she advises, ready to be put on the page with one press.
class PageOffer(TypedDict):
    label: str
    rows: list[PageRow]


#: What was asked for to be sent: the person copies it. `[[the day of it]]` is a gap nobody has filled.
class PageLetter(TypedDict):
    to: str
    words: str


class PageSaid(TypedDict):
    what: Literal["told", "wished", "asked", "elsewhere", "not_done"]  # the last two changed nothing
    say: str  # keeps {left}, {cost:jawa} and {value:rate}; the window puts the numbers in
    values: NotRequired[dict[str, Any]]  # what the values named in `say` hold, by their keys
    rows: list[PageRecord]
    figures: list[OwnFigureValue]
    lists: list[OwnListed]
    touched: list[str]  # "kind:key"
    removed: list[str]
    stands: list[str]  # the keys of kinds, values, figures and lists that changed
    offers: list[PageOffer]
    letter: NotRequired[PageLetter]
    change: NotRequired[int]
    page: NotRequired[int]  # the new version: the window tries it before it takes the place
    proposal: NotRequired[PageProposal]  # the person is asked first: nothing was changed
    cost_usd: NotRequired[float]


class PageModeBody(TypedDict):
    """POST /spaces/{id}/page/mode"""

    change_mode: ChangeWay


#: Parts of the proposal by their ids; both empty puts all of it away.
class PageProposalBody(TypedDict):
    """POST /spaces/{id}/page/proposal"""

    id: str
    take: list[str]
    leave: list[str]


#: `odd`: names of a hundred letters, markup, line breaks, a sum in a name, "about ten" where a number is.
PageTrial = Literal["empty", "one", "many", "drafts", "gaps", "odd"]


class PageShowBody(TypedDict):
    n: NotRequired[int]
    look: Literal["dark", "light"]
    trial: NotRequired[PageTrial | PageDay]
    later: NotRequired[int]  # so many days from today; with `trial` or alone, always on a copy
    #: What the page wears from its first moment: the colours the person chose, by the names of
    #: `frame/look.css` ("ground", "accent"), and "calm" where nothing is to move.
    dress: NotRequired[dict[str, str]]
    words: NotRequired[
        dict[str, str]
    ]  # the frame's own sentences inside the page, out of the window's catalog


#: What the page says on one of its five days; only the reader reads it.
class PageLived(TypedDict):
    day: PageDay
    words: str
    leaves: list[str]


#: Comes when it was opened, when it was looked at, and once more when it was used.
class PageCheckedBody(TypedDict):
    #: Whether it can be shown at all: it opens, nothing is thrown, every place comes up, the signed figures
    #: are right.
    first: NotRequired[list[PageFinding]]
    found: NotRequired[list[PageFinding]]
    days: NotRequired[list[PageLived]]
    used: NotRequired[list[PageFinding]]
    seconds: float


class PageTakeBody(TypedDict):
    name: str
    kind: Literal["text", "table", "calendar", "print"]
    body: str
    list: NotRequired[str]  # the signed list it carries, "key" or "key:day"
