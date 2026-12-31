// One typed function per daemon route. Paths come from ROUTES; nothing here knows about fetch.
// Request bodies and query names are not in the wire contract yet, so the shapes below are the ones
// the daemon routes are expected to accept (see the WP2 report); they live in one place to change.

import {
  CORE,
  CORE_ITEM,
  ROUTES,
  type ActiveSpace,
  type AgentConnect,
  type AgentLeaseNew,
  type AgentList,
  type AgentNoteList,
  type App,
  type AppList,
  type AppNew,
  type AppPatch,
  type AppRemoteNew,
  type AutonomyBody,
  type AwakeBody,
  type BackstopBody,
  type Card,
  type CardList,
  type ChannelKind,
  type ChoresBody,
  type ConnectBody,
  type ChatImport,
  type ConnectFlow,
  type Connection,
  type ConnectionList,
  type DecisionEdit,
  type DialsBody,
  type EngineChoiceBody,
  type EngineId,
  type EngineStatus,
  type GoalList,
  type GoalsBody,
  type Health,
  type HomeView,
  type ImportBody,
  type InvitesAnswer,
  type Lab,
  type LabAnswerBody,
  type LabIdeaBody,
  type LabBesideBody,
  type LabGames,
  type LabHandBody,
  type LabKeepBody,
  type LabList,
  type LabMoved,
  type LabNew,
  type LabOfferBody,
  type LabPlaces,
  type LabRounds,
  type LabWayBody,
  type LabSayBody,
  type Consult,
  type ConsultAskBody,
  type ConsultMakerBody,
  type ConsultMakers,
  type Consults,
  type ConsultSurface,
  type ConsultTakeBody,
  type KeyBody,
  type KeyKeepBody,
  type KeyList,
  type KeyProvider,
  type KeyRef,
  type KeyTried,
  type OfferedList,
  type LedgerBy,
  type LedgerPage,
  type LoadView,
  type LookBody,
  type MarkBody,
  type MemoryBody,
  type MemoryKind,
  type MemoryPage,
  type MemoryDetail,
  type MemoryRow,
  type Mission,
  type NewMissionBody,
  type NewTwinBody,
  type PagesBody,
  type PasteBody,
  type PiecesBody,
  type PinsBody,
  type Probe,
  type ProjectsAnswer,
  type ReadGrants,
  type ReadKind,
  type RecordItem,
  type RecordKind,
  type RecordList,
  type RehearseBody,
  type HostReport,
  type ReportView,
  type Routine,
  type RoutineBody,
  type RoutineRemoved,
  type RoutineList,
  type RoutineRun,
  type RunList,
  type SamplesBody,
  type SentMessages,
  type SettingsView,
  type UpdateView,
  type SignInStarted,
  type Site,
  type SiteBody,
  type SiteList,
  type SpaceErased,
  type SpaceList,
  type SpacePatch,
  type SpaceSummary,
  type ThreadList,
  type TurnEvent,
  type Turn,
  type TurnList,
  type TwinDetail,
  type TwinPage,
  type TwinPreview,
  type TwinRehearsalEvent,
  type TwinSayBody,
  type TickBody,
  type TrackVerdictBody,
  type TwinSetupEvent,
  type FriendsAnswer,
  type UsageAcross,
  type UsageAccountBody,
  type UsageAccountList,
  type UsageAdminKeyBody,
  type UsageHistory,
  type UsageProvider,
  type UsageSettingBody,
  type UsageSettingList,
  type UsageSignIn,
  type UsageView,
  type Verdict,
  // the routes the Lumen port wires (docs/concepts/next-gen-ui/PORT.md)
  type BundleAnswer,
  type BundleExportBody,
  type BundleImportBody,
  type ComposeBody,
  type Binding,
  type Evidence,
  type EvidenceBody,
  type ComposerDraft,
  type ComposerDraftBody,
  type CoreRecallBody,
  type Focus,
  type FocusBody,
  type OpeningAnswer,
  type PartnerView,
  type SightBody,
  type DaemonStatus,
  type Envelope,
  type ExampleDeleted,
  type ExampleList,
  type ExportBundle,
  type FileList,
  type FileRead,
  type ForgetSourceBody,
  type ForgottenList,
  type ForgottenRow,
  type HostShare,
  type HostShareBody,
  type InviteAnswer,
  type JudgedExample,
  type KeepApplied,
  type KeepBody,
  type KeepReview,
  type KindsBody,
  type LayoutsExport,
  type LocalOnlyBody,
  type MannerBody,
  type MembersAnswer,
  type MemoryConflicts,
  type MemoryHoldBody,
  type MemoryMoveBody,
  type MemorySettingsBody,
  type MemoryText,
  type MemoryUndoBody,
  type MemoryUndone,
  type TidiedDay,
  type TidiedUndone,
  type Tidying,
  type OfferAcceptBody,
  type OfferImportBody,
  type OfferItem,
  type OffersAnswer,
  type OkAnswer,
  type PendingView,
  type PeopleInviteBody,
  type PeopleShareBody,
  type PhaseAnswer,
  type PhaseBody,
  type PinPartBody,
  type PlainLease,
  type PlainLeaseList,
  type ReceiptPage,
  type RecordOrigin,
  type RemoveAnswer,
  type ReplayBody,
  type ReplayHold,
  type ReplayHoldBody,
  type ReplayList,
  type ReplayRun,
  type ReportPatternList,
  type ReportEditBody,
  type ReportRejectionList,
  type ReportSavings,
  type ReportSpec,
  type ReportVersionList,
  type Retention,
  type SelfView,
  type ShareAnswer,
  type SourceForgotten,
  type SpaceEngineBody,
  type SpacePhase,
  type SpaceRules,
  type ProjectsSpend,
  type SentReports,
  type SentReportView,
  type SpendCapsBody,
  type SpendView,
  type TwinRuleBody,
  type TwinChannelBody,
  type ConnectorKind,
  // the project build-up (ADR 0080)
  type AnswerBody,
  type BuildUp,
  type BuildUpAbandoned,
  type BuildUpEvent,
  type BuildUpList,
  type BuildUpFolderBody,
  type BuildUpSayBody,
  type BuildUpSignBody,
  type BuildUpSigned,
  type NewBuildUpBody,
  type WorkspaceSpec,
  // after delivery (ADR 0081)
  type DevelopAnswer,
  type DevelopBody,
  type DevelopView,
  type Outcome,
  type ReuseDeleted,
  type ReuseList,
  type ReusePlaybook,
  // tone, look and locale (ADR 0082)
  type Locale,
  type LocaleBody,
  type ToneBody,
  // connected apps (ADR 0068) and voice (ADR 0069)
  type Link,
  type LinkConfig,
  type LinkList,
  type LinkNew,
  type VoiceBody,
  type VoiceDirection,
  type VoiceHeard,
  type VoiceInstallBody,
  type VoiceQueued,
  type VoiceSayBody,
  type VoiceSession,
  type VoiceSessionEnded,
  type VoiceSessionFinishing,
  type VoiceSessionNew,
  type VoiceStatus,
  // the first meeting (ADR 0113), the person's name (ADR 0110), her ears and quick voice (ADR 0112)
  type LiveInstallBody,
  type LivePart,
  type LiveStatus,
  type MeetingAnswer,
  type MeetingAskBody,
  type PersonBody,
  // engines and the global cap (ADR 0083)
  type CandidateProbe,
  type CandidateProbeBody,
  type EngineModels,
  type GlobalSpend,
  type GlobalSpendBody,
  type NeedList,
  type NeedBody,
  type NeedAnswer,
  type NeedKeepBody,
  type NeedKept,
  type NeedForgotten,
  type ScheduleBody,
  type SeenAnswer,
  type SeenBody,
  type AloneDays,
  type AloneList,
  type CategoryList,
  type JournalDay,
  type JournalPages,
  type JournalRemoved,
  type ReadingAnswer,
  type ReadingBody,
  type SinceAnswer,
  type StandingView,
  type AdoptBody,
  type AdoptAnswer,
  type Many,
  type ManyBody,
  type ManyChange,
  type ManyPaper,
  type ManyRoundBody,
  type Roadmap,
  type RoadmapBody,
  type AgentRuns,
  type Helping,
  type HelpingBody,
  type BothDeclineBody,
  type BothFolderBody,
  type BothKeptList,
  type BothOfferBody,
  type BothOffers,
  type BothTakeBody,
  type BothView,
  type PutsInBody,
  type PutsInView,
  type RenewalBody,
  type RenewalView,
  type SwarmAnswer,
  type SwarmAnswerBody,
  type SwarmBody,
  type SwarmPlanBody,
  type Swarms,
  type SwarmSignBody,
  type SwarmStopBody,
  type RunStartBody,
  type RunAnswer,
  type TurnStopped,
  // how a page comes together (COMPOSITION.md)
  type AskSayBody,
  type ChooseBody,
  type DetailStreamEvent,
  type ItemDetail,
  type OverviewSpec,
  type RunWay,
  type RunWayBody,
  type Told,
  type VersionChanges,
  type VersionFileText,
  type VersionLook,
  type Versions,
  type VersionsBody,
} from "./contract";
import { DaemonError, request, requestBlob, streamNdjson, UNREACHABLE } from "./daemon";
import type { TrialCodeBody, TrialPlanPage, TrialView } from "./contract";
import type {
  FileItem,
  Fill,
  FillSure,
  FillSureBody,
  PageActBody,
  PageActed,
  PagesAtWork,
  PageCarried,
  PageCarryBody,
  PageChange,
  PageCheckedBody,
  PageSaid,
  PageSays,
  PageModeBody,
  PageProposalBody,
  PageShowBody,
  PageTakeBody,
  PageFound,
  PageVersion,
  PageView,
} from "./contract";
import type { CheckLine, ConnectView, DeviceKind, DevicesView, Grant, JoinView, OverlayPeers, PairingWindow } from "./fleet";

export interface SpaceDraft {
  name: string;
  brief?: string;
  apps?: string[];
  hue?: number;
}

/** POST /spaces/{id}: what to change (contract.ts); `character: null` clears the look. */
export type { SpacePatch };

/** Fills `{name}` slots in a ROUTES template. A core space is addressed as "core", never "". */
export function path(template: string, params: Record<string, string> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => encodeURIComponent(params[k] ?? ""));
}

const spaceRef = (id: string): string => (id === CORE ? CORE_ITEM : id);

function query(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) q.set(k, String(v));
  const text = q.toString();
  return text ? `?${text}` : "";
}

export const health = () => request<Health>("GET", ROUTES.health);
export const engine = () => request<EngineStatus>("GET", ROUTES.engine);
// One sealed key per provider (ADR 0033); Meta's when none is named.
export const saveKey = (key: string, provider: KeyProvider = "meta") =>
  request<EngineStatus>("POST", ROUTES.engine_key, provider === "meta" ? { key } : { key, provider });
