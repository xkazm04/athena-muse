"""Group `automation`: twins, their setup, their missions and their rehearsal."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import FactSuggest, Phrase
from athena.contracts.chores import CoverageValue, NodeOrigin
from athena.contracts.stream import (
    CardEvent,
    DoneEvent,
    ErrorEvent,
    StartEvent,
    TextEvent,
    ToolEvent,
    TurnStamp,
)
from athena.contracts.trust import Verdict

# --- twins: a clone that speaks for you (ADR 0008-0010) -------------------------------------------
# A name the wire already uses (`Mark`, `Decision` on a card) is prefixed for twins.

Place = Literal["who", "channels", "voice", "knowledge", "chores", "never", "autonomy", "memory", "mission"]
#: A connected account (ADR 0008).
#: ADR 0084: Slack, WhatsApp and Outlook are named before the channels track builds them; their connect
#: routes answer 501 until then.
ConnectorKind = Literal["gmail", "notion", "slack", "whatsapp", "outlook"]
#: Where a twin speaks: a connected account, or a web channel through her browser (business Phase 2),
#: which is never sent alone.
ChannelKind = Literal["gmail", "notion", "mail_web", "bio", "comment", "slack", "whatsapp", "outlook"]
Autonomy = Literal["review", "assist", "auto"]
TwinState = Literal["setting_up", "live", "paused"]
ChannelStatus = Literal["connected", "needs_sign_in", "disconnected"]
ChannelHealth = Literal["active", "quiet", "stale"]  # omitted on a channel that has never spoken
MissionState = Literal["open", "resolved", "handed_back"]
SendDecision = Literal["sent_alone", "waits"]
#: `auto_expired` / `auto_used_up`: the person's signed limit on sending alone ended (ADR 0036).
#: `your_topic` / `recipient` / `off_topic`: the channel's rules on who and what (ADR 0047): a topic
#: that always goes to the person came up, the address is not one it may write to alone, or none of
#: the topics it may handle alone came up. `by_hand`: a WhatsApp message, which the person copies and
#: sends themselves (ADR 0097).
WaitReason = Literal[
    "review",
    "assist",
    "first_message",
    "below_bar",
    "risk",
    "paused",
    "web_channel",
    "auto_expired",
    "auto_used_up",
    "your_topic",
    "recipient",
    "off_topic",
    "by_hand",
]
TwinMark = Literal["me", "edited", "not_me"]
ChoreKind = Literal["outcome", "inbox", "test", "channel"]
DialSource = Literal["learned", "preset", "you"]
TwinTurnSide = Literal["twin", "other"]
TwinMessageKind = Literal["first_message", "reply"]
MissionSource = Literal["page", "notion"]  # given on the twins page, or taken from its task inbox
PieceOpName = Literal["add", "change", "remove", "dial"]
SetupPanel = Literal["connect", "samples", "style", "pages", "chores", "autonomy", "memory", "rehearsal"]
ConnectState = Literal["idle", "waiting", "exchanging", "done", "failed"]

TWINS_MAX = 20
SAMPLES_MAX = 12  # sent mail the voice is learned from
IMPORT_MAX = 2_000_000  # characters of one exported WhatsApp chat (ADR 0097)
BAR_MIN = 50  # how sure a draft must be, in whole percent, to send alone on Auto
BAR_MAX = 99
BAR_DEFAULT = 80
RISKS_MAX = 5  # lines on one draft's risk list
#: Auto is a signed limit (ADR 0036): how long it holds, in hours, and how many messages it may send alone.
AUTO_HOURS_DEFAULT = 24
AUTO_HOURS_MAX = 168
AUTO_SENDS_DEFAULT = 10
AUTO_SENDS_MAX = 50
#: Rules on who and what (ADR 0047): rules on one channel (its own and one per thread).
TWIN_RULES_MAX = 20
RULE_ITEMS_MAX = 20  # the addresses or topics on one side of one rule
#: How often, in seconds, Gmail threads with an open mission are read while the daemon runs.
POLL_SECONDS_DEFAULT = 300
THREADS_MAX = 20  # recent Gmail conversations the new entry slip offers
SNIPPET_MAX = 200  # characters of a conversation's last message the slip shows
GOALS_MAX = 3  # goals Athena suggests for a new mission
DIAL_MIN = 1  # a style dial's value
DIAL_MAX = 5


# --- twins (ADR 0008-0010) ------------------------------------------------------------------------
# Field names follow docs/features/twins/reference/shared/SCHEMA.md. The daemon computes every
# derived number (`readiness`, `coverage`, `ready`, `open_missions`, `waiting_count`, the stats); an
# unmeasured figure is an omitted key and reads "-", never 0. Percent values are whole numbers 0-100.


class PieceShown(TypedDict):
    """Words of the person's that show how they write: exactly as they stand in that sample, checked by
    code."""

    sample: str
    words: str


class Piece(TypedDict):
    """One part of a twin, on its place in the document. Origin is computed as a sketch node's is."""

    id: str
    place: Place
    label: str  # <= LABEL_MAX
    origin: NodeOrigin  # "you": the person's words, confirmed when added; "athena": her proposal
    confirmed: bool
    detail: NotRequired[str]
    quote: NotRequired[str]  # on the person's pieces: their own words it was drawn from, verbatim
    evidence: NotRequired[list[str]]  # the sample ids it was learned from
    shown: NotRequired[list[PieceShown]]  # ADR 0111: on a line learned from samples, where it shows there


