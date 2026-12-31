"""Group `projects`: records, the report drawn from them and its parts, and the report outside."""

from __future__ import annotations

from typing import Any, Literal, NotRequired, TypedDict

from athena.contracts.base import ExportLeftOut, Phrase, RecordKind, StoredKind
from athena.contracts.settings import Look, Manner
from athena.contracts.trust import Card

RECORDS_PAGE_MAX = 500  # records one list answers (business Phase 1)
BLOCKS_MAX = 12  # blocks in one report
CHAT_BLOCKS_MAX = 3  # report parts in one chat reply (ADR 0022)
REPORT_TITLE_MAX = 80
CALLOUT_MAX = 280
RECOMPOSE_MIN_S = 3600  # a shape change recomposes at most this often
#: The report's block vocabulary version. 2: range, distribution, error_cost (ADR 0046). 3: graph, gauge,
#: matrix, map, gallery, a trend's rows, and a part that fills a blueprint tile (golden-walks "Figures").
#: 4: table, checklist and timeline, over `item` records (what a real model wrote as markdown).
VOCAB = 4
BINS_MAX = 8  # bars a distribution draws at most (ADR 0046)
BINS_DEFAULT = 5  # and by default
SIDES_MAX = 3  # ways of being wrong an error-cost part weighs (ADR 0046)
TREND_ROWS_MAX = 6  # readings a trend sets side by side as rows (a release's signals), each its own series
GRAPH_NODES_MAX = 24  # pieces of work a graph part draws; past it they are counted
MATRIX_SOURCES_MAX = 12  # sources (rows) an evidence matrix holds; past it they are counted
MATRIX_CLAIMS_MAX = 8  # claims (columns) an evidence matrix holds; past it they are counted
PLACES_MAX = 60  # places a map part draws; past it they are counted
LINES_MAX = 30  # rows a table, things a checklist or steps a timeline shows; past it they are counted
COLUMNS_MAX = 6  # columns a table part shows
FRAMES_MAX = 12  # pictures a gallery part shows; past it they are counted
EVIDENCE_MAX = 60  # records an answer about a figure lists, newest first; its total counts all (ADR 0093)
QUESTION_MAX = 120  # the one question a report answers (ADR 0044), words only
REJECTIONS_KEPT = 20  # refused compositions kept per project, newest first (ADR 0044)
VERSIONS_KEPT = 10  # unpinned report versions kept per project beside the pinned ones (ADR 0045)
LAYOUTS_SCHEMA = 1  # the shape of `GET /export/layouts`: layouts and preferences only (report.md)
# Records and the report (business Phase 1). Kinds are a catalog in code; a project picks from it.

#: Who wrote a revision. `member`: a person the project is shared with (ADR 0066), as their Athena sent it.
RecordBy = Literal["person", "athena", "routine", "daemon", "member"]
#: Where a request stands: waiting on someone, answered, or turned down.
RequestStatus = Literal["open", "done", "declined"]
#: Where a promise stands: still owed, kept, or released by the one it was made to.
CommitmentStatus = Literal["open", "kept", "released"]
#: How a source bears out a claim: shown in its work, only said (a CV, an interview), or not covered yet.
FindingHolds = Literal["shown", "said", "missing"]
#: Where an event stands: thought of, settled, or called off.
EventStatus = Literal["planned", "confirmed", "cancelled"]
#: One person's answer to an event.
RsvpAnswer = Literal["yes", "no", "maybe"]
#: Where a revision's facts came from (ADR 0042): a connected account, an app, a web page, one of the
#: project's files, the person, the model in conversation, or a person the project is shared with (ADR 0066,
#: by their key's fingerprint).
OriginKind = Literal["connector", "app", "site", "file", "person", "model", "member"]
#: What a quantity counts when it is not money (a money quantity's unit is its ISO 4217 code).
QuantityUnit = Literal["count", "percent", "seconds", "minutes", "hours", "days", "bytes"]
TrackVerdict = Literal["keep", "pass", "later"]
AgreementState = Literal["proposed", "agreed", "declined"]
#: The creator's Suno plan: a free-plan song cannot be licensed for commercial use.
SunoPlan = Literal["free", "pro", "premier", "unknown"]
ThreadChannel = Literal["mail_web", "bio", "comment"]
RenderState = Literal["staged", "running", "rendered", "refused", "failed"]
BlockKind = Literal[
    "stat",
    "trend",
    "queue",
    "pipeline",
    "list",
    "thread",
    "cards",
    "callout",
    # ADR 0046: uncertainty drawn into the answer, every figure computed from records.
    "range",
    "distribution",
    "error_cost",
    # Figures in panels: a graph of work, a gauge, an evidence matrix, a map and a gallery.
    "graph",
    "gauge",
    "matrix",
    "map",
    "gallery",
    # What a real model wrote as markdown, drawn from `item` records: rows, things to tick, steps.
    "table",
    "checklist",
    "timeline",
    # COMPOSITION.md 5: the blueprint graphic a need's fourth thread draws (BlockValue.overview). Never in
    # the composer's kit or `show_blocks`, so the vocabulary the report composes against stays VOCAB 4.
    "overview",
]
BindingAgg = Literal["count", "sum", "last", "series"]
#: Where a piece of work in a graph stands: still open, open past its due time, done, or dropped.
GraphNodeState = Literal["open", "late", "done", "dropped"]
#: ADR 0045: how a part of the report came to be in its version: arranged by the model for this question,
#: carried unchanged from an earlier layout (a version, a saved pattern, the default), or changed by the
#: person's own edit.
BlockMade = Literal["composed", "reused", "edited"]
#: ADR 0045: why a version of the report was saved.
ReportSaved = Literal["composed", "reused", "pinned", "edited", "rollback", "forgot"]
#: ADR 0045: how a saved pattern fits a project: it binds exactly the kinds kept, or a part of them.
PatternFit = Literal["exact", "compatible"]