export const deleteKey = (provider: KeyProvider = "meta") =>
  request<EngineStatus>("DELETE", provider === "meta" ? ROUTES.engine_key : `${ROUTES.engine_key}?provider=${provider}`);
/** The keys through their own field (ADR 0223): what there is, one tried at its provider, one kept that nobody could
 *  check, the field put away, one removed. A key goes in here and comes out nowhere. */
export const keys = () => request<KeyList>("GET", ROUTES.keys);
export const tryKey = ({ kind, provider }: KeyRef, key: string) => request<KeyTried>("POST", path(ROUTES.key, { kind, provider }), { key } satisfies KeyBody);
export const keepKey = (held: string) => request<KeyTried>("POST", ROUTES.keys_keep, { held } satisfies KeyKeepBody);
export const closeKeys = () => request<{ ok: boolean }>("POST", ROUTES.keys_close);
export const removeKey = ({ kind, provider }: KeyRef) => request<KeyList>("DELETE", path(ROUTES.key, { kind, provider }));
export const probe = () => request<Probe>("POST", ROUTES.engine_probe);

export const spaces = async () => (await request<SpaceList>("GET", ROUTES.spaces)).spaces;
/** Everything at one moment, for the page the window opens on. `since`: what is told of what happened goes back to it;
 *  `seen`: when the person was last here. */
/** Whether the project's page still holds that record ("kind:key"). */
export const isOnPage = async (space_id: string, ref: string) => (await request<{ there: boolean }>("GET", ROUTES.home_there + query({ space_id, ref }))).there;
export const home = (since?: string, seen?: string) => request<HomeView>("GET", ROUTES.home + query({ since, seen }));
export const createSpace = (draft: SpaceDraft) => request<SpaceSummary>("POST", ROUTES.spaces, draft);
export const space = (id: string) => request<SpaceSummary>("GET", path(ROUTES.space, { id }));
export const updateSpace = (id: string, patch: SpacePatch) =>
  request<SpaceSummary>("POST", path(ROUTES.space, { id }), patch);
export const eraseSpace = (id: string) => request<SpaceErased>("DELETE", path(ROUTES.space, { id }));

/** What a page of memory is narrowed to: words that are all in it, when it was kept (ISO 8601), the row it goes on
 *  after, and core and every project at once. */
export interface MemoryLook {
  words?: string;
  since?: string;
  until?: string;
  before?: string;
  everywhere?: boolean;
}
export const memory = (spaceIdOrCore: string, kind?: MemoryKind, limit?: number, { words, since, until, before, everywhere }: MemoryLook = {}) =>
  request<MemoryPage>("GET", path(ROUTES.space_memory, { id: spaceRef(spaceIdOrCore) }) + query({ kind, limit, q: words || undefined, since, until, before, everywhere: everywhere ? 1 : undefined }));
export const makeCore = (spaceId: string, memId: string) =>
  request<Pick<MemoryRow, "id" | "kind" | "always">>("POST", path(ROUTES.memory_core, { id: spaceRef(spaceId), mem_id: memId }));
// Memory the person can correct (ADR 0039): a fact in their words, new words, the trash and back.
/** `replaces`: the fact of the same space the new one takes the place of. */
export const addMemory = (spaceIdOrCore: string, text: string, replaces?: string) =>
  request<MemoryRow>("POST", path(ROUTES.space_memory, { id: spaceRef(spaceIdOrCore) }), (replaces ? { text, replaces } : { text }) satisfies MemoryText);
/** One memory with every word of it: what an edit starts from. */
export const memoryDetail = (spaceIdOrCore: string, memId: string) =>
  request<MemoryDetail>("GET", path(ROUTES.memory_item, { id: spaceRef(spaceIdOrCore), mem_id: memId }));
export const editMemory = (spaceIdOrCore: string, memId: string, text: string) =>
  request<MemoryRow>(
    "POST",
    path(ROUTES.memory_item, { id: spaceRef(spaceIdOrCore), mem_id: memId }),
    { text } satisfies MemoryText,
  );
/** Pin a fact so that it always holds, or take the pin off (ADR 0137). */
export const holdMemory = (spaceIdOrCore: string, memId: string, on: boolean) =>
  request<MemoryRow>("POST", path(ROUTES.memory_always, { id: spaceRef(spaceIdOrCore), mem_id: memId }), { on } satisfies MemoryHoldBody);
/** Take back what she kept in one press; `was`: the fact it took the place of, which stands again. */
export const undoMemory = (spaceIdOrCore: string, memId: string, was?: string) =>
  request<MemoryUndone>("POST", path(ROUTES.memory_undo, { id: spaceRef(spaceIdOrCore), mem_id: memId }), (was ? { was } : {}) satisfies MemoryUndoBody);
/** Somebody is at this window (`present.ts`). */
export const present = () => request<OkAnswer>("POST", ROUTES.present, {});
/** That she tidies her memory by herself, and what she tidied on a day, in every place; one line of it taken back where it
 *  stands, or a place's whole day (ADR 0180). */
export const tidied = () => request<Tidying>("GET", ROUTES.tidied);
export const tidiedDay = (day: string) => request<TidiedDay>("GET", path(ROUTES.tidied_day, { day }));
export const undoTidied = (spaceIdOrCore: string, lineId: string) =>
  request<TidiedUndone>("POST", path(ROUTES.tidied_undo, { id: spaceRef(spaceIdOrCore), line_id: lineId }), {});
export const undoTidiedDay = (spaceIdOrCore: string, day: string) =>
  request<TidiedUndone>("POST", path(ROUTES.tidied_day_undo, { id: spaceRef(spaceIdOrCore), day }), {});
/** Into the trash: restorable for a day (MEMORY_UNDO_S), then swept. */
/** `withExchange`: the exchange a fact came from goes with it. */
export const deleteMemory = (spaceIdOrCore: string, memId: string, withExchange = false) =>
  request<ForgottenRow>("DELETE", path(ROUTES.memory_item, { id: spaceRef(spaceIdOrCore), mem_id: memId }) + (withExchange ? "?exchange=1" : ""));
/** A core fact back into a project. */
export const moveMemory = (memId: string, toSpaceId: string) =>
  request<MemoryRow>(
    "POST",
    path(ROUTES.memory_move, { id: CORE_ITEM, mem_id: memId }),
    { space_id: toSpaceId } satisfies MemoryMoveBody,
  );
export const forgotten = async (spaceIdOrCore: string) =>
  (await request<ForgottenList>("GET", path(ROUTES.memory_forgotten, { id: spaceRef(spaceIdOrCore) }))).rows;
export const restoreMemory = (spaceIdOrCore: string, memId: string) =>
  request<MemoryRow>("POST", path(ROUTES.memory_restore, { id: spaceRef(spaceIdOrCore), mem_id: memId }));
/** Let core's facts into this project's recall, or keep them out (ADR 0038). */
export const setCoreRecall = (spaceId: string, on: boolean) =>
  request<SpaceSummary>("POST", path(ROUTES.space_core_recall, { id: spaceId }), { on } satisfies CoreRecallBody);

// The conversation outside any project (partner.md, ADR 0119).
export const partner = () => request<PartnerView>("GET", ROUTES.partner);
/** Say what an exchange was about: both its turns and its memory move. */
export const setPartnerFocus = (turnId: string, focus: Focus) =>
  request<Turn>("POST", ROUTES.partner_focus, { turn_id: turnId, focus } satisfies FocusBody);
/** The day's opening: answered once a day, on the first visit to Home. */
export const openDay = () => request<OpeningAnswer>("POST", ROUTES.partner_opening);
/** Open a project to the conversation outside it, or close it. */
export const setPartnerSight = (spaceId: string, on: boolean) =>
  request<SpaceSummary>("POST", path(ROUTES.space_partner_sight, { id: spaceId }), { on } satisfies SightBody);

// A project's life (projects.md): its phase, what it keeps, what waits, its rules, its spend and its
// composer's draft. Core is addressed as "core" where the daemon allows it.
export const setPhase = (id: string, phase: SpacePhase) =>
  request<PhaseAnswer>("POST", path(ROUTES.space_phase, { id }), { phase } satisfies PhaseBody);
export const retention = (id: string) => request<Retention>("GET", path(ROUTES.space_retention, { id }));
/** What a delivered project would keep (ADR 0058: each item carries its `rev`). */
export const review = (id: string) => request<KeepReview>("GET", path(ROUTES.space_review, { id: spaceRef(id) }));
/** The person's calls; 409 `review_stale` when words changed since the review was read. */
export const applyReview = (id: string, body: KeepBody) =>
  request<KeepApplied>("POST", path(ROUTES.space_review, { id: spaceRef(id) }), body);
export const pending = (id: string) => request<PendingView>("GET", path(ROUTES.space_pending, { id: spaceRef(id) }));
export const spaceRules = (id: string) => request<SpaceRules>("GET", path(ROUTES.space_rules, { id: spaceRef(id) }));
export const spaceSpend = (id: string) => request<SpendView>("GET", path(ROUTES.space_spend, { id }));
/** A project's limits (ADR 0043): null clears one, an omitted one is kept. */
export const setSpaceSpend = (id: string, body: SpendCapsBody) =>
  request<SpendView>("POST", path(ROUTES.space_spend, { id }), body);
/** The composer's words and selection in a project (ADR 0050). */
export const composerDraft = (id: string) => request<ComposerDraft>("GET", path(ROUTES.space_draft, { id: spaceRef(id) }));
export const saveComposerDraft = (id: string, body: ComposerDraftBody) =>
  request<ComposerDraft>("POST", path(ROUTES.space_draft, { id: spaceRef(id) }), body);

// Receipts (ADR 0041): newest first, a page at a time; send a page's `next` as `before`.
export interface ReceiptQuery {
  limit?: number;
  before?: string;
}
export const receipts = (q: ReceiptQuery = {}) => request<ReceiptPage>("GET", ROUTES.receipts + query({ ...q }));
export const spaceReceipts = (id: string, q: ReceiptQuery = {}) =>
  request<ReceiptPage>("GET", path(ROUTES.space_receipts, { id: spaceRef(id) }) + query({ ...q }));

// Settings (ADR 0012): every write answers the whole view, so the page shows what was stored.
export const settings = () => request<SettingsView>("GET", ROUTES.settings);
export const setLook = (body: LookBody) => request<SettingsView>("POST", ROUTES.settings_look, body);
/**
 * `override` switches even where a project that follows Settings holds the switch for a replay
 * (409 `switch_held`, ADR 0055); the daemon keeps a receipt in each project it moved.
 */
export const chooseEngine = (engine: EngineId, override?: boolean, model?: string) =>
  request<SettingsView>("POST", ROUTES.settings_engine, {
    engine,
    ...(model ? { model } : {}),
    ...(override ? { override } : {}),
  } satisfies EngineChoiceBody);
/** Local-only keeps every turn on this computer (ADR 0034); a chosen cloud engine then stops with why. */
export const setLocalOnly = (on: boolean) =>
  request<SettingsView>("POST", ROUTES.settings_local_only, { local_only: on } satisfies LocalOnlyBody);

