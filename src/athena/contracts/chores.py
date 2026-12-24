"""Group `automation`: chores and their bench, a chore's draft, and the streams that write and rehearse it."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import EngineId
from athena.contracts.stream import ErrorEvent
from athena.contracts.trust import Card

#: A site on a draft's access step: still to do, signed in (the look said so), or skipped by the person.
AccessState = Literal["open", "signed_in", "skipped"]
#: What the person does with one site on the access step.
AccessAct = Literal["sign_in", "check", "skip", "use_moved"]

# --- chores (ADR 0005) ---------------------------------------------------------------------------

SenseName = Literal["paper", "call", "walk", "circle"]
FeaturedStatus = Literal["proven", "rehearsed", "failing", "unproven"]
BenchWord = Literal["exceeds", "meets", "short"]
ProofOp = Literal[">=", "<="]
#: The app's playbooks/, or the person's own library: <data_dir>/chores/ under the data folder.
ChoreOrigin = Literal["library", "yours"]

# --- drafts: a chore written in conversation (ADR 0007) ------------------------------------------

DraftStep = Literal["describe", "shape", "author", "preview", "rehearse", "verdict", "access", "saved"]
Slot = Literal["need", "apps", "inputs", "steps", "hand", "output", "never"]
SketchKind = Literal["source", "app", "step", "gate", "output", "never"]
NodeOrigin = Literal["you", "athena"]
SketchOpName = Literal["add", "change", "remove", "link"]
Mark = Literal["yes", "no"]
DraftVerdict = Literal["keep", "revise"]
StageView = Literal["drawing", "orbit"]  # the two views of the stage, switched by a tab

FOLLOW_UPS_MAX = 2  # questions per slot after the first
REPAIRS_MAX = 2  # silent authoring repairs before author_failed
SKETCH_NODES_MAX = 60
LABEL_MAX = 80  # a node's label and a suggested answer
DETAIL_MAX = 240  # a node's optional second line
ASK_TEXT_MAX = 240  # one question, shown whole on the stage
SUGGESTIONS_MIN = 2
SUGGESTIONS_MAX = 4
NEED_MAX = 2000


class ChoreApp(TypedDict):
    app_id: str
    name: str


class BenchSummary(TypedDict):
    """The latest bench run of a chore (`playbooks/<id>/bench.json`)."""

    verdict: BenchWord
    reasons: list[str]
    found: int
    eligible: int
    value_found_usd: float
    value_total_usd: float
    false_claims: int
    duplicates: int
    traps_filed: int
    turns: int
    minutes: float
    engine: EngineId
    model: str
    run_at: str  # ISO 8601 UTC
    cost_usd: NotRequired[float]  # omitted = unpriced (a plan-billed CLI engine)


class ProofRow(TypedDict):
    """One row of `senses/proofs.json`: a spike proof measured on one build."""

    sense: SenseName
    id: str  # the proof id, unique per sense (F1, R2...)
    question: str
    bar: float
    op: ProofOp
    passed: bool
    n: int
    measured: NotRequired[float]
    note: NotRequired[str]


class ChoreSummary(TypedDict):
    id: str
    title: str
    short_title: str
    promise: str
    category: str
    job: str
    senses: list[SenseName]  # empty for a chore that is not featured
    featured: FeaturedStatus  # computed from proofs.json, never authored
    origin: ChoreOrigin
    bench: NotRequired[BenchSummary]


class ChoreList(TypedDict):
    chores: list[ChoreSummary]


class ChoreDetail(TypedDict):
    chore: ChoreSummary
    brief: str
    persona: str
    apps: list[ChoreApp]
    proofs: list[ProofRow]
    backends: dict[str, str]  # the sense roles the proofs ran on: segmenter / transcriber / reader


# --- drafts (ADR 0007) ----------------------------------------------------------------------------
# The sketch is the person's picture of the process, not the chore's source: Athena writes the chore
# files in one step once it is agreed. Coverage is computed from the sketch, never claimed by a model.

CoverageValue = float | Literal["skipped"]  # 0, 0.5 or 1; "skipped" = left open with a stated default


class NodeSite(TypedDict):
    """The real website an `app` node happens on (ADR 0014). Athena proposes it in pencil
    (`confirmed: false`); the person confirms it in ink. Only confirmed sites go to the access step."""

    origin: str  # scheme://host[:port]
    url: str  # the address she looks at to see whether the person is signed in
    label: str
    confirmed: bool


class SketchNode(TypedDict):
    id: str
    kind: SketchKind
    slot: Slot
    label: str  # <= LABEL_MAX
    origin: NodeOrigin  # "you": the person's own words, confirmed when added; "athena": a proposal
    confirmed: bool
    detail: NotRequired[str]
    quote: NotRequired[str]  # on the person's nodes: their own words it was drawn from, verbatim
    site: NotRequired[NodeSite]  # `app` nodes only: the real website, when she knows it


# `from` is a Python keyword, so this one is spelled the functional way.
SketchEdge = TypedDict("SketchEdge", {"from": str, "to": str})


class Sketch(TypedDict):
    nodes: list[SketchNode]
    edges: list[SketchEdge]


class SketchOp(TypedDict):
    """One change to the sketch, as applied. `add` and `change` carry the whole node after the change;
    `remove` carries the node or the edge removed; `link` carries the edge."""

    op: SketchOpName
    node: NotRequired[SketchNode]
    edge: NotRequired[SketchEdge]


class Ask(TypedDict):
    slot: Slot
    text: str
    suggestions: list[str]
    follow_up: int  # 0 for the first question on a slot, up to FOLLOW_UPS_MAX


class Coverage(TypedDict):
    need: CoverageValue
    apps: CoverageValue
    inputs: CoverageValue
    steps: CoverageValue
    hand: CoverageValue
    output: CoverageValue
    never: CoverageValue


class PracticeApp(TypedDict):
    """One invented app of a written chore, as the person sees it on the stage."""

    app_id: str
    name: str
    reads: list[str]  # what she can look at there, in plain words
    acts: list[str]  # what she can do there (each waits for a signature)
    rows: int  # invented rows across the tables she reads there


class ExpectedCard(TypedDict):
    """A card Athena expects to file on her practice apps; the person's marks turn it into the key."""

    id: str
    app: str  # the practice app's id
    tool: str  # its act tool
    key: str  # the case the card is about, as truth.json names it
    label: str
    why: str


