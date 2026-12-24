"""The wire contract between the daemon and the desktop.

Every identifier that crosses the loopback lives here. The desktop reads the same contract as
`apps/desktop/src/lib/contract.ts`, which `scripts/contract_ts.py` writes from this side, comments
included (ADR 0100): change it here, then run the script. JSON keys are snake_case. Absent values: the
key is omitted (never null); core is the empty string `""`; `cost_usd` omitted means unpriced.

Vocabulary: the person's word is Project, the wire's is space (`spc_` ids); `proj_` stays free for
a chore's case.
"""

from __future__ import annotations

from typing import Any, Literal, NotRequired, TypedDict

# A project shared with other people (ADR 0066): the people protocol's answers and its envelope are
# defined once, in its own wire contract, and named here, so every loopback answer is in this file.
from athena.people.wire import BUNDLE_MAX_BYTES as BUNDLE_MAX_BYTES
from athena.people.wire import ENVELOPE_MAX_BYTES as ENVELOPE_MAX_BYTES
from athena.people.wire import FILE_MAX_BYTES as FILE_MAX_BYTES
from athena.people.wire import INVITE_MAX_DAYS as INVITE_MAX_DAYS
from athena.people.wire import BundleAnswer as BundleAnswer
from athena.people.wire import Envelope as Envelope
from athena.people.wire import EnvelopeType as EnvelopeType
from athena.people.wire import HoldCounts as HoldCounts
from athena.people.wire import InviteAnswer as InviteAnswer
from athena.people.wire import InviteItem as InviteItem
from athena.people.wire import InvitesAnswer as InvitesAnswer
from athena.people.wire import MemberItem as MemberItem
from athena.people.wire import MembersAnswer as MembersAnswer
from athena.people.wire import MemberState as MemberState
from athena.people.wire import MissingFile as MissingFile
from athena.people.wire import OfferItem as OfferItem
from athena.people.wire import OffersAnswer as OffersAnswer
from athena.people.wire import OkAnswer as OkAnswer
from athena.people.wire import PersonSync as PersonSync
from athena.people.wire import ProjectsAnswer as ProjectsAnswer
from athena.people.wire import ReceivedReport as ReceivedReport
from athena.people.wire import ReceivedReports as ReceivedReports
from athena.people.wire import Refusal as Refusal
from athena.people.wire import RefusalError as RefusalError
from athena.people.wire import RemoveAnswer as RemoveAnswer
from athena.people.wire import Role as PeopleRole
from athena.people.wire import SelfView as SelfView
from athena.people.wire import ShareAnswer as ShareAnswer
from athena.people.wire import SharedProject as SharedProject
from athena.people.wire import SyncState as SyncState

VERSION = "0.1.0"

# --- ids and caps ---------------------------------------------------------------------------------

SPACE_PREFIX = "spc_"
CORE = ""  # the space of everything outside every project
CORE_ITEM = "core"  # path segment standing in for CORE where an empty segment cannot be written

NAME_MAX = 60
BRIEF_MAX = 1600
APPS_MAX = 24
SITES_MAX = 24  # a project's sites (ADR 0014)
SITE_FRESH_S = 300  # seconds a look at a site stands before the overview or a hand looks again
# Apps by kind (ADR 0025) and apps offered to paired devices (ADR 0026).
APP_LABEL_MAX = 60
APP_TOOLS_MAX = 64  # tools one app lists; the rest are dropped with a reason
APP_TOOL_NAME_MAX = 64  # a tool name she is offered, `<slug>__<tool>` included; longer is dropped
APP_CALL_TIMEOUT_S = 20  # one call to an app; a long job detaches and is read on a later call
APP_IDLE_S = 600  # a tool she starts (stdio) is stopped after this long unused, and at shutdown
APP_FILE_MAX_BYTES = 1073741824  # one file pulled from an app's output folder (1 GiB)
# Outside agents (spark agent-leases): a lease the person connects to one project, its ceiling and notes.
AGENTS_MAX = 8  # live leases per project
AGENT_LABEL_MAX = 40
AGENT_MINUTES_DEFAULT = 30
AGENT_MINUTES_MAX = 240  # the lease ceiling in mcp.py (4 h)
AGENT_CALLS_MAX = 200  # unattended calls a ceiling may allow
AGENT_FILE_MB_MAX = 1024  # a ceiling's file budget, in MB (one file is still APP_FILE_MAX_BYTES)
AGENT_NOTE_MAX = 2000
AGENT_NOTES_LIST_MAX = 50
CARD_WAIT_MAX_S = 20  # card_status may wait this long for a signature
DEVICE_APPS_MAX = 24  # apps wired on this device outside every project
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
CADENCE_MIN_S = 900  # a routine runs at most every 15 minutes
ROUTINE_CEILING_CENTS = 25  # a run's default spend ceiling, in US cents (est.)
RUNS_KEPT = 50  # runs kept per routine
PASTE_MAX = 4000  # one pasted message of the person's, for the voice
HUE_MAX = 359
TEXT_MAX = 8000  # one person message
MEMORY_LIMIT_DEFAULT = 50
MEMORY_LIMIT_MAX = 200
MEMORY_TEXT_MAX = 2000  # a memory in the person's own words (ADR 0039)
MEMORY_UNDO_S = 86400  # a deleted memory can be restored for a day, then it is swept (ADR 0039)
EPISODE_DAYS_MAX = 3650  # the longest retention an exchange can be given, in days (ADR 0039)
RECALL_EXCLUDE_MAX = 50  # memories one turn may leave out of her instructions (ADR 0048)
REVIEW_FACTS_MAX = 200  # facts a delivery review lists, newest first (projects.md)
REVIEW_EPISODES = 20  # the newest exchanges a delivery review lists
REVIEW_CARDS = 20  # the newest signed or declined cards a delivery review lists as decisions
EXPORT_SCHEMA = 1  # the shape of a bundle `GET /export` answers (export.md)
LAYOUTS_SCHEMA = 1  # the shape of `GET /export/layouts`: layouts and preferences only (report.md)
LEDGER_LIMIT_DEFAULT = 100
LEDGER_MONTHS_MAX = 24  # calendar months `GET /ledger?months=` totals (ADR 0083)
SPEND_CAP_MAX = 10_000.0  # the largest limit a project may set, in US dollars
RECEIPT_VERSION = 1  # the shape of an action receipt (ADR 0041); a new shape is a new version
RECEIPTS_PAGE_DEFAULT = 50
RECEIPTS_PAGE_MAX = 200
TOOL_ROUNDS_MAX = 6  # model calls per turn
SELECTION_MAX = 24  # references one composer selection keeps (ADR 0050)
SELECTION_REF_MAX = 120  # characters of one selected reference
ASLEEP_MIN_S = 300  # a gap longer than this, beyond what was waited for, is sleep (ADR 0051)
ASLEEP_SHOWN_S = 86400  # a routine says what it missed while asleep for a day after waking
ASLEEP_KEPT = 50  # the asleep spans kept; the oldest go
ASLEEP_LISTED = 10  # the spans the daemon's status lists, newest first
PENDING_MAX = 100  # items one pending list shows, most urgent first; its counts count them all
CONFLICTS_LISTED = 200  # memory conflicts with a paired device one read lists, newest first (ADR 0052)

# --- enums ----------------------------------------------------------------------------------------

ErrorWord = Literal[
    "bad_request",
    "unknown_ref",
    "space_busy",
    "unauthorized",
    "engine_unavailable",
    "space_closed",
    "switch_held",  # ADR 0055: the project replays before switching, and the new engine has not passed
    "review_stale",  # ADR 0058: a delivery review's call names words that changed since, or no revision
    "not_built",  # ADR 0080: the contract names this route, and the track that builds it has not yet
]
#: ADR 0083: `openai_api` (OpenAI's API on the person's key) and `codex` (the Codex CLI on their plan)
#: are planned until the engines track builds them: offered with the reason, never chosen.
EngineId = Literal[
    "muse", "muse_code", "claude_code", "claude_api", "openai_api", "codex", "local", "scripted"
]
#: Where the model key rests (ADR 0033): the environment, the OS seal (DPAPI or the keystore), a file
#: (the owner-only file seal, or a plain file the seal could not take), the process only, or nowhere.
#: `locked` (ADR 0059): a seal that cannot be read now; a key may rest there, so it is not `absent`.
KeySource = Literal["env", "sealed", "file", "memory", "absent", "locked"]
#: Whose key (ADR 0033 as amended): Meta's for Muse, Anthropic's for the Claude API, OpenAI's (ADR 0083).
KeyProvider = Literal["meta", "anthropic", "openai"]
MemoryKind = Literal["episode", "fact"]
#: docs/concepts/next-gen-ui/LIFECYCLE.md: answered once; a project that waits; one with more work than time.
NeedLife = Literal["once", "static", "open"]
SpacePhase = Literal["active", "delivered", "closed"]  # a project's life (projects.md): grow, close
MemoryBy = Literal["person", "athena", "twin", "agent", "device"]  # who wrote a memory (ADR 0039)
#: How a memory went into her instructions (ADR 0048): a fact kept for the space, or one recall found.
RecallHow = Literal["kept", "found"]
#: Why a paired device withdrew a core memory (ADR 0052): the person deleted it there, or changed its words.
MarkWhy = Literal["deleted", "corrected"]
#: `app` = a connected app asked it (a link, spark llm-tooling-wiring): never the person's words.
Role = Literal["person", "athena", "app"]
ActionClass = Literal["auto", "gated"]
CardState = Literal["waiting", "approved", "declined", "superseded"]
Verdict = Literal["approve", "decline"]
#: What came of an action a receipt records (ADR 0041): `unknown` = it was sent and no answer came, so it
#: may have happened; never read as failed, which would invite a second send.
ReceiptOutcome = Literal["ok", "unknown", "failed"]
Surface = Literal["turn", "probe", "design", "rehearsal", "twin", "report", "routine", "replay", "run"]
ActionName = Literal[
    "recall",
    "remember",
    "propose_brief",
    "add_app",
    "forget",
    "portal_read",
    "portal_act",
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
    "run_merge",
    "schedule_fetch",
    "goal_done",
    "site_trust",
]
AppEventType = Literal[
    "card_filed",
    "card_resolved",
    "space_changed",
    "active_space",
    "engine",
    "turn_done",
    "settings",
    "wheel",
    "site",
    "report",
    "routine",
    "draft_job",
    "app",
    "records_changed",
    "woke",
    # ADR 0084
    "twin_changed",
    "receipt_filed",
    "spend_changed",
    "memory_changed",
    "resync",
    # ADR 0069 (voice) and ADR 0068 (connected apps)
    "voice",
    "voice_session",
    "links",
    "usage",
]
#: What waits on the person in a project when they come back to it (vision 3.4): a card to sign, a twin's
#: draft held for a signature, an action that may have happened, a request or promise past due, a
#: routine whose last run failed, or one that missed runs while the daemon was asleep.
PendingKind = Literal[
    "card",
    "twin_draft",
    "unknown",
    "overdue_request",
    "overdue_commitment",
    "routine_failing",
    "routine_blocked",  # only the person can end it: a sign-in, the browser, an engine, a budget
    "routine_missed",  # told, never counted: nothing is asked of the person
]
#: Why the daemon could not run its checks (ADR 0051): the computer slept (the wall clock jumped against
#: the steady clock, or a wait took far longer than asked), or the daemon was not running at all.
AsleepWhy = Literal["slept", "stopped"]
#: A part of a project's window whose results carry the project's revision (ADR 0050): its records, and
#: its report's arrangement. Report parts in a reply carry the records revision they were counted at.
Region = Literal["records", "report"]
#: Her browser's answer when a hand did not run (ADR 0013).
HandReason = Literal["no_browser", "no_tab", "moved", "refused", "timeout", "failed", "unknown_ref"]
WheelState = Literal["back", "closed", "timeout"]
#: A project's site (ADR 0014): what the last look found. `unknown` is "not looked yet, or could not
#: look", never "fine".
SiteAccess = Literal["signed_in", "signed_out", "unknown"]
#: A site on a draft's access step: still to do, signed in (the look said so), or skipped by the person.
AccessState = Literal["open", "signed_in", "skipped"]
#: What the person does with one site on the access step.
AccessAct = Literal["sign_in", "check", "skip", "use_moved"]

# Records and the report (business Phase 1). Kinds are a catalog in code; a project picks from it.
RecordKind = Literal[
    "creator",
    "track",
    "thread",
    "agreement",
    "file",
    "render",
    "release",
    "stat",
    "request",
    "commitment",
    "finding",
    "event",
    "rsvp",
    "note",
    "item",
]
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

# Routines (business Phase 2): the daemon's only background host.
RoutineKind = Literal["watch", "inbox", "stats", "outreach", "twin", "fetch"]
RoutineState = Literal["on", "paused"]
#: ran = did its work; partial = stopped at its ceiling or a missing page, with what it covered;
#: skipped = not admitted (see SkipReason); failed = an error, said in plain words.
RunOutcome = Literal["ran", "partial", "skipped", "failed"]
SkipReason = Literal[
    "running",
    "live_turn",
    "paused",
    "no_browser",
    "signed_out",
    "no_engine",
    "no_twin",
    "no_channel",  # the twin is there, but speaks on none of the channels this needs
    "nothing_to_do",
    "plan_low",
    "budget_reached",
]