/** Whether a newer version is out, as last read; asks nobody. */
export const updates = () => request<UpdateView>("GET", ROUTES.updates);

/** Asks the release page now. */
export const checkUpdates = () => request<UpdateView>("POST", ROUTES.updates_check);

/** Where an update of Athena herself stands (ADR 0212). */
export const renewal = () => request<RenewalView>("GET", ROUTES.renewal);
export const changeRenewal = (body: RenewalBody) => request<RenewalView>("POST", ROUTES.renewal, body);

/** Athena's manner (ADR 0040): any of the four; an omitted one keeps what is stored. */
export const setManner = (body: MannerBody) => request<SettingsView>("POST", ROUTES.settings_manner, body);
/** How long an exchange is kept, in days; null keeps every one (ADR 0039). */
export const setEpisodeDays = (days: number | null) =>
  request<SettingsView>("POST", ROUTES.settings_memory, { episode_days: days } satisfies MemorySettingsBody);
/** A project's own engine and model, over the Settings choice (ADR 0032 as amended; ADR 0055 for `override`). */
export const setSpaceEngine = (id: string, body: SpaceEngineBody) =>
  request<SpaceSummary>("POST", path(ROUTES.space_engine, { id }), body);
/** Back to the Settings choice; `override` over a replay hold (ADR 0055). */
export const clearSpaceEngine = (id: string, override?: boolean) =>
  request<SpaceSummary>("DELETE", path(ROUTES.space_engine, { id }) + query({ override: override ? "true" : undefined }));

export const activeSpace = () => request<ActiveSpace>("GET", ROUTES.active_space);
export const setActiveSpace = (spaceId: string) =>
  request<ActiveSpace>("POST", ROUTES.active_space, { space_id: spaceId });

// List routes answer wrapped (`{spaces}`, `{turns}`, `{cards}`); these unwrap them.
export const conversation = async (spaceId: string) =>
  (await conversationPage(spaceId)).turns;
/** The last turns, or the last before the turn `before`; `earlier` counts the questions before them. */
export const conversationPage = (spaceId: string, before?: string) =>
  request<TurnList>("GET", ROUTES.conversation + query({ space_id: spaceId, before }));
/** What was asked in a stretch of time (ISO 8601), in core and every project, each with its answer. */
export const conversationBetween = (since: string, until: string) => request<TurnList>("GET", ROUTES.conversation + query({ since, until, everywhere: 1 }));
/** `resolved` = approved or declined, the last decided first, `limit` of them, or all of a stretch of time (ISO 8601);
 *  omitted = every card. */
export type CardFilter = "waiting" | "resolved";
export const cards = async (state?: CardFilter, of: { spaceId?: string; limit?: number; since?: string; until?: string } = {}) =>
  (await request<CardList>("GET", ROUTES.cards + query({ state, space_id: of.spaceId, limit: of.limit, since: of.since, until: of.until }))).cards;
/** `edited` is the person's words for a twin's draft, sent only when they changed it (ADR 0009). */
export const decide = (cardId: string, verdict: Verdict, edited?: DecisionEdit) =>
  request<Card>("POST", path(ROUTES.decision, { card_id: cardId }), edited ? { verdict, edited } : { verdict });
/** Newest first; `spaceId` keeps one project's rows and totals ("core" for core's); `months` adds the
 *  newest that many calendar months' totals (ADR 0083), and `by` each of them in its parts, over every project; `called`
 *  tells when calls were in the last so many hours. */
export const ledger = (limit?: number, spaceId?: string, months?: number, by?: LedgerBy, called?: number) =>
  request<LedgerPage>(
    "GET",
    ROUTES.ledger + query({ limit, space: spaceId === undefined ? undefined : spaceRef(spaceId), months, by, called }),
  );

// A project's sites (ADR 0014): listed (stale ones are looked at again, changes arrive as `site`),
// looked at now, or opened in her browser for the person to sign in again.
export const spaceSites = async (id: string) => (await request<SiteList>("GET", path(ROUTES.space_sites, { id }))).sites;
export const siteCheck = (id: string, origin: string) =>
  request<Site>("POST", path(ROUTES.space_site_check, { id }), { origin } satisfies SiteBody);
export const siteSignIn = (id: string, origin: string) =>
  request<SignInStarted>("POST", path(ROUTES.space_site_sign_in, { id }), { origin } satisfies SiteBody);
/** What was read of a file (ADR 0139): from `start` on, or the parts around the place `at`. */
export const fileRead = (id: string, fileId: string, from: { at?: string; start?: number; limit?: number } = {}) =>
  request<FileRead>("GET", path(ROUTES.space_file_read, { id, file_id: fileId }) + query(from));
/** Reads a file, or reads again one that could not be read whole. */
export const readFileAgain = (id: string, fileId: string) =>
  request<FileItem>("POST", path(ROUTES.space_file_read, { id, file_id: fileId }));
/** How a file writes its days with slashes, by the person's word: the day first or the month. */
export const setFileDays = (id: string, fileId: string, days: "day_first" | "month_first") =>
  request<FileItem>("POST", path(ROUTES.space_file_read, { id, file_id: fileId }) + query({ days }));
/** What she may read in this project by a signed card (ADR 0139), and taking one of them back. */
export const spaceReads = async (id: string) => (await request<ReadGrants>("GET", path(ROUTES.space_reads, { id }))).reads;
export const takeBackRead = async (id: string, kind: ReadKind, ref: string) =>
  (await request<ReadGrants>("DELETE", path(ROUTES.space_reads, { id }) + query({ kind, ref }))).reads;
/** The files her browser and her apps left in the project, newest first. */
export const spaceFiles = async (id: string) => (await request<FileList>("GET", path(ROUTES.space_files, { id }))).files;
/** Takes a file out of a project, with everything that was made from it. */
export const leaveFileOut = (id: string, fileId: string) => request<FileItem>("DELETE", path(ROUTES.space_file, { id, file_id: fileId }));
/** One of the project's files, its bytes as kept (ADR 0098): a picture a build-up's material names. */
export const spaceFile = (id: string, fileId: string, signal?: AbortSignal) =>
  requestBlob("GET", path(ROUTES.space_file, { id, file_id: fileId }), undefined, signal);

// A project's apps by kind (ADR 0025): listed, wired (kind first), looked at now, removed; a paired
// computer's copy is attached as another instance (ADR 0026). Changes arrive as `app` events.
export const spaceApps = async (id: string) => (await request<AppList>("GET", path(ROUTES.space_apps, { id }))).apps;
export const addSpaceApp = (id: string, body: AppNew) => request<App>("POST", path(ROUTES.space_apps, { id }), body);
export const removeSpaceApp = (id: string, appId: string) =>
  request<unknown>("DELETE", path(ROUTES.space_app, { id, app_id: appId }));
export const probeSpaceApp = (id: string, appId: string) =>
  request<App>("POST", path(ROUTES.space_app_probe, { id, app_id: appId }));
export const attachRemote = (id: string, appId: string, body: AppRemoteNew) =>
  request<App>("POST", path(ROUTES.space_app_remotes, { id, app_id: appId }), body);
/** Stop using a paired computer's copy of a project app; answers the project's apps. */
export const detachRemote = async (id: string, appId: string, peerId: string) =>
  (await request<AppList>("DELETE", path(ROUTES.space_app_remote, { id, app_id: appId, peer_id: peerId }))).apps;
// Outside agents a person lets into a project (spark agent-leases): listed, connected (the answer is
// the only time the config is shown), revoked at once; the notes they leave, newest first.
export const listAgents = async (id: string) => (await request<AgentList>("GET", path(ROUTES.space_agents, { id }))).agents;
export const connectAgent = (id: string, body: AgentLeaseNew) => request<AgentConnect>("POST", path(ROUTES.space_agents, { id }), body);
export const revokeAgent = (id: string, leaseId: string) =>
  request<unknown>("DELETE", path(ROUTES.space_agent, { id, lease_id: leaseId }));
export const listAgentNotes = async (id: string) => (await request<AgentNoteList>("GET", path(ROUTES.space_agent_notes, { id }))).notes;
// This computer's own apps, outside every project, and the ones it offers paired computers (ADR 0026).
export const deviceApps = async () => (await request<AppList>("GET", ROUTES.device_apps)).apps;
export const addDeviceApp = (body: AppNew) => request<App>("POST", ROUTES.device_apps, body);
export const removeDeviceApp = (appId: string) => request<unknown>("DELETE", path(ROUTES.device_app, { app_id: appId }));
export const probeDeviceApp = (appId: string) => request<App>("POST", path(ROUTES.device_app_probe, { app_id: appId }));
/** Switch a device app's offer, or change its output folder ("" clears it). */
export const patchDeviceApp = (appId: string, body: AppPatch) => request<App>("POST", path(ROUTES.device_app, { app_id: appId }), body);
/** What a paired computer offers this one, asked of it now. */
export const peerOffers = async (peerId: string) =>
  (await request<OfferedList>("GET", path(ROUTES.peer_offers, { peer_id: peerId }))).offered;

// Records and the report (business Phase 1): the report answers whole, with every number computed by
// the daemon; a verdict answers the track's new revision.
export const spaceReport = (id: string) => request<ReportView>("GET", path(ROUTES.space_report, { id }));
/** Arrange the report now; a question the person names may reuse a saved layout first (ADR 0045). */
export const composeReport = (id: string, body?: ComposeBody) =>
  request<ReportView>("POST", path(ROUTES.space_report_compose, { id }), body);
export const reportElsewhere = (id: string) => request<HostReport>("GET", path(ROUTES.space_report_elsewhere, { id }));
export const setReportPins = (id: string, pinned: string[]) =>
  request<ReportView>("PUT", path(ROUTES.space_report_pins, { id }), { pinned } satisfies PinsBody);
export const trackVerdict = (recordId: string, body: TrackVerdictBody) =>
  request<RecordItem>("POST", path(ROUTES.record_verdict, { id: recordId }), body);
/** An item ticked, or its tick taken back: a revision by the person. */
export const tickRecord = (recordId: string, done: boolean) =>
  request<RecordItem>("POST", path(ROUTES.record_tick, { id: recordId }), { done } satisfies TickBody);
export const spaceRecords = async (id: string, kind?: RecordKind) =>
  (await request<RecordList>("GET", path(ROUTES.space_records, { id }) + query({ kind }))).records;
/** Every revision of one record, oldest first, with where each came from (ADR 0042). */
export const recordHistory = async (recordId: string) =>
  (await request<RecordList>("GET", path(ROUTES.record_history, { id: recordId }))).records;
/** The record kinds a project keeps, from the catalog. */
export const setKinds = (id: string, kinds: RecordKind[]) =>
  request<KindsBody>("PUT", path(ROUTES.space_kinds, { id }), { kinds } satisfies KindsBody);
