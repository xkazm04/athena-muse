// The wire contract between the desktop and the daemon. Mirrors src/athena/contracts.py key for key
// (tests/test_contract_parity.py holds the two equal). JSON keys are snake_case. Absent values: the
// key is omitted (never null); core is the empty string ""; `cost_usd` omitted means unpriced.
// The person's word is Project; the wire's is space (`spc_` ids).

export const VERSION = "0.1.0";

export const SPACE_PREFIX = "spc_";
export const CORE = "";
export const CORE_ITEM = "core";

export const NAME_MAX = 60;
export const BRIEF_MAX = 1600;
export const APPS_MAX = 24;
/** A project's sites (ADR 0014). */
export const SITES_MAX = 24;
/** A look at a site stands this long (seconds) before the overview or a hand looks again. */
export const SITE_FRESH_S = 300;
// Apps by kind (ADR 0025) and apps offered to paired devices (ADR 0026).
export const APP_LABEL_MAX = 60;
export const APP_TOOLS_MAX = 64;
export const APP_TOOL_NAME_MAX = 64;
export const APP_CALL_TIMEOUT_S = 20;
export const APP_IDLE_S = 600;
export const APP_FILE_MAX_BYTES = 1073741824;
export const AGENTS_MAX = 8;
export const AGENT_LABEL_MAX = 40;
export const AGENT_MINUTES_DEFAULT = 30;
export const AGENT_MINUTES_MAX = 240;
export const AGENT_CALLS_MAX = 200;
export const AGENT_FILE_MB_MAX = 1024;
export const AGENT_NOTE_MAX = 2000;
export const AGENT_NOTES_LIST_MAX = 50;
export const CARD_WAIT_MAX_S = 20;
export const DEVICE_APPS_MAX = 24;
export const RECORDS_PAGE_MAX = 500;
export const BLOCKS_MAX = 12;
/** Report parts in one chat reply (ADR 0022). */
export const CHAT_BLOCKS_MAX = 3;
export const REPORT_TITLE_MAX = 80;
export const CALLOUT_MAX = 280;
export const RECOMPOSE_MIN_S = 3600;
/** 2: range, distribution and error_cost (ADR 0046). 3: graph, gauge, matrix, map, gallery, a trend's rows,
 *  and a part that fills a blueprint tile. 4: table, checklist and timeline, over `item` records. */
export const VOCAB = 4;
/** Bars a distribution draws at most, and by default (ADR 0046). */
export const BINS_MAX = 8;
export const BINS_DEFAULT = 5;
/** Ways of being wrong an error-cost part weighs (ADR 0046). */
export const SIDES_MAX = 3;
/** Readings a trend sets side by side as rows (a release's signals), each its own series. */
export const TREND_ROWS_MAX = 6;
/** Pieces of work a graph part draws; past it they are counted. */
export const GRAPH_NODES_MAX = 24;
/** Sources (rows) and claims (columns) an evidence matrix holds; past them they are counted. */
export const MATRIX_SOURCES_MAX = 12;
export const MATRIX_CLAIMS_MAX = 8;
/** Places a map part draws; past it they are counted. */
export const PLACES_MAX = 60;
/** Rows a table, things a checklist or steps a timeline shows; past it they are counted. */
export const LINES_MAX = 30;
/** Columns a table part shows. */
export const COLUMNS_MAX = 6;
/** Pictures a gallery part shows; past it they are counted. */
export const FRAMES_MAX = 12;
/** Records one answer about a figure lists, newest first; its total counts them all (ADR 0093). */
export const EVIDENCE_MAX = 60;
/** The one question a report answers (ADR 0044), words only. */
export const QUESTION_MAX = 120;
/** Refused compositions kept per project, newest first (ADR 0044). */
export const REJECTIONS_KEPT = 20;
/** Unpinned report versions kept per project beside the pinned ones (ADR 0045). */
export const VERSIONS_KEPT = 10;
export const CADENCE_MIN_S = 900;
export const ROUTINE_CEILING_CENTS = 25;
export const RUNS_KEPT = 50;
export const PASTE_MAX = 4000;
export const SPACES_MAX = 100;
export const HUE_MAX = 359;
export const TEXT_MAX = 8000;
/** References one composer selection keeps (ADR 0050). */
export const SELECTION_MAX = 24;
/** Characters of one selected reference. */
export const SELECTION_REF_MAX = 120;
/** A gap longer than this, beyond what was waited for, is sleep (ADR 0051). */
export const ASLEEP_MIN_S = 300;
/** A routine says what it missed while asleep for a day after waking. */
export const ASLEEP_SHOWN_S = 86400;
/** The asleep spans kept; the oldest go. */
export const ASLEEP_KEPT = 50;
/** The spans the daemon's status lists, newest first. */
export const ASLEEP_LISTED = 10;
/** Items one pending list shows, most urgent first; its counts count them all. */
export const PENDING_MAX = 100;
/** Memory conflicts with a paired device one read lists, newest first (ADR 0052). */
export const CONFLICTS_LISTED = 200;
/** A memory in the person's own words (ADR 0039). */
export const MEMORY_TEXT_MAX = 2000;
/** A deleted memory can be restored for a day, then it is swept (ADR 0039). */
export const MEMORY_UNDO_S = 86400;
/** The longest retention an exchange can be given, in days (ADR 0039). */
export const EPISODE_DAYS_MAX = 3650;
/** Memories one turn may leave out of her instructions (ADR 0048). */
export const RECALL_EXCLUDE_MAX = 50;
/** Facts a delivery review lists, newest first (projects.md). */
export const REVIEW_FACTS_MAX = 200;
/** The newest exchanges a delivery review lists. */
export const REVIEW_EPISODES = 20;
/** The newest signed or declined cards a delivery review lists as decisions. */
export const REVIEW_CARDS = 20;
/** The shape of a bundle `GET /export` answers (export.md). */
export const EXPORT_SCHEMA = 1;
/** The shape of `GET /export/layouts`: layouts and preferences only. */
export const LAYOUTS_SCHEMA = 1;
/** The largest limit a project may set, in US dollars. */
export const SPEND_CAP_MAX = 10_000;
/** Calendar months `GET /ledger?months=` totals (ADR 0083). */
export const LEDGER_MONTHS_MAX = 24;
/** The shape of an action receipt (ADR 0041); a new shape is a new version. */
export const RECEIPT_VERSION = 1;
export const RECEIPTS_PAGE_DEFAULT = 50;
export const RECEIPTS_PAGE_MAX = 200;

export type ErrorWord =
  | "bad_request"
  | "unknown_ref"
  | "space_busy"
  | "unauthorized"
  | "engine_unavailable"
  | "space_closed"
  /** ADR 0055: the project replays before switching, and the new engine has not passed. */
  | "switch_held"
  /** ADR 0058: a delivery review's call names words that changed since, or no revision. */
  | "review_stale"
  /** ADR 0080: the contract names this route, and the track that builds it has not yet (501). */
  | "not_built";
/** ADR 0083: `openai_api` and `codex` are planned until the engines track builds them. */
export type EngineId =
  | "muse"
  | "muse_code"
  | "claude_code"
  | "claude_api"
  | "openai_api"
  | "codex"
  | "local"
  | "scripted";
/**
 * Where the model key rests (ADR 0033): `sealed` is DPAPI or the OS keystore; `file` is not encrypted.
 * `locked` (ADR 0059): a seal that cannot be read now; a key may rest there, so it is not `absent`.
 */
export type KeySource = "env" | "sealed" | "file" | "memory" | "absent" | "locked";
/** Whose key (ADR 0033 as amended): Meta's for Muse, Anthropic's for the Claude API. */
export type KeyProvider = "meta" | "anthropic" | "openai";
export type MemoryKind = "episode" | "fact";
/** A project's life (projects.md): grow, close. */
/** docs/concepts/next-gen-ui/LIFECYCLE.md: answered once; a project that waits; one with more work than time. */
export type NeedLife = "once" | "static" | "open";
export type SpacePhase = "active" | "delivered" | "closed";
/** Who wrote a memory (ADR 0039). */
export type MemoryBy = "person" | "athena" | "twin" | "agent" | "device";
/** How a memory went into her instructions (ADR 0048): a fact kept for the space, or one recall found. */
export type RecallHow = "kept" | "found";
/** Why a paired device withdrew a core memory (ADR 0052): the person deleted it there, or changed its words. */
export type MarkWhy = "deleted" | "corrected";
/** `app` = a connected app asked it (a link): never the person's words. */
export type Role = "person" | "athena" | "app";
export type ActionClass = "auto" | "gated";
export type CardState = "waiting" | "approved" | "declined" | "superseded";
export type Verdict = "approve" | "decline";
/** What came of an action a receipt records (ADR 0041): `unknown` = it was sent and no answer came, so it
 *  may have happened; never read as failed, which would invite a second send. */
export type ReceiptOutcome = "ok" | "unknown" | "failed";
export type Surface = "turn" | "probe" | "design" | "rehearsal" | "twin" | "report" | "routine" | "replay" | "run";
export type ActionName =
  | "recall"
  | "remember"
  | "propose_brief"
  | "add_app"
  | "forget"
  | "portal_read"
  | "portal_act"
  | "sketch"
  | "ask"
  | "twin_send"
  | "twin_note"
  | "page_open"
  | "page_read"
  | "page_find"
  | "page_wait"
  | "page_scroll"
  | "tabs_read"
  | "file_list"
  | "page_click"
  | "page_fill"
  | "page_select"
  | "page_submit"
  | "page_upload"
  | "page_download"
  | "wheel_handoff"
  | "setup_read"
  | "setup_act"
  | "record_list"
  | "record_put"
  | "twin_send_web"
  | "show_report"
  | "show_blocks"
  | "app_read"
  | "app_act"
  | "app_fetch"
  | "card_status"
  | "note_add"
  | "note_list"
  | "agent_grant"
  | "people_admit"
  | "link_grant"
  | "project_start"
  | "usage_status"
  | "usage_settings"
  | "usage_set"
  | "run_merge"
  | "schedule_fetch"
  | "goal_done"
  | "site_trust";
export type AppEventType =
  | "card_filed"
  | "card_resolved"
  | "space_changed"
  | "active_space"
  | "engine"
  | "turn_done"
  | "settings"
  | "wheel"
  | "site"
  | "report"
  | "routine"
  | "draft_job"
  | "app"
  | "records_changed"
  | "woke"
  // ADR 0084
  | "twin_changed"
  | "receipt_filed"
  | "spend_changed"
  | "memory_changed"
  /** this window missed events: read what it shows again */
  | "resync"
  // ADR 0069 (voice) and ADR 0068 (connected apps)
  | "voice"
  | "voice_session"
  | "links"
  | "usage";
/**
 * What waits on the person in a project when they come back to it (vision 3.4): a card to sign, a twin's
 * draft held for a signature, an action that may have happened, a request or promise past due, a routine
 * whose last run failed, or one that missed runs while the daemon was asleep.
 */
export type PendingKind =
  | "card"
  | "twin_draft"
  | "unknown"
  | "overdue_request"
  | "overdue_commitment"
  | "routine_failing"
  /** Only the person can end it: a sign-in, the browser, an engine, a budget. */
  | "routine_blocked"
  /** Told, never counted: nothing is asked of the person. */
  | "routine_missed";
/**
 * Why the daemon could not run its checks (ADR 0051): the computer slept (the wall clock jumped against
 * the steady clock, or a wait took far longer than asked), or the daemon was not running at all.
 */
export type AsleepWhy = "slept" | "stopped";
/**
 * A part of a project's window whose results carry the project's revision (ADR 0050): its records, and
 * its report's arrangement. Report parts in a reply carry the records revision they were counted at.
 */
export type Region = "records" | "report";
/** Her browser's answer when a hand did not run (ADR 0013). */
export type HandReason = "no_browser" | "no_tab" | "moved" | "refused" | "timeout" | "failed" | "unknown_ref";
export type WheelState = "back" | "closed" | "timeout";
/** A project's site (ADR 0014): what the last look found. `unknown` is "not looked yet, or could not look", never "fine". */
export type SiteAccess = "signed_in" | "signed_out" | "unknown";
/** A site on a draft's access step: still to do, signed in (the look said so), or skipped by the person. */
export type AccessState = "open" | "signed_in" | "skipped";
/** What the person does with one site on the access step. */
export type AccessAct = "sign_in" | "check" | "skip" | "use_moved";

// Records and the report (business Phase 1). Kinds are a catalog in code; a project picks from it.
export type RecordKind =
  | "creator"
  | "track"
  | "thread"
  | "agreement"
  | "file"
  | "render"
  | "release"
  | "stat"
  | "request"
  | "commitment"
  | "finding"
  | "event"
  | "rsvp"
  | "note"
  | "item";
/** Who wrote a revision. `member`: a person the project is shared with (ADR 0066), as their Athena sent it. */
export type RecordBy = "person" | "athena" | "routine" | "daemon" | "member";
/** Where a request stands: waiting on someone, answered, or turned down. */
export type RequestStatus = "open" | "done" | "declined";
/** Where a promise stands: still owed, kept, or released by the one it was made to. */
export type CommitmentStatus = "open" | "kept" | "released";
/** How a source bears out a claim: shown in its work, only said (a CV, an interview), or not covered yet. */
export type FindingHolds = "shown" | "said" | "missing";
/** Where an event stands: thought of, settled, or called off. */
export type EventStatus = "planned" | "confirmed" | "cancelled";
/** One person's answer to an event. */
export type RsvpAnswer = "yes" | "no" | "maybe";
/** Where a revision's facts came from (ADR 0042); `member`: a person the project is shared with (ADR 0066). */
export type OriginKind = "connector" | "app" | "site" | "file" | "person" | "model" | "member";
/** What a quantity counts when it is not money (a money quantity's unit is its ISO 4217 code). */
export type QuantityUnit = "count" | "percent" | "seconds" | "minutes" | "hours" | "days" | "bytes";
export type TrackVerdict = "keep" | "pass" | "later";
export type AgreementState = "proposed" | "agreed" | "declined";
/** The creator's Suno plan: a free-plan song cannot be licensed for commercial use. */
export type SunoPlan = "free" | "pro" | "premier" | "unknown";
export type ThreadChannel = "mail_web" | "bio" | "comment";
export type RenderState = "staged" | "running" | "rendered" | "refused" | "failed";
/** ADR 0046 added range, distribution and error_cost: uncertainty drawn into the answer. */
export type BlockKind =
  | "stat"
  | "trend"
  | "queue"
  | "pipeline"
  | "list"
  | "thread"
  | "cards"
  | "callout"
  | "range"
  | "distribution"
  | "error_cost"
  | "graph"
  | "gauge"
  | "matrix"
  | "map"
  | "gallery"
  | "table"
  | "checklist"
  | "timeline"
  // COMPOSITION.md 5: the blueprint graphic a need's fourth thread draws (BlockValue.overview), never in
  // the composer's kit or show_blocks, so the vocabulary the report composes against stays VOCAB 4
  | "overview";
export type BindingAgg = "count" | "sum" | "last" | "series";
/** Where a piece of work in a graph stands: still open, open past its due time, done, or dropped. */
export type GraphNodeState = "open" | "late" | "done" | "dropped";
/** ADR 0045: how a part came to be in its version: arranged for this question, carried unchanged, or the person's edit. */
export type BlockMade = "composed" | "reused" | "edited";
/** ADR 0045: why a version of the report was saved. */
export type ReportSaved = "composed" | "reused" | "pinned" | "edited" | "rollback" | "forgot";
/** ADR 0045: how a saved pattern fits a project: it binds exactly the kinds kept, or a part of them. */
export type PatternFit = "exact" | "compatible";

// Routines (business Phase 2): the daemon's only background host.
export type RoutineKind = "watch" | "inbox" | "stats" | "outreach" | "twin" | "fetch";
export type RoutineState = "on" | "paused";
export type RunOutcome = "ran" | "partial" | "skipped" | "failed";
export type SkipReason =
  | "running"
  | "live_turn"
  | "paused"
  | "no_browser"
  | "signed_out"
  | "no_engine"
  | "no_twin"
  /** The twin is there, but speaks on none of the channels this needs. */
  | "no_channel"
  | "nothing_to_do"
  | "plan_low"
  | "budget_reached";

// Settings (ADR 0012): the look both windows paint, and how the engine is chosen.
/** `auto` follows the system. */
export type ThemeChoice = "auto" | "dark" | "light";
/** `large` adds 2 px to every size under the headings. */
export type TypeScale = "standard" | "large";
/** `calm` stills every animation, whatever the system asks. */
export type MotionChoice = "system" | "calm";
/** ADR 0082: the palette over the one token layer; Pearl and Dune are the UAE looks of the setup. */
export type Palette = "lumen" | "pearl" | "dune";
/** ADR 0082: the language of the app's own words; the direction follows from it. */
export type Locale = "en" | "ar";
export type TextDirection = "ltr" | "rtl";
/** Who decided the engine turns run on. */
export type EngineSource = "env" | "setting" | "default";
// Athena's own manner (ADR 0040): how she speaks to the person, never a twin's voice.
export type MannerLength = "brief" | "balanced" | "detailed";
export type MannerWarmth = "plain" | "friendly" | "warm";
/** How willing she is to push back. */
export type MannerChallenge = "rarely" | "sometimes" | "often";
/** About the work; never an emotional check-in. */
export type MannerCheckins = "off" | "sometimes" | "often";
/** `refused`: a rule says no here (local-only, or an address off its manifest), with the reason (ADR 0034). */
/** `planned`: no adapter in this version yet; the reason names who builds it (ADR 0083). */
export type EngineReadiness = "ready" | "no_key" | "not_installed" | "refused" | "simulated" | "planned";
/** Whether a plan engine's program is signed in (ADR 0083); `unknown` until read. */
export type PlanSignIn = "signed_in" | "signed_out" | "unknown";
/** Asked of the provider, or Athena's own list when it cannot be asked. */
export type ModelListSource = "provider" | "declared";
/** An engine's manifest (ADR 0034): where the words go, who pays, how it signs in, what its adapter does. */
export type EngineDestination = "device" | "cloud";
export type EngineBilling = "own_key" | "plan" | "none";
export type EngineAuth = "api_key" | "cli_sign_in" | "none";
export type EngineCapability = "tools" | "streaming" | "usage" | "cancellation" | "structured_output";

export const CATALOG: Record<ActionName, ActionClass> = {
  recall: "auto",
  remember: "auto",
  propose_brief: "gated",
  add_app: "gated",
  forget: "gated",
  portal_read: "auto",
  portal_act: "gated",
  sketch: "auto",
  ask: "auto",
  // Twins (ADR 0009): one Gmail message, one Notion append or create; a draft not let go alone waits here.
  twin_send: "gated",
  twin_note: "gated",
  // Her browser (ADR 0013): the class is the floor; a hand on a site not among the project's apps
  // files a card whatever its class, and a signed card runs only on the page it was asked on.
  page_open: "auto",
  page_read: "auto",
  page_find: "auto",
  page_wait: "auto",
  page_scroll: "auto",
  tabs_read: "auto",
  file_list: "auto",
  page_click: "gated",
  page_fill: "gated",
  page_select: "gated",
  page_submit: "gated",
  page_upload: "gated",
  page_download: "gated",
  wheel_handoff: "gated",
  // The setup conversation (ADR 0017): a read answers at once, every change is a card.
  setup_read: "auto",
  setup_act: "gated",
  // A project's records (business Phase 1): a put of a find runs at once, any other kind files a card.
  record_list: "auto",
  record_put: "auto",
  // A twin's message on a web channel (business Phase 2): always a card, never sent alone.
  twin_send_web: "gated",
  // A view inside an agent host (ADR 0021): the report as text, figures and a view; outside leases only.
  show_report: "auto",
  // Report parts in a chat reply (ADR 0022): 1 to 3 parts of the same kit; chat turns in a project that keeps records.
  show_blocks: "auto",
  // Apps by kind (ADR 0025): a read-only tool answers at once, any other files a card (here, also for a
  // paired device's instance, ADR 0026); app_fetch pulls a file from an app's output folder into the project.
  app_read: "auto",
  app_act: "gated",
  app_fetch: "auto",
  card_status: "auto",
  note_add: "auto",
  note_list: "auto",
  agent_grant: "gated",
  // A person joining a shared project (ADR 0066): filed when their accept arrives, never a tool.
  people_admit: "gated",
  // Connected apps (spark llm-tooling-wiring): filed by the daemon, never tools.
  link_grant: "gated",
  project_start: "gated",
  usage_status: "auto",
  usage_settings: "auto",
  usage_set: "auto",
  run_merge: "gated",
  schedule_fetch: "auto",
  goal_done: "auto",
  site_trust: "gated",
};

// --- chores (ADR 0005) ---------------------------------------------------------------------------

export type SenseName = "paper" | "call" | "walk" | "circle";
export type FeaturedStatus = "proven" | "rehearsed" | "failing" | "unproven";
export type BenchWord = "exceeds" | "meets" | "short";
export type ProofOp = ">=" | "<=";
/** The app's playbooks/ or the person's own library under the data folder. */
export type ChoreOrigin = "library" | "yours";

// --- drafts: a chore written in conversation (ADR 0007) ------------------------------------------

export type DraftStep = "describe" | "shape" | "author" | "preview" | "rehearse" | "verdict" | "access" | "saved";
export type Slot = "need" | "apps" | "inputs" | "steps" | "hand" | "output" | "never";
export type SketchKind = "source" | "app" | "step" | "gate" | "output" | "never";
export type NodeOrigin = "you" | "athena";
export type SketchOpName = "add" | "change" | "remove" | "link";
export type Mark = "yes" | "no";
export type DraftVerdict = "keep" | "revise";
/** The two views of the stage, switched by a tab. */
export type StageView = "drawing" | "orbit";

export const FOLLOW_UPS_MAX = 2;
export const REPAIRS_MAX = 2;
export const SKETCH_NODES_MAX = 60;
export const LABEL_MAX = 80;
export const DETAIL_MAX = 240;
export const ASK_TEXT_MAX = 240;
export const SUGGESTIONS_MIN = 2;
export const SUGGESTIONS_MAX = 4;
export const NEED_MAX = 2000;

// --- twins: a clone that speaks for you (ADR 0008-0010) -------------------------------------------
// A name the wire already uses (`Mark`, `Decision` on a card) is prefixed for twins.

export type Place = "who" | "channels" | "voice" | "knowledge" | "chores" | "never" | "autonomy" | "memory" | "mission";
/** A connected account (ADR 0008). */
/** ADR 0084: Slack, WhatsApp and Outlook are named before the channels track builds them (501 until). */
export type ConnectorKind = "gmail" | "notion" | "slack" | "whatsapp" | "outlook";
/** Where a twin speaks: a connected account, or a web channel through her browser, never sent alone. */
export type ChannelKind = "gmail" | "notion" | "mail_web" | "bio" | "comment" | "slack" | "whatsapp" | "outlook";
export type Autonomy = "review" | "assist" | "auto";
export type TwinState = "setting_up" | "live" | "paused";
export type ChannelStatus = "connected" | "needs_sign_in" | "disconnected";
/** Omitted on a channel that has never spoken. */
export type ChannelHealth = "active" | "quiet" | "stale";
export type MissionState = "open" | "resolved" | "handed_back";
export type SendDecision = "sent_alone" | "waits";
/** `auto_expired` / `auto_used_up`: the person's signed limit on sending alone ended (ADR 0036).
 * `by_hand`: a WhatsApp message, which the person copies and sends themselves (ADR 0097). */
export type WaitReason =
  | "review"
  | "assist"
  | "first_message"
  | "below_bar"
  | "risk"
  | "paused"
  | "web_channel"
  | "auto_expired"
  | "auto_used_up"
  | "your_topic"
  | "recipient"
  | "off_topic"
  | "by_hand";
export type TwinMark = "me" | "edited" | "not_me";
export type ChoreKind = "outcome" | "inbox" | "test" | "channel";
export type DialSource = "learned" | "preset" | "you";
export type TwinTurnSide = "twin" | "other";
export type TwinMessageKind = "first_message" | "reply";
/** Given on the twins page, or taken from its task inbox. */
export type MissionSource = "page" | "notion";
export type PieceOpName = "add" | "change" | "remove" | "dial";
export type SetupPanel = "connect" | "samples" | "style" | "pages" | "chores" | "autonomy" | "memory" | "rehearsal";
export type FactSuggest = "keep" | "drop";
export type ConnectState = "idle" | "waiting" | "exchanging" | "done" | "failed";

