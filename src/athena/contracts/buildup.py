"""Group `projects`: a project built up from one sentence, and what happens after delivery."""

from __future__ import annotations

from typing import Any, Literal, NotRequired, TypedDict

from athena.contracts.base import AnswerSource, EngineId, Phrase, RecordKind
from athena.contracts.own import OwnSet
from athena.contracts.pages import PageKeptFrom, PagePromise
from athena.contracts.projects import CodingAgent, Retention, SpaceSummary
from athena.contracts.stream import DoneEvent, ErrorEvent, StartEvent, TextEvent, TurnStamp
from athena.contracts.trust import KeepApplied, KeepBody, KeepReview, Receipt, SpendCaps
from athena.contracts.twins import ChannelKind

# --- the project build-up (ADR 0080, docs/concepts/next-gen-ui/FRAMEWORK.md) ---------------------------
# One sentence becomes a workspace through a few questions, each of which visibly changes the blueprint.
# Athena writes the plan (the profile, the questions, the parts) under this schema; the daemon computes
# the budget, the blueprint for any set of answers, the picture's counts and the signature. Any of the
# 50 golden paths maps onto `BuildUpPlan` and back without loss (tests/test_contract_buildup.py).

BUDGET_MIN = 2  # FRAMEWORK §3: the question budget is capped to 2-9; a ceiling, not a target
BUDGET_MAX = 9
BUILDUP_SENTENCE_MAX = 600  # the one sentence a build-up starts from
BUILDUP_TITLE_MAX = 40  # a plan's title
TWIN_WHY_MAX = 240  # why a project calls for a twin, one sentence
PART_LABEL_MAX = 42  # a blueprint part's label, read whole at L0
OPTION_LABEL_MAX = 64  # an option's label

#: FRAMEWORK §2. `one_off` is the framework's "one-off".
ProfileRecurrence = Literal["one_off", "recurring", "ongoing"]
ProfileHorizon = Literal["hours", "weeks", "months"]
ProfileExpertise = Literal["novice", "practitioner", "expert"]
ProfileEvidence = Literal["numbers", "documents", "images", "places", "people", "time", "text"]
#: FRAMEWORK §3: the terms of `2 + stakes + reversibility + unknowns + min(parties, 2) + sensitivity`.
BudgetTermName = Literal["base", "stakes", "reversibility", "unknowns", "parties", "sensitivity"]
#: FRAMEWORK §5: how the person answers.
IntakeMode = Literal["interview", "pick", "calibrate", "sort", "place", "converse", "import"]
#: FRAMEWORK §6: how the plan is drawn while it forms.
Archetype = Literal["flow", "pipeline", "matrix", "canvas", "map", "ledger", "timeline"]
#: FRAMEWORK §4, in the order a build-up asks them; `quality` is the quality bar, `after` after delivery.
QuestionModule = Literal[
    "outcome",
    "evidence",
    "method",
    "quality",
    "privacy",
    "autonomy",
    "audience",
    "cadence",
    "budget",
    "after",
]
#: The engine's four kinds, then the kinds a project registers for its intake. A registered kind still
#: resolves to the question's options (their effects are the blueprint's); its stage is `material` and
#: what the person did there is the answer's `payload`. `words` asks for what only the person knows (days,
#: amounts, how many in all): it changes what is counted and not the blueprint, its options are quick
#: answers and may be none, nothing is suggested, and an answer without a value has its `note`.
QuestionKind = Literal["choice", "multi", "scale", "assume", "words", "pick", "calibrate", "sort", "place"]
PartRole = Literal["source", "tile", "output"]  # what Athena reads, a panel of the workspace, what you get
PartSourceKind = Literal["app", "file", "mail", "web", "device", "you"]
#: A tile's drawing (the glyph library of the prototype's journey.js, viewBox 120 x 64).
PartGlyph = Literal[
    "graph", "dist", "list", "spark", "lanes", "map", "image", "triptych", "matrix", "curve", "flow",
    "doc", "people", "range", "steps", "timeline", "gallery", "check", "gauge", "code", "question",
]  # fmt: skip
#: How a part stands now: `set` by an answer; `live` once signed and running; `ghost` a guess from the
#: sentence alone or an option's preview (drawn dashed); `assumed` from an assumed answer; `warm` when
#: what it carries leaves this computer; `needs_signature` an output that waits for the person's.
PartState = Literal["set", "live", "ghost", "assumed", "warm", "needs_signature"]
#: A condition on an earlier answer: it is the value, includes it (multi), or is not it.
ConditionOp = Literal["is", "has", "not"]
DevelopPath = Literal["grow", "reuse", "close"]  # FRAMEWORK §9
#: `reading`: Athena reads the sentence (no plan yet); `asking`; `ready`: every question answered and the
#: signature waits; `signed`: the project and its workspace exist.
BuildUpState = Literal["reading", "asking", "ready", "signed"]