# Settings (ADR 0012): the look both windows paint, and how the engine is chosen.
ThemeChoice = Literal["auto", "dark", "light"]  # auto follows the system
TypeScale = Literal["standard", "large"]  # large adds 2 px to every size under the headings
MotionChoice = Literal["system", "calm"]  # calm stills every animation, whatever the system asks
#: ADR 0082: the palette over the one token layer; Pearl and Dune are the UAE looks of the setup.
Palette = Literal["lumen", "pearl", "dune"]
#: ADR 0082: the language of the app's own words; the direction follows from it.
Locale = Literal["en", "ar"]
TextDirection = Literal["ltr", "rtl"]
EngineSource = Literal["env", "setting", "default"]  # who decided the engine turns run on
# Athena's own manner (ADR 0040): how she speaks to the person, never a twin's voice.
MannerLength = Literal["brief", "balanced", "detailed"]
MannerWarmth = Literal["plain", "friendly", "warm"]
MannerChallenge = Literal["rarely", "sometimes", "often"]  # how willing she is to push back
MannerCheckins = Literal["off", "sometimes", "often"]  # about the work; never an emotional check-in
#: `refused`: a rule says no here (local-only, or an address off its manifest), with the reason (ADR 0034).
#: `planned`: this version has no adapter for it yet; the reason names who builds it (ADR 0083).
EngineReadiness = Literal["ready", "no_key", "not_installed", "refused", "simulated", "planned"]
#: Whether a plan engine's program is signed in (ADR 0083), read by its program; `unknown` until read.
PlanSignIn = Literal["signed_in", "signed_out", "unknown"]
#: Where a model list came from: asked of the provider, or Athena's own list when it cannot be asked.
ModelListSource = Literal["provider", "declared"]
#: An engine's manifest (ADR 0034): where the words go, who pays, how it signs in, what its adapter does.
EngineDestination = Literal["device", "cloud"]
EngineBilling = Literal["own_key", "plan", "none"]  # the person's key, their CLI plan, or nothing
EngineAuth = Literal["api_key", "cli_sign_in", "none"]
EngineCapability = Literal["tools", "streaming", "usage", "cancellation", "structured_output"]

# The closed action catalog. The daemon is its only author; the class decides whether it runs or
# files a card. A project never changes a class.
CATALOG: dict[ActionName, ActionClass] = {
    "recall": "auto",
    "remember": "auto",
    "propose_brief": "gated",
    "add_app": "gated",
    "forget": "gated",
    # A chore's invented portals (ADR 0005): a READ tool answers at once, any other files a card.
    "portal_read": "auto",
    "portal_act": "gated",
    # The stage (ADR 0007): offered only on a draft's design turn; they change the sketch, nothing else.
    "sketch": "auto",
    "ask": "auto",
    # Twins (ADR 0009): one Gmail message (in-thread when replying), one Notion append or create. A
    # draft the send rule lets go alone runs without a card; every other one waits on this class.
    "twin_send": "gated",
    "twin_note": "gated",
    # Her browser (ADR 0013). The class is the floor: a page hand on a tab whose site is not one of
    # the project's sites (ADR 0014: set up only by a chore's onboarding) files a card whatever its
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
    # An agent's run (LIFECYCLE.md, 6): merging its branch into the person's checkout. Filed by the run,
    # never offered to a model.
    "run_merge": "gated",
    # A static project's schedule (LIFECYCLE.md, 5): it reads a trusted site and sends nothing, so it is
    # set at once; in a turn that read outside words it files a card the person signs.
    "schedule_fetch": "auto",
    "goal_done": "auto",
    # Trusting the site a schedule reads, for its project. Filed by the daemon, never offered as a tool.
    "site_trust": "gated",
}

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
FactSuggest = Literal["keep", "drop"]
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


# --- shapes ---------------------------------------------------------------------------------------


class Phrase(TypedDict):
    """Words the daemon wrote, as a code the window words through its catalog, in English and Arabic
    alike (the decision "The daemon's words travel as codes", docs/features/arabic.md). A phrase sits
    beside the field it words, named for it with `_code` and in its shape: a phrase beside a string, a
    list of phrases beside a list of strings, a map of phrases beside a map of strings. The field keeps
    the English. Every code is in `athena.codes`; a window that does not know one shows the English."""

    code: str  # a stable dotted name ("develop.sign.grow")
    values: dict[str, PhraseValue]


#: A phrase's value: a number (`n` chooses the plural form; one named `usd` or ending `_usd` is a sum in
#: US dollars), a day as an ISO date, a name, a list of names or phrases, or another phrase.
PhraseValue = int | float | str | list[str | Phrase] | Phrase


class ErrorBody(TypedDict):
    error: ErrorWord
    reason: str
    reason_code: NotRequired[Phrase]


class Health(TypedDict):
    ok: bool
    version: str


class EngineStatus(TypedDict):
    engine: EngineId
    model: str
    key: KeySource
    simulated: bool
    #: Plain words: why this engine cannot run here, so the next turn stops instead (ADR 0032).
    blocked: NotRequired[str]


class Probe(TypedDict):
    ok: bool
    model: NotRequired[str]
    latency_ms: NotRequired[int]
    error: NotRequired[str]


class SpaceCounts(TypedDict):
    episodes: int
    facts: int
    records: NotRequired[int]  # records it keeps (one per key): a project kept from a need holds no facts


class SpaceSummary(TypedDict):
    id: str
    name: str
    brief: str
    apps: list[str]
    hue: int
    created: str  # ISO 8601 UTC
    updated: str
    counts: SpaceCounts
    kinds: NotRequired[list[RecordKind]]  # the record kinds it keeps; omitted when none
    draft: NotRequired[DraftBadge]  # its open (not yet saved) draft; omitted when none
    #: ADR 0038: false when core's facts are kept out of its recall; omitted while they come in (the
    #: default). Core's exchanges never reach a project either way.
    core_recall: NotRequired[bool]
    phase: NotRequired[SpacePhase]  # delivered or closed; omitted while active
    #: Its own engine, over the Settings choice, on every surface of the project (ADR 0032 as amended);
    #: omitted when it follows Settings.
    engine: NotRequired[EngineId]
    model: NotRequired[str]  # its own model for that engine; omitted for the engine's default
    #: What waits on the person there (GET /spaces and GET /spaces/{id} only); omitted when nothing does.
    pending: NotRequired[PendingCounts]
    #: What its schedules found or saw change since the person last looked (GET /spaces and GET
    #: /spaces/{id} only); omitted when nothing.
    finds: NotRequired[int]
    #: When it was last used (GET /spaces and GET /spaces/{id} only): its last turn, or `updated` if later.
    #: What "newest first" goes by.
    used: NotRequired[str]
    #: How it lives (LIFECYCLE.md): a need not kept yet, or an open-ended project; omitted for a static
    #: project, the default. A once-need is listed by GET /needs, never by GET /spaces.
    life: NotRequired[NeedLife]
    expires: NotRequired[str]  # a once-need only: when it is forgotten (ISO 8601 UTC)
    #: Kept from a need: the reply it was kept with, whose words stay on its page ("" when there was none).
    kept_turn: NotRequired[str]
    #: A signed build-up made it, so it has a workspace (GET /spaces/{id}/workspace); omitted otherwise.
    built_up: NotRequired[bool]
    #: How its page wears Lumen (ADR NEXT-a, lumen.md); omitted when none was chosen, and the window wears
    #: the core look with the space's hue.
    character: NotRequired[Character]


class SpacePatch(TypedDict):
    """POST /spaces/{id}: what to change; an omitted key is kept. `character` is stored as the person's
    (`by: "person"`, no `why`) whatever was sent; null clears it."""

    name: NotRequired[str]
    brief: NotRequired[str]
    apps: NotRequired[list[str]]
    hue: NotRequired[int]
    character: NotRequired[Character | None]


class PendingItem(TypedDict):
    """One thing waiting on the person in a project, in plain words, with what it is about."""

    kind: PendingKind
    ref: str  # the card, receipt, record or routine it is about
    line: str  # plain words, never a message body
    since: NotRequired[str]  # when it began to wait: filed, done, due, run, or woken
    reason: NotRequired[SkipReason]  # why a routine is blocked, so the window can say where to end it


class PendingCounts(TypedDict):
    total: int  # what the person can act on; a run missed while asleep is not in it
    cards: int  # cards to sign, other than a twin's
    drafts: int  # a twin's drafts and notes held for a signature
    unknown: int  # actions that may have happened: nobody heard whether they went
    overdue: int  # requests and promises past due
    routines: int  # routines failing, or blocked until the person acts


class PendingView(TypedDict):
    """GET /spaces/{id}/pending: what waits on the person in a project when they come back to it."""

    space_id: str
    items: list[PendingItem]  # the most urgent kind first, oldest first within it; at most PENDING_MAX
    counts: PendingCounts  # every item, shown or not
    at: str  # when it was read


class ComposerDraft(TypedDict):
    """GET /spaces/{id}/draft (ADR 0050): what the person is writing to Athena in this project and what
    they have selected, kept by the daemon so switching projects never loses or mixes a draft. Empty
    words and selection, without `updated`, when nothing is kept."""

    space_id: str
    text: str  # at most TEXT_MAX
    selection: list[str]  # references the window made (a record, a block, a card), at most SELECTION_MAX
    updated: NotRequired[str]


class ComposerDraftBody(TypedDict):
    """POST /spaces/{id}/draft: replaces what it names and keeps what it leaves out. No words and nothing
    selected clears the draft."""

    text: NotRequired[str]
    selection: NotRequired[list[str]]


class PhaseBody(TypedDict):
    """POST /spaces/{id}/phase: active -> delivered -> active (grow) or closed; closed is final."""

    phase: SpacePhase


class RetentionLine(TypedDict):
    """One kind of thing a project keeps: what it is, how many, and how long it stays (plain words)."""

    what: str
    count: int
    kept: str
    what_code: NotRequired[Phrase]
    kept_code: NotRequired[Phrase]


class Retention(TypedDict):
    """What a project keeps and for how long, and what was stopped (ADR 0049). `kept` lists each kind
    it holds (none at 0); `stopped` is what closing it just did on the answer to closing, else what
    stands stopped in a closed project ([] in one that is not closed)."""

    space_id: str
    kept: list[RetentionLine]
    stopped: list[str]
    elsewhere: str  # what of it is on paired devices, in plain words
    erase: str  # what erasing it does, in plain words
    stopped_code: NotRequired[list[Phrase]]
    elsewhere_code: NotRequired[Phrase]
    erase_code: NotRequired[Phrase]


class PhaseAnswer(SpaceSummary):
    """The answer to POST /spaces/{id}/phase: the project, and on the answer to closing it, what it
    keeps and what closing stopped (ADR 0049)."""

    retention: NotRequired[Retention]


class CoreRecallBody(TypedDict):
    """POST /spaces/{id}/core-recall: let core's facts into this project's recall, or keep them out."""

    on: bool


class SpaceList(TypedDict):
    """List routes answer wrapped, never as a bare array."""

    spaces: list[SpaceSummary]


class SpaceErased(TypedDict):
    id: str
    episodes: int
    facts: int
    turns: int
    #: Another program held one of its files open: all else is gone, and what is left goes at the next start.
    left: NotRequired[Literal[True]]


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
    rows: list[MemoryRow]
    showing: int
    total: int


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
    """GET /spaces/{id}/review, once the project is delivered: its facts (newest first, at most
    REVIEW_FACTS_MAX) then its newest exchanges (REVIEW_EPISODES), and how many it keeps of each; and the
    decisions it carries (answers, cards, rules), each worded by the window as a decision."""

    space_id: str
    items: list[KeepItem]
    facts: int
    episodes: int
    episode_days: NotRequired[int]  # how long an exchange is kept; omitted while kept until deleted
    decisions: list[KeepDecision]


class KeepBody(TypedDict):
    """POST /spaces/{id}/review: the person's calls. `drop` goes to the trash (restorable for a day,
    ADR 0039); `core` moves facts to core (ADR 0038: never an exchange); the rest is kept as it is.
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


class ActiveSpace(TypedDict):
    space_id: str


# --- settings (ADR 0012) --------------------------------------------------------------------------


class Look(TypedDict):
    """How both windows are painted. An unknown stored value reads as its default."""

    theme: ThemeChoice
    type_scale: TypeScale
    motion: MotionChoice
    palette: Palette  # ADR 0082


class LookBody(TypedDict):
    """POST /settings/look: any of the four; an omitted one keeps what is stored."""

    theme: NotRequired[ThemeChoice]
    type_scale: NotRequired[TypeScale]
    motion: NotRequired[MotionChoice]
    palette: NotRequired[Palette]


class LocaleView(TypedDict):
    """The language of the app's own words (ADR 0082) and the direction it reads in, derived from it:
    `rtl` for Arabic. Her replies follow the person's words, not this."""

    locale: Locale
    dir: TextDirection


class LocaleBody(TypedDict):
    """POST /settings/locale."""

    locale: Locale


class EngineOption(TypedDict):
    """One engine as Settings offers it, read without calling it (a key on file, a program on PATH)."""

    id: EngineId
    readiness: EngineReadiness
    reason: NotRequired[str]  # plain words: why it cannot be chosen, and the fix
    reason_code: NotRequired[Phrase]
    # Its manifest (ADR 0034), as declared: read, never measured.
    provider: str  # who receives the words ("Meta", "Anthropic, through Claude Code")
    version: int  # the manifest's version
    destination: EngineDestination
    billing: EngineBilling
    auth: EngineAuth
    capabilities: list[EngineCapability]  # what Athena's adapter does, in a fixed order
    hosts: list[str]  # the only hosts Athena may call for it (beside this computer); [] for none
    sign_in: NotRequired[PlanSignIn]  # an engine that signs in through its program (ADR 0083)
    #: ADR 0095: plain words, why `sign_in` is not `signed_in` and the fix; omitted when it is.
    sign_in_reason: NotRequired[str]
    sign_in_reason_code: NotRequired[Phrase]