/** Forget one source's revisions, and the report's parts that read only it (ADR 0045). */
export const forgetSource = (id: string, origin: RecordOrigin) =>
  request<SourceForgotten>("POST", path(ROUTES.space_records_forget, { id }), { origin } satisfies ForgetSourceBody);
// The report's versions, the person's own edit, its saved patterns and refusals (ADRs 0044, 0045).
export const reportVersions = (id: string) => request<ReportVersionList>("GET", path(ROUTES.space_report_versions, { id }));
/** Saves an earlier version's layout as the newest one; history is never rewritten. */
export const rollbackReport = (id: string, version: number) =>
  request<ReportView>("POST", path(ROUTES.space_report_rollback, { id, version: String(version) }));
/** The whole report as it should stand: it passes the door whole, or is refused with every reason. */
export const editReport = (id: string, spec: ReportSpec) =>
  request<ReportView>("PUT", path(ROUTES.space_report_spec, { id }), { spec } satisfies ReportEditBody);
export const reportPatterns = (id: string) => request<ReportPatternList>("GET", path(ROUTES.space_report_patterns, { id }));
/** The records behind a figure (ADR 0093): what a part's, a stage's or a side's binding reads now. */
export const reportEvidence = (id: string, binding: Binding) =>
  request<Evidence>("POST", path(ROUTES.space_report_evidence, { id }), { binding } satisfies EvidenceBody);
export const reportRejections = (id: string) =>
  request<ReportRejectionList>("GET", path(ROUTES.space_report_rejections, { id }));
/** A part she showed in a reply (ADR 0022), pinned onto the project's report. */
export const pinPart = (id: string, body: PinPartBody) =>
  request<ReportView>("POST", path(ROUTES.space_report_pin_part, { id }), body);
/** What an outside host may see of the report (ADR 0021): read, chosen, or back to the whole report. */
export const reportShare = (id: string) => request<HostShare>("GET", path(ROUTES.space_report_share, { id }));
export const setReportShare = (id: string, body: HostShareBody) =>
  request<HostShare>("PUT", path(ROUTES.space_report_share, { id }), body);
export const clearReportShare = (id: string) => request<HostShare>("DELETE", path(ROUTES.space_report_share, { id }));
/** Three ways of keeping the layout replayed over the project's record changes (simulated). */
export const reportSavings = (id: string) => request<ReportSavings>("GET", path(ROUTES.space_report_savings, { id }));
/** An outside host's plain leases on a project (ADR 0021), newest first; revoking ends one at once. */
export const spaceLeases = async (id: string) =>
  (await request<PlainLeaseList>("GET", path(ROUTES.space_leases, { id }))).leases;
export const revokeLease = (id: string, leaseId: string) =>
  request<PlainLease>("DELETE", path(ROUTES.space_lease, { id, lease_id: leaseId }));

// The drafts the person judged (ADR 0053) and the replays that set two engines side by side on them
// (ADR 0054); a project may hold an engine switch until a replay passes (ADR 0055).
export const spaceExamples = async (id: string) =>
  (await request<ExampleList>("GET", path(ROUTES.space_examples, { id }))).examples;
/** One example with what the model read, redacted, as a replay sends it. */
export const spaceExample = (id: string, exId: string) =>
  request<JudgedExample>("GET", path(ROUTES.space_example, { id, ex_id: exId }));
export const deleteExample = (id: string, exId: string) =>
  request<ExampleDeleted>("DELETE", path(ROUTES.space_example, { id, ex_id: exId }));
/** Starts a replay (202); it works in the background, so read it again with `replay`. */
export const startReplay = (id: string, body: ReplayBody) => request<ReplayRun>("POST", path(ROUTES.space_replays, { id }), body);
export const spaceReplays = async (id: string) =>
  (await request<ReplayList>("GET", path(ROUTES.space_replays, { id }))).replays;
export const replay = (replayId: string) => request<ReplayRun>("GET", path(ROUTES.replay, { id: replayId }));
export const replayHold = (id: string) => request<ReplayHold>("GET", path(ROUTES.space_replay_hold, { id }));
export const setReplayHold = (id: string, body: ReplayHoldBody) =>
  request<ReplayHold>("POST", path(ROUTES.space_replay_hold, { id }), body);

// Leaving with your data (export.md) and the daemon's own status (ADR 0051).
export const exportAll = () => request<ExportBundle>("GET", ROUTES.export);
export const exportLayouts = () => request<LayoutsExport>("GET", ROUTES.export_layouts);
export const daemonStatus = () => request<DaemonStatus>("GET", ROUTES.status);

// Routines (business Phase 2): what Athena does on her own in a project. A change answers the routine;
// Run now answers the run it recorded (it may take a minute); the runs come newest first.
export const spaceRoutines = async (id: string) =>
  (await request<RoutineList>("GET", path(ROUTES.space_routines, { id }))).routines;
/** Every project's, in one answer. */
export const everyRoutine = async () => (await request<RoutineList>("GET", ROUTES.routines)).routines;
export const changeRoutine = (id: string, body: RoutineBody) =>
  request<Routine>("PATCH", path(ROUTES.routine, { id }), body);
export const runRoutine = (id: string) => request<RoutineRun>("POST", path(ROUTES.routine_run, { id }));
export const routineRuns = async (id: string) =>
  (await request<RunList>("GET", path(ROUTES.routine_runs, { id }))).runs;

// Usage (ADR 0071, ADR 0072): plan limits, key budgets and Claude accounts. A setting answers every setting
// and an account change every account, so the page shows what was stored. An admin key is sent once.
export const usage = () => request<UsageView>("GET", ROUTES.usage);
/** Every way she can think, on this computer and on those paired with it (ADR 0118). */
export const usageAcross = () => request<UsageAcross>("GET", ROUTES.usage_across);
/** Reads every watched plan and cost report now; it starts programs, so it may take a while. */
export const refreshUsage = () => request<UsageView>("POST", ROUTES.usage_refresh);
// The free trial (docs/features/trial.md). Every call but the last answers how it stands; what is left is our service's
// own figure. The page for an invitation or a monthly plan opens in the person's browser (`openExternal`).
export const trial = () => request<TrialView>("GET", ROUTES.trial);
export const askTrial = () => request<TrialView>("POST", ROUTES.trial_ask);
export const unaskTrial = () => request<TrialView>("DELETE", ROUTES.trial_ask);
export const trialCode = (code: string) => request<TrialView>("POST", ROUTES.trial_code, { code } satisfies TrialCodeBody);
export const refreshTrial = () => request<TrialView>("POST", ROUTES.trial_refresh);
export const giveTrialBack = () => request<TrialView>("DELETE", ROUTES.trial);
export const trialPlan = () => request<TrialPlanPage>("POST", ROUTES.trial_plan);
export const usageHistory = (source: string, window: string, days?: number) =>
  request<UsageHistory>("GET", ROUTES.usage_history + query({ source, window, days }));
export const usageSettings = async () => (await request<UsageSettingList>("GET", ROUTES.usage_settings)).settings;
/** `null` puts the default back, or clears a budget. */
export const setUsageSetting = async (key: string, value: UsageSettingBody["value"]) =>
  (await request<UsageSettingList>("POST", ROUTES.usage_settings, { key, value } satisfies UsageSettingBody)).settings;
export const usageAccounts = async () => (await request<UsageAccountList>("GET", ROUTES.usage_accounts)).accounts;
export const addUsageAccount = async (body: UsageAccountBody) =>
  (await request<UsageAccountList>("POST", ROUTES.usage_accounts, body)).accounts;
export const removeUsageAccount = async (id: string) =>
  (await request<UsageAccountList>("DELETE", path(ROUTES.usage_account, { id }))).accounts;
/** Athena's next Claude call runs on this account. */
export const switchUsageAccount = async (id: string) =>
  (await request<UsageAccountList>("POST", path(ROUTES.usage_account_use, { id }))).accounts;
/** Opens Claude Code's own sign-in for the account; the answer says whether it opened, and the command. */
export const signInUsageAccount = (id: string) =>
  request<UsageSignIn>("POST", path(ROUTES.usage_account_sign_in, { id }));
export const saveUsageAdminKey = (provider: UsageProvider, key: string) =>
  request<UsageView>("POST", path(ROUTES.usage_admin_key, { provider }), { key } satisfies UsageAdminKeyBody);
export const deleteUsageAdminKey = (provider: UsageProvider) =>
  request<UsageView>("DELETE", path(ROUTES.usage_admin_key, { provider }));

// Twins (ADR 0008-0010): every setup change answers the whole twin. `say` and `rehearse` stream NDJSON.
export const twins = () => request<TwinPage>("GET", ROUTES.twins);
export const createTwin = (spaceId: string) =>
  request<TwinDetail>("POST", ROUTES.twins, { space_id: spaceId } satisfies NewTwinBody);
export const twin = (id: string) => request<TwinDetail>("GET", path(ROUTES.twin, { id }));
export const twinSay = (id: string, body: TwinSayBody, onEvent: (e: TwinSetupEvent) => void, signal?: AbortSignal) =>
  streamNdjson<TwinSetupEvent>("POST", path(ROUTES.twin_say, { id }), body, onEvent, signal);
export const twinConfirm = (id: string, pieces: string[]) =>
  request<TwinDetail>("POST", path(ROUTES.twin_confirm, { id }), { pieces } satisfies PiecesBody);
export const twinDrop = (id: string, pieces: string[]) =>
  request<TwinDetail>("POST", path(ROUTES.twin_drop, { id }), { pieces } satisfies PiecesBody);
/** The messages its voice is learned from, by id, pasted ones too: one engine call, then the whole twin,
 * each line it learned with the words it shows in (`Piece.shown`). Only pasted ones need no account. With
 * `facts` false only how the person writes is learned, and nothing about them is noticed. */
export const twinSamples = (id: string, ids: string[], facts = true) =>
  request<TwinDetail>("POST", path(ROUTES.twin_samples, { id }), (facts ? { ids } : { ids, facts }) satisfies SamplesBody);
/** What the person sent last from one connected account, to be seen before it is read: nothing of it is
 * stored, and no engine reads it. */
export const sentMessages = async (from: SentMessages["channel"]) =>
  (await request<SentMessages>("GET", `${ROUTES.sent_messages}?channel=${encodeURIComponent(from)}`)).messages;
export const twinDials = (id: string, body: DialsBody) =>
  request<TwinDetail>("POST", path(ROUTES.twin_dials, { id }), body);
export const twinPages = (id: string, ids: string[]) =>
  request<TwinDetail>("POST", path(ROUTES.twin_pages, { id }), { ids } satisfies PagesBody);
/** `inbox`: with the task inbox picked, the Notion page it reads. */
export const twinChores = (id: string, ids: string[], inbox?: string) =>
  request<TwinDetail>("POST", path(ROUTES.twin_chores, { id }), (inbox ? { ids, inbox } : { ids }) satisfies ChoresBody);
