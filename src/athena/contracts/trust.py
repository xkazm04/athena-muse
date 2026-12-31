"""Group `trust`: the action catalog and its gate, cards and receipts, memory, spend and plan usage."""

from __future__ import annotations

from typing import Any, Literal, NotRequired, TypedDict

from athena.contracts.base import AnswerSource, EngineId, ErrorBody, FactSuggest, Phrase
from athena.contracts.trial import TrialGrantKind, TrialState

MEMORY_LIMIT_DEFAULT = 50
MEMORY_LIMIT_MAX = 200
MEMORY_TEXT_MAX = 2000  # a memory in the person's own words (ADR 0039)
#: Characters of the facts that always hold, in core and in each project (ADR 0137)
ALWAYS_ROOM = 2000
MEMORY_UNDO_S = 86400  # a deleted memory can be restored for a day, then it is swept (ADR 0039)
EPISODE_DAYS_MAX = 3650  # the longest retention an exchange can be given, in days (ADR 0039)
REVIEW_FACTS_MAX = 200  # facts a delivery review lists, newest first (projects.md)
REVIEW_EPISODES = 20  # the newest exchanges a delivery review lists
REVIEW_CARDS = 20  # the newest signed or declined cards a delivery review lists as decisions
LEDGER_LIMIT_DEFAULT = 100
LEDGER_MONTHS_MAX = 24  # calendar months `GET /ledger?months=` totals (ADR 0083)
LEDGER_CALLED_HOURS_MAX = 1488  # hours, 62 days: how far back `GET /ledger?called=` tells when calls were
LEDGER_CALLED_STEPS = 400  # into so many parts it cuts that time; calls in one part are told once
LedgerBy = Literal["space", "surface"]  # what `GET /ledger?by=` tells the calls of a month apart by
SPEND_CAP_MAX = 10_000.0  # the largest limit a project may set, in US dollars
RECEIPT_VERSION = 1  # the shape of an action receipt (ADR 0041); a new shape is a new version
RECEIPTS_PAGE_DEFAULT = 50
RECEIPTS_PAGE_MAX = 200
CONFLICTS_LISTED = 200  # memory conflicts with a paired device one read lists, newest first (ADR 0052)
MemoryKind = Literal["episode", "fact"]
MemoryBy = Literal["person", "athena", "twin", "agent", "device"]  # who wrote a memory (ADR 0039)
#: How a memory went into her instructions (ADR 0048): a fact kept for the space, or one recall found.
RecallHow = Literal["always", "kept", "found"]
#: Why a paired device withdrew a core memory (ADR 0052): the person deleted it there, or changed its words.
MarkWhy = Literal["deleted", "corrected"]
ActionClass = Literal["auto", "gated"]
CardState = Literal["waiting", "approved", "declined", "superseded"]
Verdict = Literal["approve", "decline"]
#: What came of an action a receipt records (ADR 0041): `unknown` = it was sent and no answer came, so it
#: may have happened; never read as failed, which would invite a second send.
ReceiptOutcome = Literal["ok", "unknown", "failed"]
Surface = Literal[
    "turn",
    "probe",
    "design",
    "rehearsal",
    "twin",
    "report",
    "routine",
    "replay",
    "run",
    # a page of her own (wave 1)
    "stand",  # what the page stands on: kinds, values, figures, lists
    "page",  # the page written
    "page_mend",
    "page_live",  # likely entries for two weeks
    "page_read",  # the reader of those two weeks
    "page_say",  # a sentence typed under the page
    "page_carry",  # what follows from an entry
    "page_says",  # her words of the day
    "page_reread",  # read once more before the person comes
    "trade",  # what people of the trade would ask first
    "fill",
    "fill_read",  # the second reader of what was put in
    "consult",
    "reading_file",
    "reading",  # a project read for its kind, its stand and its road
    "journal",  # the page of a day
    "tidy",  # her memory gone over by herself, once a day
]
#: What a person would call the work a call was a part of, and would choose a model for (ADR 0226). Which
#: surface and tag are which: `activities.activity_of`.
Activity = Literal[
    "talk",
    "twins",
    "reading",  # and sorting: files, what was typed into a page, her memory, the journal
    "search",
    "reports",
    "pages",
    "plans",  # a project thought through before and beside the work on it
    "code",
    "routines",
    "second",  # opinions of other makers' models
    "pictures",
    "checks",  # engines tried out
]
ActionName = Literal[
    "recall",
    "remember",
    "propose_brief",
    "add_app",
    "forget",
    "sketch",
    "ask",
    "twin_send",
    "twin_note",
    "page_open",
    "page_read",
    "page_find",
    "page_wait",
    "page_scroll",
    "tabs_read",
    "file_list",
    "page_click",
    "page_fill",
    "page_select",
    "page_submit",
    "page_upload",
    "page_download",
    "wheel_handoff",
    "setup_read",
    "setup_act",
    "record_list",
    "record_put",
    "page_tell",
    "twin_send_web",
    "show_report",
    "show_blocks",
    "app_read",
    "app_act",
    "app_fetch",
    "card_status",
    "note_add",
    "note_list",
    "agent_grant",
    "people_admit",
    "link_grant",
    "project_start",
    "usage_status",
    "usage_settings",
    "usage_set",
    "ask_for_key",
    "run_merge",
    "schedule_fetch",
    "goal_done",
    "site_trust",
    "source_read",
    "look_into",
    "all_projects",
    "search_projects",
    "hand_over",
    "begin",
    "twin_add",
]