class Profile(TypedDict):
    """How Athena reads the request (FRAMEWORK §2), shown at L1 as "How I read your request"."""

    stakes: int  # 0 low, 1 medium, 2 high, 3 regulated
    reversibility: int  # 0 drafts only, 1 some outbound, 2 irreversible (money, filings, publication)
    unknowns: int  # 0 clear, 1 partial, 2 open
    parties: int  # 0 just me, 1 one other, 2 several, 3 public
    sensitivity: int  # 0 public, 1 personal, 2 special (health, money, minors, people decisions)
    recurrence: ProfileRecurrence
    horizon: ProfileHorizon
    expertise: ProfileExpertise
    evidence: list[ProfileEvidence]  # the dominant first


class BudgetTerm(TypedDict):
    term: BudgetTermName
    value: int  # `parties` counts at most 2


class Budget(TypedDict):
    """The question budget (FRAMEWORK §3), computed by the daemon from the profile, never by a model:
    `raw` is the sum of `terms`, `ceiling` the raw sum capped to BUDGET_MIN..BUDGET_MAX."""

    ceiling: int
    raw: int
    terms: list[BudgetTerm]


class Condition(TypedDict):
    """When a part or a question applies. A list of them holds when every one does; a condition on a
    question not answered yet does not hold."""

    question: str
    op: ConditionOp
    value: str


class PartLayout(TypedDict):
    """Where a part stands, as its archetype reads it; each hint omitted when the archetype places it on
    its own. `w` and `h` are grid cells (flow, canvas); `group` a stage, row, period or region (pipeline,
    matrix, ledger, map); `order` its place within it; `at` a date or a place (timeline, map)."""

    w: NotRequired[int]
    h: NotRequired[int]
    group: NotRequired[str]
    order: NotRequired[int]
    at: NotRequired[str]


class PlanPart(TypedDict):
    """One part of the blueprint as planned. Without `when` and added by no option, it is there from the
    first sketch; with `when`, while that holds; each chosen option then adds its `adds` and takes away
    its `drops`, in question order (the golden paths' engine.js)."""

    id: str
    role: PartRole
    label: str  # at most PART_LABEL_MAX
    detail: NotRequired[str]  # its second line
    kind: NotRequired[PartSourceKind]  # a source's
    glyph: NotRequired[PartGlyph]  # a tile's
    gate: NotRequired[bool]  # an output that waits for a signature; omitted when it does not
    when: NotRequired[list[Condition]]
    layout: NotRequired[PartLayout]


class PartChange(TypedDict):
    """An option's change to a part that stays: new words, a new size, or now behind a signature."""

    part: str
    label: NotRequired[str]
    detail: NotRequired[str]
    layout: NotRequired[PartLayout]
    gate: NotRequired[bool]


class QuestionOption(TypedDict):
    """One answer to offer. A locked option shows its rule and changes nothing (FRAMEWORK §8); a required
    one (multi only) is always chosen and changes nothing."""

    value: str
    label: str  # at most OPTION_LABEL_MAX
    short: NotRequired[str]  # its name in the list of answers
    detail: NotRequired[str]  # its second line
    says: NotRequired[str]  # what Athena says once it is chosen; the picture's preview on hover
    required: NotRequired[bool]
    locked: NotRequired[str]  # the rule, in plain words ("Merging always needs your signature.")
    adds: NotRequired[list[str]]  # part ids
    drops: NotRequired[list[str]]
    changes: NotRequired[list[PartChange]]