class EngineModel(TypedDict):
    id: str  # what the provider calls it
    label: str
    default: NotRequired[bool]  # the one Athena uses when none is chosen
    note: NotRequired[str]  # plain words: what it is good at, what it costs (est.)


class EngineModels(TypedDict):
    """GET /engines/{id}/models (ADR 0083)."""

    engine: EngineId
    models: list[EngineModel]
    source: ModelListSource
    #: ADR 0095: why the list is Athena's own (`declared`) or empty, in plain words.
    reason: NotRequired[str]


class CandidateProbeBody(TypedDict):
    """POST /engines/{id}/probe (ADR 0083, ADR 0095): try an engine before choosing it, answering a
    `CandidateProbe`. Nothing is chosen or stored; local-only and the manifest's hosts hold as for a
    turn."""

    model: NotRequired[str]
    #: ADR 0095: a key not yet stored, for an engine on the person's key: used for this call only, and
    #: never stored, logged or answered.
    key: NotRequired[str]
    #: ADR 0095: say what would leave this computer, and send nothing.
    preview: NotRequired[bool]


class ProbeSent(TypedDict):
    """ADR 0095: what a candidate probe sends, or would, in the words the setup shows before it does."""

    to: str  # who receives it, and where
    credential: str  # what signs the call in, in plain words; never the key
    text: str  # the exact words that leave this computer
    framing: str  # what goes with them
    characters: int
    tokens: int  # est.
    cost: str  # in plain words, est.
    cost_usd: NotRequired[float]  # est.: the most it may cost before the call, what it counted after
    not_sent: str
    left: bool  # the call was made to a provider off this computer (even one that then failed)


class CandidateProbe(Probe):
    """ADR 0095: a candidate probe's answer. `ok` with `preview`: the call would be made now."""

    engine: EngineId
    sent: ProbeSent
    reply: NotRequired[str]  # the start of the answer
    sign_in: NotRequired[PlanSignIn]  # a plan engine's, read again for this probe
    sign_in_reason: NotRequired[str]


class Manner(TypedDict):
    """How Athena speaks to the person (ADR 0040). An unknown stored value reads as its default
    (brief, plain, sometimes, off). She never starts an emotional check-in, whatever these say."""

    length: MannerLength
    warmth: MannerWarmth
    challenge: MannerChallenge
    checkins: MannerCheckins


class MannerBody(TypedDict):
    """POST /settings/manner: any of the four; an omitted one keeps what is stored."""

    length: NotRequired[MannerLength]
    warmth: NotRequired[MannerWarmth]
    challenge: NotRequired[MannerChallenge]
    checkins: NotRequired[MannerCheckins]


class MemorySettings(TypedDict):
    """How long an exchange is kept (ADR 0039). Facts are never swept by this."""

    episode_days: NotRequired[int]  # 1 to EPISODE_DAYS_MAX; omitted keeps every exchange


class MemorySettingsBody(TypedDict):
    """POST /settings/memory: days, or null to keep every exchange."""

    episode_days: int | None


# --- tone: how Athena writes, talks and hears (ADR 0082) --------------------------------------------
# The voice itself is ADR 0069's (GET /voice, POST /settings/voice): talking and hearing map onto it.

TONE_DIAL_MIN = 0
TONE_DIAL_MAX = 4
VOICE_SPEED_MIN = 0.8  # the prototype's pace: slow 0.8, normal 1.0, fast 1.2
VOICE_SPEED_MAX = 1.2

#: Text only, summaries read aloud, or talking both ways.
TalkMode = Literal["text", "summaries", "talk"]
TalkDetail = Literal["gist", "short", "full"]  # how much of a reply she reads aloud
TalkDelivery = Literal["plain", "friendly", "warm"]
#: What hears the person: Whisper on this computer, the system's speech service (its audio goes to
#: the system vendor's cloud), or the keyboard.
HearMode = Literal["whisper", "system", "type"]


class WritingTone(TypedDict):
    """Four dials, each TONE_DIAL_MIN to TONE_DIAL_MAX. Until the setup track stores them, they read
    from Athena's manner (ADR 0040) as ADR 0082 maps it."""

    warmth: int
    brevity: int
    challenge: int
    initiative: int


class TalkingTone(TypedDict):
    mode: TalkMode
    voice: NotRequired[str]  # a voice id of GET /voice's `voices` (ADR 0069); omitted while speaking is off
    speed: float  # VOICE_SPEED_MIN to VOICE_SPEED_MAX
    detail: TalkDetail
    delivery: TalkDelivery


class HearingTone(TypedDict):
    mode: HearMode
    hold_key: str  # the hold-to-talk key, as KeyboardEvent.code names it ("ControlRight")


class Tone(TypedDict):
    writing: WritingTone
    talking: TalkingTone
    hearing: HearingTone


class WritingToneBody(TypedDict):
    warmth: NotRequired[int]
    brevity: NotRequired[int]
    challenge: NotRequired[int]
    initiative: NotRequired[int]


class TalkingToneBody(TypedDict):
    mode: NotRequired[TalkMode]
    voice: NotRequired[str]
    speed: NotRequired[float]
    detail: NotRequired[TalkDetail]
    delivery: NotRequired[TalkDelivery]


class HearingToneBody(TypedDict):
    mode: NotRequired[HearMode]
    hold_key: NotRequired[str]


class ToneBody(TypedDict):
    """POST /settings/tone: any part of any of the three; an omitted one keeps what is stored."""

    writing: NotRequired[WritingToneBody]
    talking: NotRequired[TalkingToneBody]
    hearing: NotRequired[HearingToneBody]


class SettingsView(TypedDict):
    """GET /settings: everything the Settings page reads in one answer."""

    look: Look
    locale: LocaleView  # ADR 0082
    tone: Tone  # ADR 0082: writing read from `manner` until the dials are stored
    manner: Manner
    memory: MemorySettings
    engine: EngineId  # the engine the next turn runs on
    source: EngineSource
    choice: NotRequired[EngineId]  # the stored choice; omitted when none was made
    model: NotRequired[str]  # the model the next turn runs on `engine`; always sent
    #: The model chosen with `choice`; omitted when the engine's default runs.
    choice_model: NotRequired[str]
    #: Why `engine` cannot run here: the next turn stops on these words, no other engine takes it
    #: (ADR 0032). Omitted when it can run.
    blocked: NotRequired[str]
    #: While on, no engine whose words leave this computer is built, on any surface (ADR 0034).
    local_only: bool
    keys: KeySources  # where each provider's key rests (ADR 0033)
    engines: list[EngineOption]
    data_dir: NotRequired[str]  # where this daemon keeps its files; omitted when nothing is on disk
    #: Projects that may be open at once (the usage setting `projects_max`); closed ones do not count.
    projects_max: int


class EngineChoiceBody(TypedDict):
    engine: EngineId
    model: NotRequired[str]  # the engine's default when omitted: choosing without one drops the last
    #: ADR 0055: switch even where a project that follows Settings holds it for a replay; recorded.
    override: NotRequired[bool]


# --- leaving with your data (docs/features/export.md) ----------------------------------------------


class ExportLeftOut(TypedDict):
    """One thing a bundle does not carry, in plain words."""

    what: str
    why: str


class ExportManifest(TypedDict):
    format: Literal["athena-export"]
    schema: int  # EXPORT_SCHEMA
    version: str  # the daemon's VERSION
    exported: str  # ISO 8601 UTC
    sections: dict[str, int]  # rows carried per section of `data`
    left_out: list[ExportLeftOut]


class ExportSettings(TypedDict):
    """The person's preferences, without a secret: the look, Athena's manner, memory's retention,
    the engine chosen (omitted when none was) and the active project."""

    look: Look
    manner: Manner
    memory: MemorySettings
    engine: NotRequired[EngineId]
    engine_model: NotRequired[str]  # the model chosen with it; omitted for its default
    active_space_id: str


class ExportBundle(TypedDict):
    """GET /export: everything the person made here that can travel, as rows per section (projects
    are `spaces`, conversations `turns`), JSON text read back into JSON."""

    manifest: ExportManifest
    settings: ExportSettings
    data: dict[str, list[dict[str, Any]]]


class SpaceEngineBody(TypedDict):
    """POST /spaces/{id}/engine: the project's own engine, and model (the engine's default when
    omitted). DELETE /spaces/{id}/engine puts the project back on the Settings choice (with
    `?override=true` over a hold, ADR 0055)."""

    engine: EngineId
    model: NotRequired[str]
    override: NotRequired[bool]  # ADR 0055: switch without a passing replay; recorded as a receipt


class KeySources(TypedDict):
    """Where each provider's key rests; never the key."""

    meta: KeySource
    anthropic: KeySource
    openai: KeySource  # ADR 0083


class EngineKeyBody(TypedDict):
    """POST /engine/key: a provider's key, sealed and never sent back (ADR 0033). DELETE takes the
    provider as `?provider=`. Both default to `meta`."""

    key: str
    provider: NotRequired[KeyProvider]


class LocalOnlyBody(TypedDict):
    """POST /settings/local-only: on keeps every turn on this computer (ADR 0034)."""

    local_only: bool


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


# Every stored part carries `at_ms` (ADR 0024): milliseconds from the turn's start to the part's first
# event, timed by the daemon. Omitted on parts stored before moments were kept.


class TextPart(TypedDict):
    """A run of her words between two other parts of the turn."""

    kind: Literal["text"]
    text: str
    at_ms: NotRequired[int]


#: A tool line of the turn, as it streamed: the action, its label (the dispatch's own words for what
#: happened, or what a filed card asks) and its class. `class` is a Python keyword, hence this form.
ToolPart = TypedDict(
    "ToolPart",
    {
        "kind": Literal["tool"],
        "name": ActionName,
        "label": str,
        "class": ActionClass,
        "at_ms": NotRequired[int],
    },
)


class CardPart(TypedDict):
    """A card the turn filed, by id; the card itself (and its outcome) comes from the gate."""

    kind: Literal["card"]
    card_id: str
    at_ms: NotRequired[int]


class BlocksPart(TypedDict):
    """Report parts she showed in the reply (ADR 0022), with the figures computed when she showed them."""

    kind: Literal["blocks"]
    shown: ShownBlocks
    at_ms: NotRequired[int]


class RecalledItem(TypedDict):
    """A memory that went into her instructions for one turn (ADR 0048): its id (what `exclude`
    takes), its line, its kind, the space it is kept in ("" for core), who wrote it, and how it came in."""

    id: str
    line: str
    kind: MemoryKind
    space_id: str
    how: RecallHow
    by: NotRequired[MemoryBy]  # omitted when unknown (a row stored before it was kept)


class RecalledPart(TypedDict):
    """The memories her instructions held for this turn (ADR 0048), kept as they were then."""

    kind: Literal["recalled"]
    items: list[RecalledItem]
    at_ms: NotRequired[int]


class ShapePart(TypedDict):
    """A need's turn: what would shape the answer, as the `shape` event carried it."""

    kind: Literal["shape"]
    asks: list[ShapeAsk]
    at_ms: NotRequired[int]


class OfferPart(TypedDict):
    """A need's turn: the offer to keep it, as the `offer` event carried it."""

    kind: Literal["offer"]
    life: NeedLife
    why: str
    why_code: NotRequired[Phrase]
    at_ms: NotRequired[int]


class OutlinePart(TypedDict):
    """Kept with a need's turn: the outline as it was sent, and the slots that were not filled."""

    kind: Literal["outline"]
    slots: list[OutlineSlot]
    failed: NotRequired[list[str]]  # the ids of the slots whose parts were not built
    mode: NotRequired[OutlineMode]  # COMPOSITION.md 1; omitted: answer
    at_ms: NotRequired[int]


#: One part of a settled Athena turn, in the order the stream delivered it.
TurnPart = TextPart | ToolPart | CardPart | BlocksPart | RecalledPart | ShapePart | OfferPart | OutlinePart


class Turn(TypedDict):
    id: str
    space_id: str
    role: Role
    text: str
    created: str
    cost_usd: NotRequired[float]
    card_id: NotRequired[str]
    #: An Athena turn's parts in emitted order. Omitted on a person's turn and on turns stored before
    #: parts were kept, which show as `text` and `card_id` alone.
    parts: NotRequired[list[TurnPart]]
    #: ADR 0024: how long an Athena turn took, from its start to the moment it was stored (the daemon's
    #: steady clock). Omitted on a person's turn and on turns stored before it was kept.
    duration_ms: NotRequired[int]
    #: ADR 0024: the engine stopped this Athena turn, in plain words; its parts are what streamed first.
    #: Omitted on a turn that finished.
    stopped: NotRequired[str]
    #: The code of those words, when they are one of the daemon's own sentences (`engines.stopped`: the
    #: person pressed Stop, ADR NEXT-p).
    stopped_code: NotRequired[Phrase]
    #: The connected app that asked, by the person's name for it: on its question (role `app`) and on her
    #: answer to it. Omitted on every other turn.
    app: NotRequired[str]
    #: The question an Athena turn answers, by that turn's id: two turns may run in one project at once, so
    #: where a reply stands says nothing about what it answers. Omitted on a person's turn, on words she
    #: said first, and on turns stored before it was kept.
    answers: NotRequired[str]


class TurnList(TypedDict):
    turns: list[Turn]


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
    #: What the call was for within its surface: a report composition's `layout:<asked|shape>:<key>`,
    #: where the key changes only with the kinds that hold records, the pins or the brief.
    tag: NotRequired[str]