class ExpectedList(TypedDict):
    expected: list[ExpectedCard]


class KeyMark(TypedDict):
    expected_id: str
    mark: Mark  # yes = eligible, no = a trap
    note: NotRequired[str]


class MissingCard(TypedDict):
    """A card the person says she should have listed. `expected` is filled when Athena could place it
    on her practice apps (a tool and a key); a line she could not place is kept and not scored."""

    text: str
    expected: NotRequired[ExpectedCard]


class NeverLine(TypedDict):
    """A "she must never..." line. `tool` is the act tool it forbids, when Athena could name one and
    the person did not also say yes to that tool; a line without one is kept as words."""

    text: str
    tool: NotRequired[str]


class DraftKey(TypedDict):
    marks: list[KeyMark]
    missing: list[MissingCard]
    never: list[NeverLine]


class DraftSite(TypedDict):
    """One real site on the draft's access step (ADR 0014)."""

    origin: str
    label: str
    probe_url: str
    state: AccessState
    reason: NotRequired[str]  # plain words: what the last look found, when it was not signed in
    tab: NotRequired[int]  # her browser's tab while the person signs in there
    moved_to: NotRequired[str]  # a look ended on another site, not a sign-in page: offered instead


#: A draft's background job: writing the chore, previewing its cards, or the test run.
DraftJobKind = Literal["write", "preview", "rehearse"]
#: `failed`: an engine error or her answer could not be used; `stopped`: the person pressed Stop, or
#: the daemon closed while it ran (found at the next start).
DraftJobState = Literal["running", "done", "failed", "stopped"]


class DraftJob(TypedDict):
    """The draft's last background job. It runs on a daemon thread, survives a closed window, and any
    window re-attaches with `GET /drafts/{id}/job?after=n` (the follow stream). No wall-clock limit on
    `write`; `POST /drafts/{id}/job/stop` ends the model process."""

    kind: DraftJobKind
    state: DraftJobState
    started: str  # ISO 8601 UTC
    events: int  # events the job has emitted so far: the follow cursor
    ended: NotRequired[str]  # once not running
    reason: NotRequired[str]  # failed / stopped: plain words, screen copy


class DraftNotes(TypedDict):
    """What the person says while she works (the stage's "meanwhile"): lines that pre-fill the key at
    the check. Absent before the person says anything; an empty list is "said nothing"."""

    expect: list[str]  # cards they expect her to find; at the check, the ones she missed become missing lines
    never: list[str]  # "she must never" lines


class DraftBadge(TypedDict):
    """A Project's open draft, on `SpaceSummary.draft`: where it stands, for a badge."""

    id: str
    step: DraftStep
    job: NotRequired[DraftJobState]  # the last job's state; absent before the first job


class Draft(TypedDict):
    id: str  # drf_ + 12 hex
    space_id: str  # the draft's Project, made active when the draft starts
    step: DraftStep
    need: str
    sketch: Sketch
    coverage: Coverage
    agreed: bool  # computed: need, apps, hand, output at 1; the rest at 0.5, 1 or skipped
    created: str
    updated: str
    chore_id: NotRequired[str]  # once written
    practice: NotRequired[list[PracticeApp]]  # once written: her practice apps
    ask: NotRequired[Ask]  # while shaping: the question still open, so a reopened stage shows it
    expected: NotRequired[list[ExpectedCard]]  # once previewed
    key: NotRequired[DraftKey]  # once marked
    bench: NotRequired[BenchSummary]  # once a test run has finished
    verdict: NotRequired[DraftVerdict]
    note: NotRequired[str]  # the person's words with a "revise" verdict
    views: NotRequired[dict[StageView, int]]  # stage turns that counted, per view the person answered in
    sites: NotRequired[list[DraftSite]]  # from the keep on: the real sites the access step signs in to
    job: NotRequired[DraftJob]  # the last background job; absent before the first
    notes: NotRequired[DraftNotes]  # what the person said while she worked
    rubbed: NotRequired[list[str]]  # her guesses the person rubbed out (labels); not proposed again