#: How a part is drawn for its situation, not only coloured: a table as a ledger or as cards, a checklist
#: as steps or in groups, a timeline as a route, a schedule or milestones.
PartVariant = Literal["plain", "ledger", "cards", "steps", "groups", "route", "schedule", "milestones"]
#: The variants each kind may be drawn as; a kind not here is drawn one way and takes none.
VARIANTS: dict[BlockKind, tuple[PartVariant, ...]] = {
    "table": ("plain", "ledger", "cards"),
    "checklist": ("plain", "steps", "groups"),
    "timeline": ("plain", "route", "schedule", "milestones"),
}
ITEM_GROUP_MAX = 40  # a checklist line's group head (ItemBody.group)
#: Where a picture came from: a site's page it was read from, or drawn by a generator. The window labels each.
PictureOrigin = Literal["site", "generated", "own"]  # own: the person brought it


class PictureRef(TypedDict):
    """A picture an option, a tile or a detail shows, served by the daemon, and where it came from."""

    src: str  # GET /spaces/{id}/pictures/{picture_id}
    alt: str
    origin: PictureOrigin
    site: NotRequired[str]  # origin site: the address of the page it was read from
    prompt: NotRequired[str]  # origin generated: what the generator was asked to draw
    #: its size in pixels, as its own header says it; the window keeps its ratio while it loads
    width: NotRequired[int]
    height: NotRequired[int]


#: The layer under a checklist line (COMPOSITION.md 4, 6): options to choose between, a plan to the day
#: (its timeline), or a letter (a draft to the guests).
ItemDetailKind = Literal["choose", "plan", "letter"]


#: How the blueprint graphic is drawn (COMPOSITION.md 5): a collage of the items with their price tags, a
#: map of them, a dashboard of figures (similar flats' prices nearby), or a board of groups.
OverviewKind = Literal["collage", "map", "dashboard", "board"]
OVERVIEW_TILES_MAX = 24  # tiles one overview draws; past it they are left out


class OverviewTile(TypedDict):
    id: str
    label: str
    item: NotRequired[str]  # the checklist line it stands for, by its item key
    price: NotRequired[float]
    currency: NotRequired[str]  # ISO 4217, beside `price`
    picture: NotRequired[PictureRef]
    group: NotRequired[str]
    weight: NotRequired[int]  # 1..3, how large it is drawn


class ListingRow(TypedDict):
    """One similar listing on a dashboard (a flat nearby), as read from its page."""

    label: str
    area_m2: float
    price: float
    currency: str  # ISO 4217
    per_m2: float
    place: str
    site: str  # the address of the page it was read from


class OverviewYours(TypedDict):
    """The person's own on a dashboard (their flat): as they described it, its area, its price per m² (from
    their asking price when they said one, else the median of the listings read) and their asking price."""

    label: str
    area_m2: NotRequired[float]
    per_m2: NotRequired[float]
    price: NotRequired[float]  # their asking price, only when they said one
    currency: NotRequired[str]  # ISO 4217, beside `per_m2` and `price`