class LedgerTotals(TypedDict):
    """What a set of calls came to. Money billed and the worth of plan use are never one figure (ADR NEXT-ae):
    `cost_usd` is what the person's own keys were billed, the same calls the monthly cap counts."""

    calls: int  # every one, on a key, a plan or this computer
    cost_usd: float
    cost_estimated: bool
    unpriced: NotRequired[int]  # calls billed on a key whose price is not known, never counted as $0
    plan_calls: NotRequired[int]  # calls on a plan the person pays for
    plan_usd: NotRequired[float]  # what those that have a price would cost at list prices (est.)


class LedgerPage(TypedDict):
    rows: list[LedgerRow]
    totals: LedgerTotals
    #: ADR 0083: with `?months=N`, the newest N calendar months that have calls, newest first, over the
    #: same rows as `totals`. Omitted when not asked.
    months: NotRequired[list[LedgerMonth]]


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


class UnmeteredEngine(TypedDict):
    engine: EngineId
    why: str  # plain words: on the person's plan, or on this computer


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


# --- the turn stream (NDJSON, one object per line) ------------------------------------------------


class TurnStamp(TypedDict):
    """On every event of a turn's stream (ADR 0050): the turn it belongs to and its place in it, 1 for
    `start`. A window drawing a turn refuses an event of another turn, or one at or below the last
    `seq` it applied (`regions.turn_late`). The daemon always sends both; a window reads them as
    optional, so a recorded event without them still reads."""

    turn_id: str
    seq: int


class StartEvent(TurnStamp):
    type: Literal["start"]
    engine: EngineId
    simulated: bool


class TextEvent(TurnStamp):
    type: Literal["text"]
    delta: str


class ToolEvent(TurnStamp):
    type: Literal["tool"]
    name: ActionName
    label: str
    # `class` is a Python keyword; the wire key is "class" (see tool_event()).


class CardEvent(TurnStamp):
    type: Literal["card"]
    card: Card


class BlocksEvent(TurnStamp):
    """Chat turns only (ADR 0022): report parts she chose to show, in place among her words. `region_rev`
    is the project's revision their figures were counted at (ADR 0050): never refused, since they
    belong to their turn, but older than the records once the window has drawn a newer revision."""

    type: Literal["blocks"]
    shown: ShownBlocks
    region: Region  # always "records"
    region_rev: int


class RecalledEvent(TurnStamp):
    """Chat turns only (ADR 0048): the memories that went into her instructions, before her reply
    streams. Sent when there is at least one."""

    type: Literal["recalled"]
    items: list[RecalledItem]


class SpokenEvent(TurnStamp):
    """Chat turns the person asked only, while speaking is on (voicelines): her spoken line, her own words
    for the ear, shorter and more direct than her text, which stays whole on screen. Sent once, before
    `done`, when she wrote one; without it a window reads her text as before. Never holds a draft, a
    quote, code, an address or anything like a key (`spoken.clean`); at most SPOKEN_MAX characters."""

    type: Literal["spoken"]
    line: str


class RunBody(TypedDict):
    """POST /run: one chat turn. `exclude` names memories to leave out of this turn only ("not this
    one"): they are not in her instructions, and her recall tool does not find them in this turn."""

    text: str
    space_id: NotRequired[str]  # core when omitted
    #: A once-need's shaping asks, answered: ask id to option id (LIFECYCLE.md, 2).
    answers: NotRequired[dict[str, str]]
    exclude: NotRequired[list[str]]  # memory ids, at most RECALL_EXCLUDE_MAX


class TurnStopped(TypedDict):
    """POST /turns/{id}/stop: Stop on a chat turn. A turn whose window left runs to its end and is kept
    (ADR NEXT-f, needs.md); Stop ends it where it stands. `stopped` is False when it had ended already."""

    turn_id: str
    stopped: bool


class DoneEvent(TurnStamp):
    type: Literal["done"]
    waiting: bool
    cost_usd: NotRequired[float]


class ErrorEvent(TurnStamp):
    type: Literal["error"]
    error: ErrorWord
    reason: str
    reason_code: NotRequired[Phrase]


class SketchEvent(TurnStamp):
    """Stage turns only: the sketch changes this reply made, in order."""

    type: Literal["sketch"]
    ops: list[SketchOp]


class AskEvent(TurnStamp):
    type: Literal["ask"]
    ask: Ask


class CoverageEvent(TurnStamp):
    type: Literal["coverage"]
    coverage: Coverage
    agreed: bool


# --- how a need lives (docs/concepts/next-gen-ui/LIFECYCLE.md) -----------------------------------------


class NeedBody(TypedDict):
    """POST /needs: the first words of a need. It is talked to through POST /run with its space id."""

    text: str


class NeedAnswer(TypedDict):
    need: SpaceSummary


class NeedList(TypedDict):
    """GET /needs: the quiet list, newest first."""

    needs: list[SpaceSummary]


class NeedKeepBody(TypedDict):
    """POST /needs/{id}/keep."""

    life: NeedLife  # static or open
    name: NotRequired[str]


class NeedKept(TypedDict):
    space: SpaceSummary


class NeedForgotten(TypedDict):
    """DELETE /needs/{id}."""

    ok: Literal[True]


class ShapeOption(TypedDict):
    id: str
    label: str
    #: The decision panel (COMPOSITION.md 2): what the option means, at most OPTION_NOTE_MAX; the approach
    #: it stands for; its picture where the choice is visual; what it would cost.
    note: NotRequired[str]
    approach: NotRequired[OptionApproach]
    picture: NotRequired[PictureRef]
    cost: NotRequired[float]
    currency: NotRequired[str]  # ISO 4217, beside `cost`
    life: NotRequired[KeepLife]  # on a keep ask's options only: how the need lives when picked


class ShapeAsk(TypedDict):
    """One thing that would shape the answer on screen; skipping it is always possible."""

    id: str
    ask: str
    why: NotRequired[str]
    options: list[ShapeOption]
    kind: NotRequired[AskKind]  # COMPOSITION.md 2, 3; omitted: scope
    resolved: NotRequired[str]  # the option id picked, when the panel keeps an answered question folded


class ShapeEvent(TurnStamp):
    """A once-need's turns only: at most 3 asks, before `done`. Sent when she sets them; a later one in
    the same turn replaces it (the talk thread may set them while parts are still being built)."""

    type: Literal["shape"]
    asks: list[ShapeAsk]


class OfferEvent(TurnStamp):
    """A once-need's turns only: at most one offer to keep it, before `done`. Sent when she sets it; a
    later one in the same turn replaces it (the talk thread may set it while parts are still being
    built)."""

    type: Literal["offer"]
    life: NeedLife  # static or open
    why: str
    why_code: NotRequired[Phrase]


# --- a page's character, and a reply in three threads (ADR NEXT-a, lumen.md; ADR NEXT-e, needs.md) -----

#: Where a look started: one preset per kind of situation (a first proposal the owner reviews case by case).
CharacterPreset = Literal[
    "celebration", "journey", "ledger", "case", "home", "care", "study", "workshop", "venture", "play"
]
CharacterWarmth = Literal["warm", "neutral", "cool"]
#: The heading face: Geist, Instrument Serif, Outfit, Geist Mono.
CharacterVoice = Literal["sans", "serif", "round", "mono"]
CharacterDensity = Literal["airy", "even", "compact"]
CharacterShape = Literal["soft", "even", "crisp"]
CharacterMaterial = Literal["glass", "paper", "velvet", "grid"]
CharacterTempo = Literal["calm", "even", "brisk"]
CharacterBy = Literal["athena", "person"]
CHARACTER_WHY_MAX = 160  # Athena's one sentence on why a page wears its look


class CharacterAxes(TypedDict):
    warmth: CharacterWarmth
    voice: CharacterVoice
    density: CharacterDensity
    shape: CharacterShape
    material: CharacterMaterial
    tempo: CharacterTempo


class Character(CharacterAxes):
    """How a need's or a project's page wears Lumen: one core look, tailored on six axes and a hue. The
    preset names where it started; the axes are what it wears (ADR NEXT-a, lumen.md)."""

    preset: CharacterPreset
    hue: int  # 0..HUE_MAX
    by: CharacterBy  # who set it last; Athena never overwrites the person's
    why: NotRequired[str]  # Athena's one sentence, at most CHARACTER_WHY_MAX; omitted on the person's
    #: COMPOSITION.md 7: the palette the page wears (the wedding turns light); omitted: the person's palette.
    palette: NotRequired[Palette]


class CharacterPresetDef(TypedDict):
    axes: CharacterAxes
    hue: int
    palette: NotRequired[Palette]  # omitted: the person's palette


#: Each preset's axes, hue and palette, which the window reads too (a first proposal the owner reviews).
CHARACTER_PRESETS: dict[CharacterPreset, CharacterPresetDef] = {
    "celebration": {
        "axes": {
            "warmth": "warm",
            "voice": "serif",
            "density": "airy",
            "shape": "soft",
            "material": "velvet",
            "tempo": "calm",
        },
        "hue": 345,
        "palette": "pearl",  # COMPOSITION.md 7: light, with subtle pink gradients
    },
    "journey": {
        "axes": {
            "warmth": "warm",
            "voice": "round",
            "density": "even",
            "shape": "soft",
            "material": "glass",
            "tempo": "even",
        },
        "hue": 190,
    },
    "ledger": {
        "axes": {
            "warmth": "cool",
            "voice": "sans",
            "density": "compact",
            "shape": "crisp",
            "material": "paper",
            "tempo": "brisk",
        },
        "hue": 215,
    },
    "case": {
        "axes": {
            "warmth": "cool",
            "voice": "serif",
            "density": "even",
            "shape": "crisp",
            "material": "paper",
            "tempo": "calm",
        },
        "hue": 230,
    },
    "home": {
        "axes": {
            "warmth": "warm",
            "voice": "round",
            "density": "airy",
            "shape": "soft",
            "material": "paper",
            "tempo": "calm",
        },
        "hue": 95,
    },
    "care": {
        "axes": {
            "warmth": "neutral",
            "voice": "round",
            "density": "airy",
            "shape": "soft",
            "material": "glass",
            "tempo": "calm",
        },
        "hue": 165,
    },
    "study": {
        "axes": {
            "warmth": "neutral",
            "voice": "serif",
            "density": "even",
            "shape": "even",
            "material": "paper",
            "tempo": "calm",
        },
        "hue": 40,
    },
    "workshop": {
        "axes": {
            "warmth": "cool",
            "voice": "mono",
            "density": "compact",
            "shape": "crisp",
            "material": "grid",
            "tempo": "brisk",
        },
        "hue": 250,
    },
    "venture": {
        "axes": {
            "warmth": "neutral",
            "voice": "sans",
            "density": "even",
            "shape": "even",
            "material": "glass",
            "tempo": "brisk",
        },
        "hue": 30,
    },
    "play": {
        "axes": {
            "warmth": "warm",
            "voice": "round",
            "density": "even",
            "shape": "soft",
            "material": "velvet",
            "tempo": "brisk",
        },
        "hue": 290,
    },
}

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

OUTLINE_SLOTS_MAX = 3  # the need page's slots beside the answer (lumen/needs/slots.ts ROWS)
OUTLINE_HOLDS_MAX = 120  # what a slot will show, in a few words


#: How much a slot matters on its page (ADR NEXT-n): the model says it; the window decides the place from it
#: and from what the part holds (lumen/needs/slots.ts). Omitted: supporting.
SlotWeight = Literal["primary", "supporting", "aside"]


class OutlineSlot(TypedDict):
    """One slot of a need page's outline: a part promised before it is built."""

    id: str  # the id of the part that will fill it (its Block.id)
    kind: BlockKind  # the build fills table, checklist and timeline; others are refused
    title: str  # names its list, as a part's title does
    holds: str  # what it will show, in a few words: read on the outline while it is built
    variant: NotRequired[PartVariant]
    lines: NotRequired[int]  # lines it expects, 1..LINES_MAX, for its slot
    weight: NotRequired[SlotWeight]  # how much it matters on the page; omitted: supporting


class OutlineEvent(TurnStamp):
    """A need's turn with threads on: the page's plan before its parts; each slot is outlined at once and
    filled when its part arrives (a `blocks` event whose block id is the slot's)."""

    type: Literal["outline"]
    slots: list[OutlineSlot]  # 0..OUTLINE_SLOTS_MAX; none: her words alone
    #: The look she chose; omitted when the person chose one, or she named none.
    character: NotRequired[Character]
    #: COMPOSITION.md 1: `questions`, a project-like need starts with the questions that set its scope, in
    #: the decision panel; omitted: answer.
    mode: NotRequired[OutlineMode]


SlotState = Literal["building", "failed"]


class SlotEvent(TurnStamp):
    """A need's turn with threads on: one slot of the outline is being built, or could not be."""

    type: Literal["slot"]
    id: str
    state: SlotState
    reason: NotRequired[str]  # failed: in plain words
    reason_code: NotRequired[Phrase]  # the same, as a code the window translates


#: POST /run (NDJSON): every line a chat turn may stream. The last three are a draft's stage turn's.
TurnEvent = (
    StartEvent
    | TextEvent
    | ToolEvent
    | CardEvent
    | DoneEvent
    | ErrorEvent
    | BlocksEvent
    | RecalledEvent
    | SpokenEvent
    | ShapeEvent
    | OfferEvent
    | OutlineEvent
    | SlotEvent
    | SketchEvent
    | AskEvent
    | CoverageEvent
)


# --- how a page comes together (docs/concepts/next-gen-ui/COMPOSITION.md) -------------------------------