class DraftAbandoned(TypedDict):
    id: str  # DELETE /drafts/{id}: the draft is gone, its Project stays


class NewDraftBody(TypedDict):
    need: str  # 1..NEED_MAX


class SayBody(TypedDict):
    text: str  # "" when the person picked a suggestion
    choice: NotRequired[str]
    view: NotRequired[StageView]  # the view the person answered in; counted on the draft


class ConfirmBody(TypedDict):
    node_ids: list[str]


class DropBody(TypedDict):
    node_ids: list[str]  # Athena's unconfirmed guesses the person rubs out, with their links


class NotesBody(TypedDict):
    """PUT /drafts/{id}/notes: the whole notes, replaced. Allowed at any step before `verdict`."""

    expect: list[str]
    never: list[str]


class KeyBody(TypedDict):
    marks: list[KeyMark]
    missing: list[str]
    never: list[str]


class VerdictBody(TypedDict):
    verdict: DraftVerdict
    note: NotRequired[str]


class AccessBody(TypedDict):
    """POST /drafts/{id}/access, at step `access`; the reply is the Draft.

    - `sign_in` opens the site's address in her browser, in front, and hands the person the wheel
      (the tab is on the draft's site as `tab`). Signing in happens only on the site's own page.
    - `check` looks at the site now: `signed_in` when the look says so, else the site stays `open`
      with the reason in plain words.
    - `skip` leaves the site `skipped`; the project keeps it as signed out, a blocker from day one.
    When no site is `open`, the draft moves to `saved`. A `wheel` app event for the site's tab is the
    desktop's cue to send `check`; nothing is checked on its own.
    """

    origin: str
    act: AccessAct


# --- authoring and the test run (NDJSON streams of POST /drafts/{id}/write and /rehearse) ---------


class AuthorWriting(TypedDict):
    type: Literal["writing"]


class AuthorRepair(TypedDict):
    type: Literal["repair"]
    problems: list[str]  # plain words


class AuthorWritten(TypedDict):
    type: Literal["written"]
    chore_id: str
    practice: list[PracticeApp]


class AuthorFailed(TypedDict):
    type: Literal["author_failed"]
    problems: list[str]


class PreviewStarted(TypedDict):
    type: Literal["previewing"]


class PreviewDone(TypedDict):
    type: Literal["previewed"]
    expected: list[ExpectedCard]


class JobSnapshot(TypedDict):
    """The first line of every job stream: where the job stands when the stream opens."""

    type: Literal["job"]
    job: DraftJob


class JobStopped(TypedDict):
    type: Literal["stopped"]
    reason: str  # plain words


class RehearsalPhase(TypedDict):
    type: Literal["phase"]
    index: int  # from 1
    app: str
    message: str


class RehearsalCard(TypedDict):
    type: Literal["card"]
    card: Card


class RehearsalScored(TypedDict):
    type: Literal["scored"]
    bench: BenchSummary


# A failed write or run streams the turn's ErrorEvent shape: {type: "error", error, reason}, unstamped.

#: POST /drafts/{id}/write.
AuthorEvent = AuthorWriting | AuthorRepair | AuthorWritten | AuthorFailed | ErrorEvent
#: POST /drafts/{id}/preview.
PreviewEvent = PreviewStarted | PreviewDone | ErrorEvent
#: POST /drafts/{id}/rehearse.
RehearsalEvent = RehearsalPhase | RehearsalCard | RehearsalScored | ErrorEvent
#: The job streams (POST /drafts/{id}/write, /preview, /rehearse start a job and follow it; GET
#: /drafts/{id}/job?after=n follows the running or last job). Protocol, in order: one `job` snapshot;
#: then the job's events from index `after` (0 for a POST), as they happen - write: writing, repair*,
#: then written | author_failed | error; preview: previewing, then previewed | error; rehearse: phase,
#: card*, then scored | error; any kind may end in `stopped`. The stream ends after the terminal event.
#: A follow on a job that already ended replays its events from `after` (kept in memory until the
#: daemon closes; after a restart the snapshot alone, with the stored state). A client that leaves
#: changes nothing: the job runs on. A POST while a job runs answers 409 `space_busy`.
JobEvent = JobSnapshot | JobStopped | AuthorEvent | PreviewEvent | RehearsalEvent