class PlaceCoverage(TypedDict):
    who: CoverageValue
    channels: CoverageValue
    voice: CoverageValue
    knowledge: CoverageValue
    chores: CoverageValue
    never: CoverageValue
    autonomy: CoverageValue
    memory: CoverageValue
    mission: CoverageValue


class StyleDial(TypedDict):
    id: str
    label: str
    low: str  # the word at DIAL_MIN
    high: str  # the word at DIAL_MAX
    value: int  # DIAL_MIN..DIAL_MAX
    source: DialSource


class Sample(TypedDict):
    """A sent message of the person's that the voice may be learned from: their Gmail, Outlook or Slack
    (ADR 0097), or a message they pasted for a web channel."""

    id: str
    to: str
    subject: str
    date: str  # ISO 8601 date
    words: int
    excerpt: str
    suggest: bool  # Athena suggests learning from it
    picked: bool  # the person's choice
    why_not: NotRequired[str]  # when she does not suggest it
    channel: NotRequired[ConnectorKind]  # where it was written, when not Gmail (ADR 0097)
    pasted: NotRequired[bool]  # ADR 0111: they pasted it, so no account was read for it


class NotionPage(TypedDict):
    id: str
    title: str
    kind: str  # Notion's word: "page" or "database"
    suggest: bool
    picked: bool
    why_not: NotRequired[str]


class ChorePreset(TypedDict):
    """A ready-made chore the twin may run (ADR 0005); the catalogue grows with the tools."""

    id: str
    tool: str  # the tool it runs on: "notion" today, others listed as `coming`
    name: str
    does: str
    kind: ChoreKind
    suggest: bool
    picked: bool
    later: NotRequired[bool]  # can be picked once the twin is live
    coming: NotRequired[bool]  # a tool this app cannot reach yet: shown, never picked
    page: NotRequired[str]  # the task inbox: the Notion page it reads, one the twin may read


# `from` is a Python keyword, so this one is spelled the functional way.
MemoryFact = TypedDict(
    "MemoryFact",
    {
        "id": str,
        "fact": str,
        "from": str,  # where she noticed it, in plain words
        "suggest": FactSuggest,
        "reason": NotRequired[str],  # why she suggests it
        "keep": NotRequired[bool],  # the person's call; omitted until they make it
    },
)


class AutonomySplit(TypedDict):
    """A channel with two levels: one for first messages, one for replies."""

    first_message: Autonomy
    reply: Autonomy