class OverviewSpec(TypedDict):
    """The blueprint graphic of a need's page, drawn by its fourth thread: the value of a part of kind
    `overview` (BlockValue.overview); GET /spaces/{id}/overview answers the newest drawn, else 404."""

    kind: OverviewKind
    title: str
    tiles: list[OverviewTile]  # at most OVERVIEW_TILES_MAX
    listings: NotRequired[list[ListingRow]]  # a dashboard's; at most the setting listings_max
    total: NotRequired[float]
    currency: NotRequired[str]  # ISO 4217, beside `total`
    note: NotRequired[str]
    assumed: bool  # figures not taken from the person or from something read
    read_at: NotRequired[str]  # a dashboard's: when its newest listing page was read, ISO 8601
    unread: NotRequired[list[str]]  # a dashboard's: the sites that gave nothing readable, by host
    outside: NotRequired[int]  # a dashboard's: listings read in another district than the person's, left out
    yours: NotRequired[OverviewYours]  # a dashboard's: the person's own


# --- records and the report (business Phase 1) ---------------------------------------------------
# An absent value is an omitted key, never null or 0. A body is validated per kind by
# athena.records.kinds; the shapes below are the wire's, one per kind.


class CreatorBody(TypedDict):
    name: str
    channel_url: str  # the record's key
    followed: bool
    bio_links: NotRequired[list[str]]
    emails: NotRequired[list[str]]  # business addresses, for matching the inbox (business Phase 2)
    note: NotRequired[str]


class TrackBody(TypedDict):
    url: str  # the record's key
    title: str
    creator_key: str
    found_at: str
    verdict: NotRequired[TrackVerdict]
    genre: NotRequired[str]
    note: NotRequired[str]
    file_id: NotRequired[str]  # a `fil_...` of this project


class ThreadBody(TypedDict):
    creator_key: str
    channel: ThreadChannel
    last_at: str
    subject: NotRequired[str]
    url: NotRequired[str]
    snippet: NotRequired[str]


class Money(TypedDict):
    """An amount and its currency (ADR 0042). A record never holds an amount without one: `$` alone,
    or a bare number, is refused rather than assumed."""

    amount: float
    currency: str  # ISO 4217, upper case (USD, EUR, ...)


class AgreementBody(TypedDict):
    creator_key: str  # the record's key
    state: AgreementState
    thread_key: str  # the evidence: the thread it was agreed in
    plan: NotRequired[SunoPlan]
    terms: NotRequired[str]
    fee: NotRequired[Money]  # what the licence costs, with its currency


class FileRecordBody(TypedDict):
    file_id: str  # the record's key; must be a row in this project's files
    track_key: NotRequired[str]
    caption: NotRequired[str]  # words under the file where a gallery shows it


class RenderBody(TypedDict):
    track_key: str  # the record's key
    state: RenderState
    job_ids: NotRequired[list[str]]
    reasons: NotRequired[list[str]]
    output_file_id: NotRequired[str]


class ReleaseBody(TypedDict):
    track_key: str  # the record's key
    title: str
    track_url: str
    creator_channel_url: str
    genre: str
    credits: str


class StatBody(TypedDict):
    metric: str
    value: float
    measured_at: str  # when it was read, never a claimed time; key `<metric>@<measured_at>`
    unit: NotRequired[str]  # a QuantityUnit, or the ISO 4217 code of a money reading; omitted on older ones
    subject: NotRequired[str]  # what or whom the reading is about (a listing, a stream)
    lat: NotRequired[float]  # where it was read, in degrees; a map draws it there (both or neither)
    lon: NotRequired[float]


class RequestBody(TypedDict):
    """Someone asked for something. Keyed by the key it was given, else `<asked_by>@<received_at>`.
    Overdue is computed (report.compute), never kept."""

    asked_by: str  # who asked: a name, an address or a creator's key
    what: str
    received_at: str  # when it arrived (ISO 8601)
    status: RequestStatus
    due: NotRequired[str]  # a date, or a date and time (ISO 8601)
    thread_key: NotRequired[str]  # the conversation it came in
    note: NotRequired[str]
    after: NotRequired[list[str]]  # the keys of the requests it waits on (a graph draws them as edges)


class CommitmentBody(TypedDict):
    """Someone promised something. Keyed by the key it was given, else `<promised_by>@<made_at>`.
    Overdue is computed (report.compute), never kept."""

    promised_by: str
    promised_to: str
    what: str
    made_at: str  # when it was promised (ISO 8601)
    status: CommitmentStatus
    source: str  # where it was promised: a thread's key, an address, or a few words
    due: NotRequired[str]  # a date, or a date and time (ISO 8601)
    note: NotRequired[str]
    after: NotRequired[list[str]]  # the keys of the promises it waits on (a graph draws them as edges)