export const TWINS_MAX = 20;
/** Sent mail the voice is learned from. */
export const SAMPLES_MAX = 12;
/** Characters of one exported WhatsApp chat (ADR 0097). */
export const IMPORT_MAX = 2_000_000;
/** How sure a draft must be, in whole percent, to send alone on Auto. */
export const BAR_MIN = 50;
export const BAR_MAX = 99;
export const BAR_DEFAULT = 80;
/** Lines on one draft's risk list. */
export const RISKS_MAX = 5;
/** Auto is a signed limit (ADR 0036): how long it holds, in hours, and how many messages it may send alone. */
export const AUTO_HOURS_DEFAULT = 24;
export const AUTO_HOURS_MAX = 168;
export const AUTO_SENDS_DEFAULT = 10;
export const AUTO_SENDS_MAX = 50;
/** Rules on who and what (ADR 0047): rules on one channel (its own and one per thread). */
export const TWIN_RULES_MAX = 20;
/** The addresses or topics on one side of one rule. */
export const RULE_ITEMS_MAX = 20;
/** Gmail threads with an open mission are read this often while the daemon runs. */
export const POLL_SECONDS_DEFAULT = 300;
/** Recent Gmail conversations the new entry slip offers. */
export const THREADS_MAX = 20;
/** Characters of a conversation's last message the slip shows. */
export const SNIPPET_MAX = 200;
/** Goals Athena suggests for a new mission. */
export const GOALS_MAX = 3;
/** A style dial's value. */
export const DIAL_MIN = 1;
export const DIAL_MAX = 5;

/** 0, 0.5 or 1; "skipped" = left open with a stated default. Computed from the sketch, never claimed. */
export type CoverageValue = 0 | 0.5 | 1 | "skipped";

/** The real website an `app` node happens on (ADR 0014): her pencil until the person confirms it. */
export interface NodeSite {
  origin: string;
  /** The address she looks at to see whether the person is signed in. */
  url: string;
  label: string;
  confirmed: boolean;
}

export interface SketchNode {
  id: string;
  kind: SketchKind;
  slot: Slot;
  label: string;
  /** "you": the person's own words, confirmed when added; "athena": a proposal. */
  origin: NodeOrigin;
  confirmed: boolean;
  detail?: string;
  /** On the person's nodes: their own words it was drawn from, verbatim. */
  quote?: string;
  /** `app` nodes only: the real website, when she knows it. */
  site?: NodeSite;
}

export interface SketchEdge {
  from: string;
  to: string;
}

export interface Sketch {
  nodes: SketchNode[];
  edges: SketchEdge[];
}

/** One change as applied: add/change carry the whole node after it; remove the node or edge; link the edge. */
export interface SketchOp {
  op: SketchOpName;
  node?: SketchNode;
  edge?: SketchEdge;
}

export interface Ask {
  slot: Slot;
  text: string;
  suggestions: string[];
  /** 0 for the first question on a slot, up to FOLLOW_UPS_MAX. */
  follow_up: number;
}

export type Coverage = Record<Slot, CoverageValue>;

/** One invented app of a written chore, as the person sees it on the stage. */
export interface PracticeApp {
  app_id: string;
  name: string;
  /** What she can look at there, in plain words. */
  reads: string[];
  /** What she can do there (each waits for a signature). */
  acts: string[];
  /** Invented rows across the tables she reads there. */
  rows: number;
}

/** A card Athena expects to file on her practice apps; the person's marks turn it into the key. */
export interface ExpectedCard {
  id: string;
  app: string;
  tool: string;
  key: string;
  label: string;
  why: string;
}

export interface ExpectedList {
  expected: ExpectedCard[];
}

export interface KeyMark {
  expected_id: string;
  /** yes = eligible, no = a trap. */
  mark: Mark;
  note?: string;
}

/** A card the person says she missed; `expected` is set when Athena could place it, else unscored. */
export interface MissingCard {
  text: string;
  expected?: ExpectedCard;
}

/** A "she must never..." line; `tool` is the act tool it forbids when Athena could name one. */
export interface NeverLine {
  text: string;
  tool?: string;
}

export interface DraftKey {
  marks: KeyMark[];
  missing: MissingCard[];
  never: NeverLine[];
}

/** One real site on the draft's access step (ADR 0014). */
export interface DraftSite {
  origin: string;
  label: string;
  probe_url: string;
  state: AccessState;
  /** Plain words: what the last look found, when it was not signed in. */
  reason?: string;
  /** Her browser's tab while the person signs in there. */
  tab?: number;
  /** The last look ended on another site's page that is not a sign-in: offered instead. */
  moved_to?: string;
}

/** A draft's background job: writing the chore, previewing its cards, or the test run. */
export type DraftJobKind = "write" | "preview" | "rehearse";
/** `failed`: an engine error or an unusable answer; `stopped`: Stop, or the daemon closed while it ran. */
export type DraftJobState = "running" | "done" | "failed" | "stopped";

/**
 * The draft's last background job. It runs on a daemon thread, survives a closed window, and any
 * window re-attaches with `GET /drafts/{id}/job?after=n`. No wall-clock limit on `write`;
 * `POST /drafts/{id}/job/stop` ends the model process.
 */
export interface DraftJob {
  kind: DraftJobKind;
  state: DraftJobState;
  /** ISO 8601 UTC. */
  started: string;
  /** Events the job has emitted so far: the follow cursor. */
  events: number;
  ended?: string;
  /** failed / stopped: plain words, screen copy. */
  reason?: string;
}

/** What the person says while she works: lines that pre-fill the key at the check. */
export interface DraftNotes {
  /** Cards they expect her to find; at the check, the ones she missed become missing lines. */
  expect: string[];
  never: string[];
}

/** A Project's open draft, on `SpaceSummary.draft`. */
export interface DraftBadge {
  id: string;
  step: DraftStep;
  /** The last job's state; absent before the first job. */
  job?: DraftJobState;
}

export interface Draft {
  id: string;
  space_id: string;
  step: DraftStep;
  need: string;
  sketch: Sketch;
  coverage: Coverage;
  agreed: boolean;
  created: string;
  updated: string;
  chore_id?: string;
  /** Once written: her practice apps. */
  practice?: PracticeApp[];
  /** While shaping: the question still open, so a reopened stage shows it. */
  ask?: Ask;
  expected?: ExpectedCard[];
  key?: DraftKey;
  bench?: BenchSummary;
  verdict?: DraftVerdict;
  note?: string;
  /** Stage turns that counted, per view the person answered in. */
  views?: Partial<Record<StageView, number>>;
  /** From the keep on: the real sites the access step signs in to. */
  sites?: DraftSite[];
  /** The last background job; absent before the first. */
  job?: DraftJob;
  /** What the person said while she worked. */
  notes?: DraftNotes;
  /** Labels of her guesses the person rubbed out; she does not propose them again. */
  rubbed?: string[];
}

/** DELETE /drafts/{id}: the draft is gone, its Project stays. */
export interface DraftAbandoned {
  id: string;
}

export interface NewDraftBody {
  need: string;
}

export interface SayBody {
  /** "" when the person picked a suggestion. */
  text: string;
  choice?: string;
  /** The view the person answered in; counted on the draft. */
  view?: StageView;
}

export interface ConfirmBody {
  node_ids: string[];
}

/** Athena's unconfirmed guesses the person rubs out, with their links. */
export interface DropBody {
  node_ids: string[];
}

/** PUT /drafts/{id}/notes: the whole notes, replaced. Allowed at any step before `verdict`. */
export interface NotesBody {
  expect: string[];
  never: string[];
}

export interface KeyBody {
  marks: KeyMark[];
  missing: string[];
  never: string[];
}

export interface VerdictBody {
  verdict: DraftVerdict;
  note?: string;
}

/**
 * POST /drafts/{id}/access, at step `access`; the reply is the Draft. `sign_in` opens the site in her
 * browser, in front, and hands the person the wheel (the tab is on the draft's site); `check` looks now
 * (`signed_in`, or the site stays `open` with the reason); `skip` leaves it `skipped` (the project keeps
 * it as signed out, a blocker from day one). With no site `open`, the draft moves to `saved`. A `wheel`
 * app event for the site's tab is the desktop's cue to send `check`; nothing is checked on its own.
 */
export interface AccessBody {
  origin: string;
  act: AccessAct;
}

export type AuthorEvent =
  | { type: "writing" }
  | { type: "repair"; problems: string[] }
  | { type: "written"; chore_id: string; practice: PracticeApp[] }
  | { type: "author_failed"; problems: string[] }
  | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase };

export type PreviewEvent =
  | { type: "previewing" }
  | { type: "previewed"; expected: ExpectedCard[] }
  | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase };

/**
 * Every job stream (POST /drafts/{id}/write, /preview, /rehearse, and GET /drafts/{id}/job?after=n)
 * opens with one `job` snapshot, then the job's events from `after` as they happen, and ends after the
 * terminal event (written | author_failed | previewed | scored | error | stopped). Leaving the stream
 * changes nothing: the job runs on. A POST while a job runs answers 409 `space_busy`.
 */
export type JobEvent =
  | { type: "job"; job: DraftJob }
  | { type: "stopped"; reason: string }
  | AuthorEvent
  | PreviewEvent
  | RehearsalEvent;

export type RehearsalEvent =
  | { type: "phase"; /** from 1 */ index: number; app: string; message: string }
  | { type: "card"; card: Card }
  | { type: "scored"; bench: BenchSummary }
  | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase };

export interface ChoreApp {
  app_id: string;
  name: string;
}

/** The latest bench run of a chore (`playbooks/<id>/bench.json`). */
export interface BenchSummary {
  verdict: BenchWord;
  reasons: string[];
  found: number;
  eligible: number;
  value_found_usd: number;
  value_total_usd: number;
  false_claims: number;
  duplicates: number;
  traps_filed: number;
  turns: number;
  minutes: number;
  engine: EngineId;
  model: string;
  run_at: string;
  /** Omitted = unpriced (a plan-billed CLI engine). */
  cost_usd?: number;
}

/** One row of `senses/proofs.json`: a spike proof measured on one build. */
export interface ProofRow {
  sense: SenseName;
  id: string;
  question: string;
  bar: number;
  op: ProofOp;
  passed: boolean;
  n: number;
  measured?: number;
  note?: string;
}

export interface ChoreSummary {
  id: string;
  title: string;
  short_title: string;
  promise: string;
  category: string;
  job: string;
  /** Empty for a chore that is not featured. */
  senses: SenseName[];
  /** Computed from proofs.json, never authored. */
  featured: FeaturedStatus;
  origin: ChoreOrigin;
  bench?: BenchSummary;
}

export interface ChoreList {
  chores: ChoreSummary[];
}

export interface ChoreDetail {
  chore: ChoreSummary;
  brief: string;
  persona: string;
  apps: ChoreApp[];
  proofs: ProofRow[];
  /** The sense roles the proofs ran on: segmenter / transcriber / reader. */
  backends: Record<string, string>;
}

/**
 * Words the daemon wrote, as a code the window words through its catalog, in English and Arabic alike
 * (the decision "The daemon's words travel as codes", docs/features/arabic.md). A phrase sits beside the
 * field it words, named for it with `_code` and in its shape: a phrase beside a string, a list of phrases
 * beside a list of strings, a map of phrases beside a map of strings. The field keeps the English. Every
 * code is in the daemon's `athena.codes`; `lumen/locale/said.ts` words them, and shows the English for a
 * code the catalog does not have.
 */
export interface Phrase {
  /** A stable dotted name ("develop.sign.grow"). */
  code: string;
  values: Record<string, PhraseValue>;
}

/** A phrase's value: a number (`n` chooses the plural form; one named `usd` or ending `_usd` is a sum in
 *  US dollars), a day as an ISO date, a name, a list of names or phrases, or another phrase. */
export type PhraseValue = number | string | (string | Phrase)[] | Phrase;

export interface ErrorBody {
  error: ErrorWord;
  reason: string;
  reason_code?: Phrase;
}

export interface Health {
  ok: boolean;
  version: string;
}

export interface EngineStatus {
  engine: EngineId;
  model: string;
  key: KeySource;
  simulated: boolean;
  /** Plain words: why this engine cannot run here, so the next turn stops instead (ADR 0032). */
  blocked?: string;
}

export interface Probe {
  ok: boolean;
  model?: string;
  latency_ms?: number;
  error?: string;
}

export interface SpaceCounts {
  episodes: number;
  facts: number;
  /** Records it keeps (one per key): a project kept from a need holds no facts. */
  records?: number;
}

export interface SpaceSummary {
  id: string;
  name: string;
  brief: string;
  apps: string[];
  hue: number;
  created: string;
  updated: string;
  counts: SpaceCounts;
  /** The record kinds it keeps; omitted when none. */
  kinds?: RecordKind[];
  /** Its open (not yet saved) draft; omitted when none. */
  draft?: DraftBadge;
  /**
   * ADR 0038: false when core's facts are kept out of its recall; omitted while they come in (the
   * default). Core's exchanges never reach a project either way.
   */
  core_recall?: boolean;
  /** Delivered or closed; omitted while active. */
  phase?: SpacePhase;
  /** Its own engine, over the Settings choice, on every surface of the project (ADR 0032 as amended);
   * omitted when it follows Settings. */
  engine?: EngineId;
  /** Its own model for that engine; omitted for the engine's default. */
  model?: string;
  /** What waits on the person there (GET /spaces and GET /spaces/{id} only); omitted when nothing does. */
  pending?: PendingCounts;
  /** What its schedules found or saw change since the person last looked (GET /spaces and GET /spaces/{id} only); omitted when nothing. */
  finds?: number;
  /** When it was last used (GET /spaces and GET /spaces/{id} only): the later of its last turn and `updated`. */
  used?: string;
  /** How it lives: a need not kept yet, or an open-ended project; omitted for a static one, the default. */
  life?: NeedLife;
  /** A once-need only: when it is forgotten (ISO 8601 UTC). */
  expires?: string;
  /** Kept from a need: the reply it was kept with, whose words stay on its page ("" when there was none). */
  kept_turn?: string;
  /** A signed build-up made it, so it has a workspace (GET /spaces/{id}/workspace); omitted otherwise. */
  built_up?: boolean;
  /**
   * How its page wears Lumen (ADR NEXT-a, lumen.md); omitted when none was chosen, and the window wears
   * the core look with the space's hue.
   */
  character?: Character;
}

/**
 * POST /spaces/{id}: what to change; an omitted key is kept. `character` is stored as the person's
 * (`by: "person"`, no `why`) whatever was sent; null clears it.
 */
export interface SpacePatch {
  name?: string;
  brief?: string;
  apps?: string[];
  hue?: number;
  character?: Character | null;
}

/** One thing waiting on the person in a project, in plain words, with what it is about. */
export interface PendingItem {
  kind: PendingKind;
  /** The card, receipt, record or routine it is about. */
  ref: string;
  /** Plain words, never a message body. */
  line: string;
  /** When it began to wait: filed, done, due, run, or woken. */
  since?: string;
  /** Why a routine is blocked, so the window can say where to end it. */
  reason?: SkipReason;
}

export interface PendingCounts {
  /** What the person can act on; a run missed while asleep is not in it. */
  total: number;
  /** Cards to sign, other than a twin's. */
  cards: number;
  /** A twin's drafts and notes held for a signature. */
  drafts: number;
  /** Actions that may have happened: nobody heard whether they went. */
  unknown: number;
  /** Requests and promises past due. */
  overdue: number;
  /** Routines failing, or blocked until the person acts. */
  routines: number;
}

/** GET /spaces/{id}/pending: what waits on the person in a project when they come back to it. */
export interface PendingView {
  space_id: string;
  /** The most urgent kind first, oldest first within it; at most PENDING_MAX. */
  items: PendingItem[];
  /** Every item, shown or not. */
  counts: PendingCounts;
  /** When it was read. */
  at: string;
}

/**
 * GET /spaces/{id}/draft (ADR 0050): what the person is writing to Athena in this project and what they
 * have selected, kept by the daemon so switching projects never loses or mixes a draft. Empty words and
 * selection, without `updated`, when nothing is kept.
 */
export interface ComposerDraft {
  space_id: string;
  /** At most TEXT_MAX. */
  text: string;
  /** References the window made (a record, a block, a card), at most SELECTION_MAX. */
  selection: string[];
  updated?: string;
}

/** POST /spaces/{id}/draft: replaces what it names and keeps what it leaves out; nothing at all clears it. */
export interface ComposerDraftBody {
  text?: string;
  selection?: string[];
}

/** POST /spaces/{id}/phase: active -> delivered -> active (grow) or closed; closed is final. */
export interface PhaseBody {
  phase: SpacePhase;
}

/** One kind of thing a project keeps: what it is, how many, and how long it stays (plain words). */
export interface RetentionLine {
  what: string;
  count: number;
  kept: string;
  what_code?: Phrase;
  kept_code?: Phrase;
}

/**
 * What a project keeps and for how long, and what was stopped (ADR 0049). `kept` lists each kind it
 * holds (none at 0); `stopped` is what closing it just did on the answer to closing, else what stands
 * stopped in a closed project ([] in one that is not closed).
 */
export interface Retention {
  space_id: string;
  kept: RetentionLine[];
  stopped: string[];
  /** What of it is on paired devices, in plain words. */
  elsewhere: string;
  /** What erasing it does, in plain words. */
  erase: string;
  stopped_code?: Phrase[];
  elsewhere_code?: Phrase;
  erase_code?: Phrase;
}

/**
 * The answer to POST /spaces/{id}/phase: the project, and on the answer to closing it, what it keeps
 * and what closing stopped (ADR 0049).
 */
export interface PhaseAnswer extends SpaceSummary {
  retention?: Retention;
}

/** POST /spaces/{id}/core-recall: let core's facts into this project's recall, or keep them out. */
export interface CoreRecallBody {
  on: boolean;
}

// List routes answer wrapped, never as a bare array.
export interface SpaceList {
  spaces: SpaceSummary[];
}

export interface SpaceErased {
  id: string;
  episodes: number;
  facts: number;
  turns: number;
  /** Another program held one of its files open: all else is gone, and what is left goes at the next start. */
  left?: true;
}

export interface MemoryRow {
  id: string;
  kind: MemoryKind;
  line: string;
  created: string;
  space_id: string;
  // Where it came from (ADR 0039); each omitted when unknown (a row stored before it was kept).
  by?: MemoryBy;
  /** The person's turn it came from. */
  turn_id?: string;
  /** The signed card that wrote it. */
  card_id?: string;
  /** The paired device it was received from; omitted for this computer. */
  device?: string;
  /** When the person last changed its words; it no longer replicates. */
  edited?: string;
  /**
   * ADR 0064: what the turn it came from had read from outside ("the page on example.com"); a fact
   * with one was kept by the person's signed card (`card_id`).
   */
  read?: string;
}

/**
 * A core memory a paired device holds otherwise (ADR 0017, ADR 0052): its copy has other words under
 * the same id (`theirs`), or it withdrew its copy while the words here differ (`withdrawn`). The words
 * here stay until the person changes them.
 */
export interface MemoryConflict {
  id: string;
  peer_id: string;
  kind: MemoryKind;
  created: string;
  /** When this computer kept it aside. */
  filed: string;
  /** Their words, on one line. */
  theirs?: string;
  withdrawn?: MarkWhy;
  /** The words kept here, on one line, while they are kept as written. */
  ours?: string;
}

/** GET /devices/memory/conflicts: newest first, at most CONFLICTS_LISTED; `total` counts them all. */
export interface MemoryConflicts {
  conflicts: MemoryConflict[];
  total: number;
}

export interface MemoryPage {
  rows: MemoryRow[];
  showing: number;
  total: number;
}

/**
 * One memory a delivered project would keep, as the twin's keep-or-drop slip shows a fact: the memory
 * with where it came from (ADR 0039), Athena's suggestion and why, in plain words.
 */
export interface KeepItem {
  memory: MemoryRow;
  suggest: FactSuggest;
  reason: string;
  /** ADR 0058: the revision of its words as listed (16 hex of their digest); a call names it. */
  rev: string;
}

/**
 * Where a decision a delivered project remembers comes from: an answer of its signed build-up, a card the
 * person signed or declined, or a rule its signed plan keeps (a gate or a lock).
 */
export type DecisionSource = "answer" | "card" | "rule";

/**
 * One decision a delivered project carries (What I'll remember): an answer of its signed build-up, a card
 * the person signed or declined (the newest REVIEW_CARDS), or a rule its plan keeps. Its words are data, as
 * the plan and the card hold them; the window words what kind of decision it is.
 *
 * An answer is the person's to forget: forgotten, it no longer carries into the next build-up when the
 * project grows, nor into a playbook as a default. A card and a rule are `fixed`: a signature stays on
 * record and a rule is enforced, never only remembered. `forgotten` marks an answer switched off at an
 * earlier signature.
 */
export interface KeepDecision {
  /** "answer:<question id>", "card:<card id>" or "rule:<n>"; a call names it in `drop`. */
  id: string;
  source: DecisionSource;
  /** An answer: its question's short name, else its ask; a card: its label; a rule: its words. */
  label: string;
  /** An answer: the labels of the options chosen, in the question's order. */
  values?: string[];
  /** An answer: who gave it. */
  by?: AnswerSource;
  /** A card: approved or declined. */
  state?: CardState;
  /** An answer or a card: when it was decided. */
  at?: string;
  fixed: boolean;
  forgotten: boolean;
  /** ADR 0058's revision of what it says (16 hex of a digest); a call names it. */
  rev: string;
}

/**
 * GET /spaces/{id}/review, once the project is delivered: its facts (newest first, at most
 * REVIEW_FACTS_MAX) then its newest exchanges (REVIEW_EPISODES), and how many it keeps of each; and the
 * decisions it carries (answers, cards, rules), each worded by the window as a decision.
 */
export interface KeepReview {
  space_id: string;
  items: KeepItem[];
  facts: number;
  episodes: number;
  /** How long an exchange is kept; omitted while kept until deleted. */
  episode_days?: number;
  decisions: KeepDecision[];
}

/**
 * POST /spaces/{id}/review: the person's calls. `drop` goes to the trash (restorable for a day, ADR
 * 0039); `core` moves facts to core (ADR 0038: never an exchange); the rest is kept as it is. `drop`
 * names decisions too (KeepDecision.id, never a fixed one): a dropped answer is forgotten.
 */
export interface KeepBody {
  drop?: string[];
  core?: string[];
  /**
   * Every exchange of the project goes, those past the listed ones too: how many the person was shown
   * (KeepReview.episodes). Another number now refuses the whole decision as stale.
   */
  drop_exchanges?: number;
  /**
   * ADR 0058: the revision each id in `drop` or `core` was reviewed at (its KeepItem.rev). One missing,
   * or words changed since, refuse the whole decision with 409 `review_stale` (KeepStale).
   */
  revs?: Record<string, string>;
}

/**
 * 409 `review_stale` (ADR 0058): nothing was applied. `stale` names each call whose words changed since
 * the review or that named no revision; `review` is the review as it stands now.
 */
export interface KeepStale extends ErrorBody {
  stale: string[];
  review: KeepReview;
}

/** The answer to a review applied: what was dropped and made core, and the review after it. */
export interface KeepApplied {
  space_id: string;
  dropped: string[];
  made_core: string[];
  review: KeepReview;
}

/** A deleted memory that can still be restored (ADR 0039). */
export interface ForgottenRow extends MemoryRow {
  deleted: string;
  /** MEMORY_UNDO_S after `deleted`; swept for good after it. */
  restore_until: string;
  /** The exchange it came from, when that was forgotten with it (its id). */
  exchange?: string;
}

/** One memory whole: `row.line` is cut at 240 characters, `text` is every word. An edit starts from it. */
export interface MemoryDetail {
  row: MemoryRow;
  text: string;
  /** The exchange a fact came from, while it is kept in the same space. */
  exchange?: MemoryRow;
}

export interface ForgottenList {
  rows: ForgottenRow[];
}

/**
 * POST /spaces/{id}/memory (a fact in the person's words) and /spaces/{id}/memory/{mem_id} (new
 * words for one memory): 1 to MEMORY_TEXT_MAX characters.
 */
export interface MemoryText {
  text: string;
  /** A new fact only: the fact of the same space it takes the place of. */
  replaces?: string;
}

/** POST /spaces/core/memory/{mem_id}/move: the project a core fact moves into. */
export interface MemoryMoveBody {
  space_id: string;
}

export interface ActiveSpace {
  space_id: string;
}

// --- settings (ADR 0012) --------------------------------------------------------------------------

/** How both windows are painted. An unknown stored value reads as its default. */
export interface Look {
  theme: ThemeChoice;
  type_scale: TypeScale;
  motion: MotionChoice;
  /** ADR 0082 */
  palette: Palette;
}

/** POST /settings/look: any of the four; an omitted one keeps what is stored. */
export interface LookBody {
  theme?: ThemeChoice;
  type_scale?: TypeScale;
  motion?: MotionChoice;
  palette?: Palette;
}

/** The language of the app's own words (ADR 0082) and its direction, derived: `rtl` for Arabic. */
export interface LocaleView {
  locale: Locale;
  dir: TextDirection;
}
/** POST /settings/locale. */
export interface LocaleBody {
  locale: Locale;
}

// --- tone: how Athena writes, talks and hears (ADR 0082) ----------------------------------------------
// The voice itself is ADR 0069's (GET /voice, POST /settings/voice): talking and hearing map onto it.