class MaterialItem(TypedDict):
    """One thing a registered kind puts on the stage: a candidate to pick, a sample to correct, a card to
    sort, a place to confirm."""

    id: str
    label: str
    detail: NotRequired[str]
    file: NotRequired[str]  # a project file it shows (a scan, a frame), by name
    group: NotRequired[str]  # the bucket a card starts in, the set a candidate belongs to
    fields: NotRequired[dict[str, str]]  # what Athena read on a sample, by field
    at: NotRequired[list[float]]  # a place: latitude and longitude, or x and y on a plan


class KindMaterial(TypedDict):
    """What a question of a registered kind needs on the stage. Typed for pick, calibrate, sort and
    place; `extra` carries what a project's own kind adds."""

    items: list[MaterialItem]
    buckets: NotRequired[list[str]]  # sort: the buckets, in order
    verdicts: NotRequired[list[str]]  # pick: the verdicts offered ("keep", "borrow", "not here")
    extra: NotRequired[dict[str, Any]]


class MaterialMark(TypedDict):
    """A point the person marked on an item: the part of a frame that works, a pin on a plan."""

    item: str
    x: float  # 0 to 1 across the item
    y: float
    note: NotRequired[str]


class KindPayload(TypedDict):
    """What the person did in a registered kind, beside the option it came to."""

    order: NotRequired[list[str]]  # sort: item ids in order
    buckets: NotRequired[dict[str, list[str]]]  # sort: item ids by bucket
    verdicts: NotRequired[dict[str, str]]  # pick: a verdict by candidate
    marks: NotRequired[list[MaterialMark]]  # pick, place
    corrections: NotRequired[dict[str, dict[str, str]]]  # calibrate: by sample, by field, the right value
    point: NotRequired[float]  # calibrate, scale: where on the trade-off, 0 to 1
    extra: NotRequired[dict[str, Any]]


class QuestionHeard(TypedDict):
    """Something the person had already said that this question rests on, so they see they were heard."""

    what: str
    value: str


class BuildUpHeard(QuestionHeard):
    """A fact the person told in the talk, by its name, whether or not it answered what was asked."""

    question: str  # the question it was said at; "" for the first sentence
    words: str  # what they said it in


class Question(TypedDict):
    """One question of the plan (FRAMEWORK §4). It earns its place only if one of its options changes
    the blueprint, or if it asks for facts (`words`)."""

    id: str
    module: QuestionModule
    kind: QuestionKind
    ask: str  # at most ASK_TEXT_MAX
    short: NotRequired[str]  # its name in the Then list and the answers
    why: str  # "Why I ask": what the answer changes
    statement: NotRequired[str]  # assume: what Athena will assume
    ends: NotRequired[list[str]]  # scale: its two ends
    suggest: list[str]  # the suggested value; several for multi, each required one among them
    because: str  # why Athena suggests it
    options: list[QuestionOption]
    when: NotRequired[list[Condition]]  # asked only while this holds
    material: NotRequired[KindMaterial]  # a registered kind's stage
    heard: NotRequired[list[QuestionHeard]]


class DevelopDefault(TypedDict):
    """What Athena will suggest after delivery (FRAMEWORK §9), and why."""

    path: DevelopPath
    why: str


class PlanExample(TypedDict):
    """The golden path a scripted plan replays, so the showcase can label it: its number and id in the
    catalogue, the persona it is told for, and the research it rests on (source ids)."""

    n: int
    id: str
    persona: str
    basis: list[str]


class PlanTwin(TypedDict):
    """A twin this project calls for: somebody in it is written to as the person, in their own voice. Athena's
    proposal; it stands on the paper as a line of its own, and only the signature makes it."""

    why: str  # one sentence to the person, at most TWIN_WHY_MAX
    channels: list[ChannelKind]  # where it would write, as she read it; empty when the words did not say