export const twinAutonomy = (id: string, body: AutonomyBody) =>
  request<TwinDetail>("POST", path(ROUTES.twin_autonomy, { id }), body);
export const twinMemory = (id: string, body: MemoryBody) =>
  request<TwinDetail>("POST", path(ROUTES.twin_memory, { id }), body);
export const twinRehearse = (id: string, goal: string, onEvent: (e: TwinRehearsalEvent) => void, signal?: AbortSignal) =>
  streamNdjson<TwinRehearsalEvent>(
    "POST",
    path(ROUTES.twin_rehearse, { id }),
    { goal } satisfies RehearseBody,
    onEvent,
    signal,
  );
export const twinMark = (id: string, body: MarkBody) =>
  request<TwinDetail>("POST", path(ROUTES.twin_mark, { id }), body);
export const twinGoLive = (id: string) => request<TwinDetail>("POST", path(ROUTES.twin_golive, { id }));
export const twinPause = (id: string) => request<TwinDetail>("POST", path(ROUTES.twin_pause, { id }));
export const startMission = (id: string, body: NewMissionBody) =>
  request<Mission>("POST", path(ROUTES.twin_missions, { id }), body);
export const mission = (id: string, mid: string) => request<Mission>("GET", path(ROUTES.twin_mission, { id, mid }));
/** The new entry slip: recent conversations (Gmail's, or Outlook's, Slack's or the WhatsApp chats dropped
 * in when named), newest first, and Athena's suggested goals for one. */
export const twinThreads = async (id: string, channel?: Exclude<ConnectorKind, "notion">) =>
  (
    await request<ThreadList>(
      "GET",
      path(ROUTES.twin_threads, { id }) + (channel ? `?channel=${encodeURIComponent(channel)}` : ""),
    )
  ).threads;
/** A chat exported from WhatsApp, dropped in (ADR 0097): without `me` it only says who is in it. */
export const importChat = (id: string, body: ImportBody) =>
  request<ChatImport>("POST", path(ROUTES.twin_import, { id }), body);
export const twinGoals = async (id: string, body: GoalsBody) =>
  (await request<GoalList>("POST", path(ROUTES.twin_goals, { id }), body)).goals;
/** How it sounds now: one engine call, kept by the daemon until its voice changes. */
export const twinPreview = (id: string) => request<TwinPreview>("GET", path(ROUTES.twin_preview, { id }));
/** A message the person wrote, kept for a web channel's voice or, with no channel, for the voice as a
 * whole (`twinSamples` then learns from it); answers the whole twin. */
export const twinPaste = (id: string, body: PasteBody) =>
  request<TwinDetail>("POST", path(ROUTES.twin_paste, { id }), body);
/** Takes out a message they pasted, and all that was learned from it alone; what they confirmed stays. */
export const twinUnpaste = (id: string, sample: string) =>
  request<TwinDetail>("DELETE", path(ROUTES.twin_pasted, { id, sample }));
/** The rule on who and what for a channel, or one thread of it (ADR 0047); all sides empty removes it. */
export const twinRules = (id: string, body: TwinRuleBody) =>
  request<TwinDetail>("POST", path(ROUTES.twin_rules, { id }), body);
/** The person adds a line the twin speaks on (Gmail, Outlook or Slack, connected first) and the messages
 * they sent there are listed for its voice; again, they are read again. Answers the whole twin. */
export const twinChannel = (id: string, kind: TwinChannelBody["kind"]) =>
  request<TwinDetail>("POST", path(ROUTES.twin_channels, { id }), { kind } satisfies TwinChannelBody);

// A project shared with other people (ADR 0066). A refusal of another person's message answers the
// `Refusal` with its status, which `request` throws as a DaemonError like any other.
export const peopleSelf = () => request<SelfView>("GET", ROUTES.people_self);
/** Share a project ("core" is never shared); `name` is the name the people in it know you by. */
export const shareProject = (spaceId: string, name: string) =>
  request<ShareAnswer>("POST", path(ROUTES.people_share, { space_id: spaceId }), { name } satisfies PeopleShareBody);
export const invitePerson = (body: PeopleInviteBody) => request<InviteAnswer>("POST", ROUTES.people_invites, body);
/** Withdraw an invitation while it is unused. */
export const withdrawInvite = (inviteId: string) =>
  request<OkAnswer>("DELETE", path(ROUTES.people_invite, { invite_id: inviteId }));
export const peopleOffers = async () => (await request<OffersAnswer>("GET", ROUTES.people_offers)).items;
/** An invitation as it was sent to this computer, kept as an offer; nothing else happens. */
export const importOffer = (envelope: Envelope) =>
  request<OfferItem>("POST", ROUTES.people_offers_import, { envelope } satisfies OfferImportBody);
export const acceptOffer = (inviteId: string, name: string) =>
  request<OkAnswer>("POST", path(ROUTES.people_offer_accept, { invite_id: inviteId }), { name } satisfies OfferAcceptBody);
export const declineOffer = (inviteId: string) =>
  request<OkAnswer>("DELETE", path(ROUTES.people_offer, { invite_id: inviteId }));
export const peopleMembers = (shareId: string) =>
  request<MembersAnswer>("GET", path(ROUTES.people_members, { share_id: shareId }));
/** Stop sending to them at once; the answer says what they already hold. */
export const removeMember = (shareId: string, fp: string) =>
  request<RemoveAnswer>("DELETE", path(ROUTES.people_member, { share_id: shareId, fp }));
export const leaveShare = (shareId: string) =>
  request<OkAnswer>("POST", path(ROUTES.people_leave, { share_id: shareId }));
/** Every shared project, and where each person's copy stands. */
/** Every version of the reports other people sent, over all projects, newest first; and one with its figures of now. */
export const sentReports = () => request<SentReports>("GET", ROUTES.people_received);
export const sentReport = (shareId: string, version: number) =>
  request<SentReportView>("GET", path(ROUTES.people_report, { share_id: shareId, version: String(version) }));
export const peopleProjects = async () => (await request<ProjectsAnswer>("GET", ROUTES.people_projects)).items;
/** Your invitations that nobody used and that still could be, newest first. */
export const peopleInvites = async () => (await request<InvitesAnswer>("GET", ROUTES.people_invites)).items;
/** What waits, as one bundle part (`more`: call again for the rest). */
export const exportPeopleBundle = (body: BundleExportBody = {}) =>
  request<BundleAnswer>("POST", ROUTES.people_bundle_export, body);
export const importPeopleBundle = (bundleB64: string) =>
  request<BundleAnswer>("POST", ROUTES.people_bundle_import, { bundle_b64: bundleB64 } satisfies BundleImportBody);

/** The people this Athena exchanges parcels with, and whose Athena is there, by the last exchanges (ADR 0118). */
export const friends = () => request<FriendsAnswer>("GET", ROUTES.people_friends);
/** The same after each of them was asked. One who does not answer costs four seconds, all of them together. */
export const askFriends = () => request<FriendsAnswer>("POST", ROUTES.people_friends_ask);

// Connected accounts (ADR 0008): Google sign-in runs in the browser, so `connect` starts a flow to watch.
export const connections = async () => (await request<ConnectionList>("GET", ROUTES.connectors)).connections;
export const connect = (kind: ChannelKind, body: ConnectBody) =>
  request<ConnectFlow>("POST", path(ROUTES.connector_connect, { kind }), body);
export const connectFlow = (kind: ChannelKind) => request<ConnectFlow>("GET", path(ROUTES.connector_flow, { kind }));
export const disconnect = (kind: ChannelKind) =>
  request<Connection>("POST", path(ROUTES.connector_disconnect, { kind }));
export const probeConnection = (kind: ChannelKind) =>
  request<Connection>("POST", path(ROUTES.connector_probe, { kind }));

// Devices (ADR 0017): this computer, the ones it pairs with, and the requests waiting on its person.
// `/devices/events` (the nudge stream) is followed in fleet.ts, not here.
export const devices = () => request<DevicesView>("GET", "/devices");
/** The other devices on the private network, to pick the join form's address from. */
export const overlayPeers = () => request<OverlayPeers>("GET", "/devices/overlay");
export const renameSelf = (name: string) =>
  request<{ ok: boolean; self: DevicesView["self"] }>("PUT", "/devices/self", { name });
export const setBeacon = (on: boolean) =>
  request<{ ok: boolean; beacon: DevicesView["beacon"] }>("PUT", "/devices/beacon", { on });
/** Open a pairing window: a phone's QR url, or a code another PC types in. */
export const openPairing = (kind: DeviceKind) => request<PairingWindow>("POST", "/devices/pairing", { kind });
/** Approve (grants may only narrow what was asked) or decline one pending request. */
export const answerPending = (
  pairingId: string,
  choice: "approve" | "decline",
  grants: readonly Grant[] | null,
  expiresDays: number | null = null,
) =>
  request<{ ok: boolean; state: string; peer: unknown }>("POST", `/devices/pending/${encodeURIComponent(pairingId)}`, {
    choice,
    grants: grants === null ? null : [...grants],
    expires_days: expiresDays,
  });
/** Core memories a paired device holds otherwise (ADR 0052), newest first; `total` counts them all. */
export const memoryConflicts = () => request<MemoryConflicts>("GET", ROUTES.memory_conflicts);
/** Revoke a peer, at once: its next request is refused. */
export const revokeDevice = (peerId: string) =>
  request<{ ok: boolean; revoked: string }>("DELETE", `/devices/${encodeURIComponent(peerId)}`);
/** Ask the PC at `address` to let this one in, with the code its person read out. */
export const joinDevice = (address: string, code: string, grants: readonly Grant[], port?: number) =>
  request<{ ok: boolean; join: JoinView }>("POST", "/devices/join", {
    address,
    code,
    requested_grants: [...grants],
    ...(port !== undefined ? { port } : {}),
  });
/** Ask another computer of this person to connect, without a code; with no address, the one that is on. */
export const connectDevice = (address?: string) =>
  request<{ ok: boolean; connect: ConnectView }>("POST", "/devices/connect", address === undefined ? {} : { address });
/** Stop asking. What is already shown there is not taken back. */
export const stopConnecting = () => request<{ ok: boolean; stopped: boolean }>("DELETE", "/devices/connect");
/** What really works between this computer and a connected one, line by line; one small turn runs there. */
export const checkDevice = (peerId: string) =>
  request<{ ok: boolean; lines: CheckLine[] }>("POST", `/devices/${encodeURIComponent(peerId)}/check`);

// A message to another computer, and that computer's turn read back through this one (ADR 0017).
/** Send a message to a paired computer; its Athena runs it as a turn and answers with a job id. */
export const sendMessage = (peerId: string, text: string) =>
  request<{ ok: boolean; request_id: string; peer_id: string }>(
    "POST",
    `/devices/${encodeURIComponent(peerId)}/message`,
    { text },
  );
export { peerTurn as turn } from "./relay";

// --- what the Lumen port adds (docs/concepts/next-gen-ui/PORT.md, "Contract") -------------------------