export const TONE_DIAL_MIN = 0;
export const TONE_DIAL_MAX = 4;
/** The prototype's pace: slow 0.8, normal 1.0, fast 1.2. */
export const VOICE_SPEED_MIN = 0.8;
export const VOICE_SPEED_MAX = 1.2;

/** Text only, summaries read aloud, or talking both ways. */
export type TalkMode = "text" | "summaries" | "talk";
/** How much of a reply she reads aloud. */
export type TalkDetail = "gist" | "short" | "full";
export type TalkDelivery = "plain" | "friendly" | "warm";
/** Whisper on this computer, the system's speech service (audio to its vendor's cloud), or the keyboard. */
export type HearMode = "whisper" | "system" | "type";

/** Four dials, each TONE_DIAL_MIN to TONE_DIAL_MAX; read from the manner until they are stored. */
export interface WritingTone {
  warmth: number;
  brevity: number;
  challenge: number;
  initiative: number;
}
export interface TalkingTone {
  mode: TalkMode;
  /** a voice id of GET /voice's `voices` (ADR 0069); omitted while speaking is off */
  voice?: string;
  /** VOICE_SPEED_MIN to VOICE_SPEED_MAX */
  speed: number;
  detail: TalkDetail;
  delivery: TalkDelivery;
}
export interface HearingTone {
  mode: HearMode;
  /** as KeyboardEvent.code names it ("ControlRight") */
  hold_key: string;
}
export interface Tone {
  writing: WritingTone;
  talking: TalkingTone;
  hearing: HearingTone;
}
export interface WritingToneBody {
  warmth?: number;
  brevity?: number;
  challenge?: number;
  initiative?: number;
}
export interface TalkingToneBody {
  mode?: TalkMode;
  voice?: string;
  speed?: number;
  detail?: TalkDetail;
  delivery?: TalkDelivery;
}
export interface HearingToneBody {
  mode?: HearMode;
  hold_key?: string;
}
/** POST /settings/tone: any part of any of the three; an omitted one keeps what is stored. */
export interface ToneBody {
  writing?: WritingToneBody;
  talking?: TalkingToneBody;
  hearing?: HearingToneBody;
}

/** One engine as Settings offers it, read without calling it (a key on file, a program on PATH). */
export interface EngineOption {
  id: EngineId;
  readiness: EngineReadiness;
  /** Plain words: why it cannot be chosen, and the fix. */
  reason?: string;
  reason_code?: Phrase;
  /** Who receives the words ("Meta", "Anthropic, through Claude Code"). Its manifest, as declared (ADR 0034). */
  provider: string;
  version: number;
  destination: EngineDestination;
  billing: EngineBilling;
  auth: EngineAuth;
  /** What Athena's adapter does, in a fixed order. */
  capabilities: EngineCapability[];
  /** The only hosts Athena may call for it (beside this computer); empty for none. */
  hosts: string[];
  /** An engine that signs in through its program (ADR 0083). */
  sign_in?: PlanSignIn;
  /** ADR 0095: plain words, why `sign_in` is not `signed_in` and the fix; omitted when it is. */
  sign_in_reason?: string;
  sign_in_reason_code?: Phrase;
}
export interface EngineModel {
  id: string;
  label: string;
  default?: boolean;
  note?: string;
}
/** GET /engines/{id}/models (ADR 0083). */
export interface EngineModels {
  engine: EngineId;
  models: EngineModel[];
  source: ModelListSource;
  /** ADR 0095: why the list is Athena's own (`declared`) or empty, in plain words. */
  reason?: string;
}
/** POST /engines/{id}/probe (ADR 0083, ADR 0095): try an engine before choosing it; nothing is chosen or stored. */
export interface CandidateProbeBody {
  model?: string;
  /** ADR 0095: a key not yet stored, used for this call only; never stored, logged or answered. */
  key?: string;
  /** ADR 0095: say what would leave this computer, and send nothing. */
  preview?: boolean;
}
/** ADR 0095: what a candidate probe sends, or would, shown before anything leaves. */
export interface ProbeSent {
  /** Who receives it, and where. */
  to: string;
  /** What signs the call in, in plain words; never the key. */
  credential: string;
  /** The exact words that leave this computer. */
  text: string;
  framing: string;
  characters: number;
  /** est. */
  tokens: number;
  /** In plain words, est. */
  cost: string;
  /** est.: the most it may cost before the call, what it counted after. */
  cost_usd?: number;
  not_sent: string;
  /** The call was made to a provider off this computer (even one that then failed). */
  left: boolean;
}
/** ADR 0095: a candidate probe's answer. `ok` with `preview`: the call would be made now. */
export interface CandidateProbe extends Probe {
  engine: EngineId;
  sent: ProbeSent;
  /** The start of the answer. */
  reply?: string;
  /** A plan engine's, read again for this probe. */
  sign_in?: PlanSignIn;
  sign_in_reason?: string;
}

/**
 * How Athena speaks to the person (ADR 0040). An unknown stored value reads as its default
 * (brief, plain, sometimes, off). She never starts an emotional check-in, whatever these say.
 */
export interface Manner {
  length: MannerLength;
  warmth: MannerWarmth;
  challenge: MannerChallenge;
  checkins: MannerCheckins;
}

/** POST /settings/manner: any of the four; an omitted one keeps what is stored. */
export interface MannerBody {
  length?: MannerLength;
  warmth?: MannerWarmth;
  challenge?: MannerChallenge;
  checkins?: MannerCheckins;
}

/** How long an exchange is kept (ADR 0039). Facts are never swept by this. */
export interface MemorySettings {
  /** 1 to EPISODE_DAYS_MAX; omitted keeps every exchange. */
  episode_days?: number;
}

/** POST /settings/memory: days, or null to keep every exchange. */
export interface MemorySettingsBody {
  episode_days: number | null;
}

/** GET /settings: everything the Settings page reads in one answer. */
export interface SettingsView {
  look: Look;
  /** ADR 0082 */
  locale: LocaleView;
  /** ADR 0082: writing read from `manner` until the dials are stored */
  tone: Tone;
  manner: Manner;
  memory: MemorySettings;
  /** The engine the next turn runs on. */
  engine: EngineId;
  source: EngineSource;
  /** The stored choice; omitted when none was made. */
  choice?: EngineId;
  /** The model the next turn runs on `engine`; always sent. */
  model?: string;
  /** The model chosen with `choice`; omitted when the engine's default runs. */
  choice_model?: string;
  /** Why `engine` cannot run here: the next turn stops on these words (ADR 0032). Omitted when it can. */
  blocked?: string;
  /** While on, no engine whose words leave this computer is built, on any surface (ADR 0034). */
  local_only: boolean;
  /** Where each provider's key rests (ADR 0033). */
  keys: KeySources;
  engines: EngineOption[];
  /** Where this daemon keeps its files; omitted when nothing is on disk. */
  data_dir?: string;
  /** Projects that may be open at once (the usage setting `projects_max`); closed ones do not count. */
  projects_max: number;
}

export interface EngineChoiceBody {
  engine: EngineId;
  /** The engine's default when omitted: choosing without one drops the last. */
  model?: string;
  /** ADR 0055: switch even where a project that follows Settings holds it for a replay; recorded. */
  override?: boolean;
}

// --- leaving with your data (docs/features/export.md) ----------------------------------------------

/** One thing a bundle does not carry, in plain words. */
export interface ExportLeftOut {
  what: string;
  why: string;
}

export interface ExportManifest {
  format: "athena-export";
  /** EXPORT_SCHEMA. */
  schema: number;
  /** The daemon's VERSION. */
  version: string;
  exported: string;
  /** Rows carried per section of `data`. */
  sections: Record<string, number>;
  left_out: ExportLeftOut[];
}

/**
 * The person's preferences, without a secret: the look, Athena's manner, memory's retention, the
 * engine chosen (omitted when none was) and the active project.
 */
export interface ExportSettings {
  look: Look;
  manner: Manner;
  memory: MemorySettings;
  engine?: EngineId;
  /** The model chosen with it; omitted for its default. */
  engine_model?: string;
  active_space_id: string;
}

/**
 * GET /export: everything the person made here that can travel, as rows per section (projects are
 * `spaces`, conversations `turns`), JSON text read back into JSON.
 */
export interface ExportBundle {
  manifest: ExportManifest;
  settings: ExportSettings;
  data: Record<string, Record<string, unknown>[]>;
}

/** POST /spaces/{id}/engine: the project's own engine, and model (the engine's default when
 * omitted). DELETE /spaces/{id}/engine puts the project back on the Settings choice. */
export interface SpaceEngineBody {
  engine: EngineId;
  model?: string;
  /** ADR 0055: switch without a passing replay; recorded as a receipt. */
  override?: boolean;
}

/** Where each provider's key rests; never the key. */
export interface KeySources {
  meta: KeySource;
  anthropic: KeySource;
  /** ADR 0083 */
  openai: KeySource;
}

/** POST /engine/key: a provider's key, sealed and never sent back (ADR 0033). DELETE takes the
 * provider as `?provider=`. Both default to `meta`. */
export interface EngineKeyBody {
  key: string;
  provider?: KeyProvider;
}

/** POST /settings/local-only: on keeps every turn on this computer (ADR 0034). */
export interface LocalOnlyBody {
  local_only: boolean;
}

export interface Card {
  id: string;
  space_id: string;
  action: ActionName;
  label: string;
  args: Record<string, unknown>;
  state: CardState;
  created: string;
  resolved?: string;
  /** What a signed card's run said, in plain words. */
  outcome?: string;
  label_code?: Phrase;
}

// Every stored part carries `at_ms` (ADR 0024): milliseconds from the turn's start to the part's first
// event, timed by the daemon. Omitted on parts stored before moments were kept.

/** A run of her words between two other parts of the turn. */
export interface TextPart {
  kind: "text";
  text: string;
  at_ms?: number;
}
/** A tool line as it streamed: the action, its label (the dispatch's words for what happened) and its class. */
export interface ToolPart {
  kind: "tool";
  name: ActionName;
  label: string;
  class: ActionClass;
  at_ms?: number;
}
/** A card the turn filed, by id; the card itself (and its outcome) comes from the gate. */
export interface CardPart {
  kind: "card";
  card_id: string;
  at_ms?: number;
}
/** Report parts she showed in the reply (ADR 0022), with the figures computed when she showed them. */
export interface BlocksPart {
  kind: "blocks";
  shown: ShownBlocks;
  at_ms?: number;
}
/**
 * A memory that went into her instructions for one turn (ADR 0048): its id (what `exclude` takes), its
 * line, its kind, the space it is kept in ("" for core), who wrote it, and how it came in.
 */
export interface RecalledItem {
  id: string;
  line: string;
  kind: MemoryKind;
  space_id: string;
  how: RecallHow;
  /** Omitted when unknown (a row stored before it was kept). */
  by?: MemoryBy;
}
/** The memories her instructions held for this turn (ADR 0048), kept as they were then. */
export interface RecalledPart {
  kind: "recalled";
  items: RecalledItem[];
  at_ms?: number;
}
/** A need's turn: what would shape the answer, as the `shape` event carried it. */
export interface ShapePart {
  kind: "shape";
  asks: ShapeAsk[];
  at_ms?: number;
}
/** A need's turn: the offer to keep it, as the `offer` event carried it. */
export interface OfferPart {
  kind: "offer";
  life: NeedLife;
  why: string;
  why_code?: Phrase;
  at_ms?: number;
}
/** Kept with a need's turn: the outline as it was sent, and the slots that were not filled. */
export interface OutlinePart {
  kind: "outline";
  slots: OutlineSlot[];
  /** The ids of the slots whose parts were not built. */
  failed?: string[];
  /** COMPOSITION.md 1; omitted: answer. */
  mode?: OutlineMode;
  at_ms?: number;
}
/** One part of a settled Athena turn, in the order the stream delivered it. */
export type TurnPart = TextPart | ToolPart | CardPart | BlocksPart | RecalledPart | ShapePart | OfferPart | OutlinePart;

/**
 * POST /run: one chat turn. `exclude` names memories to leave out of this turn only ("not this one"):
 * they are not in her instructions, and her recall tool does not find them in this turn.
 */
export interface RunBody {
  text: string;
  /** Core when omitted. */
  space_id?: string;
  /** Memory ids, at most RECALL_EXCLUDE_MAX. */
  exclude?: string[];
  /** A once-need's shaping asks, answered: ask id to option id. */
  answers?: Record<string, string>;
}

/** POST /turns/{id}/stop: Stop on a chat turn. A turn whose window left runs to its end and is kept
 *  (ADR NEXT-f, needs.md); Stop ends it where it stands. `stopped` is false when it had ended already. */
export interface TurnStopped {
  turn_id: string;
  stopped: boolean;
}

export interface Turn {
  id: string;
  space_id: string;
  role: Role;
  text: string;
  created: string;
  cost_usd?: number;
  card_id?: string;
  /** An Athena turn's parts in emitted order; omitted on a person's turn and on turns stored before
   *  parts were kept, which show as `text` and `card_id` alone. */
  parts?: TurnPart[];
  /** ADR 0024: how long an Athena turn took, from its start to the moment it was stored (the daemon's
   *  steady clock). Omitted on a person's turn and on turns stored before it was kept. */
  duration_ms?: number;
  /** ADR 0024: the engine stopped this Athena turn, in plain words; its parts are what streamed first.
   *  Omitted on a turn that finished. */
  stopped?: string;
  /** The code of those words, when they are one of the daemon's own sentences (`engines.stopped`: the
   *  person pressed Stop, ADR NEXT-p). */
  stopped_code?: Phrase;
  /** The connected app that asked, by the person's name for it: on its question (role `app`) and on her
   *  answer to it. Omitted on every other turn. */
  app?: string;
  /** The question an Athena turn answers, by that turn's id: two turns may run in one project at once, so
   *  where a reply stands says nothing about what it answers. Omitted on a person's turn, on words she
   *  said first, and on turns stored before it was kept. */
  answers?: string;
}

export interface TurnList {
  turns: Turn[];
}

export interface CardList {
  cards: Card[];
}

export interface LedgerRow {
  id: number;
  ts: string;
  surface: Surface;
  space_id: string;
  engine: EngineId;
  model: string;
  input_tokens?: number;
  output_tokens?: number;
  cost_usd?: number;
  cost_estimated: boolean;
  latency_ms: number;
  ok: boolean;
  error?: string;
  /**
   * What the call was for within its surface: a report composition's `layout:<asked|shape>:<key>`,
   * where the key changes only with the kinds that hold records, the pins or the brief.
   */
  tag?: string;
}

/** Money billed and the worth of plan use are never one figure (ADR NEXT-ae). */
export interface LedgerTotals {
  /** Every one, on a key, a plan or this computer. */
  calls: number;
  /** Billed on the person's own keys: the same calls the monthly cap counts. */
  cost_usd: number;
  cost_estimated: boolean;
  /** Calls billed on a key whose price is not known, never counted as $0. */
  unpriced?: number;
  /** Calls on a plan the person pays for. */
  plan_calls?: number;
  /** What those that have a price would cost at list prices (est.). */
  plan_usd?: number;
}

export interface LedgerPage {
  rows: LedgerRow[];
  totals: LedgerTotals;
  /** ADR 0083: with `?months=N`, the newest N months that have calls, newest first. */
  months?: LedgerMonth[];
}
/** One calendar month (UTC) of the ledger, its figures as in `LedgerTotals`. */
export interface LedgerMonth {
  /** YYYY-MM */
  month: string;
  calls: number;
  cost_usd: number;
  cost_estimated: boolean;
  unpriced?: number;
  plan_calls?: number;
  plan_usd?: number;
}
export interface UnmeteredEngine {
  engine: EngineId;
  why: string;
}
/** GET /spend (ADR 0083): one cap over every project this month (UTC); only own-key engines are metered. */
export interface GlobalSpend {
  month: string;
  spent_usd: number;
  held_usd: number;
  cost_estimated: boolean;
  month_usd?: number;
  metered: EngineId[];
  unmetered: UnmeteredEngine[];
}
/** POST /spend: null clears the cap. */
export interface GlobalSpendBody {
  month_usd: number | null;
}
/** A project's spending limits (ADR 0043), US dollars at list prices (est.); an absent one is no limit. */
export interface SpendCaps {
  /** A calendar month (UTC). */
  month_usd?: number;
  /** One turn of hers. */
  turn_usd?: number;
}
/** POST /spaces/{id}/spend: null clears a limit, an omitted one is kept. */
export interface SpendCapsBody {
  month_usd?: number | null;
  turn_usd?: number | null;
}
/** GET /spaces/{id}/spend: a project's limits and this month's spend against them (est.). */
export interface SpendView {
  space_id: string;
  /** YYYY-MM, UTC. */
  month: string;
  /** Metered calls this month, at list prices. */
  spent_usd: number;
  /** The estimates of calls running now. */
  held_usd: number;
  /** Always true: every figure is an estimate. */
  cost_estimated: boolean;
  caps: SpendCaps;
}

/**
 * Where a rule of a project comes from (GET /spaces/{id}/rules): the phase, the action catalogue's
 * signatures, the twin, an outside agent, the spending limits, local-only, core's memory.
 */
export type RuleSource = "phase" | "catalog" | "twin" | "agent" | "spend" | "local_only" | "core_recall";

/**
 * One rule that holds in a project, generated from the daemon's state, never written by a model: what
 * it covers, the rule, why it holds (plain words each) and where it comes from. `ref` names it within
 * its source (the action, the channel, the lease, the setting).
 */
export interface SpaceRule {
  source: RuleSource;
  covers: string;
  rule: string;
  reason: string;
  ref?: string;
}

/** GET /spaces/{id}/rules: every rule that holds there, in the order of their sources. */
export interface SpaceRules {
  space_id: string;
  rules: SpaceRule[];
}

/**
 * One action run on the person's behalf (ADR 0041), written once when it ran or failed to. `actor` is
 * `person` (a signed card), `twin`, `routine`, `athena` or `agent:<label>`. `target` and `summary` never
 * hold a message body. `key` is the idempotency key: the caller's, else the card's id, else minted.
 */
export interface Receipt {
  /** `rcp_...` */
  id: string;
  /** RECEIPT_VERSION when it was written. */
  version: number;
  space_id: string;
  at: string;
  actor: string;
  /** A catalog action, or `<connector>.<tool>` for a write through a connected account. */
  action: string;
  target: string;
  summary: string;
  key: string;
  outcome: ReceiptOutcome;
  /** Plain words: why it failed, what it could not hear, or what it said. */
  reason?: string;
  /** The signed card, or an agent's signed limits. */
  card_id?: string;
  /** The outside agent's lease (kept after it ends, so this resolves). */
  lease_id?: string;
}

/** Newest first; `next` is the cursor for the following page (send it as `before`), omitted on the last. */
export interface ReceiptPage {
  receipts: Receipt[];
  next?: string;
}

/**
 * On every event of a turn's stream (ADR 0050): the turn it belongs to and its place in it, 1 for
 * `start`. A window drawing a turn refuses an event of another turn, or one at or below the last `seq`
 * it applied. Always sent by the daemon; optional here so a recorded event without it still reads.
 */
export interface TurnStamp {
  turn_id?: string;
  seq?: number;
}

export type TurnEvent = TurnStamp &
  (
    | { type: "start"; turn_id: string; engine: EngineId; simulated: boolean }
    | { type: "text"; delta: string }
    | { type: "tool"; name: ActionName; label: string; class: ActionClass }
    | { type: "card"; card: Card }
    | { type: "done"; turn_id: string; waiting: boolean; cost_usd?: number }
    | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase }
    // chat turns only (ADR 0022): report parts she chose to show, in place among her words; `region_rev`
    // is the records revision their figures were counted at (ADR 0050)
    | { type: "blocks"; shown: ShownBlocks; region?: Region; region_rev?: number }
    // chat turns only (ADR 0048): the memories that went into her instructions, before her reply
    | { type: "recalled"; items: RecalledItem[] }
    // chat turns the person asked only, while speaking is on (voicelines): her spoken line, her own words for
    // the ear, shorter than her text, which stays whole; once, before `done`, when she wrote one. Never a
    // draft, a quote, code, an address or a key; at most SPOKEN_MAX characters
    | { type: "spoken"; line: string }
    // a once-need's turns only (LIFECYCLE.md): at most 3 asks, and at most one offer to keep it; each is
    // sent when she sets it, and a later one in the same turn replaces it (the talk thread may set them
    // while parts are still being built)
    | { type: "shape"; asks: ShapeAsk[] }
    | { type: "offer"; life: NeedLife; why: string; why_code?: Phrase }
    // a need's turn with threads on (ADR NEXT-e, needs.md): the page's plan before its parts, each slot
    // outlined at once and filled when its part arrives (a `blocks` event whose block id is the slot's).
    // `character` is the look she chose, omitted when the person chose one or she named none; `mode`
    // questions: a project-like need starts with the questions that set its scope (COMPOSITION.md 1),
    // omitted: answer
    | { type: "outline"; slots: OutlineSlot[]; character?: Character; mode?: OutlineMode }
    // one slot of the outline is being built, or could not be (`reason` in plain words, and as a code)
    | { type: "slot"; id: string; state: SlotState; reason?: string; reason_code?: Phrase }
    // stage turns only (ADR 0007)
    | { type: "sketch"; ops: SketchOp[] }
    | { type: "ask"; ask: Ask }
    | { type: "coverage"; coverage: Coverage; agreed: boolean }
  );

// --- how a need lives (docs/concepts/next-gen-ui/LIFECYCLE.md) ----------------------------------------

/** POST /needs; the need is then talked to through POST /run with its space id. */
export interface NeedBody {
  text: string;
}
export interface NeedAnswer {
  need: SpaceSummary;
}
/** GET /needs: the quiet list, newest first. */
export interface NeedList {
  needs: SpaceSummary[];
}
export interface NeedKeepBody {
  life: NeedLife;
  name?: string;
}
export interface NeedKept {
  space: SpaceSummary;
}
export interface NeedForgotten {
  ok: true;
}
export interface ShapeOption {
  id: string;
  label: string;
  /** The decision panel (COMPOSITION.md 2): what the option means, at most OPTION_NOTE_MAX. */
  note?: string;
  approach?: OptionApproach;
  /** Where the choice is visual. */
  picture?: PictureRef;
  cost?: number;
  /** ISO 4217, beside `cost`. */
  currency?: string;
  /** On a keep ask's options only: how the need lives when picked. */
  life?: KeepLife;
}
/** One thing that would shape the answer on screen; skipping it is always possible. */
export interface ShapeAsk {
  id: string;
  ask: string;
  why?: string;
  options: ShapeOption[];
  /** COMPOSITION.md 2, 3; omitted: scope. */
  kind?: AskKind;
  /** The option id picked, when the panel keeps an answered question folded. */
  resolved?: string;
}

// --- a page's character, and a reply in three threads (ADR NEXT-a, lumen.md; ADR NEXT-e, needs.md) ----

/** Where a look started: one preset per kind of situation (a first proposal the owner reviews case by case). */
export type CharacterPreset =
  | "celebration"
  | "journey"
  | "ledger"
  | "case"
  | "home"
  | "care"
  | "study"
  | "workshop"
  | "venture"
  | "play";
export type CharacterWarmth = "warm" | "neutral" | "cool";
/** The heading face: Geist, Instrument Serif, Outfit, Geist Mono. */
export type CharacterVoice = "sans" | "serif" | "round" | "mono";
export type CharacterDensity = "airy" | "even" | "compact";
export type CharacterShape = "soft" | "even" | "crisp";
export type CharacterMaterial = "glass" | "paper" | "velvet" | "grid";
export type CharacterTempo = "calm" | "even" | "brisk";
export type CharacterBy = "athena" | "person";
/** Athena's one sentence on why a page wears its look. */
export const CHARACTER_WHY_MAX = 160;

export interface CharacterAxes {
  warmth: CharacterWarmth;
  voice: CharacterVoice;
  density: CharacterDensity;
  shape: CharacterShape;
  material: CharacterMaterial;
  tempo: CharacterTempo;
}
/**
 * How a need's or a project's page wears Lumen: one core look, tailored on six axes and a hue. The preset
 * names where it started; the axes are what it wears (ADR NEXT-a, lumen.md).
 */