class BuildUpPlan(TypedDict):
    """What Athena makes of the sentence: the profile and what it sets (the budget, the intake, the
    archetype), the questions, the parts they choose between, the gates and locks, the develop default
    and what done means."""

    title: str  # at most BUILDUP_TITLE_MAX
    #: the title's key words, as they stand in it ("the target date"), for the stage's head to accent;
    #: omitted when the plan names none or its words are not in the title
    title_key: NotRequired[str]
    request: str  # the sentence as Athena restates it
    domain: NotRequired[str]  # plain words ("Money & tax")
    profile: Profile
    budget: Budget
    intake: IntakeMode
    archetype: Archetype
    #: in the framework's module order; at most `budget.ceiling` are asked, any beyond it Athena answers
    #: herself (source `athena`, ADR 0091)
    questions: list[Question]
    parts: list[PlanPart]  # sources, tiles and outputs, each role in its own order
    gates: list[str]  # what always waits for a signature, in plain words
    locks: list[str]  # every rule a locked option names
    develop: DevelopDefault
    done: list[str]  # what "done" means
    example: NotRequired[PlanExample]  # a scripted replay of a golden path; omitted for a real plan
    #: What the project's own page will stand on, and what that page promises; omitted on a plan made before
    #: a project had a page of its own.
    own: NotRequired[OwnSet]
    promise: NotRequired[PagePromise]
    #: omitted when nothing in it is written as the person, and in a project that has a twin already
    twin: NotRequired[PlanTwin]


class Answer(TypedDict):
    question: str
    values: list[str]  # option values; one but for multi
    source: AnswerSource
    note: NotRequired[str]  # the person's own words
    payload: NotRequired[KindPayload]
    at: str


class BlueprintPart(PlanPart):
    """A part as the blueprint shows it now."""

    state: PartState


#: A line from one part to another (a source into a panel, a panel into an output). `from` is a Python
#: keyword, hence this form.
BlueprintLink = TypedDict("BlueprintLink", {"from": str, "to": str, "state": NotRequired[PartState]})


class Blueprint(TypedDict):
    """The blueprint for the answers so far, computed by the daemon from the plan."""

    parts: list[BlueprintPart]
    links: list[BlueprintLink]


class Picture(TypedDict):
    """Athena's picture in plain words (DESIGN "Athena's picture"): the need, what you get and when, what
    she does and what you decide, what happens behind the scenes (copies, simulations, sandboxes), and how
    well she understands the project, in whole percent."""

    need: str
    get: list[str]
    when: NotRequired[str]
    does: list[str]
    decide: list[str]
    behind: list[str]
    understanding: int


class BuildUpChange(TypedDict):
    """What the last answer changed, for "In the blueprint: + Critical path": part ids added, dropped and
    changed, and the answers taken out because their question no longer applies."""

    question: str
    added: list[str]
    dropped: list[str]
    changed: list[str]
    pruned: list[str]


#: What a project may read (ADR 0139): `picture` is a picture sent to the engine that looks at it, `web`
#: the open web without a sign-in, `project` another project.
ReadKind = Literal["file", "site", "web", "mail", "app", "calendar", "device", "project", "picture"]


class ReadGrant(TypedDict):
    """One source a card of this project was signed for (`source_read`)."""

    kind: ReadKind
    ref: str  # an account, a site's origin, the engine a picture is sent to
    label: str
    signed: str
    state: Literal["signed", "gone"]  # `gone`: the person took it back since


class ReadGrants(TypedDict):
    """GET /spaces/{id}/reads, and the answer to DELETE, which takes one back (`?kind=&ref=`)."""

    reads: list[ReadGrant]


class AccessGrant(TypedDict):
    """Read-only access to one source of the blueprint (FRAMEWORK §1.5)."""

    part: str
    label: str
    kind: PartSourceKind
    access: Literal["read"]
    #: `signed`: it stands; `gone`: the person took it back since. Omitted on a grant signed before either
    #: was kept, which reads as `signed`.
    state: NotRequired[Literal["signed", "gone"]]
    enforced: NotRequired[bool]  # the daemon itself refuses what this does not allow; omitted: it does not


class AssumedLine(TypedDict):
    """An answer Athena assumed ("Not sure yet"), as the signature lists it to confirm later."""

    question: str
    line: str


class SignedGoal(TypedDict):
    """A goal as it is signed: what a run is told to do and what done means."""

    title: str
    done_when: str


class SignedPriority(TypedDict):
    """One of the first priorities as it is signed: why it matters ("" when unsaid) and its goals."""

    title: str
    why: str
    goals: list[SignedGoal]