/** A route the contract names before its track builds it answers 501 `not_built` with that track in its
 *  reason (ADR 0080); a window shows the control as planned, with the reason, instead of an error. */
export const isNotBuilt = (e: unknown): e is DaemonError => e instanceof DaemonError && e.error === "not_built";

// The project build-up (ADR 0080): one sentence, a few questions, one signature.
/** The open ones: those that grow `project`, or with "none" those that belong to no project yet. */
export const buildUps = async (project: string) => (await request<BuildUpList>("GET", ROUTES.buildups + query({ project }))).buildups;
/** Starts from the sentence; `grows` names a project to grow, so only what changed is asked. Read it
 *  with `buildUpSay` next. */
export const startBuildUp = (body: NewBuildUpBody) => request<BuildUp>("POST", ROUTES.buildups, body);
export const buildUp = (id: string) => request<BuildUp>("GET", path(ROUTES.buildup, { id }));
export const abandonBuildUp = (id: string) => request<BuildUpAbandoned>("DELETE", path(ROUTES.buildup, { id }));
/** With no body Athena reads the sentence (again, after `stopped`); with `question` and `text`, the
 *  person's own words as that answer. Her narration streams, then the build-up after each step. */
export const buildUpSay = (
  id: string,
  body: BuildUpSayBody,
  onEvent: (e: BuildUpEvent) => void,
  signal?: AbortSignal,
) => streamNdjson<BuildUpEvent>("POST", path(ROUTES.buildup_say, { id }), body, onEvent, signal);
/** Where the software of a request is built (ADR 0104): in a folder its signature makes, in one that is
 *  there, or nowhere. Go on with `buildUpSay`. */
export const placeBuildUp = (id: string, body: BuildUpFolderBody) =>
  request<BuildUp>("POST", path(ROUTES.buildup_folder, { id }), body);
/** Answers, or changes an answer; `last.pruned` names the answers that no longer apply. */
export const answerBuildUp = (id: string, question: string, body: AnswerBody) =>
  request<BuildUp>("PUT", path(ROUTES.buildup_answer, { id, question }), body);
/** Decide for me: Athena answers this one with her suggestion (source `athena`). */
export const decideForMe = (id: string, question: string) =>
  request<BuildUp>("POST", path(ROUTES.buildup_decide, { id, question }));
/** Not sure yet: Athena assumes, and the signature lists it to confirm later (source `assumed`). */
export const notSureYet = (id: string, question: string) =>
  request<BuildUp>("POST", path(ROUTES.buildup_assume, { id, question }));
export const decideTheRest = (id: string) => request<BuildUp>("POST", path(ROUTES.buildup_decide_rest, { id }));
/** The one signature: `rev` is the revision whose signature the person saw (409 `review_stale` if not). `twin`: false
 *  when they took the proposed twin off the paper. */
export const signBuildUp = (id: string, rev: number, twin?: false) =>
  request<BuildUpSigned>("POST", path(ROUTES.buildup_sign, { id }), { rev, ...(twin === false ? { twin } : {}) } satisfies BuildUpSignBody);
// A question put to other makers' models (ADR 0135). Reading and `consultMakers` ask no model.
/** Who may be asked about a question, what a press would send, and what was said, the newest first. */
export const consults = (surface: ConsultSurface, ref: string) =>
  request<Consults>("GET", `${ROUTES.consults}?${new URLSearchParams({ surface, ref })}`);
export const askConsult = (surface: ConsultSurface, ref: string) =>
  request<Consult>("POST", ROUTES.consults, { surface, ref } satisfies ConsultAskBody);
export const stopConsult = (id: string) => request<Consult>("POST", path(ROUTES.consult_stop, { id }));
export const takeConsult = (id: string, body: ConsultTakeBody) =>
  request<Consult>("POST", path(ROUTES.consult_take, { id }), body);
/** `whole`: with the models and efforts each may be asked with; `again`: look anew at what is here. */
export const consultMakers = (how: { whole?: boolean; again?: boolean } = {}) =>
  request<ConsultMakers>("GET", `${ROUTES.consult_makers}${how.again ? "?again=true" : how.whole ? "?whole=true" : ""}`);
/** `on: true` is the person's yes to what the sheet says is sent. */
export const setConsultMaker = (maker: KeyProvider, body: ConsultMakerBody) =>
  request<ConsultMakers>("POST", path(ROUTES.consult_maker, { maker }), body);

export const spaceWorkspace = (id: string) => request<WorkspaceSpec>("GET", path(ROUTES.space_workspace, { id }));

// Think lab (ADR 0101). `id` is the lab's project. Every change answers the whole lab and its round.
export const labs = async () => (await request<LabList>("GET", ROUTES.labs)).labs;
/** A new, empty lab from one sentence. Nothing is asked yet: `thinkLab` starts the first question. */
export const startLab = (body: LabNew) => request<Lab>("POST", ROUTES.labs, body);
export const lab = (id: string) => request<Lab>("GET", path(ROUTES.lab, { id }));
/** An option's own changes, at once and without a model; or `skip`, not now. */
export const answerLab = (id: string, body: LabAnswerBody) =>
  request<LabMoved>("POST", path(ROUTES.lab_answer, { id }), body);
/** The person's own words: a model turns them into changes, so this one takes seconds. */
export const sayInLab = (id: string, body: LabSayBody) =>
  request<LabMoved>("POST", path(ROUTES.lab_say, { id }), body);
/** What the person changed by hand: checked at the same door as an answer's changes, and no model is asked. */
export const handInLab = (id: string, body: LabHandBody) =>
  request<LabMoved>("POST", path(ROUTES.lab_hand, { id }), body);
export const keepInLab = (id: string, body: LabKeepBody) =>
  request<LabMoved>("POST", path(ROUTES.lab_keep, { id }), body);
export const decideIdea = (id: string, ideaId: string, body: LabIdeaBody) =>
  request<LabMoved>("POST", path(ROUTES.lab_idea, { id, idea_id: ideaId }), body);
/** Takes back `Lab.last` and everything after it; the question it answered is asked again. */
export const undoInLab = (id: string) => request<LabMoved>("POST", path(ROUTES.lab_undo, { id }));
/** What the newest step back took away stands again, while nothing has come after it. */
export const againInLab = (id: string) => request<LabMoved>("POST", path(ROUTES.lab_again, { id }));
/** Prepares questions and drafts when none are ready or under way: on opening, and after `trouble`. */
export const thinkLab = (id: string) => request<Lab>("POST", path(ROUTES.lab_think, { id }));
/** How she changes this design from now on; it changes nothing by itself, and an offer that waits stays. */
export const wayInLab = (id: string, body: LabWayBody) => request<Lab>("POST", path(ROUTES.lab_way, { id }), body);
/** Takes and leaves parts of `Lab.offer` in one round: with what a part needs, and with what needs it. */
export const offerInLab = (id: string, body: LabOfferBody) => request<LabMoved>("POST", path(ROUTES.lab_offer, { id }), body);
/** Has her write the design on one page: it comes with the lab, as `sheet`, once everything said is on the map. */
export const sheetInLab = (id: string) => request<Lab>("POST", path(ROUTES.lab_sheet, { id }));
/** The tool the thing is built with, beside the design: what it says is read, compared, brought here or proposed there. */
export const besideLab = (id: string, body: LabBesideBody) => request<Lab>("POST", path(ROUTES.lab_beside, { id }), body);
export const bringToLab = (id: string, key: string) => request<LabMoved>("POST", path(ROUTES.lab_beside, { id }), { do: "bring", keys: [key] } satisfies LabBesideBody);
export const gamesOfLab = (id: string, address?: string) => request<LabGames>("POST", path(ROUTES.lab_beside, { id }), { do: "games", ...(address ? { address } : {}) } satisfies LabBesideBody);
export const stopLab = (id: string) => request<Lab>("POST", path(ROUTES.lab_stop, { id }));
export const labRounds = async (id: string) =>
  (await request<LabRounds>("GET", path(ROUTES.lab_rounds, { id }))).rounds;
/** How the map of a design was left: what was moved, what is unfolded, and the side of each area. */
export const labPlaces = (id: string) => request<LabPlaces>("GET", path(ROUTES.lab_places, { id }));
/** Takes the place of all of it. Moving a branch is no round, so taking it back is the window's: it sends what was before. */
export const placeInLab = (id: string, body: LabPlaces) => request<LabPlaces>("PUT", path(ROUTES.lab_places, { id }), body);

// After delivery (ADR 0081): the outcome with its receipts, then grow, reuse or close under one signature.
export const spaceOutcome = (id: string) => request<Outcome>("GET", path(ROUTES.space_outcome, { id }));
export const spaceDevelop = (id: string) => request<DevelopView>("GET", path(ROUTES.space_develop, { id }));
/** The path and the What I'll remember calls, all or nothing (409 `review_stale` when the view moved). */
export const develop = (id: string, body: DevelopBody) =>
  request<DevelopAnswer>("POST", path(ROUTES.space_develop, { id }), body);
export const reusePlaybooks = async () => (await request<ReuseList>("GET", ROUTES.reuse)).playbooks;
export const reusePlaybook = (id: string) => request<ReusePlaybook>("GET", path(ROUTES.reuse_one, { id }));
export const deleteReusePlaybook = (id: string) => request<ReuseDeleted>("DELETE", path(ROUTES.reuse_one, { id }));

// Look, locale and tone (ADR 0082). The palette goes through `setLook`; the locale reaches both
// windows on the `settings` event, as the look does.
export const setLocale = (locale: Locale) =>
  request<SettingsView>("POST", ROUTES.settings_locale, { locale } satisfies LocaleBody);
export const setTone = (body: ToneBody) => request<SettingsView>("POST", ROUTES.settings_tone, body);
/** What she calls the person (ADR 0110); an empty name takes it away. Both windows hear it on `settings`. */
export const setPerson = (body: PersonBody) => request<SettingsView>("POST", ROUTES.settings_person, body);

// Connected apps (ADR 0068): a desktop app reaches Athena until the person revokes it. `link_mcp` is the
// apps' own door, never a window's.
export const links = async () => (await request<LinkList>("GET", ROUTES.links)).links;
/** Files the `link_grant` card; the link is `waiting` until the person signs it. */
export const addLink = (body: LinkNew) => request<Link>("POST", ROUTES.links, body);
export const revokeLink = (id: string) => request<Link>("DELETE", path(ROUTES.link, { id }));
/** What to paste into the app; it holds no secret, so it can be shown again. */
export const linkConfig = (id: string) => request<LinkConfig>("GET", path(ROUTES.link_config, { id }));