class FindingBody(TypedDict):
    """What one source shows for one claim (an evidence matrix's cell): a criterion borne out in an
    applicant's work, a rule a frame keeps. Keyed `<source>@<claim>`: a newer revision replaces it."""

    claim: str  # the claim or criterion (a column)
    source: str  # whom or what it comes from (a row): a person, a frame, a document
    holds: FindingHolds
    quote: NotRequired[str]  # the words that show it, as written
    where: NotRequired[str]  # where the words are: a file, an address or a few words
    at: NotRequired[str]  # when it was found (ISO 8601)


class EventBody(TypedDict):
    """Something on the project's calendar. Keyed by the key it was given, else `<title>@<starts_at>`."""

    title: str
    starts_at: str  # a date, or a date and time (ISO 8601)
    status: EventStatus
    ends_at: NotRequired[str]
    place: NotRequired[str]
    note: NotRequired[str]
    files: NotRequired[list[str]]  # `fil_...` of this project


class RsvpBody(TypedDict):
    """One person's answer to an event; each person has one answer to each event."""

    event_key: str  # the record's key
    answer: RsvpAnswer
    note: NotRequired[str]


class NoteBody(TypedDict):
    """Something written down for the project. Keyed by the key it was given, else its title."""

    title: str
    text: str
    tags: NotRequired[list[str]]
    url: NotRequired[str]
    files: NotRequired[list[str]]  # `fil_...` of this project
    #: A schedule's find only: the one figure the person asked about, as the page writes it ("8.7M EGP"),
    #: and what it was before it last changed.
    figure: NotRequired[str]
    figure_was: NotRequired[str]


class ItemBody(TypedDict):
    """One line of something the person works through or compares: a table's row, a thing to tick, a
    step. Keyed by the key it was given, else its list and its text."""

    list: str  # the table, checklist or timeline it belongs to, by name
    text: str  # the row's name, the thing to do or bring, the step
    order: NotRequired[float]  # its place in the list
    when: NotRequired[str]  # a date (ISO 8601) or a few words: when it is due or happens
    done: NotRequired[bool]  # ticked
    cells: NotRequired[dict[str, str | float]]  # a row's other columns, by column name
    note: NotRequired[str]
    group: NotRequired[str]  # a checklist line's group head, at most ITEM_GROUP_MAX
    #: COMPOSITION.md 4: a checklist line's estimated cost, and the layer composed under it.
    cost: NotRequired[float]
    currency: NotRequired[str]  # ISO 4217, beside `cost`
    detail: NotRequired[ItemDetailKind]


class RecordOrigin(TypedDict):
    """Where a revision came from (ADR 0042). `ref` is the source's identity: a connector's id, an app's
    id, a site's origin (`https://host`), a file's id; empty for the person, the model, or a source that
    was not named. Two different named sources never revise the same record."""

    kind: OriginKind
    ref: str


class RecordItem(TypedDict):
    id: str  # `rec_...`, one per revision
    space_id: str
    kind: StoredKind
    key: str
    rev: int  # 1 for the first; a change is a new revision, never an edit
    body: dict[str, Any]
    by: RecordBy
    created: str
    origin: NotRequired[RecordOrigin]  # omitted on revisions written before origins were kept
    #: ADR 0066: on a member's record whose author was removed from the project or left; the rows stay
    removed: NotRequired[bool]


class RecordList(TypedDict):
    records: list[RecordItem]
    #: The project's revision the list was read at (ADR 0050); a window refuses a list older than the
    #: revision it drew. Omitted on a record's history, which no revision orders.
    region_rev: NotRequired[int]


class RecordPutBody(TypedDict):
    """POST /spaces/{id}/records: a record in the person's own hand."""

    kind: RecordKind
    body: dict[str, Any]
    key: NotRequired[str]  # for a kind keyed by name (a request, a promise, an event, a note)


class TrackVerdictBody(TypedDict):
    verdict: TrackVerdict
    genre: NotRequired[str]
    note: NotRequired[str]


class TickBody(TypedDict):
    """POST /records/{id}/tick: an item ticked, or the tick taken back."""

    done: bool


class KindsBody(TypedDict):
    kinds: list[RecordKind]


class MayRender(TypedDict):
    ok: bool
    reasons: list[str]  # plain words, empty when ok


class Binding(TypedDict):
    kind: RecordKind
    filter: NotRequired[dict[str, str | bool | None]]  # body field equals; null means the field is absent
    agg: NotRequired[BindingAgg]
    field: NotRequired[str]  # summed / last / series field (a stat's `value`)