class AccessSignature(TypedDict):
    """The one signature that builds the workspace: the grants, what was checked, what was assumed, and
    what will still wait for a signature in the workspace. `rev` is the build-up's revision it shows."""

    grants: list[AccessGrant]
    checks: list[str]
    assumptions: list[AssumedLine]
    gates: list[str]
    rev: int
    #: A growth only: the person changed the project's brief since the last signature, so it stays as they
    #: wrote it and what the growth adds goes under it.
    brief_kept: NotRequired[bool]
    #: A folder's onboarding only: the commands a run will execute, whole; an option's label may be cut.
    commands: NotRequired[list[str]]
    #: The same, for what runs in a run's fresh copy before its agent starts.
    setup: NotRequired[list[str]]
    #: A folder's onboarding only: the priorities and goals the signature agrees to, as a run is told them.
    work: NotRequired[list[SignedPriority]]
    #: With a page of its own: what the project will keep, and each figure's sentence as it will be counted
    #: (`OwnFigure.says`); omitted together when it has none.
    keeps: NotRequired[list[str]]
    counts: NotRequired[list[str]]
    worked: NotRequired[list[str]]  # some of them with the person's own records: "Turns: 45 = 18 + 12 + 15"
    readings: NotRequired[list[str]]  # how a word that can mean two things was read
    usual: NotRequired[list[str]]  # what she filled in as it is usual in the trade, to be put right later
    uncounted: NotRequired[list[str]]  # what nobody can know yet, so that nothing counts it
    kept_from: NotRequired[list[PageKeptFrom]]  # who must not know of what, out of the page's promise
    page_cost_usd: NotRequired[float]  # what writing the page will take, est.; omitted when nobody can say


class CarryLine(TypedDict):
    """An answer that reaches the workspace, in plain words."""

    question: str
    line: str


class FolderAsk(TypedDict):
    """ADR 0104: the request is for software. Software is built in a folder, so she asks where before she
    plans anything; what stands here is read each time, so it is as this computer is now."""

    name: str  # the project's name, as she read it
    folder: str  # where she would make one: a full path nothing stands at
    new: bool  # False: the request reads as work on software that is there already
    git: bool  # git is on this computer; without it no folder can be worked in
    agents: list[CodingAgent]  # the coding agents on this computer; with none, nothing can be built yet


class FolderMade(TypedDict):
    """The folder a signature makes (ADR 0104): with a history of its own, a readme that holds the idea and
    the answers, and a list of what stays out of the history. Nothing of it is there before."""

    name: str
    folder: str
    agents: list[CodingAgent]  # the coding agents on this computer now; with none, nothing can be built yet


class BuildUp(TypedDict):
    """A build-up session: the sentence, the plan once Athena has read it, the answers and what the
    daemon computes from them. `rev` grows with every change; a signature names the one it was shown."""

    id: str  # `bld_...`
    sentence: str
    state: BuildUpState
    rev: int
    plan: NotRequired[BuildUpPlan]  # omitted while reading
    answers: list[Answer]  # in question order
    current: NotRequired[str]  # the question to answer next; omitted once none is left
    blueprint: Blueprint
    picture: NotRequired[Picture]  # omitted while reading
    last: NotRequired[BuildUpChange]  # omitted before the first answer
    signature: NotRequired[AccessSignature]  # once ready
    #: ADR 0091: for each question that applies, by option value, what choosing it (toggling it, for
    #: multi) would add, drop and change, and the answers it would prune; omitted while reading and once
    #: signed. The same computation as the blueprint's, so a hover shows what an answer will do.
    previews: NotRequired[dict[str, dict[str, BuildUpChange]]]
    carry: list[CarryLine]
    heard: NotRequired[list[BuildUpHeard]]  # what the person told, in the order they told it
    says: NotRequired[str]  # what she says before the next question, in the person's language
    grows: NotRequired[str]  # the project it grows, asking only what changed
    reuses: NotRequired[str]  # the Reuse playbook it started from (ADR 0081)
    space_id: NotRequired[str]  # the project, once signed (the one it grows, when it grows one)
    #: LIFECYCLE.md, 6: the onboarding of a folder (POST /adopt), by the project it sets up.
    adopts: NotRequired[str]
    #: She waits to hear where the software of this request is built (POST /buildups/{id}/folder); there is
    #: no plan before that.
    place: NotRequired[FolderAsk]
    #: The project the page grows in while she still asks; its page is `/spaces/{page_space}/page`.
    page_space: NotRequired[str]
    #: An idea with no folder yet: the one its signature makes, after which it is that folder's onboarding.
    makes: NotRequired[FolderMade]
    #: Something is still being drafted from the answers, so there is no signature yet: an adopted folder's
    #: goals (openwork/first.py), or what the page keeps and how it counts (buildup/behind.py).
    drafting: NotRequired[bool]
    #: Where the goals a folder's signature holds come from: drafted from the answers by the engine, or
    #: by rule (the scripted engine, or a draft that did not come).
    goals: NotRequired[Literal["drafted", "by_rule"]]
    engine: EngineId  # the engine that read the sentence
    simulated: bool  # scripted: a golden path replayed, labelled as simulated
    stopped: NotRequired[str]  # the engine stopped reading, in plain words; say again to retry
    created: str
    updated: str