// Voice (ADR 0069): a voice only hears the person and reads her words out; Athena writes every word.
// Hearing and speaking are chosen apart, and nothing downloads until the person asks, at the size shown.
export const voiceStatus = () => request<VoiceStatus>("GET", ROUTES.voice);
export const setVoice = (body: VoiceBody) => request<VoiceStatus>("POST", ROUTES.settings_voice, body);
export const installVoice = (body: VoiceInstallBody) => request<VoiceStatus>("POST", ROUTES.voice_install, body);
/** Cancels that side's running download, else removes its files. */
export const removeVoice = (side: VoiceDirection) =>
  request<VoiceStatus>("DELETE", `${ROUTES.voice_install}${query({ side })}`);
/** One recording (16 kHz mono 16-bit WAV, at most VOICE_HEAR_MAX_S) in, its words out; on-device only. */
export const hear = (wav: Blob) =>
  request<VoiceHeard>("POST", ROUTES.voice_hear, new Blob([wav], { type: "audio/wav" }));
/** Her words as audio (audio/wav) to play, never stored; on-device only. */
export const say = (text: string, signal?: AbortSignal) =>
  requestBlob("POST", ROUTES.voice_say, { text } satisfies VoiceSayBody, signal);
// A session on the person's ChatGPT voice; its moments arrive on `/events` as `voice_session`.
export const openVoiceSession = (body: VoiceSessionNew) => request<VoiceSession>("POST", ROUTES.voice_session, body);
export const endVoiceSession = (id: string) =>
  request<VoiceSessionEnded>("DELETE", path(ROUTES.voice_session_item, { id }));
/** The person has finished speaking (let go of the key); `heard` and `ended` follow on `/events`. */
export const finishVoiceSession = (id: string) =>
  request<VoiceSessionFinishing>("POST", path(ROUTES.voice_session_finish, { id }));
/** Queues a line in a `speak` session; it is `said` on `/events`, in order. */
export const sayInVoiceSession = (id: string, text: string) =>
  request<VoiceQueued>("POST", path(ROUTES.voice_session_say, { id }), { text } satisfies VoiceSayBody);

// Her ears and her quick voice (ADR 0112): files the window hears and speaks with by itself while a
// conversation with her is open. Nothing downloads until the person asks, at the size shown.
export const liveStatus = () => request<LiveStatus>("GET", ROUTES.voice_live);
export const installLive = (body: LiveInstallBody) => request<LiveStatus>("POST", ROUTES.voice_live_install, body);
/** Cancels that part's running download, else removes its files. */
export const removeLive = (part: LivePart) =>
  request<LiveStatus>("DELETE", `${ROUTES.voice_live_install}${query({ part })}`);
/** One file of a part that is `ready`, from this computer's disk. */
export const liveFile = (part: LivePart, name: string, signal?: AbortSignal) =>
  requestBlob("GET", path(ROUTES.voice_live_file, { part, name }), undefined, signal);

/** A call on an engine that `signal` ends there as well, so nothing goes on that nobody waits for. (The answer
 *  is one JSON object, read as a stream of one line: `request` takes no signal.) */
async function endable<T>(to: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const got: T[] = [];
  await streamNdjson<T>("POST", to, body, (answer) => got.push(answer), signal);
  if (!got[0]) throw new DaemonError(0, "bad_request", UNREACHABLE);
  return got[0];
}

// The first meeting (ADR 0113): what the person said that no prepared line answers. Its first message goes
// through `probeCandidate` with `text`, on an engine that is not chosen yet.
export const askInMeeting = (body: MeetingAskBody, signal?: AbortSignal) =>
  endable<MeetingAnswer>(ROUTES.meeting_ask, body, signal);

// Engines (ADR 0083, ADR 0095): try one before choosing it, and the models each offers.
export const probeCandidate = (engine: EngineId, body: CandidateProbeBody = {}, signal?: AbortSignal) =>
  endable<CandidateProbe>(path(ROUTES.engine_candidate_probe, { id: engine }), body, signal);
export const engineModels = (engine: EngineId) => request<EngineModels>("GET", path(ROUTES.engine_models, { id: engine }));

// One monthly cap over every project (ADR 0083); engines on a plan or on this computer are never metered.
/** Every project's month and limits in one read, for the page of all projects. */
export const projectsSpend = () => request<ProjectsSpend>("GET", ROUTES.spend_projects);
export const globalSpend = () => request<GlobalSpend>("GET", ROUTES.spend);
export const setGlobalSpend = (monthUsd: number | null) =>
  request<GlobalSpend>("POST", ROUTES.spend, { month_usd: monthUsd } satisfies GlobalSpendBody);

// How a need lives (LIFECYCLE.md): needs, schedules, what changed, adopted projects and their agent runs.
export const needs = () => request<NeedList>("GET", ROUTES.needs);
export const startNeed = (body: NeedBody) => request<NeedAnswer>("POST", ROUTES.needs, body);
export const keepNeed = (id: string, body: NeedKeepBody) =>
  request<NeedKept>("POST", path(ROUTES.need_keep, { id }), body);
export const forgetNeed = (id: string) => request<NeedForgotten>("DELETE", path(ROUTES.need, { id }));
export const addSchedule = (spaceId: string, body: ScheduleBody) =>
  request<{ routine: Routine }>("POST", path(ROUTES.space_schedules, { id: spaceId }), body);
/** `until` is the `at` of the answer that was on screen. */
export const markSeen = (spaceId: string, until?: string) =>
  request<SeenAnswer>("POST", path(ROUTES.space_seen, { id: spaceId }), (until ? { until } : {}) satisfies SeenBody);
export const changesSince = (spaceId: string) =>
  request<SinceAnswer>("GET", path(ROUTES.space_since, { id: spaceId }));
export const removeRoutine = (id: string) => request<RoutineRemoved>("DELETE", path(ROUTES.routine, { id }));
export const standing = () => request<StandingView>("GET", ROUTES.standing);
/** How hard this computer worked in the last so many hours, 1 to 168. */
export const load = (hours: number) => request<LoadView>("GET", `${ROUTES.load}?hours=${hours}`);
export const answerBackstop = (agree: boolean) =>
  request<StandingView>("POST", ROUTES.standing_backstop, { agree } satisfies BackstopBody);
export const answerAwake = (agree: boolean) =>
  request<StandingView>("POST", ROUTES.standing_awake, { agree } satisfies AwakeBody);
/** Every project that lies in one folder (ADR 0189): the last look, and what the person did with its list. */
export const many = () => request<Many>("GET", ROUTES.many);
export const lookOverMany = (body: ManyBody) => request<Many>("POST", ROUTES.many, body);
export const stopMany = () => request<Many>("POST", ROUTES.many_stop, {});
export const changeMany = (body: ManyChange) => request<Many>("POST", ROUTES.many_change, body);
/** What is signed for the ticked ones; the signature; the reading that follows it; and a new look at them. */
export const manyPaper = () => request<ManyPaper>("GET", ROUTES.many_paper);
export const signMany = () => request<Many>("POST", ROUTES.many_sign, {});
export const steerMany = (body: ManyRoundBody) => request<Many>("POST", ROUTES.many_round, body);
export const freshMany = () => request<Many>("POST", ROUTES.many_fresh, {});
export const forgetMany = () => request<Many>("DELETE", ROUTES.many);
export const adoptFolder = (body: AdoptBody) => request<AdoptAnswer>("POST", ROUTES.adopt, body);
export const roadmap = (spaceId: string) => request<Roadmap>("GET", path(ROUTES.space_roadmap, { id: spaceId }));
/** A project kept from a need: she drafts its first roadmap from what was said in it (answers with `drafting`). */
export const draftRoadmap = (spaceId: string) => request<Roadmap>("POST", path(ROUTES.space_roadmap_draft, { id: spaceId }));
export const changeRoadmap = (spaceId: string, body: RoadmapBody) =>
  request<Roadmap>("POST", path(ROUTES.space_roadmap, { id: spaceId }), body);
export const agentRuns = (spaceId: string) =>
  request<AgentRuns>("GET", path(ROUTES.space_runs, { id: spaceId }));
export const startRun = (spaceId: string, body: RunStartBody = {}) =>
  request<RunAnswer>("POST", path(ROUTES.space_runs, { id: spaceId }), body);
/** The versions of a project's folder (ADR 0173): the list, keeping or going back, and what one holds. */
export const versions = (spaceId: string) => request<Versions>("GET", path(ROUTES.space_versions, { id: spaceId }));
export const changeVersions = (spaceId: string, body: VersionsBody) =>
  request<Versions>("POST", path(ROUTES.space_versions, { id: spaceId }), body);
export const versionChanges = (spaceId: string, version: string) =>
  request<VersionChanges>("GET", path(ROUTES.space_version_changes, { id: spaceId, version }));
export const versionLook = (spaceId: string, version: string) =>
  request<VersionLook>("GET", path(ROUTES.space_version, { id: spaceId, version }));
export const versionFile = (spaceId: string, version: string, file: string) =>
  request<VersionFileText>("GET", `${path(ROUTES.space_version_file, { id: spaceId, version })}?path=${encodeURIComponent(file)}`);
/** How a piece goes on that something of the person's stands in the way of; it never signs. */
export const runWay = (runId: string, way: RunWay) =>
  request<Told>("POST", path(ROUTES.run_way, { id: runId }), { way } satisfies RunWayBody);
export const stopRun = (runId: string) => request<RunAnswer>("POST", path(ROUTES.run_stop, { id: runId }), {});
// Swarms (docs/concepts/swarms): several contained agents on one signed plan, and the paired computers this
// one works for.
export const swarms = (spaceId: string) => request<Swarms>("GET", path(ROUTES.space_swarms, { id: spaceId }));
export const draftSwarm = (spaceId: string, body: SwarmBody) =>
  request<SwarmAnswer>("POST", path(ROUTES.space_swarms, { id: spaceId }), body);
export const changeSwarm = (swarmId: string, body: SwarmPlanBody) =>
  request<SwarmAnswer>("POST", path(ROUTES.swarm, { id: swarmId }), body);
export const signSwarm = (swarmId: string, body: SwarmSignBody) =>
  request<SwarmAnswer>("POST", path(ROUTES.swarm_sign, { id: swarmId }), body);
export const stopSwarm = (swarmId: string, body: SwarmStopBody) =>
  request<SwarmAnswer>("POST", path(ROUTES.swarm_stop, { id: swarmId }), body);
export const answerSwarm = (swarmId: string, body: SwarmAnswerBody) =>
  request<SwarmAnswer>("POST", path(ROUTES.swarm_answer, { id: swarmId }), body);
export const helping = (spaceId: string) => request<Helping>("GET", path(ROUTES.space_helping, { id: spaceId }));
export const changeHelping = (spaceId: string, body: HelpingBody) =>
  request<Helping>("POST", path(ROUTES.space_helping, { id: spaceId }), body);