# The closed action catalog. The daemon is its only author; the class decides whether it runs or
# files a card. A project never changes a class.
CATALOG: dict[ActionName, ActionClass] = {
    "recall": "auto",
    "remember": "auto",
    "propose_brief": "gated",
    "add_app": "gated",
    "forget": "gated",
    # Offered only on a design turn (a twin's setup, ADR 0010); they change the sketch, nothing else.
    "sketch": "auto",
    "ask": "auto",
    # Twins (ADR 0009): one Gmail message (in-thread when replying), one Notion append or create. A
    # draft the send rule lets go alone runs without a card; every other one waits on this class.
    "twin_send": "gated",
    "twin_note": "gated",
    # Her browser (ADR 0013). The class is the floor: a page hand on a tab whose site is not one of
    # the project's sites (ADR 0014) files a card whatever its
    # class says, and a signed card runs only on the tab and the page load it was asked on.
    "page_open": "auto",
    "page_read": "auto",
    "page_find": "auto",
    "page_wait": "auto",
    "page_scroll": "auto",
    "tabs_read": "auto",
    "file_list": "auto",
    "page_click": "gated",
    "page_fill": "gated",
    "page_select": "gated",
    "page_submit": "gated",
    "page_upload": "gated",
    "page_download": "gated",
    "wheel_handoff": "gated",
    # Setting up the private network for several devices (ADR 0017): offered only in the setup
    # conversation. A read answers at once; every change files a card, one per machine-changing step.
    "setup_read": "auto",
    "setup_act": "gated",
    # A project's records (business Phase 1). A read answers at once. The class is the floor: a put of
    # a find (creator, track) runs at once, a put of any other kind files a card.
    "record_list": "auto",
    "record_put": "auto",
    # A sentence told to the page of a project that keeps kinds of its own (ADR 0136), as if typed under
    # it. Offered only there; what it changes is one line of the page's changes, which Undo takes back. After
    # a turn read something from outside, or asked for by another program, it files a card (ADR 0064).
    "page_tell": "auto",
    # A twin's message on a web channel (business Phase 2): Proton mail, a bio link or a comment, sent
    # through her browser. Always a card; never sent alone.
    "twin_send_web": "gated",
    # A view inside an agent host (ADR 0021): the project's report as text, structured figures and a
    # rendered view. Offered only to an outside client's lease on a project that keeps records.
    "show_report": "auto",
    # Report parts in a chat reply (ADR 0022): 1 to 3 parts of the same kit, bound to the project's
    # records. Offered only to a chat turn in a project that keeps records; it reads and changes nothing.
    "show_blocks": "auto",
    # Apps by kind (ADR 0025): a tool whose annotations say it only reads answers at once, any other
    # files a card; on a paired device's instance the card is filed here (ADR 0026). app_fetch pulls a
    # file from an app's output folder into the project's files.
    "app_read": "auto",
    "app_act": "gated",
    "app_fetch": "auto",
    # Outside agents (spark agent-leases): offered only on an agent's lease, never to a chat turn.
    # card_status reads a card that lease filed; notes are append-only. agent_grant is the card the
    # daemon files for an agent's unattended calls; no caller can name it.
    "card_status": "auto",
    "note_add": "auto",
    "note_list": "auto",
    "agent_grant": "gated",
    # A person joining a shared project (ADR 0066): filed by the daemon when their accept arrives, never
    # offered to a model or an outside client as a tool. Signing it sends them the project's history.
    "people_admit": "gated",
    # Connected apps (spark llm-tooling-wiring), both filed by the daemon and never offered as tools:
    # letting an app reach her until revoked, and a project such an app asked for (it connects nothing).
    "link_grant": "gated",
    "project_start": "gated",
    # Usage (ADR 0072): reads answer at once; a change runs at once and files a card when the turn read
    # outside words, as `remember` does (ADR 0064).
    "usage_status": "auto",
    "usage_settings": "auto",
    "usage_set": "auto",
    # The masked field for a key, opened in the main window (ADR 0223). She learns that it is shown, and
    # later what came of it; never a key. Only a turn of hers that read nothing from outside may open it: no
    # card.
    "ask_for_key": "auto",
    # An agent's run (LIFECYCLE.md, 6): merging its branch into the person's checkout. Filed by the run,
    # never offered to a model.
    "run_merge": "gated",
    # A static project's schedule (LIFECYCLE.md, 5): it reads a trusted site and sends nothing, so it is
    # set at once; in a turn that read outside words it files a card the person signs.
    "schedule_fetch": "auto",
    "goal_done": "auto",
    # Trusting the site a schedule reads, for its project. Filed by the daemon, never offered as a tool.
    "site_trust": "gated",
    # Letting her read a source this project has no signature for (ADR 0139). Filed by the daemon when
    # something asks to read it, never offered as a tool.
    "source_read": "gated",
    # The conversation outside any project (ADR 0119). A look at a project answers at once and changes
    # nothing; `begin` only shows a button. A task goes over to a project once the person signs it, and
    # runs there under that project's own rules.
    "look_into": "auto",
    "all_projects": "auto",
    "search_projects": "auto",
    "begin": "auto",
    "hand_over": "gated",
    # A twin for this project (a clone that writes to people as the person): offered in a project's own turn,
    # never to an outside client. Signing makes it, still to be set up; it writes to nobody before it is live.
    "twin_add": "gated",
}


