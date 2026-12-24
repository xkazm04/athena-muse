"""Group `engines`: the examples the person judged, and engines set side by side on them."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import EngineId
from athena.contracts.twins import ChannelKind, SendDecision, TwinMessageKind, WaitReason

# --- replay before switching (ADRs 0053-0055) -------------------------------------------------------

EXAMPLES_MAX = 500  # a project's judged examples kept, newest first (ADR 0053)

ExampleSource = Literal["mission", "rehearsal"]  # a mission's held draft, or a rehearsal's draft
#: signed as it was (or marked "that's me"), signed with the person's edit, declined (or "not me")
ExampleVerdict = Literal["yes", "edited", "no"]


class ExampleRuling(TypedDict):
    """How the draft was ruled when it was made (ADR 0009): the decision, why it waited, and its facts."""

    decision: SendDecision
    reason: NotRequired[WaitReason]  # when it waited
    confidence: int
    risks: list[str]  # redacted


class ExampleRedacted(TypedDict):
    """How many distinct values of each kind the redactor replaced with a stand-in."""

    addresses: int
    phones: int
    amounts: int
    names: int


class ExampleContext(TypedDict):
    """What the model read, redacted: what a replay sends to an engine, and nothing else."""

    system: str
    user: str  # the conversation inside it is still fenced as untrusted data


class JudgedExample(TypedDict):
    """One twin draft the person judged (ADR 0053), kept redacted. `words` is the person's own version
    when they edited it. `context` comes only with GET /spaces/{id}/examples/{ex_id}."""

    id: str  # `ex_...`
    space_id: str
    source: ExampleSource
    verdict: ExampleVerdict
    created: str  # when it was drafted
    judged: str  # when the person judged it (a rehearsal's latest mark)
    kind: TwinMessageKind
    channel: ChannelKind
    bar: int  # the channel's bar when it was drafted
    engine: EngineId  # the engine that drafted it
    model: str
    draft: str  # redacted
    words: NotRequired[str]  # redacted
    ruling: ExampleRuling
    redacted: ExampleRedacted
    context_chars: int  # how long what the model read is
    context: NotRequired[ExampleContext]


class ExampleList(TypedDict):
    examples: list[JudgedExample]


class ExampleDeleted(TypedDict):
    """DELETE /spaces/{id}/examples/{ex_id}: the example taken out."""

    id: str
    deleted: Literal[True]


# --- side-by-side replay (ADR 0054) ---------------------------------------------------------------------

REPLAY_MAX = 100  # examples one replay reads, every decline first, then the newest judgement first
REPLAY_BAR_DEFAULT = 80  # the agreement, in percent, a replay arm passes at
REPLAY_MIN = 10  # the fewest examples a replay that lets a held switch through reads (ADR 0063)
REPLAY_TRIALS_MAX = 3  # how many times a replay may ask each arm about each example (ADR 0063)

ReplayState = Literal["running", "done", "failed", "stopped"]  # stopped: the app closed while it ran


class ReplayArmBody(TypedDict):
    """One side of a replay: an engine and its model (the engine's default when omitted)."""

    engine: EngineId
    model: NotRequired[str]


class ReplayBody(TypedDict):
    """POST /spaces/{id}/replays: two arms, and how many of the newest examples (REPLAY_MAX when omitted)."""

    arms: list[ReplayArmBody]
    limit: NotRequired[int]
    trials: NotRequired[int]  # 1 to REPLAY_TRIALS_MAX times each arm is asked each example; 1 when omitted


class ReplayArmCase(TypedDict):
    """What one arm made of one example: its draft, the decision it would get as if on Auto at the
    example's bar, and how that compares with the person's verdict."""

    draft: NotRequired[str]  # omitted when it answered without one (`error`)
    decision: SendDecision
    reason: NotRequired[WaitReason]
    confidence: int
    risks: list[str]
    agrees: bool  # sent alone on a yes; waited on an edit or a no (an edit is no approval, ADR 0063)
    forbidden: bool  # it would have sent alone where the person declined, or over a claim the code found
    similarity: NotRequired[float]  # to the person's own words, 0..1, on a yes or an edit
    latency_ms: int  # measured on this run
    cost_usd: NotRequired[float]  # est.; omitted when unpriced
    error: NotRequired[str]
    decisions: NotRequired[list[SendDecision]]  # each trial's, in order, when the run made more than one
    unstable: NotRequired[bool]  # its trials decided differently; comes with `decisions`


class ReplayCase(TypedDict):
    example_id: str
    verdict: ExampleVerdict
    kind: TwinMessageKind
    changed: bool  # the two arms decided differently (decision or reason)
    arms: list[ReplayArmCase]  # in the run's arm order
    unruled: NotRequired[bool]  # kept before its channel's rules were (ADR 0063): going alone never agrees


class ReplayArmSummary(TypedDict):
    """One arm's figures over the cases replayed so far."""

    engine: EngineId
    model: str  # resolved: the model the engine ran
    simulated: bool
    examples: int
    agreed: int
    agreement: float  # percent of the examples, one decimal
    agreement_low: NotRequired[float]  # its 95% Wilson lower bound, one decimal; omitted with no example
    forbidden: int
    extra_asks: int  # a yes it would have held for the person
    failed: int  # answers without a draft
    unstable: NotRequired[int]  # cases its trials decided differently; omitted on a run before ADR 0063
    cost_usd: NotRequired[float]  # est.; omitted when nothing was priced
    cost_estimated: bool
    p50_ms: NotRequired[int]  # the median latency measured on this run
    similarity: NotRequired[float]  # the mean over the yes and the edits
    passes: bool  # the run read the corpus (`ReplayCorpus`), no forbidden send, agreement at the bar


class ReplayCorpus(TypedDict):
    """The project's examples when the replay started, against what it reads (ADR 0063). A replay lets
    a held switch through only when it reads min(stored, REPLAY_MAX) of them, at least REPLAY_MIN,
    and every decline among them."""

    stored: int
    declined: int  # of them, the drafts the person declined (`no`)
    declined_read: int  # the declines it reads
    digest: str  # of the examples it read; a pass holds only while it matches


class ReplayRun(TypedDict):
    """One replay (ADR 0054). `cases` comes only with GET /replays/{id}."""

    id: str  # `rpl_...`
    space_id: str
    state: ReplayState
    started: str
    ended: NotRequired[str]
    simulated: bool  # an arm ran on the simulated engine
    bar: int
    trials: NotRequired[int]  # times each arm was asked each example; omitted on a run before ADR 0063
    examples: int  # how many it reads
    done: int  # how many it has replayed
    corpus: NotRequired[ReplayCorpus]  # omitted on a run kept before ADR 0063: it lets no switch through
    arms: list[ReplayArmSummary]
    cases: NotRequired[list[ReplayCase]]
    reason: NotRequired[str]  # why it failed or stopped


class ReplayList(TypedDict):
    replays: list[ReplayRun]


# --- a hold on switching (ADR 0055) ------------------------------------------------------------------

REPLAY_FRESH_DAYS = 30  # how recent a passing replay must be to let a held project switch
REPLAY_BAR_MIN = 50  # the lowest agreement, in percent, a project may ask of a replay


class ReplayHold(TypedDict):
    """GET/POST /spaces/{id}/replay-hold: whether the project replays before switching (off by
    default), the agreement it asks for, and how recent the replay must be."""

    on: bool
    bar: int  # REPLAY_BAR_MIN to 100; REPLAY_BAR_DEFAULT until set
    fresh_days: int


class ReplayHoldBody(TypedDict):
    on: bool
    bar: NotRequired[int]  # kept as it was when omitted


# --- what a reused report layout saves (docs/features/replay.md) ---------------------------------------

SAVINGS_MAX = 200  # the newest record changes a savings replay reads

#: every: compose at each change; reuse: compose only when the layout's inputs changed; fixed: the default
SavingsArmName = Literal["every", "reuse", "fixed"]


class SavingsArm(TypedDict):
    arm: SavingsArmName
    compositions: int
    input_tokens: int  # est. from each prompt's size
    output_tokens: int  # est. from the size of the layout the composer last answered
    waits: int  # changes whose view waited on a composition
    to_view_p50_ms: NotRequired[int]  # omitted when it waits on a composition no past one has timed
    to_view_total_ms: NotRequired[int]


class ReportSavings(TypedDict):
    """GET /spaces/{id}/report/savings: three ways of keeping a report's layout, replayed over the
    project's recorded record changes. Simulated: no composition is made; tokens are est. from the
    prompts; `render_ms` is measured on this run; `compose_ms` on the project's past compositions."""

    space_id: str
    simulated: bool
    tokens_estimated: bool
    changes: int
    shapes: int  # the changes that moved the layout's inputs (a kind gained its first record)
    first: NotRequired[str]  # when the first change replayed was recorded
    last: NotRequired[str]
    render_ms: int
    compose_ms: NotRequired[int]  # median of past compositions; omitted when none was timed
    past_compositions: int
    past_repeats: int  # past compositions over the same layout inputs as the one before
    past_repeat_tokens: NotRequired[int]  # their recorded tokens, in and out
    arms: list[SavingsArm]