class Block(TypedDict):
    id: str  # minted once; a recompose keeps it
    kind: BlockKind
    title: str
    span: int  # 1..12 columns
    binding: NotRequired[Binding]
    config: dict[str, Any]
    #: The blueprint tile it fills, by the tile's id; one of the project's workspace (GET
    #: /spaces/{id}/workspace), else refused. A part whose id is a tile's fills it.
    tile: NotRequired[str]
    #: How it is drawn for its situation (ADR NEXT-a, lumen.md); omitted: plain. Only one VARIANTS names
    #: for its kind, else refused.
    variant: NotRequired[PartVariant]


class ReportSpec(TypedDict):
    v: int  # 1
    vocab: int  # the block vocabulary version it was composed against (VOCAB)
    title: str
    blocks: list[Block]
    callout: NotRequired[str]
    #: ADR 0044: the one question the report answers, words only. A composition must name it; a spec
    #: stored before questions were kept has none and reads as an untitled question.
    question: NotRequired[str]
    #: The question's key words, as they stand in it ("18 March"), for the stage's head to accent; omitted
    #: when the composition names none or its words are not in the question.
    question_key: NotRequired[str]


class SeriesPoint(TypedDict):
    t: str
    v: float


class StageCount(TypedDict):
    label: str
    count: int


class RangeValue(TypedDict):
    """The spread of the readings a range part reads (ADR 0046): computed, never drawn by the model."""

    low: float
    median: float
    high: float
    n: int  # readings it was computed from
    q1: NotRequired[float]  # the quartiles, once there are four readings or more
    q3: NotRequired[float]


class BinCount(TypedDict):
    """One bar of a distribution: readings from `low` up to `high` (the last bar includes `high`)."""

    low: float
    high: float
    count: int


class SideCost(TypedDict):
    """One way of being wrong in an error-cost part (ADR 0046): what the records it reads have at stake."""

    label: str  # the model's words, no digits
    count: int  # records read
    cost: NotRequired[float]  # their figures added up; omitted when they carry none, never 0
    unit: NotRequired[str]


class TrendRow(TypedDict):
    """One row of a trend set side by side (a release's signals): its label and its own readings."""

    label: str  # the model's words, no digits
    series: list[SeriesPoint]  # oldest first; empty when it has no readings in one unit
    unit: NotRequired[str]


class GraphNode(TypedDict):
    """A piece of work in a graph part: a request or a promise, as the records keep it now."""

    key: str  # the record's key, which an edge names
    label: str  # the field the part names (`what` by default), as written
    state: GraphNodeState
    critical: bool  # on the chain of open work that ends latest (the path that sets the date)
    record_id: str  # the revision drawn, for L2
    due: NotRequired[str]


#: An edge from the work waited on to the work that waits (`from` is a Python keyword, hence this form).
GraphEdge = TypedDict("GraphEdge", {"from": str, "to": str, "critical": bool})


class GraphValue(TypedDict):
    nodes: list[GraphNode]  # by due time, the undated last
    edges: list[GraphEdge]
    more: int  # pieces of work past GRAPH_NODES_MAX, not drawn


class GaugeValue(TypedDict):
    """A value on its range, every end read from the part's own data: a percent reads on 0 to 100, a
    count on 0 to the whole it is counted of, any other reading between its lowest and highest."""

    value: float
    low: float
    high: float
    n: int  # the readings it was read from, or the records of the whole
    first: NotRequired[float]  # the first reading, a reference mark of the part's own; from two readings


class MatrixCell(TypedDict):
    source: str
    claim: str
    holds: FindingHolds
    record_id: str
    quote: NotRequired[str]
    where: NotRequired[str]


class MatrixValue(TypedDict):
    """An evidence matrix: sources down, claims across, each in the order it was first found."""

    sources: list[str]
    claims: list[str]
    cells: list[MatrixCell]  # one per source and claim found; a pair with none is not covered
    more: int  # findings past MATRIX_SOURCES_MAX or MATRIX_CLAIMS_MAX, not drawn


class MapPlace(TypedDict):
    lat: float
    lon: float
    value: float
    record_id: str
    label: NotRequired[str]  # the reading's subject


class MapValue(TypedDict):
    places: list[MapPlace]  # the latest reading of each subject (or spot), newest first
    unplaced: int  # matching readings that name no place
    more: int  # places past PLACES_MAX, not drawn