class CoreRecallBody(TypedDict):
    """POST /spaces/{id}/core-recall: let core's facts into this project's recall, or keep them out."""

    on: bool


class MemoryRow(TypedDict):
    id: str
    kind: MemoryKind
    line: str  # <= 240 characters
    created: str
    space_id: str
    # Where it came from (ADR 0039); each omitted when unknown (a row stored before it was kept).
    by: NotRequired[MemoryBy]
    turn_id: NotRequired[str]  # the person's turn it came from
    card_id: NotRequired[str]  # the signed card that wrote it
    device: NotRequired[str]  # the paired device it was received from; omitted for this computer
    edited: NotRequired[str]  # when the person last changed its words; it no longer replicates
    #: ADR 0064: what the turn it came from had read from outside ("the page on example.com"); a fact
    #: with one was kept by the person's signed card (`card_id`)
    read: NotRequired[str]
    #: ADR 0119: kept from the talk outside any project, between her and the person: no project, agent or
    #: connected app finds it, and it stays on this computer. Omitted on any other.
    personal: NotRequired[Literal[True]]
    #: ADR 0119: the project a core exchange was about, which recalls it too. Omitted when none.
    about: NotRequired[str]
    #: ADR 0137: it is before her in every turn it reaches. Omitted on any other.
    always: NotRequired[Literal[True]]
    #: What held right before it; on a page of facts only, omitted when nothing did.
    was: NotRequired[MemoryWas]


class MemoryWas(TypedDict):
    """What a fact took the place of (ADR 0137): its words on one line, and from when until when they
    held."""

    line: str
    since: str
    until: str


#: Why a fact takes the place of another: it `changed`, and the old one is kept as what held until then, or
#: the old one `was_wrong`, and is deleted.
MemoryBecause = Literal["changed", "was_wrong"]


class AlwaysRoom(TypedDict):
    """The characters that the facts holding always in one space take, and how many they may."""

    used: int
    of: int


class MemoryHoldBody(TypedDict):
    """POST /spaces/{id}/memory/{mem_id}/always: pin a fact so that it always holds, or take the pin off. With
    no room for it the answer is 400 and it stays a plain fact."""

    on: bool


class KeptWas(TypedDict):
    id: str
    line: str


class KeptMemory(TypedDict):
    """What one `remember` of hers did, on its line in the reply (ADR 0137): the fact, where it is kept,
    and the one it took the place of. The window's Undo names both back (MemoryUndoBody)."""

    id: str
    line: str
    space_id: str
    personal: NotRequired[Literal[True]]
    always: NotRequired[Literal[True]]
    was: NotRequired[KeptWas]
    undone: NotRequired[Literal[True]]  # the person took it back


class MemoryUndoBody(TypedDict):
    """POST /spaces/{id}/memory/{mem_id}/undo: `was` is the fact this one took the place of, when it did."""

    was: NotRequired[str]


class MemoryUndone(TypedDict):
    """`undone` is false when it had been taken back already; `row` is the older fact, standing again. 409
    when the fact was changed, moved, replaced or forgotten since."""

    id: str
    undone: bool
    row: NotRequired[MemoryRow]


class MemoryConflict(TypedDict):
    """A core memory a paired device holds otherwise (ADR 0017, ADR 0052): its copy has other words
    under the same id (`theirs`), or it withdrew its copy while the words here differ (`withdrawn`).
    The words here stay until the person changes them."""

    id: str
    peer_id: str
    kind: MemoryKind
    created: str
    filed: str  # when this computer kept it aside
    theirs: NotRequired[str]  # their words, on one line
    withdrawn: NotRequired[MarkWhy]
    ours: NotRequired[str]  # the words kept here, on one line, while they are kept as written


class MemoryConflicts(TypedDict):
    """GET /devices/memory/conflicts: newest first, at most CONFLICTS_LISTED; `total` counts them all."""

    conflicts: list[MemoryConflict]
    total: int