class AutoGrant(TypedDict):
    """The person's signed limit on sending alone (ADR 0036): Auto holds until `until` and for `left`
    more messages; every message sent alone spends one."""

    granted: str  # ISO 8601 UTC: when the person set it
    until: str  # ISO 8601 UTC: when it ends
    sends: int  # how many it allowed, 1..AUTO_SENDS_MAX
    left: int  # how many are left


class TwinRule(TypedDict):
    """Who and what a twin may handle alone on its Gmail (ADR 0047), in every conversation or in one.
    A draft goes alone only when every rule that holds there lets it: a thread's rule narrows the
    channel's, never widens it. A side left out leaves that side open."""

    thread: NotRequired[str]  # the Gmail thread it holds in; omitted on the rule for every conversation
    to: NotRequired[list[str]]  # the addresses (ann@x.com) or domains (@x.com) it may write to alone
    topics: NotRequired[list[str]]  # the topics it may handle alone: one of them must come up
    ask: NotRequired[list[str]]  # the topics that always go to the person, whatever the level


class TwinChannel(TypedDict):
    kind: ChannelKind
    account: str
    status: ChannelStatus
    autonomy: Autonomy
    bar: int  # BAR_MIN..BAR_MAX; kept on every level, it only matters where a level is Auto
    split: NotRequired[AutonomySplit]  # when set, it decides the level per kind of message
    grant: NotRequired[AutoGrant]  # while a level is Auto: its signed limit (ADR 0036)
    rules: NotRequired[list[TwinRule]]  # who and what it may handle alone (ADR 0047), the channel's first
    scope: NotRequired[str]  # what it may touch there, in plain words ("practice page only")
    health: NotRequired[ChannelHealth]  # computed from last_at
    last_at: NotRequired[str]


class MissionBeat(TypedDict):
    label: str
    done: bool
    label_code: NotRequired[Phrase]


class MissionTurn(TypedDict):
    """One message of a mission or the dress rehearsal. The twin's turns carry its draft facts."""

    id: str
    side: TwinTurnSide
    text: str  # what was sent, or the draft as it waits
    at: str  # ISO 8601 UTC
    kind: NotRequired[TwinMessageKind]  # the twin's turns from here down
    confidence: NotRequired[int]  # how sure it was, whole percent
    risks: NotRequired[list[str]]  # its risk list, plain words, <= RISKS_MAX
    decision: NotRequired[SendDecision]
    reason: NotRequired[WaitReason]  # when it waits
    bar: NotRequired[int]  # the bar it was held against, when its level was Auto
    elapsed_s: NotRequired[float]  # how long it took to write
    draft: NotRequired[str]  # the waiting draft's id
    mark: NotRequired[TwinMark]  # the person's mark (rehearsal)
    edited_text: NotRequired[str]  # with mark "edited": the person's words
    learned: NotRequired[str]  # what an edit taught it, in plain words


class TwinFiled(TypedDict):
    """What a preset chore wrote when a mission ended."""

    chore: str  # the ChorePreset id
    where: str  # plain words: "Notion: Partnerships"
    row: dict[str, str]


# `with` is a Python keyword, so this one is spelled the functional way.
Mission = TypedDict(
    "Mission",
    {
        "id": str,
        "twin_id": str,
        "title": str,
        "with": str,  # who the conversation is with
        "channel": ChannelKind,
        "goal": str,
        "state": MissionState,
        "beats": list[MissionBeat],
        "turns": list[MissionTurn],
        "created": str,
        "last_at": NotRequired[str],
        "note": NotRequired[str],  # the latest, in plain words ("They said 'by Friday'.")
        "note_code": NotRequired[Phrase],  # absent for a note the model wrote
        "thread": NotRequired[str],  # the Gmail thread it lives on
        "practice": NotRequired[bool],  # the dress rehearsal on a Notion practice page
        "filed": NotRequired[TwinFiled],
        "source": NotRequired[MissionSource],  # where the person gave it (a real mission only)
    },
)