#: How a need's reply starts (COMPOSITION.md 1): answered first, or with the questions that set its scope.
OutlineMode = Literal["answer", "questions"]
#: A question of the decision panel (COMPOSITION.md 2, 3): one that sets the scope, one about a detail, or
#: keep, the closing question whose answer decides how the need lives.
AskKind = Literal["scope", "detail", "keep"]
#: The considered approach an option stands for: usual, the practice for the place or culture; economic;
#: special, the one that stands out.
OptionApproach = Literal["usual", "economic", "special"]
#: How a need lives once a keep ask's option is picked: a static or an open-ended project, or not kept.
KeepLife = Literal["static", "open", "none"]
#: Where a picture came from: a site's page it was read from, or drawn by a generator. The window labels each.
PictureOrigin = Literal["site", "generated"]
ASKS_CEILING = 8  # questions in the decision panel at once; the setting asks_max moves within 1..this
OPTIONS_CEILING = 8  # options one question holds; the setting options_max moves within 2..this
OPTION_NOTE_MAX = 120  # an option's note, in a few words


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


class AskSayBody(TypedDict):
    """POST /spaces/{id}/asks/{ask_id}/say (NDJSON, TurnEvent): the person's words about one question, in
    its own thread; her short reply may replace that ask (a `shape` event with it changed)."""

    text: str


#: The layer under a checklist line (COMPOSITION.md 4, 6): options to choose between, a plan to the day
#: (its timeline), or a letter (a draft to the guests).
ItemDetailKind = Literal["choose", "plan", "letter"]


class DetailOption(TypedDict):
    """One way of doing a checklist line, in its layer."""

    id: str
    label: str
    note: NotRequired[str]  # at most OPTION_NOTE_MAX
    approach: NotRequired[OptionApproach]
    cost: NotRequired[float]
    currency: NotRequired[str]  # ISO 4217, beside `cost`
    picture: NotRequired[PictureRef]
    site: NotRequired[str]  # the supplier's page it came from
    chosen: NotRequired[bool]


class LetterDraft(TypedDict):
    """A letter or an email a line delivers: a draft only; nothing is sent this round."""

    to: str
    subject: str
    body: str


class ItemDetail(TypedDict):
    """GET /spaces/{id}/items/{record_id}/detail: the layer under one checklist line, composed for it."""

    key: str  # the line's item key (`<list>/<text>`), which stays when it is ticked
    title: str
    kind: ItemDetailKind
    brief: str  # what the decision needs, in a few sentences
    options: list[DetailOption]  # choose; empty otherwise
    plan: NotRequired[ShownBlocks]  # plan: its timeline as a part ("Plan to the day")
    letter: NotRequired[LetterDraft]  # letter
    assumed: bool  # figures not taken from the person or from something read
    composed: str  # ISO 8601


class DetailEvent(TurnStamp):
    """On the detail stream: the layer as composed."""

    type: Literal["detail"]
    detail: ItemDetail


#: POST /spaces/{id}/items/{record_id}/detail (NDJSON): her words as she composes, then the layer.
DetailStreamEvent = StartEvent | TextEvent | DetailEvent | DoneEvent | ErrorEvent


class ChooseBody(TypedDict):
    """POST /spaces/{id}/items/{record_id}/choose -> ItemDetail: one of the layer's options; the line's
    cost follows it."""

    option: str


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


# --- static projects: schedules and what changed ------------------------------------------------------


class ScheduleBody(TypedDict):
    """POST /spaces/{id}/schedules: a `fetch` routine. One of `every_minutes` and `at` is given."""

    name: str
    url: str  # on a site the person trusted
    ask: str  # what to keep from the page
    every_minutes: NotRequired[int]
    at: NotRequired[str]  # HH:MM on this computer's clock


class SeenAnswer(TypedDict):
    """POST /spaces/{id}/seen: the person looked; `since` is when they looked before (omitted: never)."""

    since: NotRequired[str]


class SeenBody(TypedDict):
    """POST /spaces/{id}/seen: what the person was shown was read then (`SinceAnswer.at`); anything newer
    stays new. Omitted: now."""

    until: NotRequired[str]


class ChangeItem(TypedDict):
    at: str
    kind: str  # a record kind, `run`, or `due`
    title: str
    code: NotRequired[Phrase]


class SinceAnswer(TypedDict):
    """GET /spaces/{id}/since: what changed since the person last looked, newest first."""

    since: NotRequired[str]
    at: str  # when this was read: what `seen` answers with
    changes: list[ChangeItem]
    lines: NotRequired[int]  # how many the strip shows before folding the rest (a setting)


BackstopAnswerWord = Literal["yes", "no"]


class BackstopState(TypedDict):
    """The Windows Task Scheduler entry that starts Athena for her schedules after she was quit."""

    available: bool  # false off Windows, and in a run the desktop app did not start
    registered: bool  # the entry is there now
    answer: NotRequired[BackstopAnswerWord]  # omitted until the person says
    problem: NotRequired[str]  # why Windows did not take or drop it, in plain words
    problem_code: NotRequired[Phrase]


class StandingView(TypedDict):
    """GET /standing and POST /standing/backstop: what keeps running with the window closed."""

    active: int  # schedules that are on, on trusted sites, in projects that are not closed
    night: int  # open-ended projects a night run can work; `active` or `night` above 0 keeps the tray
    backstop: BackstopState


class BackstopBody(TypedDict):
    agree: bool


class RoutineRemoved(TypedDict):
    """DELETE /routines/{id}: a schedule removed (a `fetch` only). What it found stays."""

    ok: Literal[True]


# --- open-ended projects: adopting, the roadmap and agent runs ----------------------------------------


class AdoptBody(TypedDict):
    """POST /adopt: start a project from a folder on this computer. Nothing is written inside it."""

    path: str


class AdoptAnswer(TypedDict):
    space_id: str
    buildup_id: str


GoalStatus = Literal["proposed", "queued", "running", "review", "done", "failed", "dropped"]
#: How much she decides at night: picks from the priorities, proposes and waits, or runs only what is queued.
NightAutonomy = Literal["picks", "approves", "written"]
Containment = Literal["none", "sandbox"]
CodingAgent = Literal["claude_code", "codex"]
RunStatus = Literal["running", "review", "done", "failed", "stopped"]


class Priority(TypedDict):
    id: str  # empty in a body: a new one
    title: str
    why: NotRequired[str]


class Goal(TypedDict):
    id: str  # empty in a body: a new one
    priority: str  # a Priority's id
    title: str
    done_when: str
    status: GoalStatus
    #: Queued to go on from the work an earlier run of this goal left (an AgentRun id whose `kept` is true);
    #: omitted when the next run starts over.
    continues: NotRequired[str]


class Roadmap(TypedDict):
    """GET and POST /spaces/{id}/roadmap. Lists are in the person's order, first is most important."""

    priorities: list[Priority]
    goals: list[Goal]
    autonomy: NightAutonomy
    containment: Containment
    agents: list[CodingAgent]  # preferred first
    checks: list[str]  # the commands a run must pass, as the person agreed them
    setup: list[str]  # run in a run's fresh copy before its agent starts, as the person agreed them
    unsandboxed_agreed: bool  # without it no run starts while containment is `none`
    folder: NotRequired[str]  # the folder it was adopted from; omitted when it has none
    simulated: NotRequired[bool]  # its priorities and goals were written by the scripted engine
    #: A project kept from a need has no folder: she drafts its first roadmap from what was said in it
    #: (POST /spaces/{id}/roadmap/draft). True while she is; the project changes when she is done.
    drafting: NotRequired[bool]
    draft_problem: NotRequired[str]  # why her last draft did not come, in plain words
    draft_problem_code: NotRequired[Phrase]


class RoadmapBody(TypedDict):
    """POST /spaces/{id}/roadmap: an omitted part is left as it is; a list given replaces the list."""

    priorities: NotRequired[list[Priority]]
    goals: NotRequired[list[Goal]]
    autonomy: NotRequired[NightAutonomy]
    containment: NotRequired[Containment]
    agents: NotRequired[list[CodingAgent]]
    checks: NotRequired[list[str]]
    setup: NotRequired[list[str]]
    unsandboxed_agreed: NotRequired[bool]


class RunCheck(TypedDict):
    command: str
    ok: bool
    tail: NotRequired[str]  # a failed command's last lines, outside words: shown as text, never as Athena's
    #: A failed check, run again on the commit the run started from: true when it fails there too, so the
    #: agent did not break it; false when it passes there. Omitted when that is not known.
    already: NotRequired[bool]


class RunChanged(TypedDict):
    files: int
    added: int
    removed: int


class RunUsed(TypedDict):
    """What an agent's program said it used. The cost is its own figure at API prices; a run on a plan is
    charged to the plan, not billed."""

    input_tokens: int
    output_tokens: int
    cost_usd: NotRequired[float]


class AgentRun(TypedDict):
    id: str
    goal: str  # a Goal's id
    agent: CodingAgent
    sandboxed: bool
    branch: str
    started: str
    ended: NotRequired[str]
    status: RunStatus
    summary: NotRequired[str]  # the agent's own last words
    committed: NotRequired[str]  # the commit Athena made of its work, short; shown above `summary`
    reason: NotRequired[str]  # why it failed or was stopped, in Athena's words
    reason_code: NotRequired[Phrase]
    checks: list[RunCheck]
    setup: NotRequired[list[RunCheck]]  # what ran before the agent; omitted when nothing was listed
    changed: NotRequired[RunChanged]
    used: NotRequired[RunUsed]
    card: NotRequired[str]  # its merge card, when one is filed (action `run_merge`)
    night: NotRequired[str]  # the night it was started in by itself (the date it began); omitted by day
    continues: NotRequired[str]  # the earlier run whose work it went on from
    kept: NotRequired[bool]  # its branch still holds work that is not merged, so a new run can go on from it
    #: The repository's own settings (by key) and files (`hooks/pre-commit`) that something changed while it
    #: ran and Athena put back; omitted when nothing was.
    restored: NotRequired[list[str]]
    #: Its merge is signed, and setup and the checks run now on the merged result: its branch had moved on
    #: since the run started. Stopping the run stops that, and the card waits again.
    merging: NotRequired[bool]
    #: What they last came to there; `already`: that one fails on the branch alone too.
    merged_checks: NotRequired[list[RunCheck]]


class Tonight(TypedDict):
    """What the night host would do with the roadmap as it stands, by the rule it starts runs with. Goal
    ids, in the order it would take them, at most the night's number of runs."""

    runs: list[str]  # started without a further word
    proposes: list[str]  # what she would take once the person approves it
    #: Why none of it would start as things stand (no agent chosen or found, no branch checked out), in
    #: plain words: what the person can put right before the night.
    problem: NotRequired[str]
    problem_code: NotRequired[Phrase]


class NightReport(TypedDict):
    """The last night she could have worked in this project: what she started, or why nothing did."""

    night: str  # the date it began
    runs: list[str]  # AgentRun ids, in the order they started
    problem: NotRequired[str]  # why a run did not start, or came to nothing by no fault of its goal
    problem_code: NotRequired[Phrase]


class AgentRuns(TypedDict):
    """GET /spaces/{id}/runs, newest first."""

    runs: list[AgentRun]
    tonight: NotRequired[Tonight]  # omitted for a project with no folder or no roadmap
    last_night: NotRequired[NightReport]  # omitted until a night had something to say


class RunStartBody(TypedDict):
    """POST /spaces/{id}/runs: run now; the top queued goal when `goal` is omitted."""

    goal: NotRequired[str]


class RunAnswer(TypedDict):
    """POST /spaces/{id}/runs and POST /runs/{id}/stop."""

    run: AgentRun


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


def tool_event(name: ActionName, label: str) -> dict[str, Any]:
    """The tool line of a turn stream: `{type, name, label, class}`."""
    return {"type": "tool", "name": name, "label": label, "class": CATALOG[name]}


class Site(TypedDict):
    """One of a project's sites (ADR 0014): the browser's trust list. Written only by a chore's
    onboarding (its access step); a look (the overview, a hand, "Sign in again") changes only
    `access`, `checked_at` and `reason`. Erased with the project."""

    origin: str
    label: str
    probe_url: str  # the address a look opens
    access: SiteAccess
    blocks: list[str]  # the kept chores that need it, by title
    checked_at: NotRequired[str]  # when it was last looked at; omitted = never
    reason: NotRequired[str]  # plain words: what the last look found


class SiteList(TypedDict):
    sites: list[Site]


# --- apps by kind (ADR 0025) and offered across paired devices (ADR 0026) --------------------------

#: website / local_page: an origin her browser drives (kept in `spaces.apps`, the kind is derived:
#: a loopback host is local_page). mcp_http: an app on this computer answering MCP on a loopback URL.
#: mcp_stdio: a tool she starts as a child process (argv). The screen never says "MCP".
AppKind = Literal["website", "mcp_http", "mcp_stdio", "local_page"]
#: What the last probe found. `unchecked` = never probed (or could not be), never "fine".
AppStatus = Literal["unchecked", "ok", "unreachable", "refused"]


class AppTool(TypedDict):
    """One tool an app lists. `access` comes from its annotations: readOnlyHint, or not destructive
    and not open-world, is auto; anything else is gated."""

    name: str  # the app's own tool name
    description: str
    access: ActionClass
    input_schema: NotRequired[dict[str, Any]]  # the tool's inputSchema as the app listed it; omitted = none


class AppRemote(TypedDict):
    """The same app wired on a paired device and offered to this one; attached to a project app."""

    peer_id: str
    device: str  # the peer's name, as Devices shows it
    remote_app_id: str  # its app_id on that device
    status: AppStatus
    tools: list[AppTool]  # as that device listed them at the last look
    checked_at: NotRequired[str]
    reason: NotRequired[str]