// Finished work that goes in by the person's standing word (ADR 0213).
export const putsIn = (spaceId: string) => request<PutsInView>("GET", path(ROUTES.space_puts_in, { id: spaceId }));
/** The body names what was read; another branch or address by then is refused. */
export const givePutsIn = (spaceId: string, body: PutsInBody) => request<PutsInView>("POST", path(ROUTES.space_puts_in, { id: spaceId }), body);
export const stopPutsIn = (spaceId: string) => request<PutsInView>("DELETE", path(ROUTES.space_puts_in, { id: spaceId }));
// One project on several computers of the person (ADR 0206): how it stands on the others, and what they offer this one.
export const both = (spaceId: string) => request<BothView>("GET", path(ROUTES.space_both, { id: spaceId }));
export const offerBoth = (spaceId: string, device: string) =>
  request<BothView>("POST", path(ROUTES.space_both, { id: spaceId }), { device } satisfies BothOfferBody);
/** This computer keeps its copy for itself; the others keep theirs. */
export const stopBoth = (spaceId: string) => request<BothView>("DELETE", path(ROUTES.space_both, { id: spaceId }));
export const takeCharge = (spaceId: string) => request<BothView>("POST", path(ROUTES.space_both_charge, { id: spaceId }), {});
export const nameBothFolder = (spaceId: string, folder: string) =>
  request<BothView>("POST", path(ROUTES.space_both_folder, { id: spaceId }), { path: folder } satisfies BothFolderBody);
export const bothKept = (spaceId: string) => request<BothKeptList>("GET", path(ROUTES.space_both_kept, { id: spaceId }));
/** `look` asks the other computers now and names the folders here that fit. */
export const bothOffers = (look = false) => request<BothOffers>("GET", ROUTES.both_offers + query({ look: look ? "1" : undefined }));
export const takeBoth = (spaceId: string, body: BothTakeBody) => request<BothView>("POST", path(ROUTES.both_take, { id: spaceId }), body);
export const declineBoth = (spaceId: string, device: string) =>
  request<BothOffers>("POST", path(ROUTES.both_decline, { id: spaceId }), { device } satisfies BothDeclineBody);
/** Stop on a chat turn: a turn whose window left runs to its end and is kept (ADR NEXT-f); this ends it. */
export const stopTurn = (turnId: string) => request<TurnStopped>("POST", path(ROUTES.turn_stop, { id: turnId }), {});

// How a page comes together (COMPOSITION.md): a question's own thread in the decision panel, the layer under
// a checklist line (addressed by any revision's record id: an item's key holds a slash), its pictures, and
// the overview of a need's page. Each answers 501 until its package builds it (routes_planned).
/** The person's words about one question, in its own thread: her short reply, and the ask changed as a `shape` event. */
export const askSay = (spaceId: string, askId: string, text: string, onEvent: (e: TurnEvent) => void, signal?: AbortSignal) =>
  streamNdjson<TurnEvent>("POST", path(ROUTES.space_ask_say, { id: spaceId, ask_id: askId }), { text } satisfies AskSayBody, onEvent, signal);
/** The layer under a line as last composed; 404 (`DaemonError`) when none was. */
export const itemDetail = (spaceId: string, recordId: string) =>
  request<ItemDetail>("GET", path(ROUTES.space_item_detail, { id: spaceId, record_id: recordId }));
/** Composes the layer under a line: her words as she composes, then the layer (`detail`). */
export const composeItemDetail = (spaceId: string, recordId: string, onEvent: (e: DetailStreamEvent) => void, signal?: AbortSignal) =>
  streamNdjson<DetailStreamEvent>("POST", path(ROUTES.space_item_detail, { id: spaceId, record_id: recordId }), {}, onEvent, signal);
/** One of the layer's options chosen; the line's cost follows it. */
export const chooseItemOption = (spaceId: string, recordId: string, option: string) =>
  request<ItemDetail>("POST", path(ROUTES.space_item_choose, { id: spaceId, record_id: recordId }), { option } satisfies ChooseBody);
/** A picture's bytes, as kept (PictureRef.src names the route): drawn from an object URL, since the daemon wants its bearer. */
export const spacePicture = (spaceId: string, pictureId: string, signal?: AbortSignal) =>
  requestBlob("GET", path(ROUTES.space_picture, { id: spaceId, picture_id: pictureId }), undefined, signal);
/** The newest overview of a need's page; 404 (`DaemonError`) when none was drawn. */
export const spaceOverview = (spaceId: string) => request<OverviewSpec>("GET", path(ROUTES.space_overview, { id: spaceId }));

// A page of her own (docs/features/page-of-her-own.md). `page_shown` is the shell's alone. The kinds have no
// route: they change in the interview and by what is typed under the page.
/** The page as it stands: what it is built on, today's figures and lists, the version shown, what she is doing. */
export const spacePage = (id: string) => request<PageView>("GET", path(ROUTES.space_page, { id }));
/** The first page; `anew`: a whole new one, though there is one. */
export const writePage = (id: string, anew = false) =>
  request<PageView>("POST", path(ROUTES.space_page_write, { id }), anew ? { anew } : {});
export const stopPage = (id: string) => request<PageView>("POST", path(ROUTES.space_page_stop, { id }), {});
/** What was typed under the page; `about`: what the person had pointed at. Answers after seconds: a model reads it. */
export const sayOnPage = (id: string, words: string, about?: string[]) =>
  request<PageSaid>("POST", path(ROUTES.space_page_say, { id }), about?.length ? { words, about } : { words });
/** Whether she changes this page at once or shows it first. */
export const changePageMode = (id: string, way: PageModeBody["change_mode"]) =>
  request<PageView>("POST", path(ROUTES.space_page_mode, { id }), { change_mode: way } satisfies PageModeBody);
/** Takes or leaves parts of what she would change; both empty puts all of it away. */
export const answerPageProposal = (id: string, body: PageProposalBody) => request<PageSaid>("POST", path(ROUTES.space_page_proposal, { id }), body);
export const actOnPage = (id: string, body: PageActBody) => request<PageActed>("POST", path(ROUTES.space_page_act, { id }), body);
/** What the entries just made change elsewhere; without `change` when nothing else does. */
export const carryOnPage = (id: string, changes: number[]) =>
  request<PageCarried>("POST", path(ROUTES.space_page_carry, { id }), { changes } satisfies PageCarryBody);
/** Her words of the day; the last ones again while nothing has moved. */
export const pageSays = (id: string) => request<PageSays>("POST", path(ROUTES.space_page_says, { id }), {});
/** What was done to the page, the newest first; `record` ("kind:key"): only what touched it. */
export const pageChanges = async (id: string, record?: string) =>
  (await request<{ changes: PageChange[] }>("GET", path(ROUTES.space_page_changes, { id }) + query({ record }))).changes;
/** The records that hold every one of these words, looked up in the service. */
export const findOnPage = async (id: string, words: string) =>
  (await request<{ found: PageFound[] }>("GET", path(ROUTES.space_page_find, { id }) + query({ words }))).found;
export const undoOnPage = (id: string, n: number) =>
  request<PageActed>("POST", path(ROUTES.space_page_undo, { id, n: String(n) }), {});
export const pageVersions = async (id: string) =>
  (await request<{ versions: PageVersion[] }>("GET", path(ROUTES.space_page_versions, { id }))).versions;
export const usePageVersion = (id: string, n: number) =>
  request<PageView>("POST", path(ROUTES.space_page_use, { id, n: String(n) }), {});
/** Every page that is being written or waits to be shown; what the app was closed on goes on with this. */
export const pagesAtWork = async () => (await request<PagesAtWork>("POST", ROUTES.pages_at_work, {})).runs;
/** What the window found: whether a version opens, what is to be seen on it, what happens when it is used. */
export const pageChecked = (id: string, n: number, body: PageCheckedBody) =>
  request<PageView>("POST", path(ROUTES.space_page_checked, { id, n: String(n) }), body);
/** A ticket the shell brings to open the page once, within 30 seconds. */
export const showPage = async (id: string, body: PageShowBody) =>
  (await request<{ ticket: string }>("POST", path(ROUTES.space_page_show, { id }), body)).ticket;
export const takeFromPage = async (id: string, body: PageTakeBody) =>
  (await request<{ file: FileItem }>("POST", path(ROUTES.space_page_take, { id }), body)).file;
/** What was taken away from the page so far, the newest first. */
export const takenFromPage = async (id: string) =>
  (await request<{ files: FileItem[] }>("GET", path(ROUTES.space_page_taken, { id }))).files;
export const takenFile = (id: string, fileId: string) => requestBlob("GET", path(ROUTES.space_page_taken_one, { id, file_id: fileId }));
/** The person wants this file no more; answers the others. */
export const leaveTaken = async (id: string, fileId: string) =>
  (await request<{ files: FileItem[] }>("DELETE", path(ROUTES.space_page_taken_one, { id, file_id: fileId }))).files;
export const pageFill = (id: string) => request<Fill>("GET", path(ROUTES.space_fill, { id }));
export const startFill = (id: string) => request<Fill>("POST", path(ROUTES.space_fill, { id }), {});
export const stopFill = (id: string) => request<Fill>("POST", path(ROUTES.space_fill_stop, { id }), {});
/** The person's word on what only they can say is so: it stands, or it is asked no more. */
export const answerFill = (id: string, sure: FillSure, take: boolean) =>
  request<Fill>("POST", path(ROUTES.space_fill_sure, { id }), { record: sure.record, field: sure.field, origin: sure.origin, take } satisfies FillSureBody);
/** A file the person brought, sent as its bytes. */
export const bringFile = (id: string, name: string, bytes: Blob) =>
  request<FileItem>("POST", path(ROUTES.space_files, { id }) + query({ name }), bytes);

// How each project stands in her reading, her journal, and what she did on her own (ADR 0197).
export const setReading = (spaceId: string, body: ReadingBody) => request<ReadingAnswer>("POST", path(ROUTES.space_reading, { id: spaceId }), body);
export const dropReading = (spaceId: string) => request<ReadingAnswer>("DELETE", path(ROUTES.space_reading, { id: spaceId }));
export const readAgain = (spaceId: string) => request<ReadingAnswer>("POST", path(ROUTES.space_reading_again, { id: spaceId }));
export const categories = () => request<CategoryList>("GET", ROUTES.categories);
const page = (before?: string, limit?: number, day?: string) => {
  const q = new URLSearchParams({ ...(before ? { before } : {}), ...(limit ? { limit: String(limit) } : {}), ...(day ? { day } : {}) }).toString();
  return q ? `?${q}` : "";
};
export const journal = (before?: string, limit?: number) => request<JournalPages>("GET", ROUTES.journal + page(before, limit));
export const writeJournal = (day: string) => request<JournalDay>("POST", path(ROUTES.journal_day, { day }));
export const dropJournal = (day: string) => request<JournalRemoved>("DELETE", path(ROUTES.journal_day, { day }));
/** With `day`, only what the page of that day tells of. */
export const alone = (before?: string, limit?: number, day?: string) => request<AloneList>("GET", ROUTES.alone + page(before, limit, day));
/** How much came to what on each day before the day `before`. */
export const aloneDays = (before?: string, limit?: number) => request<AloneDays>("GET", ROUTES.alone_days + page(before, limit));