class TwinDraft(TypedDict):
    """A message the twin wrote. A waiting one is a signature card the person may edit."""

    id: str
    twin_id: str
    channel: ChannelKind
    to: str
    subject: str
    text: str
    confidence: int
    risks: list[str]
    decision: SendDecision
    created: str
    mission: NotRequired[str]
    reason: NotRequired[WaitReason]  # when it waits
    bar: NotRequired[int]  # the bar it was held against, when its level was Auto
    card_id: NotRequired[str]  # when it waits
    answers: NotRequired[str]  # the message it replies to; omitted on a first message


class TwinWeek(TypedDict):
    """The last seven days; each figure is omitted until measured."""

    sent: NotRequired[int]
    sent_alone: NotRequired[int]
    held_by_risk: NotRequired[int]
    median_reply_min: NotRequired[float]
    cost_usd: NotRequired[float]  # an estimate; the screen says "est."


class TaskInbox(TypedDict):
    """The task inbox at work (the `task-inbox` preset): the Notion page it reads for new missions, one
    line each ("<who or thread>: <goal>"), and what it made of the page when it last read it."""

    page: str  # the Notion page id
    title: str
    taken: int  # lines it started a mission for, ever
    unplaced: list[str]  # lines it could not place at its last read, each with why; it left them alone
    checked_at: NotRequired[str]  # its last read of the page
    problem: NotRequired[str]  # the page could not be read, plain words


class TwinSummary(TypedDict):
    """One twin: a document in the wallet and a row of the ledger."""

    id: str  # tw_ + 12 hex
    space_id: str
    name: str
    purpose: str
    state: TwinState
    channels: list[TwinChannel]
    week: TwinWeek
    readiness: int  # whole percent: the mean coverage over the places setup requires
    open_missions: int  # open or handed back
    waiting_count: int  # drafts waiting for a signature
    missions: list[Mission]
    waiting: list[TwinDraft]  # drafts waiting for a signature, oldest first
    created: str
    updated: str
    since: NotRequired[str]  # when it first went live
    paused_because: NotRequired[str]
    paused_because_code: NotRequired[Phrase]
    inbox: NotRequired[TaskInbox]  # when the task inbox is picked and reads a page


class TwinAsk(TypedDict):
    place: Place
    text: str
    suggestions: list[str]
    follow_up: int
    panel: NotRequired[SetupPanel]  # the working slip this question needs
    channel: NotRequired[ConnectorKind]  # with panel "connect"


class TwinPreview(TypedDict):
    """How it sounds now (the Mirror's live preview, nested on the voice section): one message from the
    other side and the twin's reply in its current voice. The daemon writes it with one engine call and
    keeps it until the compiled voice changes."""

    inbound: str  # a short message from the other side: the latest one it answered, or an invented one
    text: str  # its reply in its voice now
    changed: list[str]  # what changed in its voice since the last preview, plain words; [] the first time


class TwinDetail(TwinSummary):
    """One twin: a document in the wallet and a row of the ledger."""

    pieces: list[Piece]
    coverage: PlaceCoverage
    ready: bool  # computed: the dress rehearsal may start
    dials: list[StyleDial]
    style_presets: list[str]
    samples: list[Sample]
    pages: list[NotionPage]
    chores: list[ChorePreset]
    memory: list[MemoryFact]
    ask: NotRequired[TwinAsk]  # while setting up: the question still open
    rehearsal: NotRequired[Mission]  # the latest dress rehearsal
    preview: NotRequired[TwinPreview]  # how it sounds, when one is kept for its voice as it is now


class TwinStats(TypedDict):
    """The stat strip. The counts are always known; a weekly sum is omitted until a twin measured it."""

    live: int
    waiting_for_you: int
    missions_open: int
    sent_week: NotRequired[int]
    sent_alone_week: NotRequired[int]
    held_by_risk_week: NotRequired[int]
    cost_usd_week: NotRequired[float]  # est.