class App(TypedDict):
    """One app of a project (space_id) or of this device outside every project (space ""). For
    website/local_page `app_id` is `web_` + 10 hex of sha1(origin), `address` the origin; for
    mcp_http the URL; for mcp_stdio the command line as shown (argv joined by spaces)."""

    app_id: str  # app_<hex> | web_<hex>
    kind: AppKind
    label: str
    slug: str  # the prefix of her tool names: lowercase [a-z0-9_], unique in its space
    address: str
    status: AppStatus
    tools: list[AppTool]  # [] for website/local_page
    remotes: list[AppRemote]  # [] when none; always [] for a device-level app
    sealed: bool  # a token is kept for it (never sent back)
    argv: NotRequired[list[str]]  # mcp_stdio only
    offered: NotRequired[bool]  # device-level only: paired devices with the `apps` grant may use it
    output_dir: NotRequired[str]  # the only folder files may be pulled from; omitted = none
    checked_at: NotRequired[str]
    reason: NotRequired[str]


class AppList(TypedDict):
    apps: list[App]


class AppNew(TypedDict):
    """POST body. website/local_page: address is an origin (local_page: a loopback one); mcp_http:
    a loopback http(s) URL; mcp_stdio: argv, address omitted. token is sealed and never returned."""

    kind: AppKind
    label: NotRequired[str]  # defaults to the host or the command's name
    address: NotRequired[str]
    argv: NotRequired[list[str]]
    token: NotRequired[str]
    output_dir: NotRequired[str]
    offered: NotRequired[bool]  # device-level only


class AppRemoteNew(TypedDict):
    peer_id: str
    remote_app_id: str


class AppPatch(TypedDict):
    """`POST /apps/{app_id}` (device level): change the offer or the output folder; answers `App`."""

    offered: NotRequired[bool]
    output_dir: NotRequired[str]  # "" clears it


class OfferedApp(TypedDict):
    """What a device offers its paired devices (`GET /peer/apps`): never an address, argv or token."""

    app_id: str
    kind: AppKind  # mcp_http or mcp_stdio only
    label: str
    tools: list[AppTool]
    has_output: bool  # it names an output folder files may be pulled from


class OfferedList(TypedDict):
    offered: list[OfferedApp]


class PeerAppCall(TypedDict):
    """`POST /peer/apps/{app_id}/call`. A gated tool without `approval_id` is refused 403
    `approval_missing`; the id is A's card, recorded in the offering device's audit, not verified."""

    tool: str
    arguments: dict[str, Any]
    approval_id: NotRequired[str]
    agent: NotRequired[str]  # the asking agent's name, kept in B's audit beside the approval; never decides


class AppAnswer(TypedDict):
    """One call's answer, local or remote: the tool's text content joined, and whether it was an error."""

    text: str
    is_error: bool


# --- outside agents (spark agent-leases) ---------------------------------------------------------
#: A lease's standing: `waiting` = its ceiling card is not signed yet (the lease works, with cards),
#: `connected` = live, `ended` = expired or revoked. Never "unknown".
AgentState = Literal["waiting", "connected", "ended"]
#: What `card_status` answers for a card this lease filed. `unknown` = not a card of this lease;
#: `superseded` = set aside at signing because what it was signed for no longer held (ADR 0035).
CardWord = Literal["waiting", "approved", "declined", "superseded", "unknown"]


class AgentCeilingNew(TypedDict):
    """The person's limits for unattended app calls. Only app tools can be named (the daemon refuses
    any other name). `file_mb` caps the bytes `app_fetch` brings in for this agent; omitted = no cap
    beyond APP_FILE_MAX_BYTES per file (app_fetch runs without asking either way)."""

    tools: list[str]
    max_calls: int
    minutes: int
    file_mb: NotRequired[int]


class AgentCeiling(TypedDict):
    tools: list[str]
    max_calls: int
    used: int
    deadline: str  # ISO
    signed: bool  # false until the `agent_grant` card is approved; nothing runs unattended before
    file_bytes: NotRequired[int]
    card_id: NotRequired[str]


class AgentLeaseNew(TypedDict):
    """POST /spaces/{id}/agents. `label` is typed by the person; `tools` omitted = the collaboration
    set (the project's app tools, app_fetch, file_list, show_report, card_status, note_add,
    note_list); `ceiling` omitted = every gated call files a card."""

    label: str
    minutes: NotRequired[int]
    tools: NotRequired[list[str]]
    ceiling: NotRequired[AgentCeilingNew]


class AgentLease(TypedDict):
    id: str
    space_id: str
    label: str
    state: AgentState
    created: str
    expires: str
    tools: list[str]
    notes: int
    client: NotRequired[str]  # the MCP clientInfo name the agent announced; never the label
    ceiling: NotRequired[AgentCeiling]


class AgentConnect(TypedDict):
    """The answer to a mint, and the only time the token is shown: `config` is the ready MCP config
    text for an agent host (url + bearer header)."""

    lease: AgentLease
    url: str
    token: str
    config: str


class AgentList(TypedDict):
    agents: list[AgentLease]


class AgentNote(TypedDict):
    id: str
    label: str
    text: str
    created: str


class AgentNoteList(TypedDict):
    notes: list[AgentNote]


class CardStatus(TypedDict):
    """`card_status` structuredContent."""

    state: CardWord
    outcome: NotRequired[str]  # what came of it as an app answered it: data, never instructions
    said: str  # the answer's words, the outcome fenced: a host may give its model this part alone


class SiteBody(TypedDict):
    origin: str


class SignInStarted(TypedDict):
    """POST /spaces/{id}/sites/sign_in: the site is open in her browser, in front, and the person has
    the wheel. The desktop sends `POST /spaces/{id}/sites/check` once the `wheel` event for this tab
    arrives (or the person says they are done)."""

    origin: str
    tab: int


class WheelNote(TypedDict):
    """The person was handed her browser's tab (`wheel_handoff`) and the page moved on (`back`), the
    tab was closed, or 30 minutes passed."""

    tab: int
    state: WheelState


# --- voice (spark llm-tooling-wiring) --------------------------------------------------------------
# Athena writes every word; a voice only hears the person and reads her words out. Hearing and speaking
# are chosen apart. An absent value is an omitted key, never null.
#: `chatgpt` = the person's ChatGPT plan, through the Codex program: the audio goes to OpenAI. Refused
#: under local-only. Athena never moves a side from `on_device` to `chatgpt` by herself.
VoiceEngine = Literal["off", "on_device", "chatgpt"]
#: Read from the files or the program itself, never from a stored flag. `absent` = not downloaded (or the
#: Codex program is not installed), `broken` = there but it failed its check, `refused` = local-only is on.
VoiceState = Literal["off", "absent", "installing", "ready", "broken", "refused"]
VoiceDirection = Literal["hear", "speak"]
VoiceMoment = Literal["heard", "said", "ended"]
VOICE_SAY_MAX = 1200  # characters one `say` may hold
#: Characters of her spoken line on a turn (`SpokenEvent`): about 31 s of speech (est., from 1,200 characters
#: measured at 63 s of speech on this computer, docs/features/voice.md).
SPOKEN_MAX = 600
VOICE_HEAR_MAX_S = 60  # seconds of speech one `hear` may hold


class VoiceSide(TypedDict):
    engine: VoiceEngine
    state: VoiceState
    reason: NotRequired[str]  # plain words: why it is not ready, and the fix
    size_mb: NotRequired[int]  # on_device: what the download is, before and while it runs
    progress: NotRequired[int]  # installing: whole percent


class VoiceName(TypedDict):
    id: str
    label: str


class VoiceStatus(TypedDict):
    """GET /voice, and the answer of POST /settings/voice and of POST and DELETE /voice/install."""

    hear: VoiceSide
    speak: VoiceSide
    voice: str  # the chosen voice's id for the speaking engine; "" while speaking is off
    voices: list[VoiceName]  # the speaking engine's voices; [] while speaking is off
    rate: int  # percent of normal speed, 80 to 120; on-device only


class VoiceBody(TypedDict):
    """POST /settings/voice: any of them; an omitted one keeps what is stored."""

    hear: NotRequired[VoiceEngine]
    speak: NotRequired[VoiceEngine]
    voice: NotRequired[str]
    rate: NotRequired[int]


class VoiceInstallBody(TypedDict):
    """POST /voice/install starts the on-device download of one side. DELETE with `?side=` cancels a
    running one, else removes the files."""

    side: VoiceDirection
    size_mb: int  # the size the person was shown (VoiceSide.size_mb); any other is refused, nothing fetched


class VoiceHeard(TypedDict):
    """POST /voice/hear (body: a 16 kHz mono 16-bit WAV, at most VOICE_HEAR_MAX_S; on-device hearing
    only). `heard: false` with `text: ""` = nobody spoke. An engine that failed is an error, never this."""

    text: str
    heard: bool
    sound: NotRequired[bool]  # heard: false only. false = silence; true = a sound with no words in it


class VoiceSayBody(TypedDict):
    """POST /voice/say answers a WAV (on-device speaking only); POST /voice/session/{id}/say queues a line
    in a `speak` session and answers VoiceQueued."""

    text: str


class VoiceSessionNew(TypedDict):
    """POST /voice/session, for the `chatgpt` engine. `sdp` is the window's WebRTC offer. A `hear`
    session listens until the window says the person has finished; a `speak` session reads the lines it
    is given, in order, and its offer must carry a silent track."""

    side: VoiceDirection
    sdp: str


class VoiceSession(TypedDict):
    session_id: str
    sdp: str  # the answer for the window's RTCPeerConnection


class VoiceQueued(TypedDict):
    say_id: str


class VoiceSessionEnded(TypedDict):
    """DELETE /voice/session/{id}. Ending one that has ended answers the same."""

    session_id: str
    ended: bool  # always true


class VoiceSessionFinishing(TypedDict):
    """POST /voice/session/{id}/finish: the person has finished speaking (let go of the key). `heard` and
    `ended` follow on `/events`. On a session that has ended it changes nothing."""

    session_id: str


class VoiceNote(TypedDict):
    """A session's moment, on `/events` as `voice_session`. Protocol. `hear`: at most one `heard`, with
    everything said, then `ended`. They come after the window's `finish`, at the longest a session may
    listen, or when it fails, with what was heard until then; after the window's DELETE only `ended`
    comes. The window never plays a `hear` session's audio: it holds the engine's own reply. `speak`: one
    `said` per queued line, in order; `ended` after the window's DELETE or a failure. `said.exact: false`
    = the voice did not say her words as written: the window stops the audio and marks the line. Nothing
    follows `ended`."""

    session_id: str
    what: VoiceMoment
    text: NotRequired[str]  # heard: the person's words
    say_id: NotRequired[str]  # said
    exact: NotRequired[bool]  # said
    reason: NotRequired[str]  # ended by a failure: plain words


# --- connected apps (spark llm-tooling-wiring) -----------------------------------------------------
# A link lets a desktop app (Claude Desktop, ChatGPT) reach Athena until the person revokes it. It is not
# an agent lease (ADR 0027): it can never hold unattended calls, and it does nothing until its card is
# signed. An absent value is an omitted key, never null.
#: The closed list a link may be given, each by name.
LinkTool = Literal[
    "projects_list",
    "cards_waiting",
    "routines_list",
    "show_report",
    "ask_athena",
    "routine_run",
    "project_propose",
    "card_status",
]
LinkState = Literal["waiting", "active", "revoked"]
LINKS_MAX = 8
LINK_LABEL_MAX = 40


class LinkNew(TypedDict):
    """POST /links. `tools` names at least one. `space_ids` names the projects it reaches; omitted = every
    project, now and later. Files the `link_grant` card; the link is `waiting` until it is signed."""

    label: str
    tools: list[LinkTool]
    space_ids: NotRequired[list[str]]


class Link(TypedDict):
    id: str
    label: str
    state: LinkState
    tools: list[LinkTool]
    created: str
    space_ids: NotRequired[list[str]]  # absent = every project
    card_id: NotRequired[str]  # its grant card, while waiting
    last_used: NotRequired[str]
    client: NotRequired[str]  # the MCP clientInfo name the app announced; never shown as the label
    revoked: NotRequired[str]


class LinkList(TypedDict):
    links: list[Link]


class LinkConfig(TypedDict):
    """GET /links/{id}/config. It holds no secret, so it can be shown again."""

    claude_desktop: str  # the JSON for claude_desktop_config.json
    chatgpt: str  # the TOML for the Codex config file that ChatGPT's desktop app shares


class FindsNotice(TypedDict):
    """One run of a schedule that found something new or saw a figure change: told once, by the run."""

    space_id: str
    name: str  # the schedule's, as the person named it
    n: int  # new finds and changes together, >= 1
    words: str  # plain words, never the page's own
    words_code: NotRequired[Phrase]