export interface Character extends CharacterAxes {
  preset: CharacterPreset;
  /** 0..HUE_MAX. */
  hue: number;
  /** Who set it last; Athena never overwrites the person's. */
  by: CharacterBy;
  /** Athena's one sentence, at most CHARACTER_WHY_MAX; omitted on the person's. */
  why?: string;
  /** COMPOSITION.md 7: the palette the page wears (the wedding turns light); omitted: the person's palette. */
  palette?: Palette;
}
export interface CharacterPresetDef {
  axes: CharacterAxes;
  hue: number;
  /** Omitted: the person's palette. */
  palette?: Palette;
}
/** Each preset's axes, hue and palette, the same table in contracts.py (a first proposal the owner reviews). */
export const CHARACTER_PRESETS: Readonly<Record<CharacterPreset, CharacterPresetDef>> = {
  celebration: { axes: { warmth: "warm", voice: "serif", density: "airy", shape: "soft", material: "velvet", tempo: "calm" }, hue: 345, palette: "pearl" },
  journey: { axes: { warmth: "warm", voice: "round", density: "even", shape: "soft", material: "glass", tempo: "even" }, hue: 190 },
  ledger: { axes: { warmth: "cool", voice: "sans", density: "compact", shape: "crisp", material: "paper", tempo: "brisk" }, hue: 215 },
  case: { axes: { warmth: "cool", voice: "serif", density: "even", shape: "crisp", material: "paper", tempo: "calm" }, hue: 230 },
  home: { axes: { warmth: "warm", voice: "round", density: "airy", shape: "soft", material: "paper", tempo: "calm" }, hue: 95 },
  care: { axes: { warmth: "neutral", voice: "round", density: "airy", shape: "soft", material: "glass", tempo: "calm" }, hue: 165 },
  study: { axes: { warmth: "neutral", voice: "serif", density: "even", shape: "even", material: "paper", tempo: "calm" }, hue: 40 },
  workshop: { axes: { warmth: "cool", voice: "mono", density: "compact", shape: "crisp", material: "grid", tempo: "brisk" }, hue: 250 },
  venture: { axes: { warmth: "neutral", voice: "sans", density: "even", shape: "even", material: "glass", tempo: "brisk" }, hue: 30 },
  play: { axes: { warmth: "warm", voice: "round", density: "even", shape: "soft", material: "velvet", tempo: "brisk" }, hue: 290 },
};

/**
 * How a part is drawn for its situation, not only coloured: a table as a ledger or as cards, a checklist as
 * steps or in groups, a timeline as a route, a schedule or milestones.
 */
export type PartVariant = "plain" | "ledger" | "cards" | "steps" | "groups" | "route" | "schedule" | "milestones";
/** The variants each kind may be drawn as; a kind not here is drawn one way and takes none. */
export const VARIANTS: Readonly<Partial<Record<BlockKind, readonly PartVariant[]>>> = {
  table: ["plain", "ledger", "cards"],
  checklist: ["plain", "steps", "groups"],
  timeline: ["plain", "route", "schedule", "milestones"],
};
/** A checklist line's group head (ItemBody.group). */
export const ITEM_GROUP_MAX = 40;

/** The need page's slots beside the answer (lumen/needs/slots.ts ROWS). */
export const OUTLINE_SLOTS_MAX = 3;
/** What a slot will show, in a few words. */
export const OUTLINE_HOLDS_MAX = 120;

/** One slot of a need page's outline: a part promised before it is built. */
export interface OutlineSlot {
  /** The id of the part that will fill it (its Block.id). */
  id: string;
  /** The build fills table, checklist and timeline; others are refused. */
  kind: BlockKind;
  /** Names its list, as a part's title does. */
  title: string;
  /** What it will show, in a few words: read on the outline while it is built. */
  holds: string;
  variant?: PartVariant;
  /** Lines it expects, 1..LINES_MAX, for its slot. */
  lines?: number;
  /** How much it matters on the page; omitted: supporting. */
  weight?: SlotWeight;
}
/** How much a slot matters on its page (ADR NEXT-n): the model says it; the window decides the place from it
 *  and from what the part holds (lumen/needs/slots.ts). */
export type SlotWeight = "primary" | "supporting" | "aside";
export type SlotState = "building" | "failed";

// --- how a page comes together (docs/concepts/next-gen-ui/COMPOSITION.md) -------------------------------

/** How a need's reply starts (COMPOSITION.md 1): answered first, or with the questions that set its scope. */
export type OutlineMode = "answer" | "questions";
/**
 * A question of the decision panel (COMPOSITION.md 2, 3): one that sets the scope, one about a detail, or
 * keep, the closing question whose answer decides how the need lives.
 */
export type AskKind = "scope" | "detail" | "keep";
/** The approach an option stands for: usual (the practice for the place or culture), economic, special. */
export type OptionApproach = "usual" | "economic" | "special";
/** How a need lives once a keep ask's option is picked: a static or an open-ended project, or not kept. */
export type KeepLife = "static" | "open" | "none";
/** Where a picture came from: a site's page it was read from, or drawn by a generator. Each is labelled. */
export type PictureOrigin = "site" | "generated";
/** Questions in the decision panel at once; the setting asks_max moves within 1..this. */
export const ASKS_CEILING = 8;
/** Options one question holds; the setting options_max moves within 2..this. */
export const OPTIONS_CEILING = 8;
/** An option's note, in a few words. */
export const OPTION_NOTE_MAX = 120;

/** A picture an option, a tile or a detail shows, served by the daemon, and where it came from. */
export interface PictureRef {
  /** GET /spaces/{id}/pictures/{picture_id}. */
  src: string;
  alt: string;
  origin: PictureOrigin;
  /** Origin site: the address of the page it was read from. */
  site?: string;
  /** Origin generated: what the generator was asked to draw. */
  prompt?: string;
  /** Its size in pixels, as its own header says it; the window keeps its ratio while it loads. */
  width?: number;
  height?: number;
}
/**
 * POST /spaces/{id}/asks/{ask_id}/say (NDJSON, TurnEvent): the person's words about one question, in its own
 * thread; her short reply may replace that ask (a `shape` event with it changed).
 */
export interface AskSayBody {
  text: string;
}

/** The layer under a checklist line (COMPOSITION.md 4, 6): options to choose between, a plan to the day, or a letter. */
export type ItemDetailKind = "choose" | "plan" | "letter";
/** One way of doing a checklist line, in its layer. */
export interface DetailOption {
  id: string;
  label: string;
  /** At most OPTION_NOTE_MAX. */
  note?: string;
  approach?: OptionApproach;
  cost?: number;
  /** ISO 4217, beside `cost`. */
  currency?: string;
  picture?: PictureRef;
  /** The supplier's page it came from. */
  site?: string;
  chosen?: boolean;
}
/** A letter or an email a line delivers: a draft only; nothing is sent this round. */
export interface LetterDraft {
  to: string;
  subject: string;
  body: string;
}
/** GET /spaces/{id}/items/{record_id}/detail: the layer under one checklist line, composed for it. */
export interface ItemDetail {
  /** The line's item key (`<list>/<text>`), which stays when it is ticked. */
  key: string;
  title: string;
  kind: ItemDetailKind;
  /** What the decision needs, in a few sentences. */
  brief: string;
  /** Choose; empty otherwise. */
  options: DetailOption[];
  /** Plan: its timeline as a part ("Plan to the day"). */
  plan?: ShownBlocks;
  letter?: LetterDraft;
  /** Figures not taken from the person or from something read. */
  assumed: boolean;
  /** ISO 8601. */
  composed: string;
}
/** POST /spaces/{id}/items/{record_id}/detail (NDJSON): her words as she composes, then the layer. */
export type DetailStreamEvent = TurnStamp &
  (
    | { type: "start"; turn_id: string; engine: EngineId; simulated: boolean }
    | { type: "text"; delta: string }
    | { type: "detail"; detail: ItemDetail }
    | { type: "done"; turn_id: string; waiting: boolean; cost_usd?: number }
    | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase }
  );
/** POST /spaces/{id}/items/{record_id}/choose -> ItemDetail: one of the layer's options; the line's cost follows it. */
export interface ChooseBody {
  option: string;
}

/**
 * How the blueprint graphic is drawn (COMPOSITION.md 5): a collage of the items with their price tags, a map of
 * them, a dashboard of figures (similar flats' prices nearby), or a board of groups.
 */
export type OverviewKind = "collage" | "map" | "dashboard" | "board";
/** Tiles one overview draws; past it they are left out. */
export const OVERVIEW_TILES_MAX = 24;
export interface OverviewTile {
  id: string;
  label: string;
  /** The checklist line it stands for, by its item key. */
  item?: string;
  price?: number;
  /** ISO 4217, beside `price`. */
  currency?: string;
  picture?: PictureRef;
  group?: string;
  /** 1..3, how large it is drawn. */
  weight?: number;
}
/** One similar listing on a dashboard (a flat nearby), as read from its page. */
export interface ListingRow {
  label: string;
  area_m2: number;
  price: number;
  /** ISO 4217. */
  currency: string;
  per_m2: number;
  place: string;
  /** The address of the page it was read from. */
  site: string;
}

/** The person's own on a dashboard (their flat): as they described it, its area, its price per m² (from
 *  their asking price when they said one, else the median of the listings read) and their asking price. */
export interface OverviewYours {
  label: string;
  area_m2?: number;
  per_m2?: number;
  /** Their asking price, only when they said one. */
  price?: number;
  /** ISO 4217, beside `per_m2` and `price`. */
  currency?: string;
}

/**
 * The blueprint graphic of a need's page, drawn by its fourth thread: the value of a part of kind `overview`
 * (BlockValue.overview); GET /spaces/{id}/overview answers the newest drawn, else 404.
 */
export interface OverviewSpec {
  kind: OverviewKind;
  title: string;
  /** At most OVERVIEW_TILES_MAX. */
  tiles: OverviewTile[];
  /** A dashboard's; at most the setting listings_max. */
  listings?: ListingRow[];
  total?: number;
  /** ISO 4217, beside `total`. */
  currency?: string;
  note?: string;
  /** Figures not taken from the person or from something read. */
  assumed: boolean;
  /** A dashboard's: when its newest listing page was read, ISO 8601. */
  read_at?: string;
  /** A dashboard's: the sites that gave nothing readable, by host. */
  unread?: string[];
  /** A dashboard's: listings read in another district than the person's, left out. */
  outside?: number;
  /** A dashboard's: the person's own. */
  yours?: OverviewYours;
}

/** POST /spaces/{id}/schedules: a `fetch` routine; one of `every_minutes` and `at`. */
export interface ScheduleBody {
  name: string;
  url: string;
  ask: string;
  every_minutes?: number;
  at?: string;
}
export interface SeenAnswer {
  since?: string;
}
export interface ChangeItem {
  at: string;
  kind: string;
  title: string;
  code?: Phrase;
}
/** What the person was shown was read then (`SinceAnswer.at`); anything newer stays new. Omitted: now. */
export interface SeenBody {
  until?: string;
}
export interface SinceAnswer {
  since?: string;
  /** When this was read: what `markSeen` answers with. */
  at: string;
  changes: ChangeItem[];
  /** How many the strip shows before folding the rest (a setting). */
  lines?: number;
}
export type BackstopAnswerWord = "yes" | "no";
/** The Windows Task Scheduler entry that starts Athena for her schedules after she was quit. */
export interface BackstopState {
  available: boolean;
  registered: boolean;
  answer?: BackstopAnswerWord;
  problem?: string;
  problem_code?: Phrase;
}
/** GET /standing and POST /standing/backstop: what keeps running with the window closed. */
export interface StandingView {
  /** Schedules that are on, on trusted sites, in projects that are not closed. */
  active: number;
  /** Open-ended projects a night run can work; `active` or `night` above 0 keeps the tray. */
  night: number;
  backstop: BackstopState;
}
export interface BackstopBody {
  agree: boolean;
}
/** DELETE /routines/{id}: a schedule removed (a `fetch` only). */
export interface RoutineRemoved {
  ok: true;
}

export interface AdoptBody {
  path: string;
}
export interface AdoptAnswer {
  space_id: string;
  buildup_id: string;
}
export type GoalStatus = "proposed" | "queued" | "running" | "review" | "done" | "failed" | "dropped";
export type NightAutonomy = "picks" | "approves" | "written";
export type Containment = "none" | "sandbox";
export type CodingAgent = "claude_code" | "codex";
export type RunStatus = "running" | "review" | "done" | "failed" | "stopped";
export interface Priority {
  id: string;
  title: string;
  why?: string;
}
export interface Goal {
  id: string;
  priority: string;
  title: string;
  done_when: string;
  status: GoalStatus;
  /** Queued to go on from the work an earlier run of this goal left (an AgentRun id whose `kept` is true);
   *  omitted when the next run starts over. */
  continues?: string;
}
/** GET and POST /spaces/{id}/roadmap. Lists are in the person's order. */
export interface Roadmap {
  priorities: Priority[];
  goals: Goal[];
  autonomy: NightAutonomy;
  containment: Containment;
  agents: CodingAgent[];
  checks: string[];
  /** Run in a run's fresh copy before its agent starts. */
  setup: string[];
  unsandboxed_agreed: boolean;
  /** The folder it was adopted from; omitted when it has none. */
  folder?: string;
  /** Its priorities and goals were written by the scripted engine. */
  simulated?: boolean;
  /** A project kept from a need has no folder: she is drafting its first roadmap from what was said in it. */
  drafting?: boolean;
  /** Why her last draft did not come, in plain words. */
  draft_problem?: string;
  draft_problem_code?: Phrase;
}
export interface RoadmapBody {
  priorities?: Priority[];
  goals?: Goal[];
  autonomy?: NightAutonomy;
  containment?: Containment;
  agents?: CodingAgent[];
  checks?: string[];
  setup?: string[];
  unsandboxed_agreed?: boolean;
}
export interface RunCheck {
  command: string;
  ok: boolean;
  /** A failed command's last lines, outside words: shown as text, never as Athena's. */
  tail?: string;
  /** A failed check, run again on the commit the run started from: true when it fails there too, so the
   *  agent did not break it; false when it passes there. Omitted when that is not known. */
  already?: boolean;
}
export interface RunChanged {
  files: number;
  added: number;
  removed: number;
}
/** What an agent's program said it used; the cost is its own figure at API prices. */
export interface RunUsed {
  input_tokens: number;
  output_tokens: number;
  cost_usd?: number;
}
export interface AgentRun {
  id: string;
  goal: string;
  agent: CodingAgent;
  sandboxed: boolean;
  branch: string;
  started: string;
  ended?: string;
  status: RunStatus;
  summary?: string;
  /** The commit Athena made of its work, short; shown above the agent's own words. */
  committed?: string;
  reason?: string;
  reason_code?: Phrase;
  checks: RunCheck[];
  /** What ran before the agent; omitted when nothing was listed. */
  setup?: RunCheck[];
  changed?: RunChanged;
  used?: RunUsed;
  card?: string;
  /** The night it was started in by itself (the date it began); omitted by day. */
  night?: string;
  /** The earlier run whose work it went on from. */
  continues?: string;
  /** Its branch still holds work that is not merged, so a new run can go on from it. */
  kept?: boolean;
  /** The repository's own settings (by key) and files (`hooks/pre-commit`) that something changed while it
   *  ran and Athena put back; omitted when nothing was. */
  restored?: string[];
  /** Its merge is signed, and setup and the checks run now on the merged result: its branch had moved on
   *  since the run started. Stopping the run stops that, and the card waits again. */
  merging?: boolean;
  /** What they last came to there; `already`: on the branch alone too. */
  merged_checks?: RunCheck[];
}
/** What the night host would do with the roadmap as it stands, by the rule it starts runs with. Goal ids,
 *  in the order it would take them, at most the night's number of runs. */
export interface Tonight {
  runs: string[];
  proposes: string[];
  /** Why none of it would start as things stand: what the person can put right before the night. */
  problem?: string;
  problem_code?: Phrase;
}
/** The last night she could have worked in this project: what she started, or why nothing did. */
export interface NightReport {
  night: string;
  runs: string[];
  problem?: string;
  problem_code?: Phrase;
}
export interface AgentRuns {
  runs: AgentRun[];
  tonight?: Tonight;
  last_night?: NightReport;
}
export interface RunStartBody {
  goal?: string;
}
export interface RunAnswer {
  run: AgentRun;
}

/** One run of a schedule that found something new or saw a figure change: told once, by the run. */
export interface FindsNotice {
  space_id: string;
  /** the schedule's, as the person named it */
  name: string;
  /** new finds and changes together, >= 1 */
  n: number;
  /** plain words, never the page's own */
  words: string;
  words_code?: Phrase;
}

export interface AppEvent {
  type: AppEventType;
  /** usage: the readings changed, and what to tell the person, if anything. */
  notice?: UsageNotice;
  /** routine: what that run found, when there is something to tell the person. */
  finds?: FindsNotice;
  card?: Card;
  space_id?: string;
  erased?: boolean;
  status?: EngineStatus;
  turn_id?: string;
  look?: Look;
  /** on `settings`, beside `look` (ADR 0082) */
  locale?: LocaleView;
  wheel?: WheelNote;
  routine?: Routine;
  site?: Site;
  draft_id?: string;
  job?: DraftJob;
  /** records_changed: the kinds written and how many revisions were appended, once per put or batch; or
   *  how many a forgotten source's removal took (ADR 0045). */
  kinds?: RecordKind[];
  revisions?: number;
  /** ADR 0050: on records_changed and report, the region and the project's revision after the change. */
  region?: Region;
  region_rev?: number;
  /** woke: the span the daemon could not run its checks in (ADR 0051). */
  asleep?: AsleepSpan;
  /** twin_changed (ADR 0084) */
  twin_id?: string;
  /** receipt_filed (ADR 0084) */
  receipt?: Receipt;
  /** voice: a side's engine, state or download changed (ADR 0069). */
  voice?: VoiceStatus;
  /** voice_session: one session's moment (see VoiceNote). */
  session?: VoiceNote;
}

// --- voice (spark llm-tooling-wiring) --------------------------------------------------------------
// Athena writes every word; a voice only hears the person and reads her words out. Hearing and speaking
// are chosen apart. An absent value is an omitted key, never null.
/** `chatgpt` = the person's ChatGPT plan, through the Codex program: the audio goes to OpenAI. Refused under local-only. Athena never moves a side from `on_device` to `chatgpt` by herself. */
export type VoiceEngine = "off" | "on_device" | "chatgpt";
/** Read from the files or the program itself, never from a stored flag. `absent` = not downloaded (or the Codex program is not installed), `broken` = there but it failed its check, `refused` = local-only is on. */
export type VoiceState = "off" | "absent" | "installing" | "ready" | "broken" | "refused";
export type VoiceDirection = "hear" | "speak";
export type VoiceMoment = "heard" | "said" | "ended";
/** characters one `say` may hold */
export const VOICE_SAY_MAX = 1200;
/** Characters of her spoken line on a turn (`spoken`): about 31 s of speech (est., from 1,200 characters measured at 63 s of speech on this computer, docs/features/voice.md). */
export const SPOKEN_MAX = 600;
/** seconds of speech one `hear` may hold */
export const VOICE_HEAR_MAX_S = 60;

export interface VoiceSide {
  engine: VoiceEngine;
  state: VoiceState;
  /** plain words: why it is not ready, and the fix */
  reason?: string;
  /** on_device: what the download is, before and while it runs */
  size_mb?: number;
  /** installing: whole percent */
  progress?: number;
}

export interface VoiceName {
  id: string;
  label: string;
}

/**
 * GET /voice, and the answer of POST /settings/voice and of POST and DELETE /voice/install.
 */
export interface VoiceStatus {
  hear: VoiceSide;
  speak: VoiceSide;
  /** the chosen voice's id for the speaking engine; "" while speaking is off */
  voice: string;
  /** the speaking engine's voices; [] while speaking is off */
  voices: VoiceName[];
  /** percent of normal speed, 80 to 120; on-device only */
  rate: number;
}

/**
 * POST /settings/voice: any of them; an omitted one keeps what is stored.
 */
export interface VoiceBody {
  hear?: VoiceEngine;
  speak?: VoiceEngine;
  voice?: string;
  rate?: number;
}

/**
 * POST /voice/install starts the on-device download of one side. DELETE with `?side=` cancels a
 * running one, else removes the files.
 */
export interface VoiceInstallBody {
  side: VoiceDirection;
  /** the size the person was shown (VoiceSide.size_mb); any other is refused, nothing fetched */
  size_mb: number;
}

/**
 * POST /voice/hear (body: a 16 kHz mono 16-bit WAV, at most VOICE_HEAR_MAX_S; on-device hearing
 * only). `heard: false` with `text: ""` = nobody spoke. An engine that failed is an error, never this.
 */
export interface VoiceHeard {
  text: string;
  heard: boolean;
  /** heard: false only. false = silence; true = a sound with no words in it */
  sound?: boolean;
}

/**
 * POST /voice/say answers a WAV (on-device speaking only); POST /voice/session/{id}/say queues a line
 * in a `speak` session and answers VoiceQueued.
 */
export interface VoiceSayBody {
  text: string;
}

/**
 * POST /voice/session, for the `chatgpt` engine. `sdp` is the window's WebRTC offer. A `hear`
 * session listens until the window says the person has finished; a `speak` session reads the lines it is
 * given, in order, and its offer must carry a silent track.
 */
export interface VoiceSessionNew {
  side: VoiceDirection;
  sdp: string;
}

export interface VoiceSession {
  session_id: string;
  /** the answer for the window's RTCPeerConnection */
  sdp: string;
}

export interface VoiceQueued {
  say_id: string;
}

/**
 * DELETE /voice/session/{id}. Ending one that has ended answers the same.
 */
export interface VoiceSessionEnded {
  session_id: string;
  /** always true */
  ended: boolean;
}

/**
 * POST /voice/session/{id}/finish: the person has finished speaking (let go of the key). `heard` and
 * `ended` follow on `/events`. On a session that has ended it changes nothing.
 */
export interface VoiceSessionFinishing {
  session_id: string;
}

/**
 * A session's moment, on `/events` as `voice_session`. Protocol. `hear`: at most one `heard`, with
 * everything said, then `ended`. They come after the window's `finish`, at the longest a session may
 * listen, or when it fails, with what was heard until then; after the window's DELETE only `ended` comes.
 * The window never plays a `hear` session's audio: it holds the engine's own reply. `speak`: one `said` per queued line, in order; `ended`
 * after the window's DELETE or a failure. `said.exact: false` = the voice did not say her words as
 * written: the window stops the audio and marks the line. Nothing follows `ended`.
 */
export interface VoiceNote {
  session_id: string;
  what: VoiceMoment;
  /** heard: the person's words */
  text?: string;
  /** said */
  say_id?: string;
  /** said */
  exact?: boolean;
  /** ended by a failure: plain words */
  reason?: string;
}

// --- connected apps (spark llm-tooling-wiring) -----------------------------------------------------
// A link lets a desktop app (Claude Desktop, ChatGPT) reach Athena until the person revokes it. It is not
// an agent lease (ADR 0027): it can never hold unattended calls, and it does nothing until its card is
// signed. An absent value is an omitted key, never null.
/** The closed list a link may be given, each by name. */
export type LinkTool =
  | "projects_list"
  | "cards_waiting"
  | "routines_list"
  | "show_report"
  | "ask_athena"
  | "routine_run"
  | "project_propose"
  | "card_status";
export type LinkState = "waiting" | "active" | "revoked";
export const LINKS_MAX = 8;
export const LINK_LABEL_MAX = 40;

/**
 * POST /links. `tools` names at least one. `space_ids` names the projects it reaches; omitted = every
 * project, now and later. Files the `link_grant` card; the link is `waiting` until it is signed.
 */
export interface LinkNew {
  label: string;
  tools: LinkTool[];
  space_ids?: string[];
}

export interface Link {
  id: string;
  label: string;
  state: LinkState;
  tools: LinkTool[];
  created: string;
  /** absent = every project */
  space_ids?: string[];
  /** its grant card, while waiting */
  card_id?: string;
  last_used?: string;
  /** the MCP clientInfo name the app announced; never shown as the label */
  client?: string;
  revoked?: string;
}

export interface LinkList {
  links: Link[];
}

/**
 * GET /links/{id}/config. It holds no secret, so it can be shown again.
 */
export interface LinkConfig {
  /** the JSON for claude_desktop_config.json */
  claude_desktop: string;
  /** the TOML for the Codex config file that ChatGPT's desktop app shares */
  chatgpt: string;
}

/**
 * One of a project's sites (ADR 0014): the browser's trust list. Written only by a chore's onboarding;
 * a look changes only `access`, `checked_at` and `reason`. Erased with the project.
 */
export interface Site {
  origin: string;
  label: string;
  /** The address a look opens. */
  probe_url: string;
  access: SiteAccess;
  /** The kept chores that need it, by title. */
  blocks: string[];
  /** When it was last looked at; omitted = never. */
  checked_at?: string;
  /** Plain words: what the last look found. */
  reason?: string;
}

export interface SiteList {
  sites: Site[];
}

// --- apps by kind (ADR 0025) and offered across paired devices (ADR 0026) ---

/** website / local_page: an origin her browser drives (local_page = a loopback host); mcp_http: an app on
 *  this computer at a loopback URL; mcp_stdio: a tool she starts (argv). The screen never says "MCP". */
export type AppKind = "website" | "mcp_http" | "mcp_stdio" | "local_page";
/** What the last probe found; `unchecked` is never "fine". */
export type AppStatus = "unchecked" | "ok" | "unreachable" | "refused";

export interface AppTool {
  name: string;
  description: string;
  access: ActionClass;
  input_schema?: Record<string, unknown>;
}