class MemoryPage(TypedDict):
    """GET /spaces/{id}/memory?kind&limit, newest first, narrowed by `q` (every word is in it), `since` and
    `until` (when it was kept), `before` (a row's id, for the next page) and `everywhere=1` (core and every
    project). `total` counts all that is asked for, whatever `before` says."""

    rows: list[MemoryRow]
    showing: int
    total: int
    #: With facts only (ADR 0137): every fact that always holds here, core's too, however old, and the room
    #: this space's own take.
    standing: NotRequired[list[MemoryRow]]
    room: NotRequired[AlwaysRoom]


class KeepItem(TypedDict):
    """One memory a delivered project would keep, as the twin's keep-or-drop slip shows a fact: the
    memory with where it came from (ADR 0039), Athena's suggestion and why, in plain words."""

    memory: MemoryRow
    suggest: FactSuggest
    reason: str
    rev: str  # ADR 0058: the revision of its words as listed (16 hex of their digest); a call names it


#: Where a decision a delivered project remembers comes from: an answer of its signed build-up, a card the
#: person signed or declined, or a rule its signed plan keeps (a gate or a lock).
DecisionSource = Literal["answer", "card", "rule"]


class KeepDecision(TypedDict):
    """One decision a delivered project carries (What I'll remember): an answer of its signed build-up, a
    card the person signed or declined (the newest REVIEW_CARDS), or a rule its plan keeps. Its words are
    data, as the plan and the card hold them; the window words what kind of decision it is.

    An answer is the person's to forget: forgotten, it no longer carries into the next build-up when the
    project grows, nor into a playbook as a default. A card and a rule are `fixed`: a signature stays on
    record and a rule is enforced, never only remembered. `forgotten` marks an answer switched off at an
    earlier signature."""

    id: str  # "answer:<question id>", "card:<card id>" or "rule:<n>"; a call names it in `drop`
    source: DecisionSource
    label: str  # an answer: its question's short name, else its ask; a card: its label; a rule: its words
    values: NotRequired[list[str]]  # an answer: the labels of the options chosen, in the question's order
    by: NotRequired[AnswerSource]  # an answer: who gave it
    state: NotRequired[CardState]  # a card: approved or declined
    at: NotRequired[str]  # an answer or a card: when it was decided
    fixed: bool
    forgotten: bool
    rev: str  # ADR 0058's revision of what it says (16 hex of a digest); a call names it


class KeepReview(TypedDict):
    """What a delivered project keeps, on its next page (`/develop`): its facts (newest first, at most
    REVIEW_FACTS_MAX) then its newest exchanges (REVIEW_EPISODES), and how many it keeps of each; and the
    decisions it carries (answers, cards, rules), each worded by the window as a decision."""

    space_id: str
    items: list[KeepItem]
    facts: int
    episodes: int
    episode_days: NotRequired[int]  # how long an exchange is kept; omitted while kept until deleted
    decisions: list[KeepDecision]


class KeepBody(TypedDict):
    """The person's calls on it, inside the one signature (`/develop`). `drop` goes to the trash (restorable
    for a day, ADR 0039); `core` moves facts to core (ADR 0038: never an exchange); the rest is kept as it is.
    `drop` names decisions too (KeepDecision.id, never a fixed one): a dropped answer is forgotten."""

    drop: NotRequired[list[str]]
    core: NotRequired[list[str]]
    #: Every exchange of the project goes, those past the listed ones too: how many the person was shown
    #: (KeepReview.episodes). Another number now refuses the whole decision as stale.
    drop_exchanges: NotRequired[int]
    #: ADR 0058: the revision each id in `drop` or `core` was reviewed at (its KeepItem.rev). One missing,
    #: or words changed since, refuse the whole decision with 409 `review_stale` (KeepStale).
    revs: NotRequired[dict[str, str]]


class KeepStale(ErrorBody):
    """409 `review_stale` (ADR 0058): nothing was applied. `stale` names each call whose words changed
    since the review or that named no revision; `review` is the review as it stands now."""

    stale: list[str]
    review: KeepReview


class KeepApplied(TypedDict):
    """The answer to a review applied: what was dropped and made core, and the review after it."""

    space_id: str
    dropped: list[str]
    made_core: list[str]
    review: KeepReview


class ForgottenRow(MemoryRow):
    """A deleted memory that can still be restored (ADR 0039)."""

    deleted: str
    restore_until: str  # MEMORY_UNDO_S after `deleted`; swept for good after it
    exchange: NotRequired[str]  # the exchange it came from, when that was forgotten with it (its id)


class MemoryDetail(TypedDict):
    """GET /spaces/{id}/memory/{mem_id}: one memory whole. `row.line` is cut at 240 characters; `text` is
    every word, line breaks included, and the only thing the person's edit may start from."""

    row: MemoryRow
    text: str
    exchange: NotRequired[MemoryRow]  # the exchange a fact came from, while it is kept in the same space