class TwinPage(TypedDict):
    twins: list[TwinSummary]
    stats: TwinStats


#: A recent Gmail conversation the new entry slip offers. `with` is a Python keyword, hence this form.
ThreadSummary = TypedDict(
    "ThreadSummary",
    {
        "id": str,  # the Gmail thread id: what a new mission's `thread` names
        "with": str,  # the other side: a name, else an address
        "subject": str,
        "snippet": str,  # an excerpt of its last message (<= SNIPPET_MAX): their words, untrusted
        "last_at": str,  # its last message, ISO 8601 UTC
        "theirs_last": bool,  # the other side spoke last: answering it is a reply
    },
)


class ThreadList(TypedDict):
    """GET /twins/{id}/threads[?channel=outlook|slack]: recent conversations, newest first, at most
    THREADS_MAX (Gmail's when no channel is named)."""

    threads: list[ThreadSummary]


class GoalList(TypedDict):
    """POST /twins/{id}/goals: Athena's suggested goals for a new mission (her pencil), at most
    GOALS_MAX, each <= LABEL_MAX; [] when she has none. The person's own goal always works."""

    goals: list[str]


class Connection(TypedDict):
    """A connected account (ADR 0008). The credential itself never crosses the wire."""

    kind: ConnectorKind
    status: ChannelStatus
    writes: bool  # whether it may send or write; off until a twin needs it
    account: NotRequired[str]
    last_checked: NotRequired[str]
    problem: NotRequired[str]  # plain words
    guide: NotRequired[str]  # until connected: how to connect, in plain words (Gmail: your own Google client)


class ConnectionList(TypedDict):
    connections: list[Connection]


class ConnectFlow(TypedDict):
    """A connect in progress: Google's sign-in in the browser, or a Notion key being checked."""

    state: ConnectState
    detail: NotRequired[str]  # plain words
    detail_code: NotRequired[Phrase]
    url: NotRequired[str]  # while waiting: Google's sign-in page, for when the browser did not open


class NewTwinBody(TypedDict):
    space_id: str


class TwinSayBody(TypedDict):
    text: str  # "" when the person picked a suggestion; the first say carries the need
    choice: NotRequired[str]


class PiecesBody(TypedDict):
    pieces: list[str]  # piece ids: inked on confirm, rubbed out (her unconfirmed ones only) on drop


class SamplesBody(TypedDict):
    ids: list[str]
    #: False: only how the person writes is learned, and nothing about them is noticed for the memory slip
    #: (the first meeting asks for no more than that, ADR 0111).
    facts: NotRequired[bool]


class SentMessages(TypedDict):
    """GET /sent-messages?channel=: what the person sent last from one connected account, as the samples slip
    would show it. Nothing of it is stored, and no engine reads it: it is what they see before they say that
    she may (ADR 0111)."""

    channel: ConnectorKind
    messages: list[Sample]


class DialsBody(TypedDict):
    dials: dict[str, int]  # dial id -> DIAL_MIN..DIAL_MAX; the person's values (source "you")
    preset: NotRequired[str]  # a style preset applied first


class PagesBody(TypedDict):
    ids: list[str]


class ChoresBody(TypedDict):
    ids: list[str]
    inbox: NotRequired[str]  # with `task-inbox`: the picked Notion page it reads


class AutonomyBody(TypedDict):
    channel: ChannelKind
    autonomy: Autonomy
    bar: int
    split: NotRequired[AutonomySplit]
    hours: NotRequired[int]  # with Auto: how long it holds, 1..AUTO_HOURS_MAX (AUTO_HOURS_DEFAULT)
    sends: NotRequired[int]  # with Auto: how many it may send alone, 1..AUTO_SENDS_MAX (AUTO_SENDS_DEFAULT)