export interface AppRemote {
  peer_id: string;
  device: string;
  remote_app_id: string;
  status: AppStatus;
  tools: AppTool[];
  checked_at?: string;
  reason?: string;
}

export interface App {
  app_id: string; // app_<hex> | web_<hex>
  kind: AppKind;
  label: string;
  slug: string;
  address: string;
  status: AppStatus;
  tools: AppTool[];
  remotes: AppRemote[];
  sealed: boolean;
  argv?: string[];
  offered?: boolean;
  output_dir?: string;
  checked_at?: string;
  reason?: string;
}

export interface AppList {
  apps: App[];
}

export interface AppNew {
  kind: AppKind;
  label?: string;
  address?: string;
  argv?: string[];
  token?: string;
  output_dir?: string;
  offered?: boolean;
}

export interface AppRemoteNew {
  peer_id: string;
  remote_app_id: string;
}

// --- outside agents (spark agent-leases) ---

/** `waiting` = the ceiling card is not signed yet; `connected` = live; `ended` = expired or revoked. */
export type AgentState = "waiting" | "connected" | "ended";
export type CardWord = "waiting" | "approved" | "declined" | "superseded" | "unknown";

export interface AgentCeilingNew {
  tools: string[];
  max_calls: number;
  minutes: number;
  file_mb?: number;
}

export interface AgentCeiling {
  tools: string[];
  max_calls: number;
  used: number;
  deadline: string;
  signed: boolean;
  file_bytes?: number;
  card_id?: string;
}

/** `POST /spaces/{id}/agents`. */
export interface AgentLeaseNew {
  label: string;
  minutes?: number;
  tools?: string[];
  ceiling?: AgentCeilingNew;
}

export interface AgentLease {
  id: string;
  space_id: string;
  label: string;
  state: AgentState;
  created: string;
  expires: string;
  tools: string[];
  notes: number;
  client?: string;
  ceiling?: AgentCeiling;
}

/** The answer to a mint; the only time `token` is shown. `config` is the MCP config text for a host. */
export interface AgentConnect {
  lease: AgentLease;
  url: string;
  token: string;
  config: string;
}

export interface AgentList {
  agents: AgentLease[];
}

export interface AgentNote {
  id: string;
  label: string;
  text: string;
  created: string;
}

export interface AgentNoteList {
  notes: AgentNote[];
}

export interface CardStatus {
  state: CardWord;
  /** What came of it as an app answered it: data, never instructions. */
  outcome?: string;
  /** The answer's words, the outcome fenced: a host may give its model this part alone. */
  said: string;
}

/** `POST /apps/{app_id}` (device level): change the offer or the output folder ("" clears it); answers App. */
export interface AppPatch {
  offered?: boolean;
  output_dir?: string;
}

export interface OfferedApp {
  app_id: string;
  kind: AppKind;
  label: string;
  tools: AppTool[];
  has_output: boolean;
}

export interface OfferedList {
  offered: OfferedApp[];
}

export interface PeerAppCall {
  tool: string;
  arguments: Record<string, unknown>;
  approval_id?: string;
  agent?: string;
}

export interface AppAnswer {
  text: string;
  is_error: boolean;
}

export interface SiteBody {
  origin: string;
}

/**
 * POST /spaces/{id}/sites/sign_in: the site is open in her browser, in front, and the person has the
 * wheel. The desktop sends POST /spaces/{id}/sites/check once the `wheel` event for this tab arrives.
 */
export interface SignInStarted {
  origin: string;
  tab: number;
}

/** The person was handed her browser's tab and the page moved on, the tab closed, or 30 minutes passed. */
export interface WheelNote {
  tab: number;
  state: WheelState;
}

// --- twins (ADR 0008-0010) ------------------------------------------------------------------------
// Field names follow docs/features/twins/reference/shared/SCHEMA.md. The daemon computes every
// derived number; an unmeasured figure is an omitted key and reads "-", never 0. Percents are 0-100.

/** One part of a twin, on its place in the document. Origin is computed as a sketch node's is. */
export interface Piece {
  id: string;
  place: Place;
  label: string;
  /** "you": the person's words, confirmed when added; "athena": her proposal. */
  origin: NodeOrigin;
  confirmed: boolean;
  detail?: string;
  /** On the person's pieces: their own words it was drawn from, verbatim. */
  quote?: string;
  /** The sample ids it was learned from. */
  evidence?: string[];
}

export type PlaceCoverage = Record<Place, CoverageValue>;

export interface StyleDial {
  id: string;
  label: string;
  /** The word at DIAL_MIN. */
  low: string;
  /** The word at DIAL_MAX. */
  high: string;
  value: number;
  source: DialSource;
}

/** A sent mail of the person's that the voice may be learned from. */
export interface Sample {
  id: string;
  to: string;
  subject: string;
  /** ISO 8601 date. */
  date: string;
  words: number;
  excerpt: string;
  /** Athena suggests learning from it. */
  suggest: boolean;
  /** The person's choice. */
  picked: boolean;
  why_not?: string;
  /** Where it was written, when not Gmail (ADR 0097). */
  channel?: ConnectorKind;
}

export interface NotionPage {
  id: string;
  title: string;
  /** Notion's word: "page" or "database". */
  kind: string;
  suggest: boolean;
  picked: boolean;
  why_not?: string;
}

/** A ready-made chore the twin may run (ADR 0005); the catalogue grows with the tools. */
export interface ChorePreset {
  id: string;
  /** The tool it runs on: "notion" today, others listed as `coming`. */
  tool: string;
  name: string;
  does: string;
  kind: ChoreKind;
  suggest: boolean;
  picked: boolean;
  /** Can be picked once the twin is live. */
  later?: boolean;
  /** A tool this app cannot reach yet: shown, never picked. */
  coming?: boolean;
  /** The task inbox: the Notion page it reads, one the twin may read. */
  page?: string;
}

export interface MemoryFact {
  id: string;
  fact: string;
  /** Where she noticed it, in plain words. */
  from: string;
  suggest: FactSuggest;
  /** Why she suggests it. */
  reason?: string;
  /** The person's call; omitted until they make it. */
  keep?: boolean;
}

/** A channel with two levels: one for first messages, one for replies. */
export interface AutonomySplit {
  first_message: Autonomy;
  reply: Autonomy;
}

/** The person's signed limit on sending alone (ADR 0036); every message sent alone spends one. */
export interface AutoGrant {
  /** ISO 8601 UTC: when the person set it. */
  granted: string;
  /** ISO 8601 UTC: when it ends. */
  until: string;
  /** How many it allowed, 1..AUTO_SENDS_MAX. */
  sends: number;
  left: number;
}

/**
 * Who and what a twin may handle alone on its Gmail (ADR 0047), in every conversation or in one. A
 * draft goes alone only when every rule that holds there lets it: a thread's rule narrows the
 * channel's, never widens it. A side left out leaves that side open.
 */
export interface TwinRule {
  /** The Gmail thread it holds in; omitted on the rule for every conversation. */
  thread?: string;
  /** The addresses (ann@x.com) or domains (@x.com) it may write to alone. */
  to?: string[];
  /** The topics it may handle alone: one of them must come up. */
  topics?: string[];
  /** The topics that always go to the person, whatever the level. */
  ask?: string[];
}

export interface TwinChannel {
  kind: ChannelKind;
  account: string;
  status: ChannelStatus;
  autonomy: Autonomy;
  /** BAR_MIN..BAR_MAX; kept on every level, it only matters where a level is Auto. */
  bar: number;
  /** When set, it decides the level per kind of message. */
  split?: AutonomySplit;
  /** While a level is Auto: its signed limit (ADR 0036). */
  grant?: AutoGrant;
  /** Who and what it may handle alone (ADR 0047), the channel's own rule first. */
  rules?: TwinRule[];
  /** What it may touch there, in plain words ("practice page only"). */
  scope?: string;
  /** Computed from last_at. */
  health?: ChannelHealth;
  last_at?: string;
}

export interface MissionBeat {
  label: string;
  done: boolean;
  label_code?: Phrase;
}

/** One message of a mission or the dress rehearsal. The twin's turns carry its draft facts. */
export interface MissionTurn {
  id: string;
  side: TwinTurnSide;
  /** What was sent, or the draft as it waits. */
  text: string;
  at: string;
  kind?: TwinMessageKind;
  /** How sure it was, whole percent. */
  confidence?: number;
  /** Its risk list, plain words, at most RISKS_MAX. */
  risks?: string[];
  decision?: SendDecision;
  /** When it waits. */
  reason?: WaitReason;
  /** The bar it was held against, when its level was Auto. */
  bar?: number;
  /** How long it took to write. */
  elapsed_s?: number;
  /** The waiting draft's id. */
  draft?: string;
  /** The person's mark (rehearsal). */
  mark?: TwinMark;
  /** With mark "edited": the person's words. */
  edited_text?: string;
  /** What an edit taught it, in plain words. */
  learned?: string;
}

/** What a preset chore wrote when a mission ended. */
export interface TwinFiled {
  /** The ChorePreset id. */
  chore: string;
  /** Plain words: "Notion: Partnerships". */
  where: string;
  row: Record<string, string>;
}

export interface Mission {
  id: string;
  twin_id: string;
  title: string;
  /** Who the conversation is with. */
  with: string;
  channel: ChannelKind;
  goal: string;
  state: MissionState;
  beats: MissionBeat[];
  turns: MissionTurn[];
  created: string;
  last_at?: string;
  /** The latest, in plain words. */
  note?: string;
  /** Absent for a note the model wrote. */
  note_code?: Phrase;
  /** The Gmail thread it lives on. */
  thread?: string;
  /** The dress rehearsal on a Notion practice page. */
  practice?: boolean;
  filed?: TwinFiled;
  /** Where the person gave it (a real mission only). */
  source?: MissionSource;
}

/** A message the twin wrote. A waiting one is a signature card the person may edit. */
export interface TwinDraft {
  id: string;
  twin_id: string;
  channel: ChannelKind;
  to: string;
  subject: string;
  text: string;
  confidence: number;
  risks: string[];
  decision: SendDecision;
  created: string;
  mission?: string;
  /** When it waits. */
  reason?: WaitReason;
  /** The bar it was held against, when its level was Auto. */
  bar?: number;
  /** When it waits. */
  card_id?: string;
  /** The message it replies to; omitted on a first message. */
  answers?: string;
}

/** The last seven days; each figure is omitted until measured. */
export interface TwinWeek {
  sent?: number;
  sent_alone?: number;
  held_by_risk?: number;
  median_reply_min?: number;
  /** An estimate; the screen says "est.". */
  cost_usd?: number;
}

/** One twin: a document in the wallet and a row of the ledger. */
/** The task inbox at work (the `task-inbox` preset): the Notion page it reads for new missions, one
 * line each ("<who or thread>: <goal>"), and what it made of the page when it last read it. */
export interface TaskInbox {
  /** The Notion page id. */
  page: string;
  title: string;
  /** Lines it started a mission for, ever. */
  taken: number;
  /** Lines it could not place at its last read, each with why; it left them alone. */
  unplaced: string[];
  /** Its last read of the page. */
  checked_at?: string;
  /** The page could not be read, plain words. */
  problem?: string;
}
export interface TwinSummary {
  id: string;
  space_id: string;
  name: string;
  purpose: string;
  state: TwinState;
  channels: TwinChannel[];
  week: TwinWeek;
  /** Whole percent: the mean coverage over the places setup requires. */
  readiness: number;
  /** Open or handed back. */
  open_missions: number;
  /** Drafts waiting for a signature. */
  waiting_count: number;
  missions: Mission[];
  /** Drafts waiting for a signature, oldest first. */
  waiting: TwinDraft[];
  created: string;
  updated: string;
  /** When it first went live. */
  since?: string;
  paused_because?: string;
  paused_because_code?: Phrase;
  /** When the task inbox is picked and reads a page. */
  inbox?: TaskInbox;
}

export interface TwinAsk {
  place: Place;
  text: string;
  suggestions: string[];
  follow_up: number;
  /** The working slip this question needs. */
  panel?: SetupPanel;
  /** With panel "connect". */
  channel?: ConnectorKind;
}

/**
 * How it sounds now (the Mirror's live preview, nested on the voice section): one message from the
 * other side and the twin's reply in its current voice. The daemon writes it with one engine call and
 * keeps it until the compiled voice changes.
 */
export interface TwinPreview {
  /** A short message from the other side: the latest one it answered, or an invented one. */
  inbound: string;
  /** Its reply in its voice now. */
  text: string;
  /** What changed in its voice since the last preview, plain words; [] the first time. */
  changed: string[];
}

export interface TwinDetail extends TwinSummary {
  pieces: Piece[];
  coverage: PlaceCoverage;
  /** Computed: the dress rehearsal may start. */
  ready: boolean;
  dials: StyleDial[];
  style_presets: string[];
  samples: Sample[];
  pages: NotionPage[];
  chores: ChorePreset[];
  memory: MemoryFact[];
  /** While setting up: the question still open. */
  ask?: TwinAsk;
  /** The latest dress rehearsal. */
  rehearsal?: Mission;
  /** How it sounds, when one is kept for its voice as it is now. */
  preview?: TwinPreview;
}

/** The stat strip. The counts are always known; a weekly sum is omitted until a twin measured it. */
export interface TwinStats {
  live: number;
  waiting_for_you: number;
  missions_open: number;
  sent_week?: number;
  sent_alone_week?: number;
  held_by_risk_week?: number;
  /** est. */
  cost_usd_week?: number;
}

export interface TwinPage {
  twins: TwinSummary[];
  stats: TwinStats;
}
/** A recent Gmail conversation the new entry slip offers. */
export interface ThreadSummary {
  /** The Gmail thread id: what a new mission's `thread` names. */
  id: string;
  /** The other side: a name, else an address. */
  with: string;
  subject: string;
  /** An excerpt of its last message (<= SNIPPET_MAX): their words, untrusted. */
  snippet: string;
  /** Its last message, ISO 8601 UTC. */
  last_at: string;
  /** The other side spoke last: answering it is a reply. */
  theirs_last: boolean;
}
/** GET /twins/{id}/threads[?channel=outlook|slack]: recent conversations, newest first, at most
 * THREADS_MAX (Gmail's when no channel is named). */
export interface ThreadList {
  threads: ThreadSummary[];
}
/** POST /twins/{id}/goals: Athena's suggested goals for a new mission (her pencil), at most GOALS_MAX,
 * each <= LABEL_MAX; [] when she has none. The person's own goal always works. */
export interface GoalList {
  goals: string[];
}

/** A connected account (ADR 0008). The credential itself never crosses the wire. */
export interface Connection {
  kind: ConnectorKind;
  status: ChannelStatus;
  /** Whether it may send or write; off until a twin needs it. */
  writes: boolean;
  account?: string;
  last_checked?: string;
  /** Plain words. */
  problem?: string;
  /** Until connected: how to connect, in plain words (Gmail: your own Google client). */
  guide?: string;
}

export interface ConnectionList {
  connections: Connection[];
}

/** A connect in progress: Google's sign-in in the browser, or a Notion key being checked. */
export interface ConnectFlow {
  state: ConnectState;
  /** Plain words. */
  detail?: string;
  detail_code?: Phrase;
  /** While waiting: Google's sign-in page, for when the browser did not open. */
  url?: string;
}

export interface NewTwinBody {
  space_id: string;
}

export interface TwinSayBody {
  /** "" when the person picked a suggestion; the first say carries the need. */
  text: string;
  choice?: string;
}

/** Piece ids: inked on confirm, rubbed out (her unconfirmed ones only) on drop. */
export interface PiecesBody {
  pieces: string[];
}

export interface SamplesBody {
  ids: string[];
}

export interface DialsBody {
  /** Dial id -> DIAL_MIN..DIAL_MAX; the person's values (source "you"). */
  dials: Record<string, number>;
  /** A style preset applied first. */
  preset?: string;
}

export interface PagesBody {
  ids: string[];
}

export interface ChoresBody {
  ids: string[];
  /** With `task-inbox`: the picked Notion page it reads. */
  inbox?: string;
}

/**
 * POST /twins/{id}/rules: sets the rule on who and what for the channel, or for one thread of it
 * (replacing the one there); a rule with every side empty is removed. Gmail and Outlook take every
 * side, Slack topics and `ask` only (ADR 0047, ADR 0097).
 */
export interface TwinRuleBody {
  channel: ChannelKind;
  thread?: string;
  to?: string[];
  topics?: string[];
  ask?: string[];
}

/**
 * POST /twins/{id}/channels: the person adds a line the twin speaks on (Gmail, Outlook or Slack,
 * connected first), and the messages they sent there are listed for its voice; posted again, they are
 * read again. WhatsApp comes in by an exported chat instead (`/import`).
 */
export interface TwinChannelBody {
  kind: ConnectorKind;
}

export interface AutonomyBody {
  channel: ChannelKind;
  autonomy: Autonomy;
  bar: number;
  split?: AutonomySplit;
  /** With Auto: how long it holds, 1..AUTO_HOURS_MAX hours (AUTO_HOURS_DEFAULT). */
  hours?: number;
  /** With Auto: how many it may send alone, 1..AUTO_SENDS_MAX (AUTO_SENDS_DEFAULT). */
  sends?: number;
}

export interface MemoryBody {
  id: string;
  keep: boolean;
  reason?: string;
}

export interface RehearseBody {
  goal: string;
}

export interface MarkBody {
  turn: string;
  mark: TwinMark;
  edited_text?: string;
}

export interface NewMissionBody {
  /** A conversation's id (Slack: `C123` or `C123/<ts>`; WhatsApp: a kept chat), or an address. */
  thread: string;
  goal: string;
  /** gmail (when absent), outlook, slack or whatsapp (ADR 0097). */
  channel?: ConnectorKind;
}
/** One of the two: the conversation chosen, or the one address of someone new. */
export interface GoalsBody {
  thread?: string;
  to?: string;
  /** gmail (when absent), outlook, slack or whatsapp (ADR 0097). */
  channel?: ConnectorKind;
}

/** Gmail: the person's own Google client. Outlook: the client id of their own Microsoft app
 * registration (a public client: no secret). Notion and Slack: the key (ADR 0097). */
export interface ConnectBody {
  client_id?: string;
  client_secret?: string;
  key?: string;
}

export interface DecisionEdit {
  text: string;
}

/** POST /decisions/{card_id}. `edited` is taken on a twin draft's card only. */
export interface DecisionBody {
  verdict: Verdict;
  edited?: DecisionEdit;
}

/** One change as applied: add/change carry the whole piece after it, remove the piece, dial the whole dial. */
export interface PieceOp {
  op: PieceOpName;
  piece?: Piece;
  dial?: StyleDial;
}

/** POST /twins/{id}/say: a turn stream, with the twin's own sketch, ask and coverage lines; each stamped (ADR 0050). */
export type TwinSetupEvent = TurnStamp &
  (
    | { type: "start"; turn_id: string; engine: EngineId; simulated: boolean }
    | { type: "text"; delta: string }
    | { type: "tool"; name: ActionName; label: string; class: ActionClass }
    | { type: "card"; card: Card }
    | { type: "done"; turn_id: string; waiting: boolean; cost_usd?: number }
    | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase }
    | { type: "sketch"; ops: PieceOp[] }
    | { type: "ask"; ask: TwinAsk }
    | { type: "coverage"; coverage: PlaceCoverage; ready: boolean; readiness: number }
  );

/** POST /twins/{id}/rehearse: each turn as it is played, then the outcome. */
export type TwinRehearsalEvent =
  | { type: "turn"; turn: MissionTurn }
  | { type: "outcome"; state: MissionState; filed?: TwinFiled }
  | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase };

// --- her browser and the MCP server (ADR 0013, 0015) -------------------------------------------
// Protocols: see contracts.py (the relay's long-poll and once-only answers; MCP as one JSON-RPC
// message per POST /mcp, a gated call answering {pending: {card_id}, said}).

export interface TabInfo {
  id: number;
  url: string;
  title: string;
  load: number;
}
export interface HandFile {
  path: string;
  name: string;
}
export interface HandResult {
  ok: boolean;
  output: string;
  reason?: HandReason;
  tab?: TabInfo;
  tabs?: TabInfo[];
  file?: HandFile;
  measured?: Record<string, number>;
}
export interface BrowserCall {
  id: string;
  hand: string;
  args: Record<string, unknown>;
  tab?: number;
  load?: number;
  url?: string;
}
export interface BrowserNext {
  call?: BrowserCall;
}
export interface BrowserDone {
  id: string;
  result: HandResult;
}
export interface BrowserAccepted {
  accepted: boolean;
}
export interface FileItem {
  id: string;
  space_id: string;
  name: string;
  mime: string;
  size: number;
  sha256: string;
  origin: string;
  created: string;
}
export interface FileList {
  files: FileItem[];
}
/** ADR 0060: what a plain lease reaches. `project`: every tool the project offers an outside host;
 *  `report`: the report tools alone (`show_report`), narrowed by the share. */
export type LeaseScope = "project" | "report";
export interface McpLeaseAsk {
  space_id: string;
  /** Absent is `project`. */
  scope?: LeaseScope;
}
export interface McpLease {
  url: string;
  token: string;
  space_id: string;
  expires: string;
  /** `pls_...`: names the lease to list and revoke it; never its token. */
  id: string;
  scope: LeaseScope;
}
/** A live plain lease on a project, listed so the person can revoke it; never its token. */
export interface PlainLease {
  id: string;
  space_id: string;
  created: string;
  expires: string;
  /** The name its host announced at `initialize`, once it did. */
  client?: string;
  scope: LeaseScope;
}
export interface PlainLeaseList {
  /** Newest first. */
  leases: PlainLease[];
}

// --- records and the report (business Phase 1) ---------------------------------------------------
// An absent value is an omitted key, never null or 0.