class ForgottenList(TypedDict):
    rows: list[ForgottenRow]


class MemoryText(TypedDict):
    """POST /spaces/{id}/memory (a fact in the person's words) and /spaces/{id}/memory/{mem_id} (new
    words for one memory): 1 to MEMORY_TEXT_MAX characters."""

    text: str
    replaces: NotRequired[str]  # a new fact only: the fact of the same space it takes the place of


class MemoryMoveBody(TypedDict):
    """POST /spaces/core/memory/{mem_id}/move: the project a core fact moves into."""

    space_id: str


class Card(TypedDict):
    id: str
    space_id: str
    action: ActionName
    label: str  # plain words: what will happen if signed
    args: dict[str, Any]
    state: CardState
    created: str
    resolved: NotRequired[str]
    outcome: NotRequired[str]  # what a signed card's run said, in plain words
    label_code: NotRequired[Phrase]


class CardList(TypedDict):
    cards: list[Card]


class LedgerRow(TypedDict):
    id: int
    ts: str
    surface: Surface
    space_id: str
    engine: EngineId
    model: str
    input_tokens: NotRequired[int]
    output_tokens: NotRequired[int]
    cost_usd: NotRequired[float]
    cost_estimated: bool
    latency_ms: int
    ok: bool
    error: NotRequired[str]
    #: The code of `error` where the registry knows the sentence. `lab.overtaken` is no failure: she ended the
    #: call herself, because the person had moved on.
    error_code: NotRequired[Phrase]
    #: What the call was for within its surface: a report composition's `layout:<asked|shape>:<key>`,
    #: where the key changes only with the kinds that hold records, the pins or the brief.
    tag: NotRequired[str]
    effort: NotRequired[str]  # how hard the program was asked to think; omitted at its own default
    #: The Claude account it ran on (`UsageAccount.id`). Omitted on another engine, which has one account on a
    #: computer, and on a call from before this was kept: whose it was is not known.
    account: NotRequired[str]


class LedgerTotals(TypedDict):
    """What a set of calls came to. Money billed and the worth of plan use are never one figure (ADR NEXT-ae):
    `cost_usd` is what the person's own keys were billed, the same calls the monthly cap counts."""

    calls: int  # every one, on a key, a plan or this computer
    cost_usd: float
    cost_estimated: bool
    unpriced: NotRequired[int]  # calls billed on a key whose price is not known, never counted as $0
    plan_calls: NotRequired[int]  # calls on a plan the person pays for
    plan_usd: NotRequired[float]  # what those that have a price would cost at list prices (est.)
    free_calls: NotRequired[int]  # calls no account paid for: on this computer's own model, or simulated
    #: Calls on the free trial, and what they cost us at list prices (est.): a gift, never the person's money.
    #: Both are absent where there were none.
    gift_calls: NotRequired[int]
    gift_usd: NotRequired[float]


class LedgerPage(TypedDict):
    rows: list[LedgerRow]
    totals: LedgerTotals
    #: ADR 0083: with `?months=N`, the newest N calendar months that have calls, newest first, over the
    #: same rows as `totals`. Omitted when not asked.
    months: NotRequired[list[LedgerMonth]]
    #: With `?months=N&by=space` or `by=surface`, and no `space`: each of those months in its parts, newest
    #: month first and within one the part with the most calls first. The parts of a month add up to it.
    by: NotRequired[list[LedgerPart]]
    #: With `?called=N`, and no `space`: when each engine was called in the last N hours, however many calls
    #: that were. An engine that was not called then is not among them.
    called: NotRequired[list[LedgerCalled]]


class ActivityRow(TypedDict):
    """What one model did of one activity in the time asked for."""

    activity: Activity
    engine: EngineId
    model: str
    took: LedgerTotals
    input_tokens: int
    output_tokens: int
    untold: int  # calls that said nothing of their tokens, which the two sums are without
    failed: int
    #: The middle one of its calls that were answered, by how long they took; absent where none was.
    ms: NotRequired[int]


class ActivitiesPage(TypedDict):
    """GET /ledger/activities (ADR 0226): who does what. With `?month=YYYY-MM` that month (UTC), else the last
    30 days; with `?space=` one project's."""

    rows: list[ActivityRow]
    month: NotRequired[str]
    months: list[str]  # every month that has calls, in any project, newest first


class LedgerCalled(TypedDict):
    """When one engine was called, for a picture of it: no call is left out, and those in the same
    `LEDGER_CALLED_STEPS`th of the time asked for are told once."""

    engine: EngineId
    at: list[int]  # where each such part begins, seconds since 1970 (UTC), the oldest first


class SpendCaps(TypedDict):
    """A project's spending limits (ADR 0043), in US dollars at list prices (est.); an absent one is no
    limit. `month_usd` caps a calendar month (UTC), `turn_usd` one turn of hers."""

    month_usd: NotRequired[float]
    turn_usd: NotRequired[float]