class TwinRuleBody(TypedDict):
    """POST /twins/{id}/rules: sets the rule on who and what for the channel, or for one thread of it
    (replacing the one there); a rule with every side empty is removed. Gmail and Outlook take every
    side, Slack topics and `ask` only (ADR 0047, ADR 0097)."""

    channel: ChannelKind
    thread: NotRequired[str]
    to: NotRequired[list[str]]
    topics: NotRequired[list[str]]
    ask: NotRequired[list[str]]


class TwinChannelBody(TypedDict):
    """POST /twins/{id}/channels: the person adds a line the twin speaks on (Gmail, Outlook or Slack,
    connected first), and the messages they sent there are listed for its voice; posted again, they are
    read again. WhatsApp comes in by an exported chat instead (`/import`)."""

    kind: ConnectorKind


class MemoryBody(TypedDict):
    id: str
    keep: bool
    reason: NotRequired[str]


class RehearseBody(TypedDict):
    goal: str


class MarkBody(TypedDict):
    turn: str
    mark: TwinMark
    edited_text: NotRequired[str]


class NewMissionBody(TypedDict):
    thread: str  # a conversation's id (Slack: `C123` or `C123/<ts>`; WhatsApp: a kept chat), or an address
    goal: str
    channel: NotRequired[ConnectorKind]  # gmail (when absent), outlook, slack or whatsapp (ADR 0097)


class GoalsBody(TypedDict):
    """One of the two: the conversation chosen, or the one address of someone new."""

    thread: NotRequired[str]
    to: NotRequired[str]
    channel: NotRequired[ConnectorKind]  # gmail (when absent), outlook, slack or whatsapp (ADR 0097)


class ConnectBody(TypedDict):
    """Gmail: the person's own Google client. Outlook: the client id of their own Microsoft app
    registration (a public client: no secret). Notion and Slack: the key (ADR 0097)."""

    client_id: NotRequired[str]
    client_secret: NotRequired[str]
    key: NotRequired[str]


class DecisionEdit(TypedDict):
    text: str


class DecisionBody(TypedDict):
    """POST /decisions/{card_id}. `edited` is taken on a twin draft's card only."""

    verdict: Verdict
    edited: NotRequired[DecisionEdit]


# The setup stream (POST /twins/{id}/say) is a turn stream: start, text, tool, card, done and error as
# on /run, with the twin's own sketch, ask and coverage lines (the same names as a draft's stage turn,
# twin payloads). Every line carries the turn's id and its place (TurnStamp, ADR 0050).


class PieceOp(TypedDict):
    """One change as applied: add/change carry the whole piece after it, remove the piece, dial the
    whole dial after it."""

    op: PieceOpName
    piece: NotRequired[Piece]
    dial: NotRequired[StyleDial]


class TwinSketchEvent(TurnStamp):
    type: Literal["sketch"]
    ops: list[PieceOp]


class TwinAskEvent(TurnStamp):
    type: Literal["ask"]
    ask: TwinAsk


class TwinCoverageEvent(TurnStamp):
    type: Literal["coverage"]
    coverage: PlaceCoverage
    ready: bool
    readiness: int


#: POST /twins/{id}/say: a turn stream, with the twin's own sketch, ask and coverage lines.
TwinSetupEvent = (
    StartEvent
    | TextEvent
    | ToolEvent
    | CardEvent
    | DoneEvent
    | ErrorEvent
    | TwinSketchEvent
    | TwinAskEvent
    | TwinCoverageEvent
)


# The rehearsal stream (POST /twins/{id}/rehearse): each turn as it is played, then the outcome; a
# failed run streams the turn's ErrorEvent.


class TwinTurnEvent(TypedDict):
    type: Literal["turn"]
    turn: MissionTurn


class TwinOutcomeEvent(TypedDict):
    type: Literal["outcome"]
    state: MissionState
    filed: NotRequired[TwinFiled]


#: POST /twins/{id}/rehearse: each turn as it is played, then the outcome.
TwinRehearsalEvent = TwinTurnEvent | TwinOutcomeEvent | ErrorEvent