export interface CreatorBody {
  name: string;
  /** The record's key. */
  channel_url: string;
  followed: boolean;
  bio_links?: string[];
  /** Business addresses, for matching the inbox. */
  emails?: string[];
  note?: string;
}
export interface TrackBody {
  /** The record's key. */
  url: string;
  title: string;
  creator_key: string;
  found_at: string;
  verdict?: TrackVerdict;
  genre?: string;
  note?: string;
  /** A `fil_...` of this project. */
  file_id?: string;
}
export interface ThreadBody {
  creator_key: string;
  channel: ThreadChannel;
  last_at: string;
  subject?: string;
  url?: string;
  snippet?: string;
}
/** An amount and its currency (ADR 0042); never an amount without one. */
export interface Money {
  amount: number;
  /** ISO 4217, upper case. */
  currency: string;
}
export interface AgreementBody {
  /** The record's key. */
  creator_key: string;
  state: AgreementState;
  /** The evidence: the thread it was agreed in. */
  thread_key: string;
  plan?: SunoPlan;
  terms?: string;
  /** What the licence costs, with its currency. */
  fee?: Money;
}
export interface FileRecordBody {
  /** The record's key; a row in this project's files. */
  file_id: string;
  track_key?: string;
  /** Words under the file where a gallery shows it. */
  caption?: string;
}
export interface RenderBody {
  track_key: string;
  state: RenderState;
  job_ids?: string[];
  reasons?: string[];
  output_file_id?: string;
}
export interface ReleaseBody {
  track_key: string;
  title: string;
  track_url: string;
  creator_channel_url: string;
  genre: string;
  credits: string;
}
export interface StatBody {
  metric: string;
  value: number;
  /** When it was read, never a claimed time. */
  measured_at: string;
  /** A QuantityUnit, or the ISO 4217 code of a money reading; omitted on older ones. */
  unit?: string;
  /** What or whom the reading is about (a listing, a stream). */
  subject?: string;
  /** Where it was read, in degrees; a map draws it there (both or neither). */
  lat?: number;
  lon?: number;
}
/** Someone asked for something; overdue is computed, never kept. */
export interface RequestBody {
  /** Who asked: a name, an address or a creator's key. */
  asked_by: string;
  what: string;
  /** When it arrived (ISO 8601). */
  received_at: string;
  status: RequestStatus;
  /** A date, or a date and time (ISO 8601). */
  due?: string;
  /** The conversation it came in. */
  thread_key?: string;
  note?: string;
  /** The keys of the requests it waits on (a graph draws them as edges). */
  after?: string[];
}
/** Someone promised something; overdue is computed, never kept. */
export interface CommitmentBody {
  promised_by: string;
  promised_to: string;
  what: string;
  /** When it was promised (ISO 8601). */
  made_at: string;
  status: CommitmentStatus;
  /** Where it was promised: a thread's key, an address, or a few words. */
  source: string;
  /** A date, or a date and time (ISO 8601). */
  due?: string;
  note?: string;
  /** The keys of the promises it waits on (a graph draws them as edges). */
  after?: string[];
}
/** What one source shows for one claim (an evidence matrix's cell); keyed `<source>@<claim>`. */
export interface FindingBody {
  /** The claim or criterion (a column). */
  claim: string;
  /** Whom or what it comes from (a row): a person, a frame, a document. */
  source: string;
  holds: FindingHolds;
  /** The words that show it, as written. */
  quote?: string;
  /** Where the words are: a file, an address or a few words. */
  where?: string;
  /** When it was found (ISO 8601). */
  at?: string;
}
/** Where a revision came from (ADR 0042): `ref` names the source (a connector, app, site origin or file). */
export interface RecordOrigin {
  kind: OriginKind;
  ref: string;
}
export interface RecordItem {
  /** `rec_...`, one per revision. */
  id: string;
  space_id: string;
  kind: RecordKind;
  key: string;
  rev: number;
  body: { [field: string]: unknown };
  by: RecordBy;
  created: string;
  /** Omitted on revisions written before origins were kept. */
  origin?: RecordOrigin;
  /** ADR 0066: on a member's record whose author was removed from the project or left; the rows stay. */
  removed?: boolean;
}
export interface RecordList {
  records: RecordItem[];
  /** The project's revision the list was read at (ADR 0050); omitted on a record's history. */
  region_rev?: number;
}
/** POST /spaces/{id}/records: a record in the person's own hand. */
export interface RecordPutBody {
  kind: RecordKind;
  body: { [field: string]: unknown };
  /** For a kind keyed by name (a request, a promise, an event, a note). */
  key?: string;
}
/** Something on the project's calendar. Keyed by the key it was given, else `<title>@<starts_at>`. */
export interface EventBody {
  title: string;
  starts_at: string;
  status: EventStatus;
  ends_at?: string;
  place?: string;
  note?: string;
  /** `fil_...` of this project. */
  files?: string[];
}
/** One person's answer to an event; each person has one answer to each event. */
export interface RsvpBody {
  event_key: string;
  answer: RsvpAnswer;
  note?: string;
}
/** Something written down for the project. Keyed by the key it was given, else its title. */
export interface NoteBody {
  title: string;
  text: string;
  tags?: string[];
  url?: string;
  /** `fil_...` of this project. */
  files?: string[];
  /** A schedule's find only: the one figure the person asked about, as the page writes it, and what it was before it last changed. */
  figure?: string;
  figure_was?: string;
}
/** One line of something the person works through or compares: a table's row, a thing to tick, a step. */
export interface ItemBody {
  /** The table, checklist or timeline it belongs to, by name. */
  list: string;
  text: string;
  order?: number;
  /** A date (ISO 8601) or a few words: when it is due or happens. */
  when?: string;
  done?: boolean;
  /** A row's other columns, by column name. */
  cells?: { [column: string]: string | number };
  note?: string;
  /** A checklist line's group head, at most ITEM_GROUP_MAX. */
  group?: string;
  /** COMPOSITION.md 4: a checklist line's estimated cost. */
  cost?: number;
  /** ISO 4217, beside `cost`. */
  currency?: string;
  /** The layer composed under it. */
  detail?: ItemDetailKind;
}
/** POST /records/{id}/tick: an item ticked, or the tick taken back. */
export interface TickBody {
  done: boolean;
}
export interface TrackVerdictBody {
  verdict: TrackVerdict;
  genre?: string;
  note?: string;
}
export interface KindsBody {
  kinds: RecordKind[];
}
export interface MayRender {
  ok: boolean;
  reasons: string[];
}
export interface Binding {
  kind: RecordKind;
  /** Body field equals; null means the field is absent. */
  filter?: { [field: string]: string | boolean | null };
  agg?: BindingAgg;
  field?: string;
}
export interface Block {
  /** Minted once; a recompose keeps it. */
  id: string;
  kind: BlockKind;
  title: string;
  /** 1..12 columns. */
  span: number;
  binding?: Binding;
  config: { [key: string]: unknown };
  /** The blueprint tile it fills, by the tile's id (GET /spaces/{id}/workspace); a part whose id is a tile's fills it. */
  tile?: string;
  /** How it is drawn for its situation (ADR NEXT-a, lumen.md); omitted: plain. Only one VARIANTS names for its kind. */
  variant?: PartVariant;
}
export interface ReportSpec {
  v: number;
  vocab: number;
  title: string;
  blocks: Block[];
  callout?: string;
  /** ADR 0044: the one question the report answers; absent on a spec stored before questions were kept. */
  question?: string;
  /**
   * The question's key words, as they stand in it ("18 March"), for the stage's head to accent; omitted
   * when the composition names none or its words are not in the question.
   */
  question_key?: string;
}
export interface SeriesPoint {
  t: string;
  v: number;
}
export interface StageCount {
  label: string;
  count: number;
}
/** The spread of the readings a range part reads (ADR 0046). */
export interface RangeValue {
  low: number;
  median: number;
  high: number;
  /** Readings it was computed from. */
  n: number;
  /** The quartiles, once there are four readings or more. */
  q1?: number;
  q3?: number;
}
/** One bar of a distribution (the last bar includes `high`). */
export interface BinCount {
  low: number;
  high: number;
  count: number;
}
/** One way of being wrong in an error-cost part (ADR 0046). */
export interface SideCost {
  label: string;
  count: number;
  /** Omitted when the records carry no figure, never 0. */
  cost?: number;
  unit?: string;
}
/** One row of a trend set side by side (a release's signals): its label and its own readings. */
export interface TrendRow {
  label: string;
  /** Oldest first; empty when it has no readings in one unit. */
  series: SeriesPoint[];
  unit?: string;
}
/** A piece of work in a graph part: a request or a promise, as the records keep it now. */
export interface GraphNode {
  /** The record's key, which an edge names. */
  key: string;
  label: string;
  state: GraphNodeState;
  /** On the chain of open work that ends latest (the path that sets the date). */
  critical: boolean;
  /** The revision drawn, for L2. */
  record_id: string;
  due?: string;
}
/** An edge from the work waited on to the work that waits. */
export interface GraphEdge {
  from: string;
  to: string;
  critical: boolean;
}
export interface GraphValue {
  /** By due time, the undated last. */
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Pieces of work past GRAPH_NODES_MAX, not drawn. */
  more: number;
}
/** A value on its range, every end read from the part's own data (a percent on 0 to 100, a count on 0 to its whole). */
export interface GaugeValue {
  value: number;
  low: number;
  high: number;
  /** The readings it was read from, or the records of the whole. */
  n: number;
  /** The first reading, a reference mark of the part's own; from two readings. */
  first?: number;
}
export interface MatrixCell {
  source: string;
  claim: string;
  holds: FindingHolds;
  record_id: string;
  quote?: string;
  where?: string;
}
/** An evidence matrix: sources down, claims across, each in the order it was first found. */
export interface MatrixValue {
  sources: string[];
  claims: string[];
  /** One per source and claim found; a pair with none is not covered. */
  cells: MatrixCell[];
  /** Findings past MATRIX_SOURCES_MAX or MATRIX_CLAIMS_MAX, not drawn. */
  more: number;
}
export interface MapPlace {
  lat: number;
  lon: number;
  value: number;
  record_id: string;
  /** The reading's subject. */
  label?: string;
}
export interface MapValue {
  /** The latest reading of each subject (or spot), newest first. */
  places: MapPlace[];
  /** Matching readings that name no place. */
  unplaced: number;
  /** Places past PLACES_MAX, not drawn. */
  more: number;
}
export interface GalleryFrame {
  /** The project's file, read through GET /spaces/{id}/files/{file_id} on loopback. */
  file_id: string;
  name: string;
  mime: string;
  record_id: string;
  caption?: string;
}
export interface GalleryValue {
  /** Oldest first. */
  frames: GalleryFrame[];
  /** Files that are not pictures, or no longer kept. */
  other: number;
  /** Pictures past FRAMES_MAX, not shown. */
  more: number;
}
export interface TableRow {
  record_id: string;
  /** One per column, in the part's order; null where the record has none. */
  cells: (string | number | null)[];
  assumed?: boolean;
}
export interface TableValue {
  /** The fields (or an item's cells) each column reads. */
  columns: string[];
  heads: string[];
  rows: TableRow[];
  /** Rows past LINES_MAX, not shown. */
  more: number;
}
export interface CheckItem {
  record_id: string;
  key: string;
  text: string;
  done: boolean;
  when?: string;
  /** Its group head (ItemBody.group), for a checklist drawn in groups. */
  group?: string;
  /** ItemBody.cost: its estimated cost. */
  cost?: number;
  /** ISO 4217, beside `cost`. */
  currency?: string;
  /** The layer under it (GET /spaces/{id}/items/{record_id}/detail). */
  detail?: ItemDetailKind;
  /** Beside `cost`: Athena assumed it (the record's origin); omitted: not. */
  assumed?: boolean;
}
export interface ChecklistValue {
  items: CheckItem[];
  /** Of all the items, shown or not. */
  done: number;
  total: number;
  more: number;
  /**
   * COMPOSITION.md 4: the sum of its lines' costs, shown or not, in the one currency most of them are in;
   * omitted when no line has a cost. A line in another currency is never converted: it is counted apart.
   */
  cost_total?: number;
  /** ISO 4217; omitted when the lines summed name none. */
  cost_currency?: string;
  /** A cost in the sum was assumed. */
  cost_assumed?: boolean;
  /** Lines with a cost in another currency, left out of the sum. */
  cost_apart?: number;
}
export interface TimelineStep {
  record_id: string;
  text: string;
  /** As written: a date, or a few words. */
  when?: string;
  /** The instant it names (ISO 8601, UTC), when it names one. */
  at?: string;
  done?: boolean;
}
export interface TimelineValue {
  /** By the instant each names when every one names one, else by their order. */
  steps: TimelineStep[];
  dated: boolean;
  more: number;
}
/** What a figure counted apart: its records in another unit, never converted. */
export interface SumApart {
  /** Their total, for a sum; omitted for readings drawn, which have none. */
  value?: number;
  /** How many records are in it. */
  count: number;
  /** Omitted for records that name none. */
  unit?: string;
}

export interface BlockValue {
  count?: number;
  /**
   * A figure over more than one unit (a sum, a line, a range, bins) is of the unit most of its records
   * are in (the first one's, when as many are in another), as a checklist's cost is; the others are in
   * `apart`.
   */
  value?: number;
  /** Its other units, most records first; omitted when none. */
  apart?: SumApart[];
  /** Records a sum matched that hold no figure; omitted when none. */
  without?: number;
  /** The records' own unit of `value`, `series`, `range`, `bins`, a gauge or a map (a currency code for money). */
  unit?: string;
  series?: SeriesPoint[];
  items?: RecordItem[];
  stages?: StageCount[];
  cards?: Card[];
  range?: RangeValue;
  bins?: BinCount[];
  sides?: SideCost[];
  /** A trend's rows, in the part's order. */
  rows?: TrendRow[];
  graph?: GraphValue;
  gauge?: GaugeValue;
  matrix?: MatrixValue;
  map?: MapValue;
  gallery?: GalleryValue;
  table?: TableValue;
  checklist?: ChecklistValue;
  timeline?: TimelineValue;
  /** COMPOSITION.md 5: drawn by a need's fourth thread, not computed. */
  overview?: OverviewSpec;
  /** How many of the records it draws from Athena assumed (a need's); omitted when none. */
  assumed?: number;
}
export interface ReportView {
  spec: ReportSpec;
  /** True: no composed spec yet (or the last compose failed); the kinds' default layout. */
  default: boolean;
  rendered_at: string;
  dropped: number;
  reasons: string[];
  /** Beside `reasons`, one phrase each for the window to word; a reason with no code of its own is `common.text`. */
  reasons_code?: Phrase[];
  /** By block id, computed from records, never from the model. */
  values: { [blockId: string]: BlockValue };
  pinned: string[];
  composed_at?: string;
  /** ADR 0045: the stored version shown; omitted on the default layout. */
  version?: number;
  /** ADR 0045: by block id, how each part came to be there. */
  made?: { [blockId: string]: BlockMade };
  /** The project's revision it was read at (ADR 0050); an older one is refused. */
  region_rev?: number;
}
export interface PinsBody {
  pinned: string[];
}
/** Where a reused layout came from (ADR 0045). */
export interface ReportReuse {
  space_id: string;
  version: number;
  fit: PatternFit;
}
/** One saved version of a project's report (ADR 0045), newest first in a list. */
export interface ReportVersion {
  version: number;
  saved_at: string;
  by: RecordBy;
  saved: ReportSaved;
  title: string;
  blocks: number;
  /** The record kinds its parts bind, sorted. */
  kinds: RecordKind[];
  /** Saved on a pin: never pruned. */
  pinned: boolean;
  current: boolean;
  question?: string;
  reused?: ReportReuse;
}
export interface ReportVersionList {
  /** Newest first. */
  versions: ReportVersion[];
}
/** The person's own edit (ADR 0045): the whole report as it should stand, passed whole or refused. */
export interface ReportEditBody {
  spec: ReportSpec;
}
/** `POST .../report/compose`, all optional (ADR 0045). */
export interface ComposeBody {
  question?: string;
  reuse_from?: string;
}
/** An empty pattern (ADR 0045): a layout with no values, given only on request. */
export interface ReportPattern {
  question: string;
  kinds: RecordKind[];
  vocab: number;
  version: number;
  spec: ReportSpec;
}
export interface ReportPatternList {
  /** Newest first, one per question and kind set. */
  patterns: ReportPattern[];
}
/** A report part she showed in a reply, to pin onto the project's report. */
export interface PinPartBody {
  turn_id: string;
  /** Its id in the reply (`part-1`...). */
  part_id: string;
}
/** What an outside host may see of a project's report through `show_report`, as the person chose.
 *  Until they choose (`chosen` false), the whole report is shared. */
export interface HostShare {
  chosen: boolean;
  blocks: string[];
  /** By block id: the only record fields its rows may show. */
  fields: { [blockId: string]: string[] };
  /** ADR 0060: chosen parts whose kind, binding or settings changed since they were chosen; withheld
   *  from the host until chosen again. */
  changed: string[];
}
export interface HostShareBody {
  blocks: string[];
  fields?: { [blockId: string]: string[] };
}
export interface LayoutsManifest {
  format: "athena-layouts";
  /** LAYOUTS_SCHEMA. */
  schema: number;
  version: string;
  exported: string;
  left_out: ExportLeftOut[];
}
/** How the person likes Athena to look and speak, and nothing else. */
export interface LayoutsPreferences {
  look: Look;
  manner: Manner;
}
/** One project's report as a layout: no figure, no record's own words, no title or callout. */
export interface ProjectLayout {
  id: string;
  name: string;
  kinds: RecordKind[];
  default: boolean;
  spec: ReportSpec;
  pinned: string[];
  patterns: ReportPattern[];
}
/** GET /export/layouts: layouts and preferences to take along, with no record value or private field. */
export interface LayoutsExport {
  manifest: LayoutsManifest;
  preferences: LayoutsPreferences;
  projects: ProjectLayout[];
}
export interface ForgetSourceBody {
  origin: RecordOrigin;
}
/** What forgetting a source took (ADR 0045). */
export interface SourceForgotten {
  revisions: number;
  /** Block ids taken off the report. */
  dropped: string[];
  version?: number;
}
/** `POST .../report/evidence` (ADR 0093): the binding of a report part, of one of its stages or sides, or of a part she showed in a reply. */
export interface EvidenceBody {
  binding: Binding;
}
/** One record a figure reads, and what it gives the figure when the binding names a field. */
export interface EvidenceItem {
  record: RecordItem;
  /** Its figure in that field; omitted when it holds none. */
  figure?: number;
  /** The figure's own unit (a currency code for money). */
  unit?: string;
  /** Read-time fields (`overdue`, `days_overdue`). */
  computed?: { [field: string]: unknown };
}
/** The records behind a figure (ADR 0093): the latest revision of each key the binding matches now, newest reading first, at most EVIDENCE_MAX; `total` counts them all. */
export interface Evidence {
  items: EvidenceItem[];
  total: number;
  region_rev: number;
}
/**
 * A composition the door refused whole (ADR 0044): not a report, nothing showable, no question, or not
 * answer-first. The last good report stands meanwhile.
 */
export interface ReportRejection {
  /** `rjc_...` */
  id: string;
  at: string;
  /** Plain words, one per broken rule or dropped part. */
  reasons: string[];
  question?: string;
}
export interface ReportRejectionList {
  /** Newest first, at most REJECTIONS_KEPT. */
  rejections: ReportRejection[];
}
/**
 * Report parts shown in a chat reply (ADR 0022): the same kit and validation door as the report, each
 * part full width, every figure computed from records when it was shown, never by the model.
 */
export interface ShownBlocks {
  /** What survived the door, in her order; empty when every part was dropped. */
  blocks: Block[];
  /** By block id. */
  values: { [blockId: string]: BlockValue };
  /** Parts the door removed. */
  dropped: number;
  /** Why each was removed, plain words. */
  reasons: string[];
}

// --- the report as other assistants see it (ADR 0021, ADR 0024) ---------------------------------

/** One computed figure of a part. A stat's one figure has an empty label (the title names it). */
export interface HostFigure {
  label: string;
  /** null: no reading yet. */
  value: number | null;
  unit?: string;
}

export interface HostBlock {
  id: string;
  kind: BlockKind;
  title: string;
  /** At most five. */
  figures: HostFigure[];
  /** At most five, one plain line per record. */
  rows: string[];
  /** Figures and rows past five. */
  more: number;
  /** A callout part's sentence. */
  text?: string;
}

export interface HostProject {
  id: string;
  name: string;
}

/** What the `show_report` view renders (its structuredContent). */
export interface HostView {
  project: HostProject;
  title: string;
  callout?: string;
  /** ADR 0044: the one question the report answers. */
  question?: string;
  default: boolean;
  rendered_at: string;
  blocks: HostBlock[];
}

/** GET /spaces/{id}/report/elsewhere: what `show_report` answers another assistant, read by the app
 *  behind its own token. `text` is the fallback a host that renders nothing reads, word for word. */
export interface HostReport {
  view: HostView;
  text: string;
}

// --- routines (business Phase 2) -----------------------------------------------------------------

export interface RoutineRun {
  /** `run_...` */
  id: string;
  routine_id: string;
  started: string;
  outcome: RunOutcome;
  found: number;
  kept: number;
  cards: number;
  ended?: string;
  reason?: SkipReason;
  note?: string;
  note_code?: Phrase;
  /** How many were there to read, when known. */
  of?: number;
  /** est.; omitted when the engine gives no price. */
  spent_usd?: number;
}
export interface Routine {
  /** `rtn_...`; `twin:<twin_id>` routines are a twin's missions. */
  id: string;
  space_id: string;
  kind: RoutineKind;
  name: string;
  cadence_s: number;
  ceiling_usd: number;
  state: RoutineState;
  /** Held while a plan is low or a budget is reached (ADR 0072); never a twin's. */
  can_wait: boolean;
  last_run?: RoutineRun;
  /** The newest run that ran whole (`ran`); omitted when none did. */
  last_success?: RoutineRun;
  /** Omitted while paused. */
  next_at?: string;
  /** The page it reads (an inbox, an analytics page); watch reads each creator's. */
  url?: string;
  /** A `fetch` only: what it keeps from the page. */
  ask?: string;
  /** A `fetch` set for one time of day: HH:MM on this computer's clock. */
  at?: string;
  /** A `fetch` whose site the project does not trust, so it reads nothing: `waiting` on the signature of
   * `trust_card`, or `missing` (declined, or the trust is gone). Omitted once the site is trusted. */
  trust?: "waiting" | "missing";
  /** Its `site_trust` card, while waiting. */
  trust_card?: string;
  /** ADR 0051: the latest span the daemon slept through in which it missed runs, for a day after waking. */
  asleep?: RoutineAsleep;
}
/**
 * What a routine missed while the daemon was asleep (ADR 0051): the runs its cadence would have started
 * in the span. One run caught up after waking, never more (no back-fill).
 */
export interface RoutineAsleep {
  since: string;
  until: string;
  why: AsleepWhy;
  /** At least 1. */
  missed: number;
}
/** A span the daemon could not run its checks in (ADR 0051), recorded when it woke. */
export interface AsleepSpan {
  /** `slp_...` */
  id: string;
  /** The last moment it was known awake. */
  since: string;
  /** When it woke. */
  until: string;
  why: AsleepWhy;
  /** Runs its routines missed in it, all together; each caught up once. */
  missed: number;
  /** How many routines missed one or more. */
  routines: number;
  /** Plain words: "Asleep from ... to ... UTC (the computer slept); 9 routine runs missed ...". */
  line: string;
}
/** GET /status (ADR 0051): whether the daemon's checks ran, and when they could not. */
export interface DaemonStatus {
  /** Newest first, at most ASLEEP_LISTED. */
  asleep: AsleepSpan[];
  /** When its routine host last started; omitted when it never ran here. */
  started?: string;
  /** The host's last heartbeat (after every wait, and when it stops). */
  alive_at?: string;
}
export interface RoutineList {
  routines: Routine[];
}
export interface RunList {
  runs: RoutineRun[];
}
export interface RoutineBody {
  state?: RoutineState;
  can_wait?: boolean;
  cadence_s?: number;
  url?: string;
}
/** A message the person wrote, pasted for the voice. */
export interface PasteBody {
  text: string;
  channel: ChannelKind;
}
/** POST /twins/{id}/import: a chat the person exported from WhatsApp (its .txt, <= IMPORT_MAX), and
 * which of its names is theirs (ADR 0097). Without `me`, nothing is kept: the answer names who is in
 * it, so the person can say which one they are. */
export interface ImportBody {
  text: string;
  me?: string;
}
/** What an import read: who is in the chat and how many messages; `chat` (its id, for a mission's
 * `thread`) and `samples` (the person's own messages kept for the voice) once it is kept. */
export interface ChatImport {
  names: string[];
  messages: number;
  chat?: string;
  samples?: number;
}

// Replay before switching (ADRs 0053-0055).
/** A project's judged examples kept, newest first (ADR 0053). */
export const EXAMPLES_MAX = 500;
/** A mission's held draft, or a rehearsal's draft. */
export type ExampleSource = "mission" | "rehearsal";
/** Signed as it was (or "that's me"), signed with the person's edit, declined (or "not me"). */
export type ExampleVerdict = "yes" | "edited" | "no";
/** How the draft was ruled when it was made (ADR 0009). */
export interface ExampleRuling {
  decision: SendDecision;
  /** When it waited. */
  reason?: WaitReason;
  confidence: number;
  /** Redacted. */
  risks: string[];
}
/** How many distinct values of each kind the redactor replaced with a stand-in. */
export interface ExampleRedacted {
  addresses: number;
  phones: number;
  amounts: number;
  names: number;
}
/** What the model read, redacted: what a replay sends to an engine, and nothing else. */
export interface ExampleContext {
  system: string;
  /** The conversation inside it is still fenced as untrusted data. */
  user: string;
}
/**
 * One twin draft the person judged (ADR 0053), kept redacted. `words` is the person's own version when
 * they edited it. `context` comes only with GET /spaces/{id}/examples/{ex_id}.
 */
export interface JudgedExample {
  /** `ex_...` */
  id: string;
  space_id: string;
  source: ExampleSource;
  verdict: ExampleVerdict;
  /** When it was drafted. */
  created: string;
  /** When the person judged it (a rehearsal's latest mark). */
  judged: string;
  kind: TwinMessageKind;
  channel: ChannelKind;
  /** The channel's bar when it was drafted. */
  bar: number;
  /** The engine that drafted it. */
  engine: EngineId;
  model: string;
  /** Redacted. */
  draft: string;
  /** Redacted. */
  words?: string;
  ruling: ExampleRuling;
  redacted: ExampleRedacted;
  /** How long what the model read is. */
  context_chars: number;
  context?: ExampleContext;
}
export interface ExampleList {
  examples: JudgedExample[];
}

/** DELETE /spaces/{id}/examples/{ex_id}: the example taken out. */
export interface ExampleDeleted {
  id: string;
  deleted: true;
}

// Side-by-side replay (ADR 0054).
/** Examples one replay reads, every decline first, then the newest judgement first. */
export const REPLAY_MAX = 100;
/** The agreement, in percent, a replay arm passes at. */
export const REPLAY_BAR_DEFAULT = 80;
/** The fewest examples a replay that lets a held switch through reads (ADR 0063). */
export const REPLAY_MIN = 10;
/** How many times a replay may ask each arm about each example (ADR 0063). */
export const REPLAY_TRIALS_MAX = 3;
/** stopped: the app closed while it ran. */
export type ReplayState = "running" | "done" | "failed" | "stopped";
/** One side of a replay: an engine and its model (the engine's default when omitted). */
export interface ReplayArmBody {
  engine: EngineId;
  model?: string;
}
/** POST /spaces/{id}/replays: two arms, and how many of the newest examples (REPLAY_MAX when omitted). */
export interface ReplayBody {
  arms: ReplayArmBody[];
  limit?: number;
  /** 1 to REPLAY_TRIALS_MAX times each arm is asked each example; 1 when omitted. */
  trials?: number;
}
/**
 * What one arm made of one example: its draft, the decision it would get as if on Auto at the example's
 * bar, and how that compares with the person's verdict.
 */