class SpendCapsBody(TypedDict):
    """POST /spaces/{id}/spend: the limits to set; null clears one, an omitted one is kept."""

    month_usd: NotRequired[float | None]
    turn_usd: NotRequired[float | None]


class LedgerMonth(TypedDict):
    """One calendar month (UTC) of the ledger, its figures as in `LedgerTotals`."""

    month: str  # YYYY-MM
    calls: int
    cost_usd: float
    cost_estimated: bool
    unpriced: NotRequired[int]
    plan_calls: NotRequired[int]
    plan_usd: NotRequired[float]
    free_calls: NotRequired[int]
    gift_calls: NotRequired[int]
    gift_usd: NotRequired[float]


class LedgerPart(TypedDict):
    """One project's calls of a month, or those of one kind of work, its figures as in `LedgerTotals`."""

    month: str  # YYYY-MM
    #: By space a project's id, "" for the core and `erased` for all that were erased; else a `Surface`.
    key: str
    calls: int
    cost_usd: float
    cost_estimated: bool
    unpriced: NotRequired[int]
    plan_calls: NotRequired[int]
    plan_usd: NotRequired[float]
    free_calls: NotRequired[int]
    gift_calls: NotRequired[int]
    gift_usd: NotRequired[float]


class UnmeteredEngine(TypedDict):
    engine: EngineId
    why: str  # plain words: on the person's plan, on the free trial, or on this computer


class GlobalSpend(TypedDict):
    """GET /spend (ADR 0083): one cap over every project this calendar month (UTC), and what was spent
    against it. Only engines on the person's own key are metered; `unmetered` names the others and why.
    `month_usd` is absent when no cap is set."""

    month: str
    spent_usd: float
    held_usd: float
    cost_estimated: bool  # always true: every figure is an estimate
    month_usd: NotRequired[float]
    metered: list[EngineId]
    unmetered: list[UnmeteredEngine]


class GlobalSpendBody(TypedDict):
    """POST /spend: the cap, 0 < cap <= SPEND_CAP_MAX; null clears it."""

    month_usd: float | None


class SpendView(TypedDict):
    """GET /spaces/{id}/spend: a project's limits and what this month has spent against them (est.)."""

    space_id: str
    month: str  # YYYY-MM, UTC
    spent_usd: float  # metered calls this month, at list prices
    held_usd: float  # the estimates of calls running now
    cost_estimated: bool  # always true: every figure is an estimate
    caps: SpendCaps


class ProjectSpend(TypedDict):
    """One project's money this month (est.), beside its limits. What its plan calls would have cost at list
    prices stands apart: nobody was billed for it, and no limit counts it."""

    space_id: str
    spent_usd: float
    held_usd: float
    caps: SpendCaps
    plan_calls: int
    plan_usd: float


class ProjectsSpend(TypedDict):
    """GET /spend/projects: every project that is not the core, in one read, for the page of all projects."""

    month: str  # YYYY-MM, UTC
    cost_estimated: bool  # always true: every figure is an estimate
    items: list[ProjectSpend]


#: Where a rule of a project comes from (GET /spaces/{id}/rules): the phase, the action catalogue's
#: signatures, the twin, an outside agent, the spending limits, local-only, core's memory.
RuleSource = Literal["phase", "catalog", "twin", "agent", "spend", "local_only", "core_recall"]


class SpaceRule(TypedDict):
    """One rule that holds in a project, generated from the daemon's state, never written by a model:
    what it covers, the rule, why it holds (plain words each) and where it comes from. `ref` names it
    within its source (the action, the channel, the lease, the setting)."""

    source: RuleSource
    covers: str
    rule: str
    reason: str
    ref: NotRequired[str]


class SpaceRules(TypedDict):
    """GET /spaces/{id}/rules: every rule that holds there, in the order of their sources."""

    space_id: str
    rules: list[SpaceRule]


class Receipt(TypedDict):
    """One action run on the person's behalf (ADR 0041), written once when it ran or failed to. `actor`
    is `person` (a signed card), `twin`, `routine`, `athena` or `agent:<label>` (the name the person gave
    an outside agent). `target` is who or where it reached (a recipient, a page, a host, an app's
    tool) and `summary` a short line; neither ever holds a message body. `key` is the idempotency key:
    the caller's when it sent one, else the card's id, else minted."""

    id: str  # `rcp_...`
    version: int  # RECEIPT_VERSION when it was written
    space_id: str
    at: str
    actor: str
    action: str  # a catalog action, or `<connector>.<tool>` for a write through a connected account
    target: str
    summary: str
    key: str
    outcome: ReceiptOutcome
    reason: NotRequired[str]  # plain words: why it failed, what it could not hear, or what it said
    card_id: NotRequired[str]  # the signed card, or an agent's signed limits
    lease_id: NotRequired[str]  # the outside agent's lease (kept after it ends, so this resolves)