class BuildUpList(TypedDict):
    """GET /buildups: the open build-ups, newest first (a signed or abandoned one is not listed).
    `?project=` keeps those that grow one project, or, with `none`, those that belong to none yet."""

    buildups: list[BuildUp]


class BuildUpAbandoned(TypedDict):
    id: str
    abandoned: Literal[True]


class NewBuildUpBody(TypedDict):
    """POST /buildups: the sentence; `grows` names a project to grow, so only what changed is asked."""

    sentence: str  # at most BUILDUP_SENTENCE_MAX
    grows: NotRequired[str]
    #: A Reuse playbook the new project repeats: its questions with the answers it kept, each open to
    #: change (ADR NEXT-af). Never together with `grows`.
    reuses: NotRequired[str]


class BuildUpSayBody(TypedDict):
    """POST /buildups/{id}/say (NDJSON, BuildUpEvent): with nothing, Athena reads the sentence and writes
    the plan (again, after `stopped`); with `question` and `text`, she reads the person's own words at that
    question (source `note`): what they tell is kept in `heard`, also when it is no answer, and she then goes
    on with what she proposes (source `assumed`, their words in `note`); with `profile`, the person's
    correction of how she read the request ("How I read your request"), she writes the plan again under it,
    keeping the answers that still fit (ADR 0091)."""

    question: NotRequired[str]
    text: NotRequired[str]
    profile: NotRequired[Profile]


class BuildUpFolderBody(TypedDict):
    """POST /buildups/{id}/folder: where the software of the request is built (ADR 0104). `make`: in a new
    folder, which the signature makes; sent again before that, the name and the folder change. `have`: in
    a folder that is there, the top of a git repository. `none`: nowhere, it is only planned here. Then
    `say` reads on. Answers the build-up."""

    how: Literal["make", "have", "none"]
    name: NotRequired[str]  # make: the project's name; omitted, as it stands
    folder: NotRequired[str]  # a full path; make: omitted, as it stands


class AnswerBody(TypedDict):
    """PUT /buildups/{id}/answers/{question}: the person's answer, or a change to it; answers to questions
    that no longer apply are pruned (`BuildUp.last.pruned`)."""

    values: list[str]
    note: NotRequired[str]
    payload: NotRequired[KindPayload]


class BuildUpSignBody(TypedDict):
    """POST /buildups/{id}/sign: the revision whose signature the person was shown. Another answers 409
    `review_stale`, and nothing is built."""

    rev: int
    #: false: the person took the twin off the paper. Omitted: as the paper stands (a proposed twin is made)
    twin: NotRequired[bool]


class WorkspaceSpec(TypedDict):
    """GET /spaces/{id}/workspace: what the signed build-up built, which the workspace composes in place:
    the blueprint as signed, its grants, gates and locks, the develop default, the answers that carry
    and what done means."""

    space_id: str
    buildup_id: str
    signed: str
    title: str
    title_key: NotRequired[str]  # the plan's key words of the title, for the stage's head to accent
    domain: NotRequired[str]  # the plan's domain in plain words, the head's line of facts names it
    intake: IntakeMode
    archetype: Archetype
    blueprint: Blueprint
    grants: list[AccessGrant]
    gates: list[str]
    locks: list[str]
    develop: DevelopDefault
    carry: list[CarryLine]
    done: list[str]


class BuildUpSigned(TypedDict):
    """The answer to signing: the build-up, the project it created or updated, and its workspace."""

    buildup: BuildUp
    space: SpaceSummary
    workspace: WorkspaceSpec
    #: the id of the twin this signature made, at `setting_up`; the window opens its setup. Omitted when none
    twin: NotRequired[str]