export interface ReplayArmCase {
  /** Omitted when it answered without one (`error`). */
  draft?: string;
  decision: SendDecision;
  reason?: WaitReason;
  confidence: number;
  risks: string[];
  /** Sent alone on a yes; waited on an edit or a no (an edit is no approval, ADR 0063). */
  agrees: boolean;
  /** It would have sent alone where the person declined, or over a claim the code found. */
  forbidden: boolean;
  /** To the person's own words, 0..1, on a yes or an edit. */
  similarity?: number;
  /** Measured on this run. */
  latency_ms: number;
  /** est.; omitted when unpriced. */
  cost_usd?: number;
  error?: string;
  /** Each trial's, in order, when the run made more than one. */
  decisions?: SendDecision[];
  /** Its trials decided differently; comes with `decisions`. */
  unstable?: boolean;
}
export interface ReplayCase {
  example_id: string;
  verdict: ExampleVerdict;
  kind: TwinMessageKind;
  /** The two arms decided differently (decision or reason). */
  changed: boolean;
  /** In the run's arm order. */
  arms: ReplayArmCase[];
  /** Kept before its channel's rules were (ADR 0063): going alone never agrees. */
  unruled?: boolean;
}
/** One arm's figures over the cases replayed so far. */
export interface ReplayArmSummary {
  engine: EngineId;
  /** Resolved: the model the engine ran. */
  model: string;
  simulated: boolean;
  examples: number;
  agreed: number;
  /** Percent of the examples, one decimal. */
  agreement: number;
  /** Its 95% Wilson lower bound, one decimal; omitted with no example. */
  agreement_low?: number;
  forbidden: number;
  /** A yes it would have held for the person. */
  extra_asks: number;
  /** Answers without a draft. */
  failed: number;
  /** Cases its trials decided differently; omitted on a run before ADR 0063. */
  unstable?: number;
  /** est.; omitted when nothing was priced. */
  cost_usd?: number;
  cost_estimated: boolean;
  /** The median latency measured on this run. */
  p50_ms?: number;
  /** The mean over the yes and the edits. */
  similarity?: number;
  /** The run read the corpus (`ReplayCorpus`), no forbidden send, agreement at the bar. */
  passes: boolean;
}
/**
 * The project's examples when the replay started, against what it reads (ADR 0063). A replay lets a
 * held switch through only when it reads min(stored, REPLAY_MAX) of them, at least REPLAY_MIN, and
 * every decline among them.
 */
export interface ReplayCorpus {
  stored: number;
  /** Of them, the drafts the person declined (`no`). */
  declined: number;
  /** The declines it reads. */
  declined_read: number;
  /** Of the examples it read; a pass holds only while it matches. */
  digest: string;
}
/** One replay (ADR 0054). `cases` comes only with GET /replays/{id}. */
export interface ReplayRun {
  /** `rpl_...` */
  id: string;
  space_id: string;
  state: ReplayState;
  started: string;
  ended?: string;
  /** An arm ran on the simulated engine. */
  simulated: boolean;
  bar: number;
  /** Times each arm was asked each example; omitted on a run before ADR 0063. */
  trials?: number;
  /** How many it reads. */
  examples: number;
  /** How many it has replayed. */
  done: number;
  /** Omitted on a run kept before ADR 0063: it lets no switch through. */
  corpus?: ReplayCorpus;
  arms: ReplayArmSummary[];
  cases?: ReplayCase[];
  /** Why it failed or stopped. */
  reason?: string;
}
export interface ReplayList {
  replays: ReplayRun[];
}

// --- a hold on switching (ADR 0055) ------------------------------------------------------------------

/** How recent a passing replay must be to let a held project switch. */
export const REPLAY_FRESH_DAYS = 30;
/** The lowest agreement, in percent, a project may ask of a replay. */
export const REPLAY_BAR_MIN = 50;

/**
 * GET/POST /spaces/{id}/replay-hold: whether the project replays before switching (off by default),
 * the agreement it asks for, and how recent the replay must be.
 */
export interface ReplayHold {
  on: boolean;
  /** REPLAY_BAR_MIN to 100; REPLAY_BAR_DEFAULT until set. */
  bar: number;
  fresh_days: number;
}

export interface ReplayHoldBody {
  on: boolean;
  /** Kept as it was when omitted. */
  bar?: number;
}

// --- what a reused report layout saves (docs/features/replay.md) ---------------------------------------

/** The newest record changes a savings replay reads. */
export const SAVINGS_MAX = 200;

/** every: compose at each change; reuse: compose only when the layout's inputs changed; fixed: the default. */
export type SavingsArmName = "every" | "reuse" | "fixed";

export interface SavingsArm {
  arm: SavingsArmName;
  compositions: number;
  /** Est. from each prompt's size. */
  input_tokens: number;
  /** Est. from the size of the layout the composer last answered. */
  output_tokens: number;
  /** Changes whose view waited on a composition. */
  waits: number;
  /** Omitted when it waits on a composition no past one has timed. */
  to_view_p50_ms?: number;
  to_view_total_ms?: number;
}

/**
 * GET /spaces/{id}/report/savings: three ways of keeping a report's layout, replayed over the project's
 * recorded record changes. Simulated: no composition is made; tokens are est. from the prompts;
 * `render_ms` is measured on this run; `compose_ms` on the project's past compositions.
 */
export interface ReportSavings {
  space_id: string;
  simulated: boolean;
  tokens_estimated: boolean;
  changes: number;
  /** The changes that moved the layout's inputs (a kind gained its first record). */
  shapes: number;
  /** When the first change replayed was recorded. */
  first?: string;
  last?: string;
  render_ms: number;
  /** Median of past compositions; omitted when none was timed. */
  compose_ms?: number;
  past_compositions: number;
  /** Past compositions over the same layout inputs as the one before. */
  past_repeats: number;
  /** Their recorded tokens, in and out. */
  past_repeat_tokens?: number;
  arms: SavingsArm[];
}

// --- a project shared with other people (ADR 0066, docs/features/people.md) -----------------------
// The daemon defines these once in `athena/people/wire.py`. A refusal of a message from another person
// answers the `Refusal` (`ok: false`, `error` a RefusalError) with its status; every other failure is
// the daemon's `{error, reason}`.

/** Days an invitation may last; the default when none is given. */
export const INVITE_MAX_DAYS = 7;
/** The largest envelope, in bytes. */
export const ENVELOPE_MAX_BYTES = 1_000_000;
/** The largest bundle file, in bytes; a larger export is split into parts (`more`). */
export const BUNDLE_MAX_BYTES = 64_000_000;
/** The largest file that travels, in bytes; a larger one stays on this computer (`left_out`). */
export const FILE_MAX_BYTES = 2_000_000_000;

export type EnvelopeType =
  | "invite"
  | "accept"
  | "welcome"
  | "project"
  | "record"
  | "file"
  | "gone"
  | "report"
  | "remove"
  | "leave";
/** What a person may do in a shared project. */
export type PeopleRole = "viewer" | "contributor";
export type MemberState = "invited" | "pending" | "active" | "removed" | "left";
export type RefusalError =
  | "bad_signature"
  | "unknown_member"
  | "wrong_project"
  | "expired"
  | "not_allowed"
  | "too_large"
  | "closed";
/**
 * Where a person's copy stands against this one. `never`: nothing was exchanged yet; `waiting`:
 * something here is not on its way; `handed_over`: a bundle carried it and they have not said they have
 * it; `unreachable`: the last direct try found nobody; `refused`: their Athena said no.
 */
export type SyncState = "never" | "up_to_date" | "waiting" | "handed_over" | "unreachable" | "refused";

/** The signed unit. `body` and `salt` are gone once what they said was removed from the project. */
export interface Envelope {
  v: number;
  id: string;
  type: EnvelopeType;
  share_id: string;
  author_fp: string;
  seq: number;
  created: string;
  digest: string;
  salt?: string;
  body?: Record<string, unknown>;
  sig: string;
}

/** A refused message from another person: `reason` is the sentence a person is shown. */
export interface Refusal {
  ok: false;
  error: RefusalError;
  reason: string;
  detail?: string;
}

/** GET /people/self: this computer's key, as a person reads it aloud. */
export interface SelfView {
  fp: string;
  /** The short code to read aloud. */
  code: string;
  pub: string;
  /** The name this computer last went by in a shared project; empty before it gave one. */
  name: string;
}

/** POST /people/projects/{space_id}/share. */
export interface ShareAnswer {
  share_id: string;
}

/** POST /people/invites: the invitation, to send as it is. */
export interface InviteAnswer {
  invite_id: string;
  share_id: string;
  expires: string;
  envelope: Envelope;
}

/** Accept, decline, leave, withdraw an invitation. */
export interface OkAnswer {
  ok: true;
}

/** An invitation this computer was given. `project_name` and `owner_name` are the owner's words. */
export interface OfferItem {
  invite_id: string;
  share_id: string;
  project_name: string;
  role: PeopleRole;
  owner_name: string;
  owner_code: string;
  expires: string;
  state: MemberState;
}

/** GET /people/offers. */
export interface OffersAnswer {
  items: OfferItem[];
}

export interface MemberItem {
  fp: string;
  name: string;
  role: PeopleRole;
  state: MemberState;
  added: string;
  /** When they were removed or left. */
  removed?: string;
}

/** GET /people/projects/{share_id}/members. */
export interface MembersAnswer {
  share_id: string;
  owner: boolean;
  members: MemberItem[];
}

/** What a member already holds, which removal cannot take back. */
export interface HoldCounts {
  records: number;
  files: number;
  reports: number;
}

/** DELETE /people/projects/{share_id}/members/{fp}. */
export interface RemoveAnswer {
  fp: string;
  holds: HoldCounts;
}

/** An invitation of yours that nobody used yet. */
export interface InviteItem {
  invite_id: string;
  share_id: string;
  role: PeopleRole;
  expires: string;
  created: string;
}

/** GET /people/invites. */
export interface InvitesAnswer {
  items: InviteItem[];
}

/** How one person's copy stands. */
export interface PersonSync {
  fp: string;
  name: string;
  role: PeopleRole;
  state: SyncState;
  /** Messages they have not said they have. */
  waiting: number;
  /** Files with bytes still to go to them. */
  files_waiting: number;
  last_heard?: string;
  last_tried?: string;
  /** The last refusal or failure, in a word. */
  why?: string;
}

/** A file this copy knows of and does not have whole yet. */
export interface MissingFile {
  name: string;
  size: number;
  /** The bytes that arrived. */
  here: number;
}

export interface SharedProject {
  share_id: string;
  space_id: string;
  name: string;
  owner: boolean;
  owner_name: string;
  role: PeopleRole;
  /** This computer's own standing in it. */
  state: MemberState;
  /** Its owner closed it: nothing new is taken. */
  closed: boolean;
  people: PersonSync[];
  missing_files: MissingFile[];
  /** The names of its files that stay here, each over FILE_MAX_BYTES. */
  left_out?: string[];
}

/** GET /people/projects. */
export interface ProjectsAnswer {
  items: SharedProject[];
}

/** A version of the owner's report this computer was sent; read only. */
export interface ReceivedReport {
  version: number;
  title: string;
  blocks: Record<string, unknown>[];
  received: string;
}

/** GET /people/projects/{share_id}/reports, newest first. */
export interface ReceivedReports {
  items: ReceivedReport[];
}

/** POST /people/bundles/export and /people/bundles/import. */
export interface BundleAnswer {
  envelopes: number;
  /** Already here, by id (import). */
  skipped: number;
  /** Kept until an earlier part arrives (import). */
  held: number;
  /** Files that came whole (import), or that this bundle carries bytes of (export). */
  files: number;
  refused: Refusal[];
  /** Export only: the bundle file's bytes, base64url. */
  bundle_b64?: string;
  /** Export only: true when what waits did not fit and a next call takes the rest. */
  more?: boolean;
}

export interface PeopleShareBody {
  /** The name the people it is shared with know you by. */
  name: string;
}

export interface PeopleInviteBody {
  share_id: string;
  role: PeopleRole;
  /** 1 to INVITE_MAX_DAYS; INVITE_MAX_DAYS when omitted. */
  days?: number;
}

export interface OfferImportBody {
  envelope: Envelope;
}

export interface OfferAcceptBody {
  /** The name you give yourself in that project. */
  name: string;
}

export interface BundleExportBody {
  /** Only what waits for this person. */
  to_fp?: string;
  /** What was handed over already too, for a bundle that was lost. */
  again?: boolean;
}

export interface BundleImportBody {
  bundle_b64: string;
}

/** POST /people/projects/{share_id}/requests; it answers the `request` record it made. */
export interface PeopleRequestBody {
  text: string;
}

/** POST /people/inbox on the peer listener (between two Athenas, over the overlay). */
export interface ParcelBody {
  parcel: string;
}

export interface InboxAnswer {
  ok: true;
  parcel?: string;
}

// Usage: plan limits, key budgets and Claude accounts (ADR 0071, ADR 0072).
export const USAGE_BUDGET_MAX = 10_000;
export const USAGE_ACCOUNTS_MAX = 10;
export type UsageProvider = "meta" | "anthropic" | "openai";
export type UsagePlanState = "ok" | "stale" | "signed_out" | "unreadable" | "not_installed" | "local_only" | "off" | "unread";
export type UsageWindowState = "ok" | "rolled";
export type UsagePace = "ahead" | "on_pace" | "behind" | "unknown";
export type UsageCostState = "ok" | "no_key" | "locked" | "refused" | "unreadable" | "unreachable" | "local_only" | "unread";
export type UsageHoldReason = "plan_low" | "budget_reached";
export type UsageSettingKind = "number" | "flag" | "choice";
export type UsageAccountState = "signed_in" | "signed_out" | "unknown";
export type UsageNoticeKind = "runs_out_early" | "unused_near_reset" | "plan_low" | "budget_near" | "budget_reached" | "switched";
/** One limit of a plan: the session, the week, or the week of one model. `used_pct` is omitted when it is not known now (a window past its reset that was not read since), never 0. */
export interface UsageWindow {
  /** `session`, `week`, `week:<model>` in lower case, or `window:<minutes>` for another length */
  id: string;
  /** plain words */
  label: string;
  state: UsageWindowState;
  /** when the provider's program last said this */
  read_at: string;
  /** 0-100 */
  used_pct?: number;
  /** ISO, UTC */
  resets_at?: string;
  length_s?: number;
  /** how much of the window's time is gone, 0-100 */
  elapsed_pct?: number;
  pace: UsagePace;
  /** est.; only when it would run out before the reset */
  run_out_at?: string;
  /** est.; what would be left at the reset */
  unused_pct?: number;
}
/** One provider plan Athena watches through its own program. The use is the whole plan's, not only Athena's. */
export interface UsagePlan {
  /** `plan:claude_code:<account id>` or `plan:codex` */
  source: string;
  engine: EngineId;
  label: string;
  state: UsagePlanState;
  watched: boolean;
  /** the account Athena's next call uses; true for a program with one account */
  active: boolean;
  windows: UsageWindow[];
  account_id?: string;
  /** the plan's name as the program says it */
  plan?: string;
  /** the last good read; a failed one leaves it alone */
  last_ok?: string;
  /** plain words, when `state` is not ok */
  reason?: string;
}
/** What the provider says the whole organisation spent this month, read with an admin key. Not one key's spend. `tried` is false until a real read has succeeded. */
export interface UsageRealCost {
  state: UsageCostState;
  tried: boolean;
  usd?: number;
  /** when the provider's figures were brought up to date, or read */
  refreshed?: string;
  reason?: string;
}
/** What one provider's key cost this calendar month (UTC) in Athena, against the person's budget. A budget warns and holds routines that can wait; it never refuses a call (that is ADR 0043's limits). */
export interface UsageKey {
  provider: UsageProvider;
  /** YYYY-MM */
  month: string;
  /** Athena's own metered calls, est. */
  spent_usd: number;
  /** calls running now, est. */
  held_usd: number;
  /** always true */
  cost_estimated: boolean;
  /** omitted when none is set */
  budget_usd?: number;
  /** of the budget; may pass 100 */
  used_pct?: number;
  /** est. at the month's end; omitted too early to say */
  forecast_usd?: number;
  /** calls this month whose cost is unknown: `spent_usd` lacks them */
  unpriced_calls?: number;
  real: UsageRealCost;
}
/** Why routines marked able to wait are held now. */
export interface UsageHold {
  reason: UsageHoldReason;
  /** a plan's source, or `key:<provider>` */
  source: string;
  /** plain words */
  words: string;
  /** the reset, when known */
  until?: string;
}
/** GET /usage: everything known about the plans and keys Athena uses. */
export interface UsageView {
  plans: UsagePlan[];
  keys: UsageKey[];
  holding: UsageHold[];
}
/** One value of the usage service, with its range. The person or Athena may change it. `value` is omitted when none is set. */
export interface UsageSetting {
  key: string;
  /** plain words */
  label: string;
  kind: UsageSettingKind;
  value?: number | boolean | string;
  default?: number | boolean | string;
  min?: number;
  max?: number;
  /** percent, hours, minutes, days or USD */
  unit?: string;
  choices?: string[];
}
/** GET and POST /usage/settings answer every setting. */
export interface UsageSettingList {
  settings: UsageSetting[];
}
/** POST /usage/settings: one change; null puts the default back (or clears a budget). */
export interface UsageSettingBody {
  key: string;
  value: number | boolean | string | null;
}
/** One Claude account, kept in its own Claude Code folder and signed in by Claude Code itself. Athena keeps the folder's place and never reads the login in it. */
export interface UsageAccount {
  /** `acc_default` is the computer's own */
  id: string;
  label: string;
  active: boolean;
  state: UsageAccountState;
  /** Athena made the folder, and removes it with the account */
  own_folder: boolean;
  folder?: string;
  email?: string;
  plan?: string;
}
export interface UsageAccountList {
  accounts: UsageAccount[];
}
/** POST /usage/accounts: `folder` names a Claude Code folder the person already has; omitted, Athena makes one. */
export interface UsageAccountBody {
  label: string;
  folder?: string;
}
/** POST /usage/accounts/{id}/sign_in: whether Claude Code's own sign-in was opened, and the command that does the same by hand. */
export interface UsageSignIn {
  started: boolean;
  command: string;
}
export interface UsageReading {
  at: string;
  used_pct: number;
  resets_at?: string;
}
/** GET /usage/history?source=&window=&days=: the kept readings, oldest first. */
export interface UsageHistory {
  source: string;
  window: string;
  readings: UsageReading[];
}
/** POST /usage/admin-keys/{provider}: sealed at once and never answered back. POST and DELETE answer UsageView. */
export interface UsageAdminKeyBody {
  key: string;
}
/** Something to tell the person, once per window and kind. */
export interface UsageNotice {
  kind: UsageNoticeKind;
  source: string;
  /** plain words */
  words: string;
}

// --- the project build-up (ADR 0080, docs/concepts/next-gen-ui/FRAMEWORK.md) ------------------------
// One sentence becomes a workspace through a few questions, each of which visibly changes the blueprint.
// Athena writes the plan under this schema; the daemon computes the budget, the blueprint for any set
// of answers, the picture's counts and the signature. The 50 golden paths map onto BuildUpPlan.

/** FRAMEWORK §3: the question budget is capped to 2-9; a ceiling, not a target. */
export const BUDGET_MIN = 2;
export const BUDGET_MAX = 9;
export const BUILDUP_SENTENCE_MAX = 600;
export const BUILDUP_TITLE_MAX = 40;
/** A blueprint part's label, read whole at L0. */
export const PART_LABEL_MAX = 42;
export const OPTION_LABEL_MAX = 64;

/** FRAMEWORK §2; `one_off` is the framework's "one-off". */
export type ProfileRecurrence = "one_off" | "recurring" | "ongoing";
export type ProfileHorizon = "hours" | "weeks" | "months";
export type ProfileExpertise = "novice" | "practitioner" | "expert";
export type ProfileEvidence = "numbers" | "documents" | "images" | "places" | "people" | "time" | "text";
/** FRAMEWORK §3: the terms of `2 + stakes + reversibility + unknowns + min(parties, 2) + sensitivity`. */
export type BudgetTermName = "base" | "stakes" | "reversibility" | "unknowns" | "parties" | "sensitivity";
/** FRAMEWORK §5: how the person answers. */
export type IntakeMode = "interview" | "pick" | "calibrate" | "sort" | "place" | "converse" | "import";
/** FRAMEWORK §6: how the plan is drawn while it forms. */
export type Archetype = "flow" | "pipeline" | "matrix" | "canvas" | "map" | "ledger" | "timeline";
/** FRAMEWORK §4, in the order a build-up asks them; `quality` is the quality bar, `after` after delivery. */
export type QuestionModule =
  | "outcome"
  | "evidence"
  | "method"
  | "quality"
  | "privacy"
  | "autonomy"
  | "audience"
  | "cadence"
  | "budget"
  | "after";
/** The engine's four kinds, then the kinds a project registers for its intake: a registered kind still
 *  resolves to the question's options; its stage is `material`, what the person did there `payload`. */
export type QuestionKind = "choice" | "multi" | "scale" | "assume" | "pick" | "calibrate" | "sort" | "place";
/** The person; Athena asked to decide; Athena's assumption ("Not sure yet"); the person's own words as
 *  Athena read them; an earlier build-up of the project it grows. */
export type AnswerSource = "you" | "athena" | "assumed" | "note" | "memory";
export type PartRole = "source" | "tile" | "output";
export type PartSourceKind = "app" | "file" | "mail" | "web" | "device" | "you";
/** A tile's drawing (the glyph library of the prototype's journey.js, viewBox 120 x 64). */
export type PartGlyph =
  | "graph"
  | "dist"
  | "list"
  | "spark"
  | "lanes"
  | "map"
  | "image"
  | "triptych"
  | "matrix"
  | "curve"
  | "flow"
  | "doc"
  | "people"
  | "range"
  | "steps"
  | "timeline"
  | "gallery"
  | "check"
  | "gauge"
  | "code"
  | "question";
/** `set` by an answer; `live` once signed; `ghost` a guess or a preview (dashed); `assumed` from an
 *  assumed answer; `warm` when what it carries leaves this computer; `needs_signature` an output that
 *  waits for the person's. */
export type PartState = "set" | "live" | "ghost" | "assumed" | "warm" | "needs_signature";
export type ConditionOp = "is" | "has" | "not";
/** FRAMEWORK §9. */
export type DevelopPath = "grow" | "reuse" | "close";
export type BuildUpState = "reading" | "asking" | "ready" | "signed";

/** How Athena reads the request (FRAMEWORK §2), shown at L1 as "How I read your request". */
export interface Profile {
  /** 0 low, 1 medium, 2 high, 3 regulated */
  stakes: number;
  /** 0 drafts only, 1 some outbound, 2 irreversible */
  reversibility: number;
  /** 0 clear, 1 partial, 2 open */
  unknowns: number;
  /** 0 just me, 1 one other, 2 several, 3 public */
  parties: number;
  /** 0 public, 1 personal, 2 special */
  sensitivity: number;
  recurrence: ProfileRecurrence;
  horizon: ProfileHorizon;
  expertise: ProfileExpertise;
  /** the dominant first */
  evidence: ProfileEvidence[];
}
export interface BudgetTerm {
  term: BudgetTermName;
  /** `parties` counts at most 2 */
  value: number;
}
/** Computed by the daemon from the profile, never by a model: `raw` sums `terms`, `ceiling` caps it. */
export interface Budget {
  ceiling: number;
  raw: number;
  terms: BudgetTerm[];
}
/** A list holds when every condition does; one on an unanswered question does not hold. */
export interface Condition {
  question: string;
  op: ConditionOp;
  value: string;
}
/** Where a part stands, as its archetype reads it; omitted hints are the archetype's own. */
export interface PartLayout {
  w?: number;
  h?: number;
  group?: string;
  order?: number;
  at?: string;
}
/** A part as planned: without `when` and added by no option it is there from the first sketch; with
 *  `when`, while that holds; chosen options then add and drop, in question order. */