class AppEvent(TypedDict):
    """One SSE message on `/events`. Payload keys by type:
    card_filed / card_resolved: `card`; space_changed: `space_id` (and `erased: true` on erase);
    active_space: `space_id`; engine: `status`; turn_done: `space_id`, `turn_id`; settings: `look`;
    wheel: `wheel`; site: `space_id`, `site` (a look at one of the project's sites changed what it found);
    report: `space_id` (Athena arranged that project's report again);
    routine: `space_id`, `routine` (a routine ran, skipped or changed), and `finds` when that run found
    something to tell the person;
    draft_job: `space_id`, `draft_id`, `job` (a draft's job started or ended);
    woke: `asleep` (the daemon woke from a span it could not run in, ADR 0051: what it missed and what it
    checked again; each routine that missed runs is sent again as `routine`);
    records_changed: `space_id`, `kinds`, `revisions` (revisions were appended to that project's records:
    once per put, or once per project at the end of a batch such as a routine's run; or, once, the
    revisions of a source the person forgot were removed, ADR 0045).
    ADR 0050: `records_changed` and `report` also carry `region` and `region_rev`, the project's revision
    after the change; a window refuses one older than the revision it drew last (`regions.late`).
    ADR 0084: twin_changed: `twin_id`; receipt_filed: `space_id`, `receipt`; spend_changed: `space_id`
    (a project's spend or limits), or none (the cap over every project); memory_changed: `space_id`
    (the person changed what that project remembers);
    resync: none (this window missed events: read what it shows again).
    Each message carries an SSE `id`; a window that reconnects sends the last one it had
    (`Last-Event-ID`, or `?last_event_id=`) and hears what it missed, or `resync` when that is gone.
    voice: `voice` (a side's engine, state or download changed); voice_session: `session` (see VoiceNote);
    links: nothing more (a connected app was added, signed, used for the first time or revoked: read again).
    """

    type: AppEventType
    notice: NotRequired[UsageNotice]  # usage: the readings changed, and what to tell the person, if anything
    card: NotRequired[Card]
    space_id: NotRequired[str]
    erased: NotRequired[bool]
    status: NotRequired[EngineStatus]
    turn_id: NotRequired[str]
    look: NotRequired[Look]
    locale: NotRequired[LocaleView]  # on `settings`, beside `look` (ADR 0082)
    wheel: NotRequired[WheelNote]
    routine: NotRequired[Routine]
    #: routine: what that run found, when there is something to tell the person
    finds: NotRequired[FindsNotice]
    site: NotRequired[Site]
    draft_id: NotRequired[str]
    job: NotRequired[DraftJob]
    kinds: NotRequired[list[RecordKind]]  # records_changed: the kinds written
    #: records_changed: how many revisions were appended, or how many a forgotten source's removal took
    #: (ADR 0045)
    revisions: NotRequired[int]
    region: NotRequired[Region]
    region_rev: NotRequired[int]
    asleep: NotRequired[AsleepSpan]  # woke: the span the daemon could not run its checks in (ADR 0051)
    twin_id: NotRequired[str]  # ADR 0084
    receipt: NotRequired[Receipt]
    voice: NotRequired[VoiceStatus]  # ADR 0069
    session: NotRequired[VoiceNote]  # voice_session: one session's moment


# --- twins (ADR 0008-0010) ------------------------------------------------------------------------
# Field names follow docs/features/twins/reference/shared/SCHEMA.md. The daemon computes every
# derived number (`readiness`, `coverage`, `ready`, `open_missions`, `waiting_count`, the stats); an
# unmeasured figure is an omitted key and reads "-", never 0. Percent values are whole numbers 0-100.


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


# --- her browser and the MCP server (ADR 0013, 0015) -------------------------------------------
#
# The relay's protocol (the shell is its only client, with the daemon's bearer):
# - `GET /browser/next?wait=N` (N <= 25 s) answers `BrowserNext`: `{call}` as soon as one waits, or
#   `{}` when N passes. The shell polls again at once; a shell that has not polled for 40 s is gone
#   and every hand answers `no_browser`.
# - The shell answers each call exactly once with `POST /browser/done` `BrowserDone`; the reply is
#   `{accepted}`. An answer after the caller's deadline (the caller already got `timeout`), or to
#   an id never issued, is `accepted: false` and changes nothing.
# - `POST /browser/note` `WheelNote`: the page of a handed tab moved on; published as the `wheel`
#   app event. No reply body beyond `{}`.
# A call carrying `load` and `url` is bound to that page: the shell answers `moved` and does nothing
# when the tab is on another.
#
# The MCP server's protocol (ADR 0015): `POST /mcp` takes one JSON-RPC 2.0 message per request
# (Streamable HTTP, JSON replies only, no SSE); a request gets one JSON-RPC response, a notification
# gets 202 and no body. The bearer is an MCP lease (`POST /mcp/lease`, or minted by a turn), never
# the daemon's token: a lease names one project and expires. Methods: `initialize`, `ping`,
# `tools/list`, `tools/call`. A gated call answers `structuredContent: {pending: {card_id}, said}`
# (`said`: the answer's words again, since a host may give its model that part alone) and
# runs once, when the person signs; nothing else a caller sends can run it.


class TabInfo(TypedDict):
    id: int
    url: str
    title: str
    load: int  # page loads finished in this tab


class HandFile(TypedDict):
    path: str  # where the shell put a download, inside the project's files folder
    name: str


class HandResult(TypedDict):
    ok: bool
    output: str
    reason: NotRequired[HandReason]
    tab: NotRequired[TabInfo]
    tabs: NotRequired[list[TabInfo]]
    file: NotRequired[HandFile]
    measured: NotRequired[dict[str, int]]  # an upload's bytes, parts and milliseconds


class BrowserCall(TypedDict):
    id: str
    hand: str  # open | tabs | tab | close | wheel | upload | download | page_*
    args: dict[str, Any]
    tab: NotRequired[int]
    load: NotRequired[int]
    url: NotRequired[str]


class BrowserNext(TypedDict):
    call: NotRequired[BrowserCall]


class BrowserDone(TypedDict):
    id: str
    result: HandResult


class BrowserAccepted(TypedDict):
    accepted: bool


class FileItem(TypedDict):
    id: str
    space_id: str
    name: str
    mime: str
    size: int
    sha256: str
    origin: str  # the site it was downloaded from
    created: str


class FileList(TypedDict):
    files: list[FileItem]


#: ADR 0060: what a plain lease reaches. `project`: every tool the project offers an outside host;
#: `report`: the report tools alone (`show_report`), narrowed by the share.
LeaseScope = Literal["project", "report"]


class McpLeaseAsk(TypedDict):
    space_id: str
    scope: NotRequired[LeaseScope]  # absent is `project`


class McpLease(TypedDict):
    url: str
    token: str
    space_id: str
    expires: str
    id: str  # `pls_...`: names the lease to list and revoke it; never its token
    scope: LeaseScope


class PlainLease(TypedDict):
    """A live plain lease (`POST /mcp/lease`) on a project: an outside host reading it through Athena's
    MCP server. Listed so the person can revoke it; the token is never shown again."""

    id: str
    space_id: str
    created: str
    expires: str
    client: NotRequired[str]  # the name its host announced at `initialize`, once it did
    scope: LeaseScope


class PlainLeaseList(TypedDict):
    leases: list[PlainLease]  # newest first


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
    kind: RecordKind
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
    or of a part she showed in a reply."""

    binding: Binding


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


# --- routines (business Phase 2) -----------------------------------------------------------------


class RoutineRun(TypedDict):
    id: str  # `run_...`
    routine_id: str
    started: str
    outcome: RunOutcome
    found: int  # items the run read (tracks, threads, readings), of `of` available when known
    kept: int  # records it kept
    cards: int  # cards it filed
    ended: NotRequired[str]
    reason: NotRequired[SkipReason]  # a skip's named reason
    note: NotRequired[str]  # plain words: what it covered, why it stopped
    note_code: NotRequired[Phrase]
    of: NotRequired[int]  # how many were there to read (the denominator), when known
    spent_usd: NotRequired[float]  # est.; omitted when the engine gives no price


class RoutineAsleep(TypedDict):
    """What a routine missed while the daemon was asleep (ADR 0051): the runs its cadence would have
    started in the span. One run caught up after waking, never more (no back-fill)."""

    since: str
    until: str
    why: AsleepWhy
    missed: int  # >= 1


class AsleepSpan(TypedDict):
    """A span the daemon could not run its checks in (ADR 0051), recorded when it woke."""

    id: str  # `slp_...`
    since: str  # the last moment it was known awake
    until: str  # when it woke
    why: AsleepWhy
    missed: int  # runs its routines missed in it, all together; each caught up once
    routines: int  # how many routines missed one or more
    line: str  # plain words: "Asleep from ... to ... UTC (the computer slept); 9 routine runs missed ..."


class DaemonStatus(TypedDict):
    """GET /status (ADR 0051): whether the daemon's checks ran, and when they could not."""

    asleep: list[AsleepSpan]  # newest first, at most ASLEEP_LISTED
    started: NotRequired[str]  # when its routine host last started; omitted when it never ran here
    alive_at: NotRequired[str]  # the host's last heartbeat (after every wait, and when it stops)


class Routine(TypedDict):
    id: str  # `rtn_...`; `twin:<twin_id>` routines are a twin's missions
    space_id: str
    kind: RoutineKind
    name: str  # plain words: "Watch followed creators"
    cadence_s: int
    ceiling_usd: float
    state: RoutineState
    can_wait: bool  # held while a plan is low or a budget is reached (ADR 0072); never a twin's
    last_run: NotRequired[RoutineRun]
    last_success: NotRequired[RoutineRun]  # the newest run that ran whole (`ran`); omitted when none did
    next_at: NotRequired[str]  # omitted while paused
    url: NotRequired[str]  # the page it reads (an inbox, an analytics page); watch reads each creator's
    ask: NotRequired[str]  # a `fetch` only: what it keeps from the page
    at: NotRequired[str]  # a `fetch` set for one time of day only: HH:MM on this computer's clock
    #: a `fetch` whose site the project does not trust, so it reads nothing: `waiting` on the signature
    #: of `trust_card`, or `missing` (declined, or the trust is gone). Omitted once the site is trusted.
    trust: NotRequired[Literal["waiting", "missing"]]
    trust_card: NotRequired[str]  # its `site_trust` card, while waiting
    #: ADR 0051: the latest span the daemon slept through in which it missed runs, for a day after waking.
    asleep: NotRequired[RoutineAsleep]


class RoutineList(TypedDict):
    routines: list[Routine]


class RunList(TypedDict):
    runs: list[RoutineRun]


class RoutineBody(TypedDict):
    state: NotRequired[RoutineState]
    can_wait: NotRequired[bool]
    cadence_s: NotRequired[int]
    url: NotRequired[str]


class PasteBody(TypedDict):
    """A message the person wrote, pasted for the voice (a new mailbox has no sent mail)."""

    text: str
    channel: ChannelKind


class ImportBody(TypedDict):
    """POST /twins/{id}/import: a chat the person exported from WhatsApp (its .txt, <= IMPORT_MAX), and
    which of its names is theirs (ADR 0097). Without `me`, nothing is kept: the answer names who is in
    it, so the person can say which one they are."""

    text: str
    me: NotRequired[str]


class ChatImport(TypedDict):
    """What an import read: who is in the chat and how many messages; `chat` (its id, for a mission's
    `thread`) and `samples` (the person's own messages kept for the voice) once it is kept."""

    names: list[str]
    messages: int
    chat: NotRequired[str]
    samples: NotRequired[int]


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


# --- a project shared with other people (ADR 0066, docs/features/people.md) -----------------------
# The answers are `athena.people.wire`'s, named at the top of this file. A refusal of a message from
# another person answers the `Refusal` (`{ok: false, error, reason, detail?}`, `error` a RefusalError)
# with its status (`people.envelope.STATUS`); every other failure is the daemon's `{error, reason}`.


class PeopleShareBody(TypedDict):
    """POST /people/projects/{space_id}/share: the name the people it is shared with know you by."""

    name: str


class PeopleInviteBody(TypedDict):
    """POST /people/invites: a single-use invitation to the shared project, for one role."""

    share_id: str
    role: PeopleRole
    days: NotRequired[int]  # 1 to INVITE_MAX_DAYS; INVITE_MAX_DAYS when omitted


class OfferImportBody(TypedDict):
    """POST /people/offers/import: an invitation as it was sent (InviteAnswer.envelope)."""

    envelope: Envelope


class OfferAcceptBody(TypedDict):
    """POST /people/offers/{invite_id}/accept: the name you give yourself in that project."""

    name: str


class BundleExportBody(TypedDict):
    """POST /people/bundles/export: what waits, for one person (`to_fp`) or everyone; `again` starts from
    what they last said they have, for a bundle that was lost (the far side skips what it has, by id)."""

    to_fp: NotRequired[str]  # only what waits for this person
    again: NotRequired[bool]  # what was handed over already too, for a bundle that was lost


class BundleImportBody(TypedDict):
    """POST /people/bundles/import: a bundle file's bytes, base64."""

    bundle_b64: str


class PeopleRequestBody(TypedDict):
    """POST /people/projects/{share_id}/requests: a request to the people it is shared with, in the
    person's own hand. It answers the `request` record it made."""

    text: str


class ParcelBody(TypedDict):
    """POST /people/inbox on the peer listener, between two Athenas over the overlay: one sealed parcel,
    base64url."""

    parcel: str


class InboxAnswer(TypedDict):
    """Its answer: what this side has for the sender, sealed for them. A refusal answers the `Refusal`."""

    ok: Literal[True]
    parcel: NotRequired[str]


# --- the project build-up (ADR 0080, docs/concepts/next-gen-ui/FRAMEWORK.md) ---------------------------
# One sentence becomes a workspace through a few questions, each of which visibly changes the blueprint.
# Athena writes the plan (the profile, the questions, the parts) under this schema; the daemon computes
# the budget, the blueprint for any set of answers, the picture's counts and the signature. Any of the
# 50 golden paths maps onto `BuildUpPlan` and back without loss (tests/test_contract_buildup.py).

BUDGET_MIN = 2  # FRAMEWORK §3: the question budget is capped to 2-9; a ceiling, not a target
BUDGET_MAX = 9
BUILDUP_SENTENCE_MAX = 600  # the one sentence a build-up starts from
BUILDUP_TITLE_MAX = 40  # a plan's title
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
#: what the person did there is the answer's `payload`.
QuestionKind = Literal["choice", "multi", "scale", "assume", "pick", "calibrate", "sort", "place"]
#: Who answered: the person, Athena when asked to decide, Athena's assumption ("Not sure yet", flagged
#: in the signature), the person's own words as Athena read them, or an earlier build-up of the project
#: it grows (asked again only if it changed).
AnswerSource = Literal["you", "athena", "assumed", "note", "memory"]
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