class GalleryFrame(TypedDict):
    file_id: str  # the project's file, read through GET /spaces/{id}/files/{file_id} on loopback
    name: str
    mime: str
    record_id: str
    caption: NotRequired[str]


class GalleryValue(TypedDict):
    frames: list[GalleryFrame]  # oldest first
    other: int  # files that are not pictures, or no longer kept
    more: int  # pictures past FRAMES_MAX, not shown


class TableRow(TypedDict):
    record_id: str
    cells: list[str | float | None]  # one per column, in the part's order; null where the record has none
    assumed: NotRequired[bool]  # a row Athena assumed


class TableValue(TypedDict):
    """A table: its columns and their heads, and its rows in the part's order."""

    columns: list[str]  # the fields (or an item's cells) each column reads
    heads: list[str]  # the words over each column
    rows: list[TableRow]
    more: int  # rows past LINES_MAX, not shown


class CheckItem(TypedDict):
    record_id: str
    key: str
    text: str
    done: bool
    when: NotRequired[str]
    group: NotRequired[str]  # its group head (ItemBody.group), for a checklist drawn in groups
    cost: NotRequired[float]  # ItemBody.cost: its estimated cost
    currency: NotRequired[str]  # ISO 4217, beside `cost`
    detail: NotRequired[ItemDetailKind]  # the layer under it (GET /spaces/{id}/items/{record_id}/detail)
    assumed: NotRequired[bool]  # beside `cost`: Athena assumed it (the record's origin); omitted: not


class ChecklistValue(TypedDict):
    """Things to tick, in their order; the person's ticks are revisions of the items."""

    items: list[CheckItem]
    done: int  # of all the items, shown or not
    total: int
    more: int  # items past LINES_MAX, not shown
    #: COMPOSITION.md 4: the sum of its lines' costs, shown or not, in the one currency most of them are in;
    #: omitted when no line has a cost. A line in another currency is never converted: it is counted apart.
    cost_total: NotRequired[float]
    cost_currency: NotRequired[str]  # ISO 4217; omitted when the lines summed name none
    cost_assumed: NotRequired[bool]  # a cost in the sum was assumed
    cost_apart: NotRequired[int]  # lines with a cost in another currency, left out of the sum


class TimelineStep(TypedDict):
    record_id: str
    text: str
    when: NotRequired[str]  # as written: a date, or a few words
    at: NotRequired[str]  # the instant it names (ISO 8601, UTC), when it names one
    done: NotRequired[bool]


class TimelineValue(TypedDict):
    """Steps in order: by the instant each names when every one names one, else by their order."""

    steps: list[TimelineStep]
    dated: bool
    more: int  # steps past LINES_MAX, not shown


class SumApart(TypedDict):
    """What a figure counted apart: its records in another unit, never converted."""

    value: NotRequired[float]  # their total, for a sum; omitted for readings drawn, which have none
    count: int  # how many records are in it
    unit: NotRequired[str]  # omitted for records that name none


class BlockValue(TypedDict):
    count: NotRequired[int]
    #: A figure over more than one unit (a sum, a line, a range, bins) is of the unit most of its records
    #: are in (the first one's, when as many are in another), as a checklist's cost is; the others are
    #: in `apart`.
    value: NotRequired[float]
    apart: NotRequired[list[SumApart]]  # its other units, most records first; omitted when none
    without: NotRequired[int]  # records a sum matched that hold no figure; omitted when none
    #: The records' own unit of `value`, `series`, `range`, `bins`, a gauge or a map (a currency code for
    #: money).
    unit: NotRequired[str]
    series: NotRequired[list[SeriesPoint]]
    items: NotRequired[list[RecordItem]]
    stages: NotRequired[list[StageCount]]
    cards: NotRequired[list[Card]]
    range: NotRequired[RangeValue]  # ADR 0046
    bins: NotRequired[list[BinCount]]  # ADR 0046, lowest first
    sides: NotRequired[list[SideCost]]  # ADR 0046, in the part's order
    rows: NotRequired[list[TrendRow]]  # a trend's rows, in the part's order
    graph: NotRequired[GraphValue]
    gauge: NotRequired[GaugeValue]
    matrix: NotRequired[MatrixValue]
    map: NotRequired[MapValue]
    gallery: NotRequired[GalleryValue]
    table: NotRequired[TableValue]
    checklist: NotRequired[ChecklistValue]
    timeline: NotRequired[TimelineValue]
    overview: NotRequired[OverviewSpec]  # COMPOSITION.md 5: drawn by a need's fourth thread, not computed
    #: How many of the records it draws from Athena assumed (a need's, LIFECYCLE.md §2); omitted when none.
    assumed: NotRequired[int]