class BuildUpSnapshot(TurnStamp):
    """On the say stream: the build-up as it stands after a step (the plan written, an answer read)."""

    type: Literal["buildup"]
    buildup: BuildUp


#: POST /buildups/{id}/say (NDJSON): her narration as she reads, and the build-up after each step.
BuildUpEvent = StartEvent | TextEvent | BuildUpSnapshot | DoneEvent | ErrorEvent


# --- after delivery: the outcome, and grow, reuse or close (ADR 0081, FRAMEWORK §9) ---------------------

OUTCOME_FACTS_MAX = 4  # the outcome's facts, each backed by receipts or records

#: A step on the grow timeline: done, the one now, the next, and later ones.
StepState = Literal["done", "now", "next", "later"]
#: Where the develop view's suggestion and previews come from (ADR 0094): the signed build-up's answer about
#: after delivery (ADR 0080), or, for a project that was not built up, its own history.
DevelopBasis = Literal["buildup", "history"]


class OutcomeFact(TypedDict):
    """One fact of what was delivered, with what backs it: receipt ids (`rcp_...`), or none when the
    project's records alone carry it. `estimate` marks a value Athena estimated, shown as "est."."""

    label: str
    value: str
    receipts: list[str]
    estimate: NotRequired[bool]
    basis: NotRequired[str]  # ADR 0094: how it was counted, measured or estimated, in plain words
    label_code: NotRequired[Phrase]  # absent for a report part's title
    value_code: NotRequired[Phrase]
    basis_code: NotRequired[Phrase]


class Outcome(TypedDict):
    """GET /spaces/{id}/outcome, once the project is delivered: what came of it in one line and a
    sentence, its facts, the OUTCOME_FACTS_MAX shown first, and the receipts they cite, newest first."""

    space_id: str
    headline: str
    line: str
    facts: list[OutcomeFact]
    receipts: list[Receipt]
    simulated: bool
    at: str
    #: ADR 0094: what the project lacks for a whole outcome, in plain words; [] when nothing is missing.
    missing: list[str]
    headline_code: NotRequired[Phrase]
    line_code: NotRequired[Phrase]
    missing_code: NotRequired[list[Phrase]]


class NextQuestion(TypedDict):
    """A question the next build-up will ask: only what changed (grow) or what the playbook leaves open
    (reuse)."""

    id: str
    ask: str
    ask_code: NotRequired[Phrase]  # absent for a question the build-up's plan wrote


class GrowStep(TypedDict):
    when: str  # plain words ("18 Mar", "Q3")
    label: str
    detail: NotRequired[str]
    state: StepState
    when_code: NotRequired[Phrase]
    label_code: NotRequired[Phrase]
    detail_code: NotRequired[Phrase]  # absent for a receipt's summary


class GrowPreview(TypedDict):
    """Grow: the same workspace takes the next round, with what carries and what it will ask."""

    timeline: list[GrowStep]
    carry: list[str]
    asks: list[NextQuestion]
    carry_code: NotRequired[list[Phrase]]


class KitLine(TypedDict):
    label: str
    detail: NotRequired[str]
    label_code: NotRequired[Phrase]
    detail_code: NotRequired[Phrase]  # absent for the parts' own names


class ReuseRun(TypedDict):
    """One run of the playbook on the preview's measure; `estimate` for a run that has not happened."""

    label: str
    value: float
    estimate: bool
    basis: NotRequired[str]  # ADR 0094: how it was measured or estimated, in plain words
    label_code: NotRequired[Phrase]
    basis_code: NotRequired[Phrase]


KeptWordRole = Literal["title", "part", "detail", "question", "option", "rule"]


class KeptWord(TypedDict):
    """Words a playbook would keep, which the plan wrote from the person's own (ADR NEXT-af): shown before the
    signature, and theirs to change."""

    id: str  # stable for the view's `rev`
    role: KeptWordRole
    words: str


class ReusePreview(TypedDict):
    """Reuse: the shape kept as a playbook, without the history."""

    title: str
    kit: list[KitLine]
    unit: str  # what `runs` measure ("Minutes from first sentence to first forecast")
    runs: list[ReuseRun]
    asks: list[NextQuestion]
    left_out: list[str]
    words: list[KeptWord]  # every one that would be kept, in the order the playbook has them
    unit_code: NotRequired[Phrase]
    left_out_code: NotRequired[list[Phrase]]