class ReceiptPage(TypedDict):
    """Newest first. `next` is the cursor for the page after this one (send it as `before`); omitted on
    the last page."""

    receipts: list[Receipt]
    next: NotRequired[str]


# --- usage: plan limits, key budgets and Claude accounts (ADR 0071, ADR 0072) ---------------------

USAGE_BUDGET_MAX = 10_000.0  # the largest monthly budget a provider's key may be given, in US dollars
USAGE_ACCOUNTS_MAX = 10
UsageProvider = Literal["meta", "anthropic", "openai"]
UsagePlanState = Literal[
    "ok", "stale", "signed_out", "unreadable", "not_installed", "local_only", "off", "unread"
]
UsageWindowState = Literal["ok", "rolled"]
UsagePace = Literal["ahead", "on_pace", "behind", "unknown"]
UsageCostState = Literal[
    "ok", "no_key", "locked", "refused", "unreadable", "unreachable", "local_only", "unread"
]
UsageHoldReason = Literal["plan_low", "budget_reached"]
UsageSettingKind = Literal["number", "flag", "choice"]
UsageAccountState = Literal["signed_in", "signed_out", "unknown"]
UsageNoticeKind = Literal[
    "runs_out_early",
    "unused_near_reset",
    "plan_low",
    "budget_near",
    "budget_reached",
    "switched",
    "trial_low",
    "trial_used_up",
]


class UsageWindow(TypedDict):
    """One limit of a plan: the session, the week, or the week of one model. `used_pct` is omitted when it is
    not known now (a window past its reset that was not read since), never 0."""

    id: str  # `session`, `week`, `week:<model>` in lower case, or `window:<minutes>` for another length
    label: str  # plain words
    state: UsageWindowState
    read_at: str  # when the provider's program last said this
    used_pct: NotRequired[float]  # 0-100
    resets_at: NotRequired[str]  # ISO, UTC
    length_s: NotRequired[int]
    elapsed_pct: NotRequired[float]  # how much of the window's time is gone, 0-100
    pace: UsagePace
    run_out_at: NotRequired[str]  # est.; only when it would run out before the reset
    unused_pct: NotRequired[float]  # est.; what would be left at the reset


class UsagePlan(TypedDict):
    """One provider plan Athena watches through its own program. The use is the whole plan's, not only
    Athena's."""

    source: str  # `plan:claude_code:<account id>` or `plan:codex`
    engine: EngineId
    label: str
    state: UsagePlanState
    watched: bool
    active: bool  # the account Athena's next call uses; true for a program with one account
    windows: list[UsageWindow]
    account_id: NotRequired[str]
    plan: NotRequired[str]  # the plan's name as the program says it
    last_ok: NotRequired[str]  # the last good read; a failed one leaves it alone
    reason: NotRequired[str]  # plain words, when `state` is not ok


class UsageRealCost(TypedDict):
    """What the provider says the whole organisation spent this month, read with an admin key. Not one key's
    spend. `tried` is false until a real read has succeeded."""

    state: UsageCostState
    tried: bool
    usd: NotRequired[float]
    refreshed: NotRequired[str]  # when the provider's figures were brought up to date, or read
    reason: NotRequired[str]


class UsageKey(TypedDict):
    """What one provider's key cost this calendar month (UTC) in Athena, against the person's budget. A budget
    warns and holds routines that can wait; it never refuses a call (that is ADR 0043's limits)."""

    provider: UsageProvider
    month: str  # YYYY-MM
    spent_usd: float  # Athena's own metered calls, est.
    held_usd: float  # calls running now, est.
    cost_estimated: bool  # always true
    budget_usd: NotRequired[float]  # omitted when none is set
    used_pct: NotRequired[float]  # of the budget; may pass 100
    forecast_usd: NotRequired[float]  # est. at the month's end; omitted too early to say
    unpriced_calls: NotRequired[int]  # calls this month whose cost is unknown: `spent_usd` lacks them
    real: UsageRealCost


class UsageHold(TypedDict):
    """Why routines marked able to wait are held now."""

    reason: UsageHoldReason
    source: str  # a plan's source, `key:<provider>`, or `trial`
    words: str  # plain words
    until: NotRequired[str]  # the reset, when known


class UsageView(TypedDict):
    """GET /usage: everything known about the plans and keys Athena uses."""

    plans: list[UsagePlan]
    keys: list[UsageKey]
    holding: list[UsageHold]


# What she can think with on all of the person's computers (ADR 0118).
UsageWayKind = Literal["plan", "key", "trial", "local"]
#: How much room a way has, by the settings the notices go by. `low`: at this pace it runs out well before it
#: starts again, or most of its budget is spent (est.). `out`: used up to where routines wait. `unknown`: no
#: figure stands now; the way's `state` says why, and with `ok` a window that just began was not read yet.
UsageRoom = Literal["ok", "low", "out", "unknown"]