class ReportView(TypedDict):
    spec: ReportSpec
    default: bool  # True: no composed spec yet (or the last compose failed); the kinds' default layout
    rendered_at: str
    dropped: int  # blocks the validation door removed
    reasons: list[str]  # why each was removed, plain words
    #: Beside `reasons`, one phrase each for the window to word (arabic.md, Decisions); a reason with no
    #: code of its own is `common.text`, read as written.
    reasons_code: NotRequired[list[Phrase]]
    values: dict[str, BlockValue]  # by block id, computed from records, never from the model
    pinned: list[str]  # block ids
    composed_at: NotRequired[str]
    version: NotRequired[int]  # ADR 0045: the stored version shown; omitted on the default layout
    made: NotRequired[dict[str, BlockMade]]  # ADR 0045: by block id, how each part came to be there
    #: The project's revision it was read at (ADR 0050); always sent, and a window refuses an older one.
    region_rev: NotRequired[int]


class SentReport(TypedDict):
    """One version of the report of a project somebody else shares, as it came (ADR 0066): read only."""

    share_id: str
    space_id: str  # this computer's copy of the project
    project: str
    owner_name: str  # the owner's own words
    version: int
    title: str
    parts: int
    received: str


class SentReports(TypedDict):
    """GET /people/reports: every version this computer was sent, over all projects, newest first."""

    items: list[SentReport]


class SentReportView(TypedDict):
    """GET /people/projects/{share_id}/reports/{version}. A report comes as its layout, and its figures are
    worked out here, now, from this copy's records: `view.values`. An older version shows
    today's figures too."""

    report: SentReport
    view: ReportView


class PinsBody(TypedDict):
    pinned: list[str]


class ReportReuse(TypedDict):
    """Where a reused layout came from (ADR 0045): a version of this project or of one the person named."""

    space_id: str
    version: int
    fit: PatternFit


class ReportVersion(TypedDict):
    """One saved version of a project's report (ADR 0045), newest first in a list."""

    version: int
    saved_at: str
    by: RecordBy  # athena (composed), person (pin, edit, rollback, forgetting a source) or daemon (reuse)
    saved: ReportSaved
    title: str
    blocks: int
    kinds: list[RecordKind]  # the record kinds its parts bind, sorted
    pinned: bool  # saved on a pin: never pruned
    current: bool
    question: NotRequired[str]
    reused: NotRequired[ReportReuse]  # a reused or rolled-back version: the layout it came from


class ReportVersionList(TypedDict):
    versions: list[ReportVersion]  # newest first


class ReportEditBody(TypedDict):
    """The person's own edit (ADR 0045): the whole report as it should stand. It passes the door and the
    design rules whole, or is refused with every reason."""

    spec: ReportSpec


class ComposeBody(TypedDict):
    """`POST .../report/compose`, all optional (ADR 0045). A question the person names is the report's
    question; a saved layout that answers it is reused before any model is asked. `reuse_from` names
    another project whose patterns the person asks for."""

    question: NotRequired[str]
    reuse_from: NotRequired[str]


class ReportPattern(TypedDict):
    """An empty pattern (ADR 0045): a layout with no values, its project's title, its callout or any
    filter that names a record's own words; given only on request."""

    question: str
    kinds: list[RecordKind]
    vocab: int
    version: int
    spec: ReportSpec


class ReportPatternList(TypedDict):
    patterns: list[ReportPattern]  # newest first, one per question and kind set


class PinPartBody(TypedDict):
    """A report part she showed in a reply (ADR 0022), to pin onto the project's report: the turn it was
    shown in and its id there (`part-1`...)."""

    turn_id: str
    part_id: str


class HostShare(TypedDict):
    """What an outside host may see of a project's report through `show_report`, as the person chose.
    Until they choose (`chosen` false), the whole report is shared, as ADR 0021 shows it."""

    chosen: bool
    blocks: list[str]  # block ids shared, in no order; the report's order is kept
    fields: dict[str, list[str]]  # by block id: the only record fields its rows may show
    #: ADR 0060: chosen parts whose kind, binding or settings changed since they were chosen; withheld
    #: from the host until chosen again
    changed: list[str]


class HostShareBody(TypedDict):
    blocks: list[str]
    fields: NotRequired[dict[str, list[str]]]


class LayoutsManifest(TypedDict):
    format: Literal["athena-layouts"]
    schema: int  # LAYOUTS_SCHEMA
    version: str  # the daemon's VERSION
    exported: str  # ISO 8601 UTC
    left_out: list[ExportLeftOut]