class ClosePreview(TypedDict):
    """Close: what stays, what is deleted, whose access ends, and how long the rest is kept (ADR 0049)."""

    keep: list[str]
    remove: list[str]
    revoke: list[str]  # the sources whose read access ends
    retention: Retention
    keep_code: NotRequired[list[Phrase]]
    remove_code: NotRequired[list[Phrase]]
    revoke_code: NotRequired[list[Phrase]]


class SignField(TypedDict):
    label: str
    value: str
    label_code: NotRequired[Phrase]
    value_code: NotRequired[Phrase]  # absent for a name or a title


class DevelopSignature(TypedDict):
    """What the one signature for a path shows: its title, the fields and what was checked."""

    title: str
    fields: list[SignField]
    checks: list[str]
    title_code: NotRequired[Phrase]
    checks_code: NotRequired[list[Phrase]]


class DevelopSigned(TypedDict):
    """ADR 0094: the path last signed for the project, when, and the playbook a reuse saved."""

    path: DevelopPath
    at: str
    playbook: NotRequired[str]  # `rpb_...`


class DevelopView(TypedDict):
    """GET /spaces/{id}/develop, once delivered: Athena's suggestion and why (FRAMEWORK §9, from how
    often the work recurs, unless the outcome says otherwise), why each path, a preview and signature
    for each, and What I'll remember (the review of ADR 0058). `rev` is what a signature names."""

    space_id: str
    suggest: DevelopPath
    because: str
    why: dict[DevelopPath, str]
    grow: GrowPreview
    reuse: ReusePreview
    close: ClosePreview
    signatures: dict[DevelopPath, DevelopSignature]
    review: KeepReview
    rev: int
    simulated: bool
    basis: DevelopBasis  # ADR 0094: from the build-up's answer, or from the project's own history
    missing: list[str]  # ADR 0094: what the previews could not say, in plain words; [] when whole
    signed: NotRequired[DevelopSigned]  # ADR 0094: the path signed last; omitted before any
    because_code: NotRequired[Phrase]  # absent for the build-up's own answer
    why_code: NotRequired[dict[DevelopPath, Phrase]]
    missing_code: NotRequired[list[Phrase]]


class DevelopBody(KeepBody):
    """POST /spaces/{id}/develop: the path and the What I'll remember calls, under one signature. Either
    all of it applies or none: a `rev` other than the view's, or a stale call, answers 409
    `review_stale`."""

    path: DevelopPath
    rev: int
    #: With `reuse`: the kept words the person changed, by KeptWord.id; the rest are kept as shown.
    words: NotRequired[dict[str, str]]


class ReusePlaybook(TypedDict):
    """A delivered project's shape without its personal data (ADR 0081): the parts, questions, gates,
    locks and the answers as option values. Never its records, files, memory, receipts, notes, people
    or history; `left_out` says what was left, in plain words."""

    id: str  # `rpb_...`
    title: str
    made: str
    made_from: str  # the title of the project it came from, as it was then
    intake: IntakeMode
    archetype: Archetype
    parts: list[PlanPart]
    questions: list[Question]
    gates: list[str]
    locks: list[str]
    answers: list[Answer]  # without `note` or `payload`
    left_out: list[str]
    runs: int  # build-ups started from it
    left_out_code: NotRequired[list[Phrase]]
    kinds: NotRequired[list[RecordKind]]  # ADR 0094: the kinds of record its workspace keeps
    caps: NotRequired[SpendCaps]  # ADR 0094: its spending limits (est.), as the project had them


class ReuseList(TypedDict):
    """GET /reuse: the playbooks on this computer, newest first."""

    playbooks: list[ReusePlaybook]


class ReuseDeleted(TypedDict):
    id: str
    deleted: Literal[True]


class DevelopAnswer(TypedDict):
    """The answer to the signature: the project after it, the memory calls applied, and what the path
    made: the next build-up (grow), the playbook (reuse) or what closing kept and stopped (close)."""

    path: DevelopPath
    space: SpaceSummary
    kept: KeepApplied
    buildup: NotRequired[BuildUp]
    playbook: NotRequired[ReusePlaybook]
    retention: NotRequired[Retention]