class UsageOn(TypedDict):
    """One of the person's computers. `peer_id` and `said` are omitted for the one that answers."""

    name: str
    online: bool  # it answers now
    in_use: bool  # its Athena goes this way, by her Settings there or by an open project's own choice
    model: NotRequired[str]  # what she thinks with there when it is in use; Settings' own first
    peer_id: NotRequired[str]
    said: NotRequired[str]  # when it last told of its ways


class UsageSpent(TypedDict):
    """What a key cost this calendar month (UTC) on one computer: the calls of the Athena there, est."""

    month: str  # YYYY-MM
    spent_usd: float
    held_usd: float  # calls running now
    cost_estimated: bool  # always true
    budget_usd: NotRequired[float]
    used_pct: NotRequired[float]  # of the budget; may pass 100
    forecast_usd: NotRequired[float]  # est. at the month's end
    unpriced_calls: NotRequired[int]


class UsageTrial(TypedDict):
    """What the free trial on one computer has, as our service gave it last."""

    kind: TrialGrantKind  # `month` once a monthly plan pays for it
    state: TrialState
    granted_usd: float
    left_usd: float
    until: NotRequired[str]  # when the grant that is used first ends


class UsageWay(TypedDict):
    """One way Athena can think: a provider's plan, a key of the person's, the free trial, or a model on a
    computer of theirs. A plan several of their computers are signed in to is one way, with its newest
    reading. A key's calls are counted by each computer, so a key is a way on each."""

    #: A plan's source, `key:<provider>`, `plan:muse_code`, `trial` or `local`; after `<peer_id>/` when it is
    #: not here.
    id: str
    kind: UsageWayKind
    engine: EngineId
    provider: NotRequired[UsageProvider]  # omitted for a local model
    on: list[UsageOn]  # the computer that answers first
    state: UsagePlanState  # of the newest reading; `ok` for a key and a local model
    room: UsageRoom
    name: NotRequired[str]  # the person's own name for the account
    plan: NotRequired[str]  # the plan's name as its program says it
    windows: list[UsageWindow]  # a plan's
    first: NotRequired[str]  # the id of the window that ends her work first
    until: NotRequired[str]  # `out`: when there is room again, if that is known
    holds: NotRequired[bool]  # routines that can wait are held for it on this computer
    spent: NotRequired[UsageSpent]  # a key's
    trial: NotRequired[UsageTrial]  # the free trial's


class UsageAcross(TypedDict):
    """GET /usage/across: every way on this computer and on those paired with it, in one lasting order; and
    the paired computers whose ways are not known."""

    ways: list[UsageWay]
    silent: list[UsageOn]


class UsageSetting(TypedDict):
    """One value of the usage service, with its range. The person or Athena may change it. `value` is omitted
    when none is set."""

    key: str
    label: str  # plain words
    kind: UsageSettingKind
    value: NotRequired[float | bool | str]
    default: NotRequired[float | bool | str]
    min: NotRequired[float]
    max: NotRequired[float]
    unit: NotRequired[str]  # percent, hours, minutes, days or USD
    choices: NotRequired[list[str]]


class UsageSettingList(TypedDict):
    """GET and POST /usage/settings answer every setting."""

    settings: list[UsageSetting]


class UsageSettingBody(TypedDict):
    """POST /usage/settings: one change; null puts the default back (or clears a budget)."""

    key: str
    value: float | bool | str | None


class UsageAccount(TypedDict):
    """One Claude account, kept in its own Claude Code folder and signed in by Claude Code itself. Athena
    keeps the folder's place and never reads the login in it."""

    id: str  # `acc_default` is the computer's own
    label: str
    active: bool
    state: UsageAccountState
    own_folder: bool  # Athena made the folder, and removes it with the account
    signing_in: NotRequired[bool]  # Claude Code's own sign-in is open for it, and has not ended yet
    folder: NotRequired[str]
    email: NotRequired[str]
    plan: NotRequired[str]


class UsageAccountList(TypedDict):
    accounts: list[UsageAccount]


class UsageAccountBody(TypedDict):
    """POST /usage/accounts: `folder` names a Claude Code folder the person already has; omitted, Athena makes
    one."""

    label: str
    folder: NotRequired[str]


class UsageSignIn(TypedDict):
    """POST /usage/accounts/{id}/sign_in: whether Claude Code's own sign-in was opened, and the command that
    does the same by hand."""

    started: bool
    command: str


class UsageReading(TypedDict):
    at: str
    used_pct: float
    resets_at: NotRequired[str]


class UsageHistory(TypedDict):
    """GET /usage/history?source=&window=&days=: the kept readings, oldest first."""

    source: str
    window: str
    readings: list[UsageReading]


class UsageAdminKeyBody(TypedDict):
    """POST /usage/admin-keys/{provider}: sealed at once and never answered back. POST and DELETE answer
    UsageView."""

    key: str


class UsageNotice(TypedDict):
    """Something to tell the person, once per window and kind."""

    kind: UsageNoticeKind
    source: str
    words: str  # plain words
    words_code: NotRequired[Phrase]