class LayoutsPreferences(TypedDict):
    """How the person likes Athena to look and speak, and nothing else."""

    look: Look
    manner: Manner


class ProjectLayout(TypedDict):
    """One project's report as a layout: no figure, no record's own words, no title or callout."""

    id: str
    name: str
    kinds: list[RecordKind]  # the kinds the project keeps
    default: bool  # the layout Athena starts from, never arranged
    spec: ReportSpec  # emptied (`report.patterns.empty`)
    pinned: list[str]  # block ids pinned, of the parts the layout carries
    patterns: list[ReportPattern]


class LayoutsExport(TypedDict):
    """GET /export/layouts: the person's layouts and preferences to take along, with no record value and
    no private field (no brief, memory, conversation, record or key). The full bundle is GET /export."""

    manifest: LayoutsManifest
    preferences: LayoutsPreferences
    projects: list[ProjectLayout]


class ForgetSourceBody(TypedDict):
    origin: RecordOrigin


class SourceForgotten(TypedDict):
    """What forgetting a source took (ADR 0045): its revisions, and the report's parts that read only it."""

    revisions: int
    dropped: list[str]  # block ids taken off the report
    version: NotRequired[int]  # the report version saved without them, when one was


class EvidenceBody(TypedDict):
    """`POST .../report/evidence` (ADR 0093): the binding of a report part, of one of its stages or sides,
    or of a part she showed in a reply; or a figure of the project's own rules, by its id."""

    binding: NotRequired[Binding]
    figure: NotRequired[str]  # `OwnFigureValue.id`; the records are its own rows (`own`)


class EvidenceItem(TypedDict):
    """One record a figure reads, and what it gives the figure when the binding names a field."""

    record: RecordItem
    figure: NotRequired[float]  # its figure in that field; omitted when it holds none
    unit: NotRequired[str]  # the figure's own unit (a currency code for money)
    computed: NotRequired[dict[str, Any]]  # read-time fields (`overdue`, `days_overdue`)


class Evidence(TypedDict):
    """The records behind a figure (ADR 0093): the latest revision of each key the binding matches now,
    newest reading first, at most EVIDENCE_MAX; `total` counts them all."""

    items: list[EvidenceItem]
    total: int
    region_rev: int


class ReportRejection(TypedDict):
    """A composition the door refused whole (ADR 0044): not a report, nothing showable, no question, or
    not answer-first. Kept so the person and the next composition can read why; the last good report
    stands meanwhile."""

    id: str  # `rjc_...`
    at: str
    reasons: list[str]  # plain words, one per broken rule or dropped part
    question: NotRequired[str]  # the question it named, when it named one in words


class ReportRejectionList(TypedDict):
    rejections: list[ReportRejection]  # newest first, at most REJECTIONS_KEPT


class ShownBlocks(TypedDict):
    """Report parts shown in a chat reply (ADR 0022): the same kit and validation door as the report,
    each part full width, every figure computed from records when it was shown, never by the model."""

    blocks: list[Block]  # what survived the door, in her order; may be empty when every part was dropped
    values: dict[str, BlockValue]  # by block id
    dropped: int  # parts the door removed
    reasons: list[str]  # why each was removed, plain words


# --- the report as other assistants see it (ADR 0021, ADR 0024) ---------------------------------


class HostFigure(TypedDict):
    """One computed figure of a part. A stat's one figure has an empty label (the title names it)."""

    label: str
    value: float | None  # null: no reading yet
    about: NotRequired[str]  # what goes before a value that is not exact ("about ")
    unit: NotRequired[str]


class HostBlock(TypedDict):
    id: str
    kind: BlockKind
    title: str
    figures: list[HostFigure]  # at most INLINE_MAX
    rows: list[str]  # at most INLINE_MAX, one plain line per record
    more: int  # figures and rows past INLINE_MAX
    text: NotRequired[str]  # a callout part's sentence


class HostProject(TypedDict):
    id: str
    name: str


class HostView(TypedDict):
    """What the `show_report` view renders (its structuredContent)."""

    project: HostProject
    title: str
    callout: NotRequired[str]
    question: NotRequired[str]  # ADR 0044: the one question the report answers
    default: bool
    rendered_at: str
    blocks: list[HostBlock]


class HostReport(TypedDict):
    """GET /spaces/{id}/report/elsewhere: what `show_report` answers another assistant, read by the app
    behind its own token. `text` is the fallback a host that renders nothing reads, word for word."""

    view: HostView
    text: str