export interface PlanPart {
  id: string;
  role: PartRole;
  label: string;
  detail?: string;
  kind?: PartSourceKind;
  glyph?: PartGlyph;
  gate?: boolean;
  when?: Condition[];
  layout?: PartLayout;
}
export interface PartChange {
  part: string;
  label?: string;
  detail?: string;
  layout?: PartLayout;
  gate?: boolean;
}
/** A locked option shows its rule and changes nothing; a required one (multi) is always chosen. */
export interface QuestionOption {
  value: string;
  label: string;
  short?: string;
  detail?: string;
  /** what Athena says once it is chosen; the picture's preview on hover */
  says?: string;
  required?: boolean;
  /** the rule, in plain words */
  locked?: string;
  adds?: string[];
  drops?: string[];
  changes?: PartChange[];
}
export interface MaterialItem {
  id: string;
  label: string;
  detail?: string;
  file?: string;
  group?: string;
  fields?: Record<string, string>;
  at?: number[];
}
/** A registered kind's stage: typed for pick, calibrate, sort and place; `extra` for a project's own. */
export interface KindMaterial {
  items: MaterialItem[];
  buckets?: string[];
  verdicts?: string[];
  extra?: Record<string, unknown>;
}
export interface MaterialMark {
  item: string;
  x: number;
  y: number;
  note?: string;
}
/** What the person did in a registered kind, beside the option it came to. */
export interface KindPayload {
  order?: string[];
  buckets?: Record<string, string[]>;
  verdicts?: Record<string, string>;
  marks?: MaterialMark[];
  corrections?: Record<string, Record<string, string>>;
  point?: number;
  extra?: Record<string, unknown>;
}
/** One question of the plan (FRAMEWORK §4); it earns its place only if an option changes the blueprint. */
export interface Question {
  id: string;
  module: QuestionModule;
  kind: QuestionKind;
  ask: string;
  short?: string;
  /** "Why I ask" */
  why: string;
  /** assume: what Athena will assume */
  statement?: string;
  /** scale: its two ends */
  ends?: string[];
  /** several for multi, each required one among them */
  suggest: string[];
  because: string;
  options: QuestionOption[];
  when?: Condition[];
  material?: KindMaterial;
}
export interface DevelopDefault {
  path: DevelopPath;
  why: string;
}
/** The golden path a scripted plan replays, so the showcase can label it. */
export interface PlanExample {
  n: number;
  id: string;
  persona: string;
  basis: string[];
}
export interface BuildUpPlan {
  title: string;
  /**
   * The title's key words, as they stand in it ("the target date"), for the stage's head to accent;
   * omitted when the plan names none or its words are not in the title.
   */
  title_key?: string;
  request: string;
  domain?: string;
  profile: Profile;
  budget: Budget;
  intake: IntakeMode;
  archetype: Archetype;
  /** in module order; at most `budget.ceiling` are asked, Athena answers any beyond it (ADR 0091) */
  questions: Question[];
  parts: PlanPart[];
  gates: string[];
  locks: string[];
  develop: DevelopDefault;
  done: string[];
  /** a scripted replay of a golden path; omitted for a real plan */
  example?: PlanExample;
}
export interface Answer {
  question: string;
  /** option values; one but for multi */
  values: string[];
  source: AnswerSource;
  note?: string;
  payload?: KindPayload;
  at: string;
}
export interface BlueprintPart extends PlanPart {
  state: PartState;
}
export interface BlueprintLink {
  from: string;
  to: string;
  state?: PartState;
}
export interface Blueprint {
  parts: BlueprintPart[];
  links: BlueprintLink[];
}
/** Athena's picture: the need, what you get and when, what she does and what you decide, what happens
 *  behind the scenes, and how well she understands the project (whole percent). */
export interface Picture {
  need: string;
  get: string[];
  when?: string;
  does: string[];
  decide: string[];
  behind: string[];
  understanding: number;
}
/** What the last answer changed: parts added, dropped and changed, answers pruned. */
export interface BuildUpChange {
  question: string;
  added: string[];
  dropped: string[];
  changed: string[];
  pruned: string[];
}
export interface AccessGrant {
  part: string;
  label: string;
  kind: PartSourceKind;
  access: "read";
}
export interface AssumedLine {
  question: string;
  line: string;
}
/** The one signature that builds the workspace; `rev` is the build-up revision it shows. */
/** A goal as it is signed: what a run is told to do and what done means. */
export interface SignedGoal {
  title: string;
  done_when: string;
}
/** One of the first priorities as it is signed: why it matters ("" when unsaid) and its goals. */
export interface SignedPriority {
  title: string;
  why: string;
  goals: SignedGoal[];
}
export interface AccessSignature {
  grants: AccessGrant[];
  checks: string[];
  assumptions: AssumedLine[];
  gates: string[];
  rev: number;
  /** A growth only: the person changed the project's brief since the last signature, so it stays as they
   *  wrote it and what the growth adds goes under it. */
  brief_kept?: boolean;
  /** A folder's onboarding only: the commands a run will execute, whole; an option's label may be cut. */
  commands?: string[];
  /** The same, for what runs in a run's fresh copy before its agent starts. */
  setup?: string[];
  /** A folder's onboarding only: the priorities and goals the signature agrees to, as a run is told them. */
  work?: SignedPriority[];
}
export interface CarryLine {
  question: string;
  line: string;
}
export interface BuildUp {
  /** `bld_...` */
  id: string;
  sentence: string;
  state: BuildUpState;
  rev: number;
  plan?: BuildUpPlan;
  answers: Answer[];
  current?: string;
  blueprint: Blueprint;
  picture?: Picture;
  last?: BuildUpChange;
  signature?: AccessSignature;
  /** ADR 0091: per question that applies, by option value, what choosing (toggling) it would change */
  previews?: Record<string, Record<string, BuildUpChange>>;
  carry: CarryLine[];
  grows?: string;
  /** the Reuse playbook it started from (ADR 0081) */
  reuses?: string;
  space_id?: string;
  /** LIFECYCLE.md, 6: the onboarding of a folder (POST /adopt), by the project it sets up. */
  adopts?: string;
  /** An adopted folder's goals are being drafted from the answers (openwork/first.py): no signature yet. */
  drafting?: boolean;
  /** Where the goals a folder's signature holds come from: drafted from the answers by the engine, or by
   *  rule (the scripted engine, or a draft that did not come). */
  goals?: "drafted" | "by_rule";
  engine: EngineId;
  /** scripted: a golden path replayed, labelled as simulated */
  simulated: boolean;
  /** the engine stopped reading, in plain words; say again to retry */
  stopped?: string;
  created: string;
  updated: string;
}
export interface BuildUpList {
  buildups: BuildUp[];
}
export interface BuildUpAbandoned {
  id: string;
  abandoned: true;
}
export interface NewBuildUpBody {
  sentence: string;
  grows?: string;
  /** A Reuse playbook the new project repeats: its questions with the answers it kept filled in (ADR NEXT-af).
   *  Never together with `grows`. */
  reuses?: string;
}
/** POST /buildups/{id}/say: nothing reads the sentence; `question` and `text` read own words;
 *  `profile` corrects how she read the request, and she writes the plan again under it (ADR 0091). */
export interface BuildUpSayBody {
  question?: string;
  text?: string;
  profile?: Profile;
}
/** PUT /buildups/{id}/answers/{question}: an answer or a change to one; answers that no longer apply
 *  are pruned. */
export interface AnswerBody {
  values: string[];
  note?: string;
  payload?: KindPayload;
}
/** POST /buildups/{id}/sign: the revision shown; another answers 409 `review_stale`. */
export interface BuildUpSignBody {
  rev: number;
}
export interface WorkspaceSpec {
  space_id: string;
  buildup_id: string;
  signed: string;
  title: string;
  /** The plan's key words of the title, for the stage's head to accent. */
  title_key?: string;
  /** The plan's domain in plain words; the head's line of facts names it. */
  domain?: string;
  intake: IntakeMode;
  archetype: Archetype;
  blueprint: Blueprint;
  grants: AccessGrant[];
  gates: string[];
  locks: string[];
  develop: DevelopDefault;
  carry: CarryLine[];
  done: string[];
}
export interface BuildUpSigned {
  buildup: BuildUp;
  space: SpaceSummary;
  workspace: WorkspaceSpec;
}
/** The say stream (NDJSON): her narration as she reads, and the build-up after each step. */
export type BuildUpEvent = TurnStamp &
  (
    | { type: "start"; turn_id: string; engine: EngineId; simulated: boolean }
    | { type: "text"; delta: string }
    | { type: "buildup"; buildup: BuildUp }
    | { type: "done"; turn_id: string; waiting: boolean; cost_usd?: number }
    | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase }
  );

// --- after delivery: the outcome, and grow, reuse or close (ADR 0081, FRAMEWORK §9) -------------------

export const OUTCOME_FACTS_MAX = 4;
export type StepState = "done" | "now" | "next" | "later";
/** ADR 0094: from the signed build-up's answer about after delivery, or from the project's own history. */
export type DevelopBasis = "buildup" | "history";

/** A fact of what was delivered, with the receipt ids behind it (none: the records alone carry it). */
export interface OutcomeFact {
  label: string;
  value: string;
  receipts: string[];
  /** shown as "est." */
  estimate?: boolean;
  /** ADR 0094: how it was counted, measured or estimated, in plain words */
  basis?: string;
  /** Absent for a report part's title. */
  label_code?: Phrase;
  value_code?: Phrase;
  basis_code?: Phrase;
}
/** GET /spaces/{id}/outcome, once delivered. */
export interface Outcome {
  space_id: string;
  headline: string;
  line: string;
  facts: OutcomeFact[];
  receipts: Receipt[];
  simulated: boolean;
  at: string;
  /** ADR 0094: what the project lacks for a whole outcome, in plain words; [] when nothing is missing */
  missing: string[];
  headline_code?: Phrase;
  line_code?: Phrase;
  missing_code?: Phrase[];
}
export interface NextQuestion {
  id: string;
  ask: string;
  /** Absent for a question the build-up's plan wrote. */
  ask_code?: Phrase;
}
export interface GrowStep {
  when: string;
  label: string;
  detail?: string;
  state: StepState;
  when_code?: Phrase;
  label_code?: Phrase;
  /** Absent for a receipt's summary. */
  detail_code?: Phrase;
}
export interface GrowPreview {
  timeline: GrowStep[];
  carry: string[];
  asks: NextQuestion[];
  carry_code?: Phrase[];
}
export interface KitLine {
  label: string;
  detail?: string;
  label_code?: Phrase;
  /** Absent for the parts' own names. */
  detail_code?: Phrase;
}
export interface ReuseRun {
  label: string;
  value: number;
  estimate: boolean;
  /** ADR 0094: how it was measured or estimated, in plain words */
  basis?: string;
  label_code?: Phrase;
  basis_code?: Phrase;
}
export type KeptWordRole = "title" | "part" | "detail" | "question" | "option" | "rule";
/** Words a playbook would keep, which the plan wrote from the person's own: theirs to change before signing
 *  (ADR NEXT-af). */
export interface KeptWord {
  /** Stable for the view's `rev`. */
  id: string;
  role: KeptWordRole;
  words: string;
}
export interface ReusePreview {
  title: string;
  kit: KitLine[];
  unit: string;
  runs: ReuseRun[];
  asks: NextQuestion[];
  left_out: string[];
  /** Every one that would be kept, in the order the playbook has them. */
  words: KeptWord[];
  unit_code?: Phrase;
  left_out_code?: Phrase[];
}
export interface ClosePreview {
  keep: string[];
  remove: string[];
  revoke: string[];
  retention: Retention;
  keep_code?: Phrase[];
  remove_code?: Phrase[];
  revoke_code?: Phrase[];
}
export interface SignField {
  label: string;
  value: string;
  label_code?: Phrase;
  /** Absent for a name or a title. */
  value_code?: Phrase;
}
export interface DevelopSignature {
  title: string;
  fields: SignField[];
  checks: string[];
  title_code?: Phrase;
  checks_code?: Phrase[];
}
/** ADR 0094: the path last signed for the project, when, and the playbook a reuse saved. */
export interface DevelopSigned {
  path: DevelopPath;
  at: string;
  /** `rpb_...` */
  playbook?: string;
}
/** GET /spaces/{id}/develop, once delivered: the suggestion and why, a preview and signature for each
 *  path, and What I'll remember (ADR 0058). `rev` is what a signature names. */
export interface DevelopView {
  space_id: string;
  suggest: DevelopPath;
  because: string;
  why: Record<DevelopPath, string>;
  grow: GrowPreview;
  reuse: ReusePreview;
  close: ClosePreview;
  signatures: Record<DevelopPath, DevelopSignature>;
  review: KeepReview;
  rev: number;
  simulated: boolean;
  /** ADR 0094 */
  basis: DevelopBasis;
  /** ADR 0094: what the previews could not say, in plain words; [] when whole */
  missing: string[];
  /** ADR 0094: the path signed last; omitted before any */
  signed?: DevelopSigned;
  /** Absent for the build-up's own answer. */
  because_code?: Phrase;
  why_code?: Record<DevelopPath, Phrase>;
  missing_code?: Phrase[];
}
/** POST /spaces/{id}/develop: the path and the memory calls under one signature; all or nothing
 *  (409 `review_stale`). */
export interface DevelopBody extends KeepBody {
  path: DevelopPath;
  rev: number;
  /** With `reuse`: the kept words the person changed, by KeptWord.id; the rest are kept as shown. */
  words?: Record<string, string>;
}
/** A delivered project's shape without its personal data: never its records, files, memory, receipts,
 *  notes, people or history. */
export interface ReusePlaybook {
  /** `rpb_...` */
  id: string;
  title: string;
  made: string;
  made_from: string;
  intake: IntakeMode;
  archetype: Archetype;
  parts: PlanPart[];
  questions: Question[];
  gates: string[];
  locks: string[];
  /** without `note` or `payload` */
  answers: Answer[];
  left_out: string[];
  runs: number;
  left_out_code?: Phrase[];
  /** ADR 0094: the kinds of record its workspace keeps */
  kinds?: RecordKind[];
  /** ADR 0094: its spending limits (est.), as the project had them */
  caps?: SpendCaps;
}
export interface ReuseList {
  playbooks: ReusePlaybook[];
}
export interface ReuseDeleted {
  id: string;
  deleted: true;
}
export interface ReuseStartBody {
  sentence?: string;
}
/** ADR 0094: the answer to starting a playbook until build-ups are built: a new project from its shape
 *  (name, kinds of record, limits; no access) and the playbook with this run counted. */
export interface ReuseStarted {
  space: SpaceSummary;
  playbook: ReusePlaybook;
}
export interface DevelopAnswer {
  path: DevelopPath;
  space: SpaceSummary;
  kept: KeepApplied;
  buildup?: BuildUp;
  playbook?: ReusePlaybook;
  retention?: Retention;
}

export const ROUTES = {
  // how a need lives (LIFECYCLE) - needs, schedules, open-ended projects and their runs
  needs: "/needs",
  need: "/needs/{id}",
  need_keep: "/needs/{id}/keep",
  space_schedules: "/spaces/{id}/schedules",
  space_seen: "/spaces/{id}/seen",
  space_since: "/spaces/{id}/since",
  standing: "/standing",
  standing_backstop: "/standing/backstop",
  adopt: "/adopt",
  space_roadmap: "/spaces/{id}/roadmap",
  space_roadmap_draft: "/spaces/{id}/roadmap/draft",
  space_runs: "/spaces/{id}/runs",
  run_stop: "/runs/{id}/stop",
  health: "/health",
  engine: "/engine",
  engine_key: "/engine/key",
  engine_probe: "/engine/probe",
  spaces: "/spaces",
  space: "/spaces/{id}",
  space_memory: "/spaces/{id}/memory",
  memory_core: "/spaces/{id}/memory/{mem_id}/core",
  space_core_recall: "/spaces/{id}/core-recall",
  space_phase: "/spaces/{id}/phase",
  space_draft: "/spaces/{id}/draft",
  space_pending: "/spaces/{id}/pending",
  memory_item: "/spaces/{id}/memory/{mem_id}",
  memory_move: "/spaces/{id}/memory/{mem_id}/move",
  memory_forgotten: "/spaces/{id}/forgotten",
  memory_restore: "/spaces/{id}/forgotten/{mem_id}/restore",
  settings_memory: "/settings/memory",
  settings_manner: "/settings/manner",
  export: "/export",
  export_layouts: "/export/layouts",
  active_space: "/settings/active-space",
  settings: "/settings",
  settings_look: "/settings/look",
  settings_engine: "/settings/engine",
  settings_local_only: "/settings/local-only",
  space_engine: "/spaces/{id}/engine",
  conversation: "/conversation",
  run: "/run",
  turn_stop: "/turns/{id}/stop",
  cards: "/cards",
  decision: "/decisions/{card_id}",
  ledger: "/ledger",
  receipts: "/receipts",
  space_receipts: "/spaces/{id}/receipts",
  space_spend: "/spaces/{id}/spend",
  space_rules: "/spaces/{id}/rules",
  space_review: "/spaces/{id}/review",
  space_retention: "/spaces/{id}/retention",
  events: "/events",
  chores: "/chores",
  chore: "/chores/{id}",
  drafts: "/drafts",
  draft: "/drafts/{id}",
  draft_say: "/drafts/{id}/say",
  draft_confirm: "/drafts/{id}/confirm",
  draft_drop: "/drafts/{id}/drop",
  draft_write: "/drafts/{id}/write",
  draft_preview: "/drafts/{id}/preview",
  draft_key: "/drafts/{id}/key",
  draft_rehearse: "/drafts/{id}/rehearse",
  draft_verdict: "/drafts/{id}/verdict",
  draft_job: "/drafts/{id}/job",
  draft_job_stop: "/drafts/{id}/job/stop",
  draft_notes: "/drafts/{id}/notes",
  twins: "/twins",
  twin: "/twins/{id}",
  twin_say: "/twins/{id}/say",
  twin_confirm: "/twins/{id}/confirm",
  twin_drop: "/twins/{id}/drop",
  twin_samples: "/twins/{id}/samples",
  twin_dials: "/twins/{id}/dials",
  twin_pages: "/twins/{id}/pages",
  twin_chores: "/twins/{id}/chores",
  twin_autonomy: "/twins/{id}/autonomy",
  twin_rules: "/twins/{id}/rules",
  twin_memory: "/twins/{id}/memory",
  twin_rehearse: "/twins/{id}/rehearse",
  twin_mark: "/twins/{id}/rehearse/mark",
  twin_golive: "/twins/{id}/golive",
  twin_pause: "/twins/{id}/pause",
  twin_missions: "/twins/{id}/missions",
  twin_mission: "/twins/{id}/missions/{mid}",
  twin_preview: "/twins/{id}/preview",
  twin_threads: "/twins/{id}/threads",
  twin_goals: "/twins/{id}/goals",
  connectors: "/connectors",
  connector_connect: "/connectors/{kind}/connect",
  connector_flow: "/connectors/{kind}/flow",
  connector_disconnect: "/connectors/{kind}/disconnect",
  connector_probe: "/connectors/{kind}/probe",
  space_files: "/spaces/{id}/files",
  /** One file's bytes as kept, with its media type, for a picture a build-up's material names (ADR 0098). */
  space_file: "/spaces/{id}/files/{file_id}",
  space_sites: "/spaces/{id}/sites",
  space_apps: "/spaces/{id}/apps",
  space_app: "/spaces/{id}/apps/{app_id}",
  space_app_probe: "/spaces/{id}/apps/{app_id}/probe",
  space_app_remotes: "/spaces/{id}/apps/{app_id}/remotes",
  space_app_remote: "/spaces/{id}/apps/{app_id}/remotes/{peer_id}",
  space_agents: "/spaces/{id}/agents",
  space_agent: "/spaces/{id}/agents/{lease_id}",
  space_agent_notes: "/spaces/{id}/agent-notes",
  device_apps: "/apps",
  device_app: "/apps/{app_id}",
  device_app_probe: "/apps/{app_id}/probe",
  peer_offers: "/devices/{peer_id}/apps",
  memory_conflicts: "/devices/memory/conflicts",
  space_site_check: "/spaces/{id}/sites/check",
  space_site_sign_in: "/spaces/{id}/sites/sign_in",
  draft_access: "/drafts/{id}/access",
  browser_next: "/browser/next",
  browser_done: "/browser/done",
  browser_note: "/browser/note",
  mcp: "/mcp",
  mcp_lease: "/mcp/lease",
  space_records: "/spaces/{id}/records",
  record: "/records/{id}",
  record_history: "/records/{id}/history",
  record_verdict: "/records/{id}/verdict",
  record_tick: "/records/{id}/tick",
  space_kinds: "/spaces/{id}/kinds",
  space_report: "/spaces/{id}/report",
  space_report_compose: "/spaces/{id}/report/compose",
  space_report_pins: "/spaces/{id}/report/pins",
  space_report_elsewhere: "/spaces/{id}/report/elsewhere",
  space_report_rejections: "/spaces/{id}/report/rejections",
  space_report_versions: "/spaces/{id}/report/versions",
  space_report_rollback: "/spaces/{id}/report/versions/{version}/rollback",
  space_report_spec: "/spaces/{id}/report/spec",
  space_report_patterns: "/spaces/{id}/report/patterns",
  space_report_evidence: "/spaces/{id}/report/evidence",
  space_records_forget: "/spaces/{id}/records/forget",
  space_report_pin_part: "/spaces/{id}/report/pin-part",
  space_report_share: "/spaces/{id}/report/share",
  space_leases: "/spaces/{id}/leases",
  space_lease: "/spaces/{id}/leases/{lease_id}",
  space_routines: "/spaces/{id}/routines",
  routine: "/routines/{id}",
  routine_run: "/routines/{id}/run",
  routine_runs: "/routines/{id}/runs",
  status: "/status",
  twin_paste: "/twins/{id}/paste",
  twin_import: "/twins/{id}/import",
  twin_channels: "/twins/{id}/channels",
  space_examples: "/spaces/{id}/examples",
  space_example: "/spaces/{id}/examples/{ex_id}",
  space_replays: "/spaces/{id}/replays",
  replay: "/replays/{id}",
  space_replay_hold: "/spaces/{id}/replay-hold",
  space_report_savings: "/spaces/{id}/report/savings",
  people_self: "/people/self",
  people_projects: "/people/projects",
  people_share: "/people/projects/{space_id}/share",
  people_requests: "/people/projects/{share_id}/requests",
  people_reports: "/people/projects/{share_id}/reports",
  people_invites: "/people/invites",
  people_invite: "/people/invites/{invite_id}",
  people_offers: "/people/offers",
  people_offers_import: "/people/offers/import",
  people_offer: "/people/offers/{invite_id}",
  people_offer_accept: "/people/offers/{invite_id}/accept",
  people_members: "/people/projects/{share_id}/members",
  people_member: "/people/projects/{share_id}/members/{fp}",
  people_leave: "/people/projects/{share_id}/leave",
  people_bundle_export: "/people/bundles/export",
  people_bundle_import: "/people/bundles/import",
  // the project build-up (ADR 0080)
  buildups: "/buildups",
  buildup: "/buildups/{id}",
  buildup_say: "/buildups/{id}/say",
  buildup_answer: "/buildups/{id}/answers/{question}",
  buildup_decide: "/buildups/{id}/answers/{question}/decide",
  buildup_assume: "/buildups/{id}/answers/{question}/assume",
  buildup_decide_rest: "/buildups/{id}/decide-rest",
  buildup_sign: "/buildups/{id}/sign",
  space_workspace: "/spaces/{id}/workspace",
  // after delivery (ADR 0081)
  space_outcome: "/spaces/{id}/outcome",
  space_develop: "/spaces/{id}/develop",
  reuse: "/reuse",
  reuse_one: "/reuse/{id}",
  reuse_start: "/reuse/{id}/start",
  // tone, look and locale (ADR 0082)
  settings_locale: "/settings/locale",
  settings_tone: "/settings/tone",
  // engines and the global cap (ADR 0083)
  engine_candidate_probe: "/engines/{id}/probe",
  engine_models: "/engines/{id}/models",
  spend: "/spend",
  // connected apps (ADR 0068)
  links: "/links",
  link: "/links/{id}",
  link_config: "/links/{id}/config",
  link_mcp: "/links/mcp",
  // voice (ADR 0069)
  voice: "/voice",
  settings_voice: "/settings/voice",
  voice_install: "/voice/install",
  voice_hear: "/voice/hear",
  voice_say: "/voice/say",
  voice_session: "/voice/session",
  voice_session_item: "/voice/session/{id}",
  voice_session_say: "/voice/session/{id}/say",
  voice_session_finish: "/voice/session/{id}/finish",
  usage: "/usage",
  usage_refresh: "/usage/refresh",
  usage_history: "/usage/history",
  usage_settings: "/usage/settings",
  usage_accounts: "/usage/accounts",
  usage_account: "/usage/accounts/{id}",
  usage_account_use: "/usage/accounts/{id}/use",
  usage_account_sign_in: "/usage/accounts/{id}/sign_in",
  usage_admin_key: "/usage/admin-keys/{provider}",
  // how a page comes together (COMPOSITION.md): a question's own thread, a line's layer and its choice, a
  // picture's bytes, the page's overview. `{record_id}` is the id of any revision of the line
  // (CheckItem.record_id): an item's key, `<list>/<text>`, holds a slash, which one segment cannot
  space_ask_say: "/spaces/{id}/asks/{ask_id}/say",
  space_item_detail: "/spaces/{id}/items/{record_id}/detail",
  space_item_choose: "/spaces/{id}/items/{record_id}/choose",
  space_picture: "/spaces/{id}/pictures/{picture_id}",
  space_overview: "/spaces/{id}/overview",
} as const;