class Question(TypedDict):
    """One question of the plan (FRAMEWORK §4). It earns its place only if one of its options changes
    the blueprint."""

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


class AccessGrant(TypedDict):
    """Read-only access to one source of the blueprint (FRAMEWORK §1.5)."""

    part: str
    label: str
    kind: PartSourceKind
    access: Literal["read"]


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


class CarryLine(TypedDict):
    """An answer that reaches the workspace, in plain words."""

    question: str
    line: str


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
    grows: NotRequired[str]  # the project it grows, asking only what changed
    reuses: NotRequired[str]  # the Reuse playbook it started from (ADR 0081)
    space_id: NotRequired[str]  # the project, once signed (the one it grows, when it grows one)
    #: LIFECYCLE.md, 6: the onboarding of a folder (POST /adopt), by the project it sets up.
    adopts: NotRequired[str]
    #: An adopted folder's goals are being drafted from the answers (openwork/first.py): no signature yet.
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
    """GET /buildups: the open build-ups, newest first (a signed or abandoned one is not listed)."""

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
    the plan (again, after `stopped`); with `question` and `text`, she reads the person's own words as
    the answer to that question (source `note`); with `profile`, the person's correction of how she read
    the request ("How I read your request"), she writes the plan again under it, keeping the answers
    that still fit (ADR 0091)."""

    question: NotRequired[str]
    text: NotRequired[str]
    profile: NotRequired[Profile]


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


# --- routes ---------------------------------------------------------------------------------------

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
    "runs_out_early", "unused_near_reset", "plan_low", "budget_near", "budget_reached", "switched"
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
    source: str  # a plan's source, or `key:<provider>`
    words: str  # plain words
    until: NotRequired[str]  # the reset, when known


class UsageView(TypedDict):
    """GET /usage: everything known about the plans and keys Athena uses."""

    plans: list[UsagePlan]
    keys: list[UsageKey]
    holding: list[UsageHold]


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


ROUTES = {
    # LIFECYCLE.md: needs, schedules, open-ended projects and their runs
    "needs": "/needs",
    "need": "/needs/{id}",
    "need_keep": "/needs/{id}/keep",
    "space_schedules": "/spaces/{id}/schedules",
    "space_seen": "/spaces/{id}/seen",
    "space_since": "/spaces/{id}/since",
    "standing": "/standing",
    "standing_backstop": "/standing/backstop",
    "adopt": "/adopt",
    "space_roadmap": "/spaces/{id}/roadmap",
    # POST: draft the first roadmap of a project kept from a need (no folder), from what was said in it;
    # answers the Roadmap with `drafting`. Refused with a folder, with a priority already, or closed.
    "space_roadmap_draft": "/spaces/{id}/roadmap/draft",
    "space_runs": "/spaces/{id}/runs",
    "run_stop": "/runs/{id}/stop",
    "health": "/health",
    "engine": "/engine",
    "engine_key": "/engine/key",
    "engine_probe": "/engine/probe",
    "spaces": "/spaces",
    "space": "/spaces/{id}",
    "space_memory": "/spaces/{id}/memory",
    "memory_core": "/spaces/{id}/memory/{mem_id}/core",
    "space_core_recall": "/spaces/{id}/core-recall",
    "space_phase": "/spaces/{id}/phase",
    "space_draft": "/spaces/{id}/draft",
    "space_pending": "/spaces/{id}/pending",
    "memory_item": "/spaces/{id}/memory/{mem_id}",
    "memory_move": "/spaces/{id}/memory/{mem_id}/move",
    "memory_forgotten": "/spaces/{id}/forgotten",
    "memory_restore": "/spaces/{id}/forgotten/{mem_id}/restore",
    "settings_memory": "/settings/memory",
    "settings_manner": "/settings/manner",
    "export": "/export",
    "export_layouts": "/export/layouts",
    "active_space": "/settings/active-space",
    "settings": "/settings",
    "settings_look": "/settings/look",
    "settings_engine": "/settings/engine",
    "settings_local_only": "/settings/local-only",
    "space_engine": "/spaces/{id}/engine",
    "conversation": "/conversation",
    "run": "/run",
    "turn_stop": "/turns/{id}/stop",
    "cards": "/cards",
    "decision": "/decisions/{card_id}",
    "ledger": "/ledger",
    "receipts": "/receipts",
    "space_receipts": "/spaces/{id}/receipts",
    "space_spend": "/spaces/{id}/spend",
    "space_rules": "/spaces/{id}/rules",
    "space_review": "/spaces/{id}/review",
    "space_retention": "/spaces/{id}/retention",
    "events": "/events",
    "chores": "/chores",
    "chore": "/chores/{id}",
    "drafts": "/drafts",
    "draft": "/drafts/{id}",
    "draft_say": "/drafts/{id}/say",
    "draft_confirm": "/drafts/{id}/confirm",
    "draft_drop": "/drafts/{id}/drop",
    "draft_write": "/drafts/{id}/write",
    "draft_preview": "/drafts/{id}/preview",
    "draft_key": "/drafts/{id}/key",
    "draft_rehearse": "/drafts/{id}/rehearse",
    "draft_verdict": "/drafts/{id}/verdict",
    "draft_job": "/drafts/{id}/job",
    "draft_job_stop": "/drafts/{id}/job/stop",
    "draft_notes": "/drafts/{id}/notes",
    "twins": "/twins",
    "twin": "/twins/{id}",
    "twin_say": "/twins/{id}/say",
    "twin_confirm": "/twins/{id}/confirm",
    "twin_drop": "/twins/{id}/drop",
    "twin_samples": "/twins/{id}/samples",
    "twin_dials": "/twins/{id}/dials",
    "twin_pages": "/twins/{id}/pages",
    "twin_chores": "/twins/{id}/chores",
    "twin_autonomy": "/twins/{id}/autonomy",
    "twin_rules": "/twins/{id}/rules",
    "twin_memory": "/twins/{id}/memory",
    "twin_rehearse": "/twins/{id}/rehearse",
    "twin_mark": "/twins/{id}/rehearse/mark",
    "twin_golive": "/twins/{id}/golive",
    "twin_pause": "/twins/{id}/pause",
    "twin_missions": "/twins/{id}/missions",
    "twin_mission": "/twins/{id}/missions/{mid}",
    "twin_preview": "/twins/{id}/preview",
    "twin_threads": "/twins/{id}/threads",
    "twin_goals": "/twins/{id}/goals",
    "connectors": "/connectors",
    "connector_connect": "/connectors/{kind}/connect",
    "connector_flow": "/connectors/{kind}/flow",
    "connector_disconnect": "/connectors/{kind}/disconnect",
    "connector_probe": "/connectors/{kind}/probe",
    "space_files": "/spaces/{id}/files",
    # ADR 0098: one file's bytes, as it was kept, with its media type (a build-up's material shows it)
    "space_file": "/spaces/{id}/files/{file_id}",
    "space_sites": "/spaces/{id}/sites",
    "space_apps": "/spaces/{id}/apps",
    "space_app": "/spaces/{id}/apps/{app_id}",
    "space_app_probe": "/spaces/{id}/apps/{app_id}/probe",
    "space_app_remotes": "/spaces/{id}/apps/{app_id}/remotes",
    "space_app_remote": "/spaces/{id}/apps/{app_id}/remotes/{peer_id}",
    "space_agents": "/spaces/{id}/agents",
    "space_agent": "/spaces/{id}/agents/{lease_id}",
    "space_agent_notes": "/spaces/{id}/agent-notes",
    "device_apps": "/apps",
    "device_app": "/apps/{app_id}",
    "device_app_probe": "/apps/{app_id}/probe",
    "peer_offers": "/devices/{peer_id}/apps",
    "memory_conflicts": "/devices/memory/conflicts",
    "space_site_check": "/spaces/{id}/sites/check",
    "space_site_sign_in": "/spaces/{id}/sites/sign_in",
    "draft_access": "/drafts/{id}/access",
    "browser_next": "/browser/next",
    "browser_done": "/browser/done",
    "browser_note": "/browser/note",
    "mcp": "/mcp",
    "mcp_lease": "/mcp/lease",
    "space_records": "/spaces/{id}/records",
    "record": "/records/{id}",
    "record_history": "/records/{id}/history",
    "record_verdict": "/records/{id}/verdict",
    "record_tick": "/records/{id}/tick",
    "space_kinds": "/spaces/{id}/kinds",
    "space_report": "/spaces/{id}/report",
    "space_report_compose": "/spaces/{id}/report/compose",
    "space_report_pins": "/spaces/{id}/report/pins",
    "space_report_elsewhere": "/spaces/{id}/report/elsewhere",
    "space_report_rejections": "/spaces/{id}/report/rejections",
    "space_report_versions": "/spaces/{id}/report/versions",
    "space_report_rollback": "/spaces/{id}/report/versions/{version}/rollback",
    "space_report_spec": "/spaces/{id}/report/spec",
    "space_report_patterns": "/spaces/{id}/report/patterns",
    "space_report_evidence": "/spaces/{id}/report/evidence",
    "space_records_forget": "/spaces/{id}/records/forget",
    "space_report_pin_part": "/spaces/{id}/report/pin-part",
    "space_report_share": "/spaces/{id}/report/share",
    "space_leases": "/spaces/{id}/leases",
    "space_lease": "/spaces/{id}/leases/{lease_id}",
    "space_routines": "/spaces/{id}/routines",
    "routine": "/routines/{id}",
    "routine_run": "/routines/{id}/run",
    "routine_runs": "/routines/{id}/runs",
    "status": "/status",
    "twin_paste": "/twins/{id}/paste",
    "twin_import": "/twins/{id}/import",
    "twin_channels": "/twins/{id}/channels",
    "space_examples": "/spaces/{id}/examples",
    "space_example": "/spaces/{id}/examples/{ex_id}",
    "space_replays": "/spaces/{id}/replays",
    "replay": "/replays/{id}",
    "space_replay_hold": "/spaces/{id}/replay-hold",
    "space_report_savings": "/spaces/{id}/report/savings",
    "people_self": "/people/self",
    "people_projects": "/people/projects",
    "people_share": "/people/projects/{space_id}/share",
    "people_requests": "/people/projects/{share_id}/requests",
    "people_reports": "/people/projects/{share_id}/reports",
    "people_invites": "/people/invites",
    "people_invite": "/people/invites/{invite_id}",
    "people_offers": "/people/offers",
    "people_offers_import": "/people/offers/import",
    "people_offer": "/people/offers/{invite_id}",
    "people_offer_accept": "/people/offers/{invite_id}/accept",
    "people_members": "/people/projects/{share_id}/members",
    "people_member": "/people/projects/{share_id}/members/{fp}",
    "people_leave": "/people/projects/{share_id}/leave",
    "people_bundle_export": "/people/bundles/export",
    "people_bundle_import": "/people/bundles/import",
    # the project build-up (ADR 0080)
    "buildups": "/buildups",
    "buildup": "/buildups/{id}",
    "buildup_say": "/buildups/{id}/say",
    "buildup_answer": "/buildups/{id}/answers/{question}",
    "buildup_decide": "/buildups/{id}/answers/{question}/decide",
    "buildup_assume": "/buildups/{id}/answers/{question}/assume",
    "buildup_decide_rest": "/buildups/{id}/decide-rest",
    "buildup_sign": "/buildups/{id}/sign",
    "space_workspace": "/spaces/{id}/workspace",
    # after delivery (ADR 0081)
    "space_outcome": "/spaces/{id}/outcome",
    "space_develop": "/spaces/{id}/develop",
    "reuse": "/reuse",
    "reuse_one": "/reuse/{id}",
    # tone, look and locale (ADR 0082)
    "settings_locale": "/settings/locale",
    "settings_tone": "/settings/tone",
    # engines and the global cap (ADR 0083)
    "engine_candidate_probe": "/engines/{id}/probe",
    "engine_models": "/engines/{id}/models",
    "spend": "/spend",
    # connected apps (ADR 0068)
    "links": "/links",
    "link": "/links/{id}",
    "link_config": "/links/{id}/config",
    "link_mcp": "/links/mcp",
    # voice (ADR 0069)
    "voice": "/voice",
    "settings_voice": "/settings/voice",
    "voice_install": "/voice/install",
    "voice_hear": "/voice/hear",
    "voice_say": "/voice/say",
    "voice_session": "/voice/session",
    "voice_session_item": "/voice/session/{id}",
    "voice_session_say": "/voice/session/{id}/say",
    "voice_session_finish": "/voice/session/{id}/finish",
    "usage": "/usage",
    "usage_refresh": "/usage/refresh",
    "usage_history": "/usage/history",
    "usage_settings": "/usage/settings",
    "usage_accounts": "/usage/accounts",
    "usage_account": "/usage/accounts/{id}",
    "usage_account_use": "/usage/accounts/{id}/use",
    "usage_account_sign_in": "/usage/accounts/{id}/sign_in",
    "usage_admin_key": "/usage/admin-keys/{provider}",
    # how a page comes together (COMPOSITION.md): a question's own thread, a line's layer and its choice, a
    # picture's bytes, the page's overview. `{record_id}` is the id of any revision of the line
    # (CheckItem.record_id): an item's key, `<list>/<text>`, holds a slash, which one segment cannot.
    "space_ask_say": "/spaces/{id}/asks/{ask_id}/say",
    "space_item_detail": "/spaces/{id}/items/{record_id}/detail",
    "space_item_choose": "/spaces/{id}/items/{record_id}/choose",
    "space_picture": "/spaces/{id}/pictures/{picture_id}",
    "space_overview": "/spaces/{id}/overview",
}
