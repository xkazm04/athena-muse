// GENERATED from src/athena/contracts by `uv run python scripts/contract_ts.py`.
// Do not edit: change the Python side and run it.
//
// The wire contract between the daemon and the desktop.
//
// Every identifier that crosses the loopback lives here. The desktop reads the same contract as
// `apps/desktop/src/lib/contract.ts`, which `scripts/contract_ts.py` writes from this side, comments
// included (ADR 0100): change it here, then run the script. JSON keys are snake_case. Absent values: the
// key is omitted (never null); core is the empty string `""`; `cost_usd` omitted means unpriced.
//
// Vocabulary: the person's word is Project, the wire's is space (`spc_` ids); `proj_` stays free.


// === src/athena/contracts/base.py
// What more than one part of the contract names: ids, the error words, a phrase as a code, the kinds of
// record. It imports nothing else of the contract.

export const VERSION = "0.1.0";

// --- ids and caps ---------------------------------------------------------------------------------

export const SPACE_PREFIX = "spc_";
/** the space of everything outside every project */
export const CORE = "";
/** path segment standing in for CORE where an empty segment cannot be written */
export const CORE_ITEM = "core";
export const HUE_MAX = 359;
/** one person message */
export const TEXT_MAX = 8000;

// --- enums ----------------------------------------------------------------------------------------

export type ErrorWord =
  | "bad_request"
  | "unknown_ref"
  | "space_busy"
  | "unauthorized"
  | "engine_unavailable"
  | "space_closed"
  /** ADR 0055: the project replays before switching, and the new engine has not passed */
  | "switch_held"
  /** ADR 0058: a delivery review's call names words that changed since, or no revision */
  | "review_stale"
  /** ADR 0139: nobody signed that this project may read it; `reason_code` names what */
  | "not_signed"
  /** ADR 0080: the contract names this route, and the track that builds it has not yet */
  | "not_built";
/**
 * ADR 0083: `openai_api` (OpenAI's API on the person's key) and `codex` (the Codex CLI on their plan)
 * are planned until the engines track builds them: offered with the reason, never chosen.
 * `athena_trial` is Claude on our key, for an invited person (docs/features/trial.md): chosen, never given.
 */
export type EngineId =
  | "muse"
  | "muse_code"
  | "claude_code"
  | "claude_api"
  | "openai_api"
  | "codex"
  | "athena_trial"
  | "local"
  | "scripted";
/** docs/concepts/next-gen-ui/LIFECYCLE.md: answered once; a project that waits; one with more work than time. */
export type NeedLife = "once" | "static" | "open";
/**
 * A part of a project's window whose results carry the project's revision (ADR 0050): its records, and
 * its report's arrangement. Report parts in a reply carry the records revision they were counted at.
 */
export type Region = "records" | "report";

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
/**
 * What a row of the records may be: a shared kind, or `own`, a record of a kind the project keeps for itself
 * (its body is an `OwnBody`). Every reader that names one of the fifteen passes an own row by.
 */
export type StoredKind = RecordKind | "own";
export type FactSuggest = "keep" | "drop";

// --- shapes ---------------------------------------------------------------------------------------

/**
 * Words the daemon wrote, as a code the window words through its catalog, in English and Arabic
 * alike (the decision "The daemon's words travel as codes", docs/features/arabic.md). A phrase sits
 * beside the field it words, named for it with `_code` and in its shape: a phrase beside a string, a
 * list of phrases beside a list of strings, a map of phrases beside a map of strings. The field keeps
 * the English. Every code is in `athena.codes`; a window that does not know one shows the English.
 */
export interface Phrase {
  /** a stable dotted name ("develop.sign.grow") */
  code: string;
  values: Record<string, PhraseValue>;
}
/**
 * A phrase's value: a number (`n` chooses the plural form; one named `usd` or ending `_usd` is a sum in
 * US dollars), a day as an ISO date, a name, a list of names or phrases, or another phrase.
 */
export type PhraseValue = number | string | (string | Phrase)[] | Phrase;

export interface ErrorBody {
  error: ErrorWord;
  reason: string;
  reason_code?: Phrase;
}

/** One thing a bundle does not carry, in plain words. */
export interface ExportLeftOut {
  what: string;
  why: string;
}
/**
 * Who answered: the person, Athena when asked to decide, Athena's assumption ("Not sure yet", flagged
 * in the signature), the person's own words as Athena read them, or an earlier build-up of the project
 * it grows (asked again only if it changed).
 */
export type AnswerSource = "you" | "athena" | "assumed" | "note" | "memory";
/**
 * How she changes what the two of them make, a design in Think lab or a project's page: `do` at once, with
 * one step back; `ask` shows it first, in parts.
 */
export type ChangeWay = "do" | "ask";

// === src/athena/contracts/athenas.py
// Group `platform`: Athenas beside the fourteen built in (ADR 0192): what a package of one holds, those
// on this computer, the catalogue they come from, and how a package comes in and goes out.

// --- a package -------------------------------------------------------------------------------------------
// A zip of `manifest.json` and `look.webp`. One the owner of the app signed also holds the files its
// `code` names and `signature.json`. A file or a key that is not named here makes it refused.

export const ATHENA_FORMAT = "athena-package/1";
export const ATHENA_NAME_MAX = 40;
/** what she says of herself */
export const ATHENA_LINE_MAX = 120;
/** who made her */
export const ATHENA_BY_MAX = 60;
/**
 * What she is made of. It decides how her picture is taken apart, how she moves and how she wakes up. There
 * is one so far; the key stays in every format, so that another can come.
 */
export type AthenaMatter = "embers";
/** fmt: skip */
export type AthenaColour =
  | "ember"
  | "gold"
  | "rose"
  | "red"
  | "violet"
  | "blue"
  | "cyan"
  | "green"
  | "silver"
  | "white";
export type AthenaPose = "front" | "turned_left" | "turned_right" | "looking_down" | "looking_up";
export type AthenaCrop = "face" | "bust" | "half";
export type AthenaFace = "plane" | "lines" | "matter";
export type AthenaEyes = "iris" | "slit" | "lids" | "glow";
export type AthenaHeart = "throat" | "chest" | "none";
/** The recipes there are. `design`, a project's own page, is reserved: a file of that kind is refused. */
export type RecipeId = "athena";
/**
 * What stands behind her. `built_in`: one of the fourteen. `signed`: she may bring code, and the owner of the
 * app signed exactly these files. `pictures`: a picture and numbers, drawn by the app's own code.
 * `own_code`: a coding agent on this computer wrote her body here; she cannot leave it.
 */
export type AthenaTrust = "built_in" | "signed" | "pictures" | "own_code";
export type AthenaCame = "built_in" | "made_here" | "catalogue" | "file";

/**
 * How she was made: the answers, each out of its list, so that somebody else can begin from them. No
 * words of the person who made her are here.
 */
export interface AthenaMade {
  recipe: RecipeId;
  version: number;
  matter: AthenaMatter;
  colour: AthenaColour;
  pose: AthenaPose;
  crop: AthenaCrop;
  face: AthenaFace;
  eyes: AthenaEyes;
  heart: AthenaHeart;
}

/** Nine heights each, from the inner to the outer end, in points of her picture. */
export interface AthenaEye {
  /** its two ends */
  x: number[];
  crease: number[];
  /** the upper lid while it is open */
  rim: number[];
  shut: number[];
  /** middle and radius: x, y, r */
  iris: number[];
}

export interface AthenaMouth {
  x: number[];
  /** nine heights: the closed line */
  seam: number[];
  /** the two ends of the opening */
  open: number[];
  top: number[];
  bottom: number[];
  /** how far the chin sinks, nine depths */
  fall: number[];
  end: number;
  height: number;
}

/** Where things are in her picture. All in its points, x to the right and y down. */
export interface AthenaPlaces {
  /** two, the left one of the picture first */
  eyes: AthenaEye[];
  mouth: AthenaMouth;
  chin: number[];
  crown: number[];
  heart: number[];
}

/** `manifest.json` of a package, as the daemon wrote it again after checking it. */
export interface AthenaManifest {
  /** ATHENA_FORMAT */
  format: string;
  /** `x-` and twelve hex digits */
  id: string;
  name: string;
  /** may be empty */
  line: string;
  /** what is random in her */
  seed: number;
  /** she has a form for the day; without it she stands in every light as at night */
  day: boolean;
  /** of her picture */
  width: number;
  height: number;
  places: AthenaPlaces;
  /** three, 0 to HUE_MAX: the light behind the app while she is worn */
  hues?: number[];
  /** of `pictures`; omitted when she brings a body of her own */
  matter?: AthenaMatter;
  made?: AthenaMade;
  by?: string;
  /** an SPDX id */
  licence?: string;
  /** of `signed` and `own_code`: her files, `being.js` first */
  code?: string[];
}

// --- on this computer -----------------------------------------------------------------------------------

/** One Athena, as a row or a page shows her. */
export interface AthenaCard {
  id: string;
  trust: AthenaTrust;
  came: AthenaCame;
  /** Omitted for one built in, whose name and line the window has in the person's language. */
  name?: string;
  line?: string;
  by?: string;
  licence?: string;
  matter?: AthenaMatter;
  made?: AthenaMade;
  bytes?: number;
  /** sha256 over her files: which version this is */
  digest?: string;
  /** those the window has made; omitted when none */
  films?: ("night" | "dusk" | "day")[];
  /** the project she was made in, while there is one */
  space_id?: string;
  /** taken out of the catalogue after she came here */
  withdrawn?: boolean;
  /** why she cannot be shown */
  broken?: string;
  broken_code?: Phrase;
}

/**
 * GET /athenas: the fourteen, then the person's own, the newest last. `removed`: those that can be had
 * back until Athena closes.
 */
export interface AthenaShelf {
  athenas: AthenaCard[];
  removed: AthenaCard[];
}

/**
 * A package that was read and checked and is not installed. It waits under `offer` until it is taken or
 * Athena closes.
 */
export interface AthenaOffer {
  offer: string;
  card: AthenaCard;
  /** one with this id is here already, in another version */
  replaces?: boolean;
  /** exactly this one is here already */
  here?: boolean;
}

/**
 * POST /athenas/{id}/send: her package as a file on this computer, and the form that asks for it. Nothing
 * was sent.
 */
export interface AthenaSend {
  path: string;
  form_url: string;
  /** everything the file says about her */
  card: AthenaCard;
}

// --- the catalogue --------------------------------------------------------------------------------------

/**
 * `shipped`: the list that came with the app, because the catalogue has no address yet. `offline`: the last
 * one that was read, or the shipped one.
 */
export type CatalogueState = "shipped" | "fresh" | "offline";

export interface CatalogueEntry {
  card: AthenaCard;
  /** installed, in this version */
  here?: boolean;
  /** installed, in an older version */
  newer?: boolean;
}

/** GET /catalogue: read from its address only by this request, never by itself. */
export interface Catalogue {
  state: CatalogueState;
  entries: CatalogueEntry[];
  /** when it was read, ISO 8601 UTC */
  read?: string;
  /** with `offline` */
  why?: string;
  why_code?: Phrase;
}

// === src/athena/contracts/engines.py
// Group `engines`: the engines, their keys and probes, and the voice.

/**
 * Where the model key rests (ADR 0033): the environment, the OS seal (DPAPI or the keystore), a file
 * (the owner-only file seal, or a plain file the seal could not take), the process only, or nowhere.
 * `locked` (ADR 0059): a seal that cannot be read now; a key may rest there, so it is not `absent`.
 */
export type KeySource = "env" | "sealed" | "file" | "memory" | "absent" | "locked";
/** Whose key (ADR 0033 as amended): Meta's for Muse, Anthropic's for the Claude API, OpenAI's (ADR 0083). */
export type KeyProvider = "meta" | "anthropic" | "openai";
/** who decided the engine turns run on */
export type EngineSource = "env" | "setting" | "default";
/**
 * `refused`: a rule says no here (local-only, or an address off its manifest), with the reason (ADR 0034).
 * `planned`: this version has no adapter for it yet; the reason names who builds it (ADR 0083).
 * `no_pass`: the trial, before an invitation was taken on this computer.
 */
export type EngineReadiness =
  | "ready"
  | "no_key"
  | "no_pass"
  | "not_installed"
  | "refused"
  | "simulated"
  | "planned";
/** Whether a plan engine's program is signed in (ADR 0083), read by its program; `unknown` until read. */
export type PlanSignIn = "signed_in" | "signed_out" | "unknown";
/** Where a model list came from: asked of the provider, or Athena's own list when it cannot be asked. */
export type ModelListSource = "provider" | "declared";
/** An engine's manifest (ADR 0034): where the words go, who pays, how it signs in, what its adapter does. */
export type EngineDestination = "device" | "cloud";
/** The person's key, their CLI plan, our key as a gift to them, or nothing. */
export type EngineBilling = "own_key" | "plan" | "gift" | "none";
export type EngineAuth = "api_key" | "cli_sign_in" | "invitation" | "none";
export type EngineCapability = "tools" | "streaming" | "usage" | "cancellation" | "structured_output";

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
  /** on a candidate's probe, where the registry knows the words */
  error_code?: Phrase;
}

/** One engine as Settings offers it, read without calling it (a key on file, a program on PATH). */
export interface EngineOption {
  id: EngineId;
  readiness: EngineReadiness;
  /** plain words: why it cannot be chosen, and the fix */
  reason?: string;
  reason_code?: Phrase;
  // Its manifest (ADR 0034), as declared: read, never measured.
  /** who receives the words ("Meta", "Anthropic, through Claude Code") */
  provider: string;
  /** the manifest's version */
  version: number;
  destination: EngineDestination;
  billing: EngineBilling;
  auth: EngineAuth;
  /** what Athena's adapter does, in a fixed order */
  capabilities: EngineCapability[];
  /** the only hosts Athena may call for it (beside this computer); [] for none */
  hosts: string[];
  /** an engine that signs in through its program (ADR 0083) */
  sign_in?: PlanSignIn;
  /** ADR 0095: plain words, why `sign_in` is not `signed_in` and the fix; omitted when it is. */
  sign_in_reason?: string;
  sign_in_reason_code?: Phrase;
}

export interface EngineModel {
  /** what the provider calls it */
  id: string;
  label: string;
  /** the one Athena uses when none is chosen */
  default?: boolean;
  /** plain words: what it is good at, what it costs (est.) */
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

/**
 * POST /engines/{id}/probe (ADR 0083, ADR 0095): try an engine before choosing it, answering a
 * `CandidateProbe`. Nothing is chosen or stored; local-only and the manifest's hosts hold as for a
 * turn.
 */
export interface CandidateProbeBody {
  model?: string;
  /**
   * ADR 0095: a key not yet stored, for an engine on the person's key: used for this call only, and
   * never stored, logged or answered.
   */
  key?: string;
  /** ADR 0095: say what would leave this computer, and send nothing. */
  preview?: boolean;
  /**
   * ADR 0113: the person's own first message, in place of the test sentence, at most MEETING_TEXT_MAX
   * characters. Everything that goes with it stands in `sent`, before and after.
   */
  text?: string;
}

/**
 * ADR 0095: what a candidate probe sends, or would, in the words the setup shows before it does. Its
 * words come with their codes, so the person reads them in their own language before they sign.
 */
export interface ProbeSent {
  /** who receives it, and where */
  to: string;
  to_code?: Phrase;
  /** what signs the call in, in plain words; never the key */
  credential: string;
  credential_code?: Phrase;
  /** the exact words that leave this computer */
  text: string;
  /** what goes with them */
  framing: string;
  framing_code?: Phrase;
  characters: number;
  /** est. */
  tokens: number;
  /** in plain words, est. */
  cost: string;
  cost_code?: Phrase;
  /** est.: the most it may cost before the call, what it counted after */
  cost_usd?: number;
  not_sent: string;
  not_sent_code?: Phrase;
  /** what a service of ours in between keeps of it: the trial alone has one */
  kept?: string;
  kept_code?: Phrase;
  /** the call was made to a provider off this computer (even one that then failed) */
  left: boolean;
}

/** ADR 0095: a candidate probe's answer. `ok` with `preview`: the call would be made now. */
export interface CandidateProbe extends Probe {
  engine: EngineId;
  sent: ProbeSent;
  /** the start of the answer */
  reply?: string;
  /** a plan engine's, read again for this probe */
  sign_in?: PlanSignIn;
  sign_in_reason?: string;
}

// --- the first meeting (ADR 0113) ----------------------------------------------------------------
/** Characters of what the person says to her in the first meeting, sent to the engine in one call. */
export const MEETING_TEXT_MAX = 600;
/** Characters of what the window tells her about the meeting so far (`MeetingAskBody.about`). */
export const MEETING_ABOUT_MAX = 1200;
/** `question`: they asked her something. `said`: they told her something, and she says one thing about it. */
export type MeetingKind = "question" | "said";

/**
 * POST /meeting/ask: what the person said in the first meeting that no prepared line answers. It runs on
 * the engine they chose, never on another, through the spend hold (surface `probe`, tag `meeting`), with no
 * tool, no file and no memory. Nothing of it is stored but its ledger row.
 */
export interface MeetingAskBody {
  text: string;
  kind: MeetingKind;
  /** where the meeting is and what was said so far, in plain words */
  about?: string;
}

/** One or two sentences, ready to be read aloud. */
export interface MeetingAnswer {
  text: string;
  /** how long the engine took */
  ms: number;
  engine: EngineId;
  model: string;
  simulated: boolean;
}

export interface EngineChoiceBody {
  engine: EngineId;
  /** the engine's default when omitted: choosing without one drops the last */
  model?: string;
  /** ADR 0055: switch even where a project that follows Settings holds it for a replay; recorded. */
  override?: boolean;
}

/** Where each provider's key rests; never the key. */
export interface KeySources {
  meta: KeySource;
  anthropic: KeySource;
  /** ADR 0083 */
  openai: KeySource;
}

/**
 * POST /engine/key: a provider's key, sealed and never sent back (ADR 0033). DELETE takes the
 * provider as `?provider=`. Both default to `meta`.
 */
export interface EngineKeyBody {
  key: string;
  provider?: KeyProvider;
}

/** POST /settings/local-only: on keeps every turn on this computer (ADR 0034). */
export interface LocalOnlyBody {
  local_only: boolean;
}

// --- voice (spark llm-tooling-wiring) --------------------------------------------------------------
// Athena writes every word; a voice only hears the person and reads her words out. Hearing and speaking
// are chosen apart. An absent value is an omitted key, never null.
/**
 * `chatgpt` = the person's ChatGPT plan, through the Codex program: the audio goes to OpenAI. Refused
 * under local-only. Athena never moves a side from `on_device` to `chatgpt` by herself.
 */
export type VoiceEngine = "off" | "on_device" | "chatgpt";
/**
 * Read from the files or the program itself, never from a stored flag. `absent` = not downloaded (or the
 * Codex program is not installed), `broken` = there but it failed its check, `refused` = local-only is on.
 */
export type VoiceState = "off" | "absent" | "installing" | "ready" | "broken" | "refused";
export type VoiceDirection = "hear" | "speak";
export type VoiceMoment = "heard" | "said" | "ended";
/** characters one `say` may hold */
export const VOICE_SAY_MAX = 1200;
/**
 * Characters of her spoken line on a turn (`SpokenEvent`): about 31 s of speech (est., from 1,200 characters
 * measured at 63 s of speech on this computer, docs/features/voice.md).
 */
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
 * What one side needs to work on this computer, whichever engine it has now (ADR 0112): so a window
 * can show the size of the download before the side is chosen.
 */
export interface VoiceFiles {
  /** absent, installing, ready or broken */
  state: VoiceState;
  /** the download */
  size_mb: number;
}

export interface VoiceHere {
  hear: VoiceFiles;
  speak: VoiceFiles;
}

/** GET /voice, and the answer of POST /settings/voice and of POST and DELETE /voice/install. */
export interface VoiceStatus {
  hear: VoiceSide;
  speak: VoiceSide;
  /** the chosen voice's id for the speaking engine; "" while speaking is off */
  voice: string;
  /** the speaking engine's voices; [] while speaking is off */
  voices: VoiceName[];
  /** percent of normal speed, 80 to 120; on-device only */
  rate: number;
  /** ADR 0112 */
  here?: VoiceHere;
}

/** POST /settings/voice: any of them; an omitted one keeps what is stored. */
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
 * ADR 0112: what a window hears and speaks with by itself while a conversation with her is open. `ears`:
 * finds speech, judges whether a thought is whole, writes it down. `voice`: says words nobody recorded, as
 * soon as they are there. Both run in the window; no sound leaves the computer and none is kept.
 */
export type LivePart = "ears" | "voice";

/** One part's files, read from the disk each time as a `VoiceSide` is. */
export interface LiveFiles {
  /** absent, installing, ready or broken */
  state: VoiceState;
  /** plain words: why it is not ready, and the fix */
  reason?: string;
  /** the download */
  size_mb: number;
  /** installing: whole percent */
  progress?: number;
  /** false: there is no public address to download it from yet. It works where its files are there. */
  offered: boolean;
}

/**
 * GET /voice/live, and the answer of POST and DELETE /voice/live/install. The files of a part that is
 * `ready` are served at /voice/live/{part}/{name}.
 */
export interface LiveStatus {
  ears: LiveFiles;
  voice: LiveFiles;
}

/**
 * POST /voice/live/install starts one part's download. DELETE with `?part=` cancels a running one,
 * else removes the files.
 */
export interface LiveInstallBody {
  part: LivePart;
  /** the size the person was shown; any other is refused, nothing fetched */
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
 * session listens until the window says the person has finished; a `speak` session reads the lines it
 * is given, in order, and its offer must carry a silent track.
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

/** DELETE /voice/session/{id}. Ending one that has ended answers the same. */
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
 * listen, or when it fails, with what was heard until then; after the window's DELETE only `ended`
 * comes. The window never plays a `hear` session's audio: it holds the engine's own reply. `speak`: one
 * `said` per queued line, in order; `ended` after the window's DELETE or a failure. `said.exact: false`
 * = the voice did not say her words as written: the window stops the audio and marks the line. Nothing
 * follows `ended`.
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

// === src/athena/contracts/settings.py
// Group `platform`: the look, the language, Athena's manner and tone, and the settings view.

// Settings (ADR 0012): the look both windows paint, and how the engine is chosen.
/** auto follows the system */
export type ThemeChoice = "auto" | "dark" | "light";
/** each step is larger letters, headings too */
export type TypeScale = "standard" | "large" | "largest";
/** calm stills every animation, whatever the system asks */
export type MotionChoice = "system" | "calm";
/** ADR 0082: the palette over the one token layer; Pearl and Dune are the UAE looks of the setup. */
export type Palette = "lumen" | "pearl" | "dune";
/**
 * ADR 0109: who decides the palette. `hand`: `Look.palette`, as chosen. `clock`: each window goes by the
 * time of its own computer (Pearl by day, Dune at dusk, Lumen at night), and `palette` waits behind it.
 */
export type LightBy = "hand" | "clock";
/**
 * ADR 0120: how much the main window draws. `auto`: each window measures how fast its own computer draws
 * and goes by that. `full`, `light`: that much, whatever the computer.
 */
export type Effects = "auto" | "full" | "light";
/**
 * ADR 0109: the Athenas that come with the app. Each id is a folder of
 * `apps/desktop/public/athenas/beings/` and a row of the window's `meeting/forms.ts`. Taking one away in
 * these three places is all it needs: a stored form that is gone reads as the default.
 */
export type BuiltInForm =
  | "flock"
  | "breath"
  | "narrator"
  | "stone"
  | "sky"
  | "glass"
  | "eclipse"
  | "frost"
  | "ink"
  | "battoulah"
  | "first"
  | "paper"
  | "constellation"
  | "ridge";
/**
 * ADR 0192: who Athena is on the screen: a BuiltInForm, or the id of a package on this computer, `x-` and
 * twelve hex digits. One that is not here any more stays chosen, and a window shows the default meanwhile.
 */
export type AthenaForm = BuiltInForm | string;
/** ADR 0082: the language of the app's own words; the direction follows from it. */
export type Locale = "en" | "ar";
export type TextDirection = "ltr" | "rtl";
// Athena's own manner (ADR 0040): how she speaks to the person, never a twin's voice.
export type MannerLength = "brief" | "balanced" | "detailed";
export type MannerWarmth = "plain" | "friendly" | "warm";
/** how willing she is to push back */
export type MannerChallenge = "rarely" | "sometimes" | "often";
/** about the work; never an emotional check-in */
export type MannerCheckins = "off" | "sometimes" | "often";

// --- settings (ADR 0012) --------------------------------------------------------------------------

/** How both windows are painted. An unknown stored value reads as its default. */
export interface Look {
  theme: ThemeChoice;
  type_scale: TypeScale;
  motion: MotionChoice;
  /** ADR 0082 */
  palette: Palette;
  /** ADR 0109 */
  light_by: LightBy;
  /** ADR 0109 */
  form: AthenaForm;
  /** ADR 0127: an OKLCH hue, 0 to HUE_MAX; omitted: the palette's own */
  accent?: number;
  /** ADR 0120 */
  effects: Effects;
}

/**
 * POST /settings/look: any of the eight; an omitted one keeps what is stored. `accent: "own"`
 * gives the colour back to the palette.
 */
export interface LookBody {
  theme?: ThemeChoice;
  type_scale?: TypeScale;
  motion?: MotionChoice;
  palette?: Palette;
  light_by?: LightBy;
  form?: AthenaForm;
  accent?: number | "own";
  effects?: Effects;
}
/** Characters of the name Athena calls the person by. */
export const PERSON_NAME_MAX = 40;

/**
 * What Athena calls the person (ADR 0110): the person's own setting, never a memory she drew. It
 * stands in her instructions and on the screen.
 */
export interface Person {
  /** "" until they say one */
  name: string;
}

/**
 * POST /settings/person: letters, marks, spaces, hyphens, apostrophes and full stops, at most
 * PERSON_NAME_MAX. An empty name takes it away.
 */
export interface PersonBody {
  name: string;
}

/**
 * The language of the app's own words (ADR 0082) and the direction it reads in, derived from it:
 * `rtl` for Arabic. Her replies follow the person's words, not this.
 */
export interface LocaleView {
  locale: Locale;
  dir: TextDirection;
}

/** POST /settings/locale. */
export interface LocaleBody {
  locale: Locale;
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
  /** 1 to EPISODE_DAYS_MAX; omitted keeps every exchange */
  episode_days?: number;
}

/** POST /settings/memory: days, or null to keep every exchange. */
export interface MemorySettingsBody {
  episode_days: number | null;
}

// --- tone: how Athena writes, talks and hears (ADR 0082) --------------------------------------------
// The voice itself is ADR 0069's (GET /voice, POST /settings/voice): talking and hearing map onto it.

export const TONE_DIAL_MIN = 0;
export const TONE_DIAL_MAX = 4;
/** the prototype's pace: slow 0.8, normal 1.0, fast 1.2 */
export const VOICE_SPEED_MIN = 0.8;
export const VOICE_SPEED_MAX = 1.2;
/** Text only, summaries read aloud, or talking both ways. */
export type TalkMode = "text" | "summaries" | "talk";
/** how much of a reply she reads aloud */
export type TalkDetail = "gist" | "short" | "full";
export type TalkDelivery = "plain" | "friendly" | "warm";
/**
 * What hears the person: Whisper on this computer, the system's speech service (its audio goes to
 * the system vendor's cloud), or the keyboard.
 */
export type HearMode = "whisper" | "system" | "type";

/**
 * Four dials, each TONE_DIAL_MIN to TONE_DIAL_MAX. Until the setup track stores them, they read
 * from Athena's manner (ADR 0040) as ADR 0082 maps it.
 */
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
  /** the hold-to-talk key, as KeyboardEvent.code names it ("ControlRight") */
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

/** GET /settings: everything the Settings page reads in one answer. */
export interface SettingsView {
  look: Look;
  /** ADR 0110 */
  person: Person;
  /** ADR 0082 */
  locale: LocaleView;
  /** ADR 0082: writing read from `manner` until the dials are stored */
  tone: Tone;
  manner: Manner;
  memory: MemorySettings;
  /** the engine the next turn runs on */
  engine: EngineId;
  source: EngineSource;
  /** the stored choice; omitted when none was made */
  choice?: EngineId;
  /** the model the next turn runs on `engine`; always sent */
  model?: string;
  /** The model chosen with `choice`; omitted when the engine's default runs. */
  choice_model?: string;
  /**
   * Why `engine` cannot run here: the next turn stops on these words, no other engine takes it
   * (ADR 0032). Omitted when it can run.
   */
  blocked?: string;
  /** While on, no engine whose words leave this computer is built, on any surface (ADR 0034). */
  local_only: boolean;
  /** where each provider's key rests (ADR 0033) */
  keys: KeySources;
  engines: EngineOption[];
  /** where this daemon keeps its files; omitted when nothing is on disk */
  data_dir?: string;
  /** Projects that may be open at once (the usage setting `projects_max`); closed ones do not count. */
  projects_max: number;
}
/**
 * How this copy stands against the newest release. `development`: it runs from the source, so nothing is
 * asked. `off`: the setting `update_check` is off. `local_only`: Local-only keeps it all on this computer.
 * `unread`: nothing was asked yet. `failed`: the last question got no usable answer.
 */
export type UpdateState = "development" | "off" | "local_only" | "unread" | "current" | "newer" | "failed";

/** GET /updates and POST /updates/check. A field without a value is left out, never null. */
export interface UpdateView {
  /** the version that is running */
  version: string;
  state: UpdateState;
  /** The newest release read, `X.Y.Z`; with `newer`, and with `current` unless no version is out at all. */
  latest?: string;
  /** that release's own page; only with `newer` */
  url?: string;
  /** when an answer was last asked for, whether or not one came */
  checked_at?: string;
}

// === src/athena/contracts/character.py
// Group `conversation`: a page's character, the look a need's page takes.

// --- a page's character, and a reply in three threads (ADR NEXT-a, lumen.md; ADR NEXT-e, needs.md) -----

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
/** Athena's one sentence on why a page wears its look */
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
 * How a need's or a project's page wears Lumen: one core look, tailored on six axes and a hue. The
 * preset names where it started; the axes are what it wears (ADR NEXT-a, lumen.md).
 */
export interface Character extends CharacterAxes {
  preset: CharacterPreset;
  /** 0..HUE_MAX */
  hue: number;
  /** who set it last; Athena never overwrites the person's */
  by: CharacterBy;
  /** Athena's one sentence, at most CHARACTER_WHY_MAX; omitted on the person's */
  why?: string;
  /** COMPOSITION.md 7: the palette the page wears (the wedding turns light); omitted: the person's palette. */
  palette?: Palette;
}

export interface CharacterPresetDef {
  axes: CharacterAxes;
  hue: number;
  /** omitted: the person's palette */
  palette?: Palette;
}
/** Each preset's axes, hue and palette, which the window reads too (a first proposal the owner reviews). */
export const CHARACTER_PRESETS: Readonly<Record<CharacterPreset, CharacterPresetDef>> = {
  /** COMPOSITION.md 7: light, with subtle pink gradients */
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

// === src/athena/contracts/many.py
// Group `many`: every project that lies in one folder, seen in one look (ADR 0189).

/** Something happened in the last so many days: going on. Longer ago: asleep. */
export const MANY_GOING_DAYS = 45;
/** Going on, asleep, or probably finished. */
export type ManyGroup = "going" | "asleep" | "done";
/** What the group rests on: the dates of the folder alone, what she took for a sign of its end, or the person. */
export type ManyBy = "dates" | "guess" | "you";
/** The sign: its README says so, its last version is named as one that ends something, or its newest file is. */
export type ManySign = "readme" | "version" | "file";
/**
 * Why a second folder stands with a project: the same thing copied, a second place where it is worked on,
 * the other half of one thing by its name (her guess), or the person put them together.
 */
export type ManyWith = "copy" | "working" | "half" | "you";
/** Why a folder is not in the list. */
export type ManyLeftKind =
  /** a copy of a project that is in the list, or a second working place of one */
  | "copy"
  /** a copy kept for safety, by its name */
  | "backup"
  /** somebody else's work, brought here */
  | "others"
  /** files that were put there in one go and never changed since */
  | "once"
  /** what programs keep for themselves */
  | "machine"
  /** nothing in it that she could read */
  | "nothing"
  | "empty"
  /** a link that leads out of the folder */
  | "elsewhere"
  /** its name says it holds keys or passwords: never opened */
  | "private"
  /** not looked at in time */
  | "late"
  /** the person left it out */
  | "you";
export type ManyState = "none" | "looking" | "ready" | "problem";
/**
 * How far her one reading of a project came: its turn has not come, it is being read, she says where it
 * stands, or she could not read it (`reason`).
 */
export type ManyStanding = "waiting" | "reading" | "read" | "cannot";

/** What the files of a folder are, counted. */
export interface ManyMadeOf {
  texts: number;
  tables: number;
  slides: number;
  pictures: number;
  code: number;
}

/**
 * One thing the names and documents of a folder show (ADR 0191). A member of a series is written 7,
 * 2026-11, --11 (a November of no year), 2026-Q3 or 2025.
 */
export interface ManyNote {
  /**
   * Names that are not there between the others or would be by now; those left while others were worked on;
   * the last of a series; a day its own document names.
   */
  kind: "gap" | "still" | "last" | "day";
  /** what the series is called, "" when it has no name; with `day` the line it stands in */
  name: string;
  /** with `day` that day */
  of: string[];
  unit?: "number" | "month" | "quarter" | "year" | "day";
  /** still, last: the day they were changed */
  since?: string;
  /** day: the document */
  source?: string;
  /** gap: it is folders that are named so */
  folders?: true;
}

/**
 * A project she looks after without working in it: what code sees in its folder, kept right by itself,
 * and where it stands as a model told it once.
 */
export interface SpaceLooked {
  folder: string;
  group: ManyGroup;
  by: ManyBy;
  /** when something last happened in it */
  last: string;
  /** files changed since its last version */
  unsaved: number;
  /** what its own documents list as still to do */
  listed: number;
  /** what it is, in its own words */
  line?: string;
  made_of?: ManyMadeOf;
  newest?: string;
  /** it keeps versions, so she could be asked to work in it */
  versions: boolean;
  /** the folder is not there now */
  gone?: true;
  /** the first day somebody worked there, as far back as its days are kept */
  began?: string;
  /** with `asleep`: the month (1-12) in which it comes again, where its days show it */
  again?: number;
  /** much was done there since she read it */
  moved?: true;
  /** what its names show, two at most; omitted when they say nothing */
  notes?: ManyNote[];
  state: ManyStanding;
  /** with `read`: where it stands, one sentence of hers */
  stands?: string;
  /** with `read`: one next step of hers; omitted when nothing is open */
  next?: string;
  /** when she read it */
  read?: string;
  simulated?: true;
  /** with `cannot`: why */
  reason?: Phrase;
}

/** A folder that stands with a project. */
export interface ManyPart {
  folder: string;
  name: string;
  why: ManyWith;
}

export interface ManyProject {
  id: string;
  name: string;
  /** inside the folder that was looked over, with forward slashes */
  folder: string;
  /** What it is, in the words of its own README or manifest; omitted when it has none. */
  line?: string;
  /** what its files are, when nothing says what it is */
  made_of?: ManyMadeOf;
  /** the name of the file changed last, beside `made_of` */
  newest?: string;
  /** when something last happened in it, by its own dates */
  last: string;
  /** files changed since its last version */
  unsaved: number;
  /** what its own documents list as still to do */
  listed: number;
  group: ManyGroup;
  by: ManyBy;
  /** with `by` guess */
  sign?: ManySign;
  /** Athena should look after it */
  ticked: boolean;
  parts: ManyPart[];
  /** Asleep, and busy in the same months of several years: the month (1-12) in which it comes again. */
  again?: number;
  /** its history of versions cannot be read; the dates are its files' */
  unread?: true;
  /** it is a project of Athena's already */
  space_id?: string;
}

export interface ManyName {
  folder: string;
  name: string;
  /** under `others`: the name most of it was made under */
  by?: string;
}

/** What is not in the list, for one reason. */
export interface ManyLeft {
  kind: ManyLeftKind;
  n: number;
  /** at most MANY_NAMES_MAX of them */
  names: ManyName[];
}
/** How many names one reason carries. */
export const MANY_NAMES_MAX = 60;
/**
 * Her reading of the projects that were signed for: going on, waiting until the plan has room again, stopped
 * by the person or by a fault, or over.
 */
export type ManyRoundState = "running" | "held" | "stopped" | "done";

/** How far she is with the projects she looks after. */
export interface ManyRound {
  state: ManyRoundState;
  /** so many she looks after */
  n: number;
  /** of them read, or found that they cannot be */
  done: number;
  /** the name of the one she reads */
  now?: string;
  /** why it is held or stopped, when the person did not stop it */
  reason?: Phrase;
  /** with `held`: when there is room again */
  until?: string;
  /** so many came in today and nobody has used them since: one press takes them back */
  undo?: number;
  /** new folders beside the others, told once */
  offer?: ManyName[];
}

/** One limit of the plan her engine runs on. */
export interface ManyLimit {
  label: string;
  used_pct: number;
  resets_at?: string;
}

/** GET /many/paper: what is signed. */
export interface ManyPaper {
  /** so many projects are ticked and not hers yet */
  n: number;
  /** the folder they lie in */
  folder: string;
  /** who reads them, by its name */
  engine: string;
  model: string;
  /** to whom the words go; omitted when they stay on this computer */
  provider?: string;
  calls: number;
  /** est. */
  tokens: number;
  /** how much of the plan is used now; empty when that is not known */
  limits: ManyLimit[];
  /** the plan is nearly used up: she begins when there is room again */
  held?: true;
  simulated?: true;
  /** why nobody could read them now; they can come in all the same */
  reason?: string;
}

/**
 * GET /many: the last look, and the list as the person left it. POST /many looks over a folder,
 * POST /many/stop ends a look with what is there, DELETE /many forgets the list. POST /many/sign takes in
 * what is ticked, POST /many/round steers her reading, POST /many/fresh looks again at what she looks
 * after.
 */
export interface Many {
  state: ManyState;
  /** the folder looked over, as the person named it */
  folder?: string;
  /** when it was looked over */
  at?: string;
  /** while looking: how many folders are done, of `of` */
  seen?: number;
  of?: number;
  /** while looking: nothing has come for some seconds */
  slow?: true;
  /** what happened last comes first */
  projects: ManyProject[];
  left: ManyLeft[];
  /** once something was signed for */
  round?: ManyRound;
  /** files that lie beside the folders, not looked at */
  files?: number;
  /** with `problem`: why, in plain words */
  reason?: string;
  reason_code?: Phrase;
  /** with `none`: the folder most of the person's own projects lie in */
  near?: string;
  /** with `none`: the list that was forgotten can still be brought back */
  away?: true;
}

/** POST /many. */
export interface ManyBody {
  path: string;
}

export type ManyAct = "group" | "name" | "tick" | "out" | "take" | "join" | "split" | "mine" | "back";

/** POST /many/change: one thing the person does with the list. It answers the list. */
export interface ManyChange {
  act: ManyAct;
  /** the projects it is about; for `join` the first one keeps its name */
  ids?: string[];
  /** group */
  group?: ManyGroup;
  /** name */
  name?: string;
  /** tick */
  ticked?: boolean;
  /** take: one that was left out; mine: one made under a name of theirs */
  folder?: string;
}

export type ManyRoundAct = "stop" | "go" | "again" | "group" | "undo" | "accept" | "decline";

/**
 * POST /many/round. `stop` and `go`: the reading, which goes on where it was. `again`: one project is
 * read once more. `group`: the person says how it goes. `undo`: all that came in today goes, but for what
 * was used since. `accept`, `decline`: a new folder that was offered.
 */
export interface ManyRoundBody {
  act: ManyRoundAct;
  /** again, group */
  space_id?: string;
  /** group */
  group?: ManyGroup;
  /** accept, decline */
  folder?: string;
}

// === src/athena/contracts/trial.py
// Group `engines`: the free trial, where an invited person thinks on our key (docs/concepts/trial).
//
// What our service says of money travels here in US dollars. Every answer below is a `TrialView`; a change of it
// is the event `trial`.

/**
 * `none`: no invitation was taken on this computer. `asking`: the browser is open and has not come back.
 * `used_up`: nothing is left, or its time is over. `stopped`: ended by us or by Anthropic. `paused`: for
 * everybody, for a while. `unreachable`: our service did not answer; the figures are the last ones it gave.
 */
export type TrialState = "none" | "asking" | "active" | "used_up" | "stopped" | "paused" | "unreachable";
/** the package an invitation brings, or a paid month */
export type TrialGrantKind = "gift" | "month";
/** `ending`: cancelled, runs to the end of what is paid. `late`: the last payment failed. */
export type TrialPlanState = "active" | "ending" | "late" | "ended";

export interface TrialGrant {
  kind: TrialGrantKind;
  granted_usd: number;
  spent_usd: number;
  /** a gift has none before it is first used */
  until?: string;
}

export interface TrialPlan {
  state: TrialPlanState;
  /** the end of the month that is paid */
  until: string;
}

export interface TrialAsking {
  /** the page to open in the person's browser */
  url: string;
  /** this computer listens for the answer until then */
  until: string;
}

/** What one answer, or one page, came to on the trial so far: the middle of `n` of them (est.). */
export interface TrialCost {
  n: number;
  usd: number;
}

/**
 * GET /trial, and the answer of every other route of it. It reads rows only and asks nobody.
 *
 * `offered` false: this Athena has no address of our service, `state` is `none`, and a window shows nothing
 * of a trial anywhere.
 */
export interface TrialView {
  offered: boolean;
  state: TrialState;
  /** her Settings, or an open project's own choice, think on it */
  in_use: boolean;
  /** a monthly plan can be taken now */
  plan_offered: boolean;
  /** over `grants`; these three are absent until a pass was given */
  granted_usd?: number;
  spent_usd?: number;
  /** what running calls have set aside is not in it */
  left_usd?: number;
  /** little is left, by the setting `trial_low_pct` */
  low?: boolean;
  /** when the grant that is used first ends */
  until?: string;
  /** those that still have something, the one that is used first in front; else the last */
  grants: TrialGrant[];
  plan?: TrialPlan;
  asking?: TrialAsking;
  /** when our service gave these figures */
  read?: string;
  /** Plain words with their code: why `state` is what it is, or why the last invitation was not taken. */
  reason?: string;
  reason_code?: Phrase;
  /** by the ledger; absent while it has none */
  question?: TrialCost;
  page?: TrialCost;
}

/**
 * POST /trial/code: the code our site shows, as it was typed. Refused (400) with `trial.code_form` when
 * it cannot be one, and with our service's own refusal else: `trial.refused.code_wrong`,
 * `trial.refused.too_many_tries`, `trial.refused.not_invited`; 503 with `trial.unreachable`.
 */
export interface TrialCodeBody {
  code: string;
}

/**
 * POST /trial/plan: a page to open in the person's browser, theirs alone and good for a short while.
 * Refused with `trial.refused.no_plan` while none is offered, and with `trial.unreachable`.
 */
export interface TrialPlanPage {
  url: string;
  page: "take" | "manage";
}

// === src/athena/contracts/trust.py
// Group `trust`: the action catalog and its gate, cards and receipts, memory, spend and plan usage.

/** a memory in the person's own words (ADR 0039) */
export const MEMORY_TEXT_MAX = 2000;
/** Characters of the facts that always hold, in core and in each project (ADR 0137) */
export const ALWAYS_ROOM = 2000;
/** a deleted memory can be restored for a day, then it is swept (ADR 0039) */
export const MEMORY_UNDO_S = 86400;
/** the longest retention an exchange can be given, in days (ADR 0039) */
export const EPISODE_DAYS_MAX = 3650;
/** facts a delivery review lists, newest first (projects.md) */
export const REVIEW_FACTS_MAX = 200;
/** the newest exchanges a delivery review lists */
export const REVIEW_EPISODES = 20;
/** the newest signed or declined cards a delivery review lists as decisions */
export const REVIEW_CARDS = 20;
/** calendar months `GET /ledger?months=` totals (ADR 0083) */
export const LEDGER_MONTHS_MAX = 24;
/** hours, 62 days: how far back `GET /ledger?called=` tells when calls were */
export const LEDGER_CALLED_HOURS_MAX = 1488;
/** into so many parts it cuts that time; calls in one part are told once */
export const LEDGER_CALLED_STEPS = 400;
/** what `GET /ledger?by=` tells the calls of a month apart by */
export type LedgerBy = "space" | "surface";
/** the largest limit a project may set, in US dollars */
export const SPEND_CAP_MAX = 10_000;
/** the shape of an action receipt (ADR 0041); a new shape is a new version */
export const RECEIPT_VERSION = 1;
export const RECEIPTS_PAGE_DEFAULT = 50;
export const RECEIPTS_PAGE_MAX = 200;
/** memory conflicts with a paired device one read lists, newest first (ADR 0052) */
export const CONFLICTS_LISTED = 200;
export type MemoryKind = "episode" | "fact";
/** who wrote a memory (ADR 0039) */
export type MemoryBy = "person" | "athena" | "twin" | "agent" | "device";
/** How a memory went into her instructions (ADR 0048): a fact kept for the space, or one recall found. */
export type RecallHow = "always" | "kept" | "found";
/** Why a paired device withdrew a core memory (ADR 0052): the person deleted it there, or changed its words. */
export type MarkWhy = "deleted" | "corrected";
export type ActionClass = "auto" | "gated";
export type CardState = "waiting" | "approved" | "declined" | "superseded";
export type Verdict = "approve" | "decline";
/**
 * What came of an action a receipt records (ADR 0041): `unknown` = it was sent and no answer came, so it
 * may have happened; never read as failed, which would invite a second send.
 */
export type ReceiptOutcome = "ok" | "unknown" | "failed";
export type Surface =
  | "turn"
  | "probe"
  | "design"
  | "rehearsal"
  | "twin"
  | "report"
  | "routine"
  | "replay"
  | "run"
  // a page of her own (wave 1)
  /** what the page stands on: kinds, values, figures, lists */
  | "stand"
  /** the page written */
  | "page"
  | "page_mend"
  /** likely entries for two weeks */
  | "page_live"
  /** the reader of those two weeks */
  | "page_read"
  /** a sentence typed under the page */
  | "page_say"
  /** what follows from an entry */
  | "page_carry"
  /** her words of the day */
  | "page_says"
  /** read once more before the person comes */
  | "page_reread"
  /** what people of the trade would ask first */
  | "trade"
  | "fill"
  /** the second reader of what was put in */
  | "fill_read"
  | "consult"
  | "reading_file"
  /** a project read for its kind, its stand and its road */
  | "reading"
  /** the page of a day */
  | "journal"
  /** her memory gone over by herself, once a day */
  | "tidy";
export type ActionName =
  | "recall"
  | "remember"
  | "propose_brief"
  | "add_app"
  | "forget"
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
  | "page_tell"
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
  | "ask_for_key"
  | "run_merge"
  | "schedule_fetch"
  | "goal_done"
  | "site_trust"
  | "source_read"
  | "look_into"
  | "all_projects"
  | "search_projects"
  | "hand_over"
  | "begin"
  | "twin_add";

// The closed action catalog. The daemon is its only author; the class decides whether it runs or
// files a card. A project never changes a class.
export const CATALOG: Record<ActionName, ActionClass> = {
  recall: "auto",
  remember: "auto",
  propose_brief: "gated",
  add_app: "gated",
  forget: "gated",
  // Offered only on a design turn (a twin's setup, ADR 0010); they change the sketch, nothing else.
  sketch: "auto",
  ask: "auto",
  // Twins (ADR 0009): one Gmail message (in-thread when replying), one Notion append or create. A
  // draft the send rule lets go alone runs without a card; every other one waits on this class.
  twin_send: "gated",
  twin_note: "gated",
  // Her browser (ADR 0013). The class is the floor: a page hand on a tab whose site is not one of
  // the project's sites (ADR 0014) files a card whatever its
  // class says, and a signed card runs only on the tab and the page load it was asked on.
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
  // Setting up the private network for several devices (ADR 0017): offered only in the setup
  // conversation. A read answers at once; every change files a card, one per machine-changing step.
  setup_read: "auto",
  setup_act: "gated",
  // A project's records (business Phase 1). A read answers at once. The class is the floor: a put of
  // a find (creator, track) runs at once, a put of any other kind files a card.
  record_list: "auto",
  record_put: "auto",
  // A sentence told to the page of a project that keeps kinds of its own (ADR 0136), as if typed under
  // it. Offered only there; what it changes is one line of the page's changes, which Undo takes back. After
  // a turn read something from outside, or asked for by another program, it files a card (ADR 0064).
  page_tell: "auto",
  // A twin's message on a web channel (business Phase 2): Proton mail, a bio link or a comment, sent
  // through her browser. Always a card; never sent alone.
  twin_send_web: "gated",
  // A view inside an agent host (ADR 0021): the project's report as text, structured figures and a
  // rendered view. Offered only to an outside client's lease on a project that keeps records.
  show_report: "auto",
  // Report parts in a chat reply (ADR 0022): 1 to 3 parts of the same kit, bound to the project's
  // records. Offered only to a chat turn in a project that keeps records; it reads and changes nothing.
  show_blocks: "auto",
  // Apps by kind (ADR 0025): a tool whose annotations say it only reads answers at once, any other
  // files a card; on a paired device's instance the card is filed here (ADR 0026). app_fetch pulls a
  // file from an app's output folder into the project's files.
  app_read: "auto",
  app_act: "gated",
  app_fetch: "auto",
  // Outside agents (spark agent-leases): offered only on an agent's lease, never to a chat turn.
  // card_status reads a card that lease filed; notes are append-only. agent_grant is the card the
  // daemon files for an agent's unattended calls; no caller can name it.
  card_status: "auto",
  note_add: "auto",
  note_list: "auto",
  agent_grant: "gated",
  // A person joining a shared project (ADR 0066): filed by the daemon when their accept arrives, never
  // offered to a model or an outside client as a tool. Signing it sends them the project's history.
  people_admit: "gated",
  // Connected apps (spark llm-tooling-wiring), both filed by the daemon and never offered as tools:
  // letting an app reach her until revoked, and a project such an app asked for (it connects nothing).
  link_grant: "gated",
  project_start: "gated",
  // Usage (ADR 0072): reads answer at once; a change runs at once and files a card when the turn read
  // outside words, as `remember` does (ADR 0064).
  usage_status: "auto",
  usage_settings: "auto",
  usage_set: "auto",
  // The masked field for a key, opened in the main window (ADR NEXT-uk). She learns that it is shown, and
  // later what came of it; never a key. Only a turn of hers that read nothing from outside may open it: no
  // card.
  ask_for_key: "auto",
  // An agent's run (LIFECYCLE.md, 6): merging its branch into the person's checkout. Filed by the run,
  // never offered to a model.
  run_merge: "gated",
  // A static project's schedule (LIFECYCLE.md, 5): it reads a trusted site and sends nothing, so it is
  // set at once; in a turn that read outside words it files a card the person signs.
  schedule_fetch: "auto",
  goal_done: "auto",
  // Trusting the site a schedule reads, for its project. Filed by the daemon, never offered as a tool.
  site_trust: "gated",
  // Letting her read a source this project has no signature for (ADR 0139). Filed by the daemon when
  // something asks to read it, never offered as a tool.
  source_read: "gated",
  // The conversation outside any project (ADR 0119). A look at a project answers at once and changes
  // nothing; `begin` only shows a button. A task goes over to a project once the person signs it, and
  // runs there under that project's own rules.
  look_into: "auto",
  all_projects: "auto",
  search_projects: "auto",
  begin: "auto",
  hand_over: "gated",
  // A twin for this project (a clone that writes to people as the person): offered in a project's own turn,
  // never to an outside client. Signing makes it, still to be set up; it writes to nobody before it is live.
  twin_add: "gated",
};

/** POST /spaces/{id}/core-recall: let core's facts into this project's recall, or keep them out. */
export interface CoreRecallBody {
  on: boolean;
}

export interface MemoryRow {
  id: string;
  kind: MemoryKind;
  /** <= 240 characters */
  line: string;
  created: string;
  space_id: string;
  // Where it came from (ADR 0039); each omitted when unknown (a row stored before it was kept).
  by?: MemoryBy;
  /** the person's turn it came from */
  turn_id?: string;
  /** the signed card that wrote it */
  card_id?: string;
  /** the paired device it was received from; omitted for this computer */
  device?: string;
  /** when the person last changed its words; it no longer replicates */
  edited?: string;
  /**
   * ADR 0064: what the turn it came from had read from outside ("the page on example.com"); a fact
   * with one was kept by the person's signed card (`card_id`)
   */
  read?: string;
  /**
   * ADR 0119: kept from the talk outside any project, between her and the person: no project, agent or
   * connected app finds it, and it stays on this computer. Omitted on any other.
   */
  personal?: true;
  /** ADR 0119: the project a core exchange was about, which recalls it too. Omitted when none. */
  about?: string;
  /** ADR 0137: it is before her in every turn it reaches. Omitted on any other. */
  always?: true;
  /** What held right before it; on a page of facts only, omitted when nothing did. */
  was?: MemoryWas;
}

/**
 * What a fact took the place of (ADR 0137): its words on one line, and from when until when they
 * held.
 */
export interface MemoryWas {
  line: string;
  since: string;
  until: string;
}
/**
 * Why a fact takes the place of another: it `changed`, and the old one is kept as what held until then, or
 * the old one `was_wrong`, and is deleted.
 */
export type MemoryBecause = "changed" | "was_wrong";

/** The characters that the facts holding always in one space take, and how many they may. */
export interface AlwaysRoom {
  used: number;
  of: number;
}

/**
 * POST /spaces/{id}/memory/{mem_id}/always: pin a fact so that it always holds, or take the pin off. With
 * no room for it the answer is 400 and it stays a plain fact.
 */
export interface MemoryHoldBody {
  on: boolean;
}

export interface KeptWas {
  id: string;
  line: string;
}

/**
 * What one `remember` of hers did, on its line in the reply (ADR 0137): the fact, where it is kept,
 * and the one it took the place of. The window's Undo names both back (MemoryUndoBody).
 */
export interface KeptMemory {
  id: string;
  line: string;
  space_id: string;
  personal?: true;
  always?: true;
  was?: KeptWas;
  /** the person took it back */
  undone?: true;
}

/** POST /spaces/{id}/memory/{mem_id}/undo: `was` is the fact this one took the place of, when it did. */
export interface MemoryUndoBody {
  was?: string;
}

/**
 * `undone` is false when it had been taken back already; `row` is the older fact, standing again. 409
 * when the fact was changed, moved, replaced or forgotten since.
 */
export interface MemoryUndone {
  id: string;
  undone: boolean;
  row?: MemoryRow;
}

/**
 * A core memory a paired device holds otherwise (ADR 0017, ADR 0052): its copy has other words
 * under the same id (`theirs`), or it withdrew its copy while the words here differ (`withdrawn`).
 * The words here stay until the person changes them.
 */
export interface MemoryConflict {
  id: string;
  peer_id: string;
  kind: MemoryKind;
  created: string;
  /** when this computer kept it aside */
  filed: string;
  /** their words, on one line */
  theirs?: string;
  withdrawn?: MarkWhy;
  /** the words kept here, on one line, while they are kept as written */
  ours?: string;
}

/** GET /devices/memory/conflicts: newest first, at most CONFLICTS_LISTED; `total` counts them all. */
export interface MemoryConflicts {
  conflicts: MemoryConflict[];
  total: number;
}

/**
 * GET /spaces/{id}/memory?kind&limit, newest first, narrowed by `q` (every word is in it), `since` and
 * `until` (when it was kept), `before` (a row's id, for the next page) and `everywhere=1` (core and every
 * project). `total` counts all that is asked for, whatever `before` says.
 */
export interface MemoryPage {
  rows: MemoryRow[];
  showing: number;
  total: number;
  /**
   * With facts only (ADR 0137): every fact that always holds here, core's too, however old, and the room
   * this space's own take.
   */
  standing?: MemoryRow[];
  room?: AlwaysRoom;
}

/**
 * One memory a delivered project would keep, as the twin's keep-or-drop slip shows a fact: the
 * memory with where it came from (ADR 0039), Athena's suggestion and why, in plain words.
 */
export interface KeepItem {
  memory: MemoryRow;
  suggest: FactSuggest;
  reason: string;
  /** ADR 0058: the revision of its words as listed (16 hex of their digest); a call names it */
  rev: string;
}
/**
 * Where a decision a delivered project remembers comes from: an answer of its signed build-up, a card the
 * person signed or declined, or a rule its signed plan keeps (a gate or a lock).
 */
export type DecisionSource = "answer" | "card" | "rule";

/**
 * One decision a delivered project carries (What I'll remember): an answer of its signed build-up, a
 * card the person signed or declined (the newest REVIEW_CARDS), or a rule its plan keeps. Its words are
 * data, as the plan and the card hold them; the window words what kind of decision it is.
 *
 * An answer is the person's to forget: forgotten, it no longer carries into the next build-up when the
 * project grows, nor into a playbook as a default. A card and a rule are `fixed`: a signature stays on
 * record and a rule is enforced, never only remembered. `forgotten` marks an answer switched off at an
 * earlier signature.
 */
export interface KeepDecision {
  /** "answer:<question id>", "card:<card id>" or "rule:<n>"; a call names it in `drop` */
  id: string;
  source: DecisionSource;
  /** an answer: its question's short name, else its ask; a card: its label; a rule: its words */
  label: string;
  /** an answer: the labels of the options chosen, in the question's order */
  values?: string[];
  /** an answer: who gave it */
  by?: AnswerSource;
  /** a card: approved or declined */
  state?: CardState;
  /** an answer or a card: when it was decided */
  at?: string;
  fixed: boolean;
  forgotten: boolean;
  /** ADR 0058's revision of what it says (16 hex of a digest); a call names it */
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
  /** how long an exchange is kept; omitted while kept until deleted */
  episode_days?: number;
  decisions: KeepDecision[];
}

/**
 * POST /spaces/{id}/review: the person's calls. `drop` goes to the trash (restorable for a day,
 * ADR 0039); `core` moves facts to core (ADR 0038: never an exchange); the rest is kept as it is.
 * `drop` names decisions too (KeepDecision.id, never a fixed one): a dropped answer is forgotten.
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
 * 409 `review_stale` (ADR 0058): nothing was applied. `stale` names each call whose words changed
 * since the review or that named no revision; `review` is the review as it stands now.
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
  /** MEMORY_UNDO_S after `deleted`; swept for good after it */
  restore_until: string;
  /** the exchange it came from, when that was forgotten with it (its id) */
  exchange?: string;
}

/**
 * GET /spaces/{id}/memory/{mem_id}: one memory whole. `row.line` is cut at 240 characters; `text` is
 * every word, line breaks included, and the only thing the person's edit may start from.
 */
export interface MemoryDetail {
  row: MemoryRow;
  text: string;
  /** the exchange a fact came from, while it is kept in the same space */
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
  /** a new fact only: the fact of the same space it takes the place of */
  replaces?: string;
}

/** POST /spaces/core/memory/{mem_id}/move: the project a core fact moves into. */
export interface MemoryMoveBody {
  space_id: string;
}

export interface Card {
  id: string;
  space_id: string;
  action: ActionName;
  /** plain words: what will happen if signed */
  label: string;
  args: Record<string, unknown>;
  state: CardState;
  created: string;
  resolved?: string;
  /** what a signed card's run said, in plain words */
  outcome?: string;
  label_code?: Phrase;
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
   * The code of `error` where the registry knows the sentence. `lab.overtaken` is no failure: she ended the
   * call herself, because the person had moved on.
   */
  error_code?: Phrase;
  /**
   * What the call was for within its surface: a report composition's `layout:<asked|shape>:<key>`,
   * where the key changes only with the kinds that hold records, the pins or the brief.
   */
  tag?: string;
  /** how hard the program was asked to think; omitted at its own default */
  effort?: string;
  /**
   * The Claude account it ran on (`UsageAccount.id`). Omitted on another engine, which has one account on a
   * computer, and on a call from before this was kept: whose it was is not known.
   */
  account?: string;
}

/**
 * What a set of calls came to. Money billed and the worth of plan use are never one figure (ADR NEXT-ae):
 * `cost_usd` is what the person's own keys were billed, the same calls the monthly cap counts.
 */
export interface LedgerTotals {
  /** every one, on a key, a plan or this computer */
  calls: number;
  cost_usd: number;
  cost_estimated: boolean;
  /** calls billed on a key whose price is not known, never counted as $0 */
  unpriced?: number;
  /** calls on a plan the person pays for */
  plan_calls?: number;
  /** what those that have a price would cost at list prices (est.) */
  plan_usd?: number;
  /** calls no account paid for: on this computer's own model, or simulated */
  free_calls?: number;
  /**
   * Calls on the free trial, and what they cost us at list prices (est.): a gift, never the person's money.
   * Both are absent where there were none.
   */
  gift_calls?: number;
  gift_usd?: number;
}

export interface LedgerPage {
  rows: LedgerRow[];
  totals: LedgerTotals;
  /**
   * ADR 0083: with `?months=N`, the newest N calendar months that have calls, newest first, over the
   * same rows as `totals`. Omitted when not asked.
   */
  months?: LedgerMonth[];
  /**
   * With `?months=N&by=space` or `by=surface`, and no `space`: each of those months in its parts, newest
   * month first and within one the part with the most calls first. The parts of a month add up to it.
   */
  by?: LedgerPart[];
  /**
   * With `?called=N`, and no `space`: when each engine was called in the last N hours, however many calls
   * that were. An engine that was not called then is not among them.
   */
  called?: LedgerCalled[];
}

/**
 * When one engine was called, for a picture of it: no call is left out, and those in the same
 * `LEDGER_CALLED_STEPS`th of the time asked for are told once.
 */
export interface LedgerCalled {
  engine: EngineId;
  /** where each such part begins, seconds since 1970 (UTC), the oldest first */
  at: number[];
}

/**
 * A project's spending limits (ADR 0043), in US dollars at list prices (est.); an absent one is no
 * limit. `month_usd` caps a calendar month (UTC), `turn_usd` one turn of hers.
 */
export interface SpendCaps {
  month_usd?: number;
  turn_usd?: number;
}

/** POST /spaces/{id}/spend: the limits to set; null clears one, an omitted one is kept. */
export interface SpendCapsBody {
  month_usd?: number | null;
  turn_usd?: number | null;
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
  free_calls?: number;
  gift_calls?: number;
  gift_usd?: number;
}

/** One project's calls of a month, or those of one kind of work, its figures as in `LedgerTotals`. */
export interface LedgerPart {
  /** YYYY-MM */
  month: string;
  /** By space a project's id, "" for the core and `erased` for all that were erased; else a `Surface`. */
  key: string;
  calls: number;
  cost_usd: number;
  cost_estimated: boolean;
  unpriced?: number;
  plan_calls?: number;
  plan_usd?: number;
  free_calls?: number;
  gift_calls?: number;
  gift_usd?: number;
}

export interface UnmeteredEngine {
  engine: EngineId;
  /** plain words: on the person's plan, on the free trial, or on this computer */
  why: string;
}

/**
 * GET /spend (ADR 0083): one cap over every project this calendar month (UTC), and what was spent
 * against it. Only engines on the person's own key are metered; `unmetered` names the others and why.
 * `month_usd` is absent when no cap is set.
 */
export interface GlobalSpend {
  month: string;
  spent_usd: number;
  held_usd: number;
  /** always true: every figure is an estimate */
  cost_estimated: boolean;
  month_usd?: number;
  metered: EngineId[];
  unmetered: UnmeteredEngine[];
}

/** POST /spend: the cap, 0 < cap <= SPEND_CAP_MAX; null clears it. */
export interface GlobalSpendBody {
  month_usd: number | null;
}

/** GET /spaces/{id}/spend: a project's limits and what this month has spent against them (est.). */
export interface SpendView {
  space_id: string;
  /** YYYY-MM, UTC */
  month: string;
  /** metered calls this month, at list prices */
  spent_usd: number;
  /** the estimates of calls running now */
  held_usd: number;
  /** always true: every figure is an estimate */
  cost_estimated: boolean;
  caps: SpendCaps;
}
/**
 * Where a rule of a project comes from (GET /spaces/{id}/rules): the phase, the action catalogue's
 * signatures, the twin, an outside agent, the spending limits, local-only, core's memory.
 */
export type RuleSource = "phase" | "catalog" | "twin" | "agent" | "spend" | "local_only" | "core_recall";

/**
 * One rule that holds in a project, generated from the daemon's state, never written by a model:
 * what it covers, the rule, why it holds (plain words each) and where it comes from. `ref` names it
 * within its source (the action, the channel, the lease, the setting).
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
 * One action run on the person's behalf (ADR 0041), written once when it ran or failed to. `actor`
 * is `person` (a signed card), `twin`, `routine`, `athena` or `agent:<label>` (the name the person gave
 * an outside agent). `target` is who or where it reached (a recipient, a page, a host, an app's
 * tool) and `summary` a short line; neither ever holds a message body. `key` is the idempotency key:
 * the caller's when it sent one, else the card's id, else minted.
 */
export interface Receipt {
  /** `rcp_...` */
  id: string;
  /** RECEIPT_VERSION when it was written */
  version: number;
  space_id: string;
  at: string;
  actor: string;
  /** a catalog action, or `<connector>.<tool>` for a write through a connected account */
  action: string;
  target: string;
  summary: string;
  key: string;
  outcome: ReceiptOutcome;
  /** plain words: why it failed, what it could not hear, or what it said */
  reason?: string;
  /** the signed card, or an agent's signed limits */
  card_id?: string;
  /** the outside agent's lease (kept after it ends, so this resolves) */
  lease_id?: string;
}

/**
 * Newest first. `next` is the cursor for the page after this one (send it as `before`); omitted on
 * the last page.
 */
export interface ReceiptPage {
  receipts: Receipt[];
  next?: string;
}

// --- usage: plan limits, key budgets and Claude accounts (ADR 0071, ADR 0072) ---------------------

/** the largest monthly budget a provider's key may be given, in US dollars */
export const USAGE_BUDGET_MAX = 10_000;
export const USAGE_ACCOUNTS_MAX = 10;
export type UsageProvider = "meta" | "anthropic" | "openai";
export type UsagePlanState =
  | "ok"
  | "stale"
  | "signed_out"
  | "unreadable"
  | "not_installed"
  | "local_only"
  | "off"
  | "unread";
export type UsageWindowState = "ok" | "rolled";
export type UsagePace = "ahead" | "on_pace" | "behind" | "unknown";
export type UsageCostState =
  | "ok"
  | "no_key"
  | "locked"
  | "refused"
  | "unreadable"
  | "unreachable"
  | "local_only"
  | "unread";
export type UsageHoldReason = "plan_low" | "budget_reached";
export type UsageSettingKind = "number" | "flag" | "choice";
export type UsageAccountState = "signed_in" | "signed_out" | "unknown";
export type UsageNoticeKind =
  | "runs_out_early"
  | "unused_near_reset"
  | "plan_low"
  | "budget_near"
  | "budget_reached"
  | "switched"
  | "trial_low"
  | "trial_used_up";

/**
 * One limit of a plan: the session, the week, or the week of one model. `used_pct` is omitted when it is
 * not known now (a window past its reset that was not read since), never 0.
 */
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

/**
 * One provider plan Athena watches through its own program. The use is the whole plan's, not only
 * Athena's.
 */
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

/**
 * What the provider says the whole organisation spent this month, read with an admin key. Not one key's
 * spend. `tried` is false until a real read has succeeded.
 */
export interface UsageRealCost {
  state: UsageCostState;
  tried: boolean;
  usd?: number;
  /** when the provider's figures were brought up to date, or read */
  refreshed?: string;
  reason?: string;
}

/**
 * What one provider's key cost this calendar month (UTC) in Athena, against the person's budget. A budget
 * warns and holds routines that can wait; it never refuses a call (that is ADR 0043's limits).
 */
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
  /** a plan's source, `key:<provider>`, or `trial` */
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

// What she can think with on all of the person's computers (ADR 0118).
export type UsageWayKind = "plan" | "key" | "trial" | "local";
/**
 * How much room a way has, by the settings the notices go by. `low`: at this pace it runs out well before it
 * starts again, or most of its budget is spent (est.). `out`: used up to where routines wait. `unknown`: no
 * figure stands now; the way's `state` says why, and with `ok` a window that just began was not read yet.
 */
export type UsageRoom = "ok" | "low" | "out" | "unknown";

/** One of the person's computers. `peer_id` and `said` are omitted for the one that answers. */
export interface UsageOn {
  name: string;
  /** it answers now */
  online: boolean;
  /** its Athena goes this way, by her Settings there or by an open project's own choice */
  in_use: boolean;
  /** what she thinks with there when it is in use; Settings' own first */
  model?: string;
  peer_id?: string;
  /** when it last told of its ways */
  said?: string;
}

/** What a key cost this calendar month (UTC) on one computer: the calls of the Athena there, est. */
export interface UsageSpent {
  /** YYYY-MM */
  month: string;
  spent_usd: number;
  /** calls running now */
  held_usd: number;
  /** always true */
  cost_estimated: boolean;
  budget_usd?: number;
  /** of the budget; may pass 100 */
  used_pct?: number;
  /** est. at the month's end */
  forecast_usd?: number;
  unpriced_calls?: number;
}

/** What the free trial on one computer has, as our service gave it last. */
export interface UsageTrial {
  /** `month` once a monthly plan pays for it */
  kind: TrialGrantKind;
  state: TrialState;
  granted_usd: number;
  left_usd: number;
  /** when the grant that is used first ends */
  until?: string;
}

/**
 * One way Athena can think: a provider's plan, a key of the person's, the free trial, or a model on a
 * computer of theirs. A plan several of their computers are signed in to is one way, with its newest
 * reading. A key's calls are counted by each computer, so a key is a way on each.
 */
export interface UsageWay {
  /**
   * A plan's source, `key:<provider>`, `plan:muse_code`, `trial` or `local`; after `<peer_id>/` when it is
   * not here.
   */
  id: string;
  kind: UsageWayKind;
  engine: EngineId;
  /** omitted for a local model */
  provider?: UsageProvider;
  /** the computer that answers first */
  on: UsageOn[];
  /** of the newest reading; `ok` for a key and a local model */
  state: UsagePlanState;
  room: UsageRoom;
  /** the person's own name for the account */
  name?: string;
  /** the plan's name as its program says it */
  plan?: string;
  /** a plan's */
  windows: UsageWindow[];
  /** the id of the window that ends her work first */
  first?: string;
  /** `out`: when there is room again, if that is known */
  until?: string;
  /** routines that can wait are held for it on this computer */
  holds?: boolean;
  /** a key's */
  spent?: UsageSpent;
  /** the free trial's */
  trial?: UsageTrial;
}

/**
 * GET /usage/across: every way on this computer and on those paired with it, in one lasting order; and
 * the paired computers whose ways are not known.
 */
export interface UsageAcross {
  ways: UsageWay[];
  silent: UsageOn[];
}

/**
 * One value of the usage service, with its range. The person or Athena may change it. `value` is omitted
 * when none is set.
 */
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

/**
 * One Claude account, kept in its own Claude Code folder and signed in by Claude Code itself. Athena
 * keeps the folder's place and never reads the login in it.
 */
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

/**
 * POST /usage/accounts: `folder` names a Claude Code folder the person already has; omitted, Athena makes
 * one.
 */
export interface UsageAccountBody {
  label: string;
  folder?: string;
}

/**
 * POST /usage/accounts/{id}/sign_in: whether Claude Code's own sign-in was opened, and the command that
 * does the same by hand.
 */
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

/**
 * POST /usage/admin-keys/{provider}: sealed at once and never answered back. POST and DELETE answer
 * UsageView.
 */
export interface UsageAdminKeyBody {
  key: string;
}

/** Something to tell the person, once per window and kind. */
export interface UsageNotice {
  kind: UsageNoticeKind;
  source: string;
  /** plain words */
  words: string;
  words_code?: Phrase;
}

// === src/athena/contracts/stream.py
// Group `conversation`: the lines every turn's stream is made of, whichever part of Athena streams it.

// --- the turn stream (NDJSON, one object per line) ------------------------------------------------

/**
 * On every event of a turn's stream (ADR 0050): the turn it belongs to and its place in it, 1 for
 * `start`. A window drawing a turn refuses an event of another turn, or one at or below the last
 * `seq` it applied (`regions.turn_late`). The daemon always sends both; a window reads them as
 * optional, so a recorded event without them still reads.
 */
export interface TurnStamp {
  turn_id?: string;
  seq?: number;
}

// === src/athena/contracts/partner.py
// Group `partner`: the conversation outside any project, where the person talks with Athena all day: what
// the talk is about, what she offers to begin, and the words she says first.

/** the sentence a one-off page or a project would start from */
export const BEGIN_TEXT_MAX = 600;
/** a task handed over to a project */
export const HAND_TASK_MAX = 4000;
/** What an exchange is about: just talking, all the projects, one project, or something new. */
export type FocusKind = "free" | "projects" | "project" | "new";
/**
 * Why a project is closed to the conversation outside it: the person closed it, or it runs on a model on
 * this computer while that conversation does not (its words would leave the computer).
 */
export type SightClosed = "off" | "local";
/** What `begin` would open: a page that answers once and is forgotten, or a project's build-up. */
export type BeginWhat = "page" | "project";
/** Why she spoke first during the day: a project gone quiet, or a card that has waited. */
export type NudgeWhy = "silent" | "waiting" | "day";

export interface Focus {
  kind: FocusKind;
  /** with `project` only */
  space_id?: string;
}

/** GET /partner. */
export interface PartnerView {
  /**
   * What the talk was last about, while that still holds (the setting partner_focus_minutes); omitted
   * when nothing was said lately, or she was not sure.
   */
  focus?: Focus;
  /** the day's opening was said */
  opened_today: boolean;
}

/**
 * POST /partner/focus: the person says what an exchange was about. `turn_id` is either of its two
 * turns; its memory moves with it. Answers her reply's Turn. 404 for a turn that is not in this
 * conversation or a project closed to it, 409 while the reply still runs.
 */
export interface FocusBody {
  turn_id: string;
  focus: Focus;
}

/** POST /spaces/{id}/partner-sight: whether the conversation outside the project may read it. */
export interface SightBody {
  on: boolean;
}

/** The `begin` event, kept with the turn. */
export interface BeginPart {
  kind: "begin";
  what: BeginWhat;
  text: string;
  at_ms?: number;
}

/** One line of the day's opening, computed by the daemon. */
export interface OpeningLine {
  line: string;
  line_code: Phrase;
  /** the project it is about; omitted for a line about the day */
  space_id?: string;
}

/** The day's opening: where the projects stand and what she would take up first. No model wrote it. */
export interface OpeningPart {
  kind: "opening";
  lines: OpeningLine[];
  at_ms?: number;
}

/** One line she said first during the day. No model wrote it. */
export interface NudgePart {
  kind: "nudge";
  why: NudgeWhy;
  line: string;
  line_code: Phrase;
  space_id: string;
  at_ms?: number;
}

/** What came of a task handed over to a project: the daemon's own words, never the project's. */
export interface HandedPart {
  kind: "handed";
  line: string;
  line_code: Phrase;
  space_id: string;
  /** its turn ran to its end */
  ok: boolean;
  at_ms?: number;
}

// === src/athena/contracts/portfolio.py
// Group `projects`: how each project stands in her reading, her journal, and what she did on her own.

/** steps one reading holds, at most */
export const READING_STEPS_MAX = 6;
/** letters of a category's name */
export const CATEGORY_MAX = 32;
/** letters of a step */
export const STEP_MAX = 60;
/** Where a step of a project's road stands. At most one is `now`. */
export type RoadState = "done" | "now" | "ahead";
/** Whose word a reading is: hers, or the person's, which she never writes over. */
export type ReadingBy = "athena" | "person";

export interface ReadingStep {
  text: string;
  state: RoadState;
}

/** How a project stands, as she read it: a judgement, never a count, and shown as hers. */
export interface ProjectReading {
  /** what kind of project it is, in her words: a few names over all projects */
  category: string;
  category_by: ReadingBy;
  /** one sentence: where it is now */
  stand: string;
  /** its road in order, the oldest first; empty when she could not tell one */
  steps: ReadingStep[];
  steps_by: ReadingBy;
  /** The steps are the project's own goals and what is done of them (an open-ended one), not her reading. */
  goals: boolean;
  /** when she read it (ISO 8601 UTC) */
  at: string;
  /** the project changed since, and she has not read it again */
  stale: boolean;
}

/**
 * POST /spaces/{id}/reading: the person's word on it; an omitted key is kept as it is. A category or
 * steps given here stay until DELETE gives them back to her.
 */
export interface ReadingBody {
  category?: string;
  steps?: ReadingStep[];
}

/** POST and DELETE /spaces/{id}/reading, POST /spaces/{id}/reading/again. */
export interface ReadingAnswer {
  /** omitted when she has not read the project yet */
  reading?: ProjectReading;
}

export interface Category {
  name: string;
  /** how many are in it, closed ones not counted */
  projects: number;
}

/** GET /categories: the most projects first. */
export interface CategoryList {
  categories: Category[];
  /** projects without a reading, closed ones not counted */
  unread: number;
}

/** One page of her journal: what she wrote at the end of a day, out of what was done and said on it. */
export interface JournalDay {
  /** YYYY-MM-DD, in the person's time */
  day: string;
  /** her words; a blank line parts two paragraphs */
  page: string;
  /** when she wrote it (ISO 8601 UTC) */
  at: string;
  /** the ids of the projects it speaks of */
  projects: string[];
}

/** When a page is written, and so what it tells of: from the hour of the page before it to its own. */
export interface JournalHours {
  /** the setting `journal_hour` */
  hour: number;
  /** the hour the person's day begins at: until then it is the day before */
  starts: number;
}

/** GET /journal?before=<day>&limit=: the newest first. A day without a page is not listed. */
export interface JournalPages {
  days: JournalDay[];
  more: boolean;
  hours: JournalHours;
}

/** DELETE /journal/{day} */
export interface JournalRemoved {
  ok: boolean;
}
/**
 * What she did without being asked at that moment: a night's run, a schedule's look, something kept or
 * tidied in her memory, a step in a project.
 */
export type AloneKind = "run" | "schedule" | "memory" | "action";
export type AloneOutcome = "ok" | "nothing" | "waiting" | "failed" | "unknown";

/** What takes it back: POST /spaces/{space_id}/memory/{mem_id}/undo. */
export interface AloneUndo {
  space_id: string;
  mem_id: string;
}

export interface AloneItem {
  id: string;
  kind: AloneKind;
  /** when it ended, or began while it still goes on (ISO 8601 UTC) */
  at: string;
  /** in plain words */
  what: string;
  /** the same in the app's language, where the app wrote it */
  what_code?: Phrase;
  /** what had her do it: a schedule's name, a goal; omitted when nothing says it */
  why?: string;
  /** omitted for what belongs to no project */
  space_id?: string;
  outcome: AloneOutcome;
  /** omitted when it cannot be taken back here */
  undo?: AloneUndo;
}

/**
 * GET /alone?before=<ISO time>&limit=&day=<YYYY-MM-DD>: the newest first, read out of what each part of
 * her keeps; with `day`, only what the page of that day tells of: from journal hour to journal hour.
 */
export interface AloneList {
  items: AloneItem[];
  more: boolean;
}

/**
 * How many things came to what in one project on one day; an outcome none came to is omitted. `unknown`
 * still goes on, or may have gone.
 */
export interface AloneCount {
  /** omitted for what belongs to no project */
  space_id?: string;
  ok?: number;
  waiting?: number;
  failed?: number;
  unknown?: number;
}

export interface AloneDay {
  /** YYYY-MM-DD, as her journal names it */
  day: string;
  /** the one she did something in last comes first */
  projects: AloneCount[];
}

/**
 * GET /alone/days?before=<YYYY-MM-DD>&limit=: the days before `before`, the newest first. A day on which
 * nothing came of what she did is left out, and what came to nothing is not counted.
 */
export interface AloneDays {
  days: AloneDay[];
  more: boolean;
}

// === src/athena/contracts/sketch.py
// Group `automation`: the sketch a shaping conversation draws, and the words it may hold (ADR 0010).

export type Slot = "need" | "apps" | "inputs" | "steps" | "hand" | "output" | "never";
export type SketchKind = "source" | "app" | "step" | "gate" | "output" | "never";
export type NodeOrigin = "you" | "athena";
export type SketchOpName = "add" | "change" | "remove" | "link";

/** questions per slot after the first */
export const FOLLOW_UPS_MAX = 2;
export const SKETCH_NODES_MAX = 60;
/** a node's label and a suggested answer */
export const LABEL_MAX = 80;
/** a node's optional second line */
export const DETAIL_MAX = 240;
/** one question, shown whole on the stage */
export const ASK_TEXT_MAX = 240;
export const SUGGESTIONS_MIN = 2;
export const SUGGESTIONS_MAX = 4;
export const NEED_MAX = 2000;

// The sketch is the person's picture of what is being set up. Coverage is computed from it, never claimed by
// a model.

/** 0, 0.5 or 1; "skipped" = left open with a stated default */
export type CoverageValue = 0 | 0.5 | 1 | "skipped";

export interface SketchNode {
  id: string;
  kind: SketchKind;
  slot: Slot;
  /** <= LABEL_MAX */
  label: string;
  /** "you": the person's own words, confirmed when added; "athena": a proposal */
  origin: NodeOrigin;
  confirmed: boolean;
  detail?: string;
  /** on the person's nodes: their own words it was drawn from, verbatim */
  quote?: string;
}

// `from` is a Python keyword, so this one is spelled the functional way.
export interface SketchEdge {
  from: string;
  to: string;
}

export interface Sketch {
  nodes: SketchNode[];
  edges: SketchEdge[];
}

/**
 * One change to the sketch, as applied. `add` and `change` carry the whole node after the change;
 * `remove` carries the node or the edge removed; `link` carries the edge.
 */
export interface SketchOp {
  op: SketchOpName;
  node?: SketchNode;
  edge?: SketchEdge;
}

export interface Ask {
  slot: Slot;
  text: string;
  suggestions: string[];
  /** 0 for the first question on a slot, up to FOLLOW_UPS_MAX */
  follow_up: number;
}

// === src/athena/contracts/twins.py
// Group `automation`: twins, their setup, their missions and their rehearsal.

// --- twins: a clone that speaks for you (ADR 0008-0010) -------------------------------------------
// A name the wire already uses (`Mark`, `Decision` on a card) is prefixed for twins.

export type Place =
  | "who"
  | "channels"
  | "voice"
  | "knowledge"
  | "chores"
  | "never"
  | "autonomy"
  | "memory"
  | "mission";
/**
 * A connected account (ADR 0008).
 * ADR 0084: Slack, WhatsApp and Outlook are named before the channels track builds them; their connect
 * routes answer 501 until then.
 */
export type ConnectorKind = "gmail" | "notion" | "slack" | "whatsapp" | "outlook";
/**
 * Where a twin speaks: a connected account, or a web channel through her browser (business Phase 2),
 * which is never sent alone.
 */
export type ChannelKind =
  | "gmail"
  | "notion"
  | "mail_web"
  | "bio"
  | "comment"
  | "slack"
  | "whatsapp"
  | "outlook";
export type Autonomy = "review" | "assist" | "auto";
export type TwinState = "setting_up" | "live" | "paused";
export type ChannelStatus = "connected" | "needs_sign_in" | "disconnected";
/** omitted on a channel that has never spoken */
export type ChannelHealth = "active" | "quiet" | "stale";
export type MissionState = "open" | "resolved" | "handed_back";
export type SendDecision = "sent_alone" | "waits";
/**
 * `auto_expired` / `auto_used_up`: the person's signed limit on sending alone ended (ADR 0036).
 * `your_topic` / `recipient` / `off_topic`: the channel's rules on who and what (ADR 0047): a topic
 * that always goes to the person came up, the address is not one it may write to alone, or none of
 * the topics it may handle alone came up. `by_hand`: a WhatsApp message, which the person copies and
 * sends themselves (ADR 0097).
 */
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
/** given on the twins page, or taken from its task inbox */
export type MissionSource = "page" | "notion";
export type PieceOpName = "add" | "change" | "remove" | "dial";
export type SetupPanel =
  | "connect"
  | "samples"
  | "style"
  | "pages"
  | "chores"
  | "autonomy"
  | "memory"
  | "rehearsal";
export type ConnectState = "idle" | "waiting" | "exchanging" | "done" | "failed";

export const TWINS_MAX = 20;
/** sent mail the voice is learned from */
export const SAMPLES_MAX = 12;
/** characters of one exported WhatsApp chat (ADR 0097) */
export const IMPORT_MAX = 2_000_000;
/** how sure a draft must be, in whole percent, to send alone on Auto */
export const BAR_MIN = 50;
export const BAR_MAX = 99;
export const BAR_DEFAULT = 80;
/** lines on one draft's risk list */
export const RISKS_MAX = 5;
/** Auto is a signed limit (ADR 0036): how long it holds, in hours, and how many messages it may send alone. */
export const AUTO_HOURS_DEFAULT = 24;
export const AUTO_HOURS_MAX = 168;
export const AUTO_SENDS_DEFAULT = 10;
export const AUTO_SENDS_MAX = 50;
/** Rules on who and what (ADR 0047): rules on one channel (its own and one per thread). */
export const TWIN_RULES_MAX = 20;
/** the addresses or topics on one side of one rule */
export const RULE_ITEMS_MAX = 20;
/** How often, in seconds, Gmail threads with an open mission are read while the daemon runs. */
export const POLL_SECONDS_DEFAULT = 300;
/** recent Gmail conversations the new entry slip offers */
export const THREADS_MAX = 20;
/** characters of a conversation's last message the slip shows */
export const SNIPPET_MAX = 200;
/** goals Athena suggests for a new mission */
export const GOALS_MAX = 3;
/** a style dial's value */
export const DIAL_MIN = 1;
export const DIAL_MAX = 5;

// --- twins (ADR 0008-0010) ------------------------------------------------------------------------
// Field names follow docs/features/twins/reference/shared/SCHEMA.md. The daemon computes every
// derived number (`readiness`, `coverage`, `ready`, `open_missions`, `waiting_count`, the stats); an
// unmeasured figure is an omitted key and reads "-", never 0. Percent values are whole numbers 0-100.

/**
 * Words of the person's that show how they write: exactly as they stand in that sample, checked by
 * code.
 */
export interface PieceShown {
  sample: string;
  words: string;
}

/** One part of a twin, on its place in the document. Origin is computed as a sketch node's is. */
export interface Piece {
  id: string;
  place: Place;
  /** <= LABEL_MAX */
  label: string;
  /** "you": the person's words, confirmed when added; "athena": her proposal */
  origin: NodeOrigin;
  confirmed: boolean;
  detail?: string;
  /** on the person's pieces: their own words it was drawn from, verbatim */
  quote?: string;
  /** the sample ids it was learned from */
  evidence?: string[];
  /** ADR 0111: on a line learned from samples, where it shows there */
  shown?: PieceShown[];
}

export type PlaceCoverage = Record<Place, CoverageValue>;

export interface StyleDial {
  id: string;
  label: string;
  /** the word at DIAL_MIN */
  low: string;
  /** the word at DIAL_MAX */
  high: string;
  /** DIAL_MIN..DIAL_MAX */
  value: number;
  source: DialSource;
}

/**
 * A sent message of the person's that the voice may be learned from: their Gmail, Outlook or Slack
 * (ADR 0097), or a message they pasted for a web channel.
 */
export interface Sample {
  id: string;
  to: string;
  subject: string;
  /** ISO 8601 date */
  date: string;
  words: number;
  excerpt: string;
  /** Athena suggests learning from it */
  suggest: boolean;
  /** the person's choice */
  picked: boolean;
  /** when she does not suggest it */
  why_not?: string;
  /** where it was written, when not Gmail (ADR 0097) */
  channel?: ConnectorKind;
  /** ADR 0111: they pasted it, so no account was read for it */
  pasted?: boolean;
}

export interface NotionPage {
  id: string;
  title: string;
  /** Notion's word: "page" or "database" */
  kind: string;
  suggest: boolean;
  picked: boolean;
  why_not?: string;
}

/** A ready-made chore the twin may run (ADR 0005); the catalogue grows with the tools. */
export interface ChorePreset {
  id: string;
  /** the tool it runs on: "notion" today, others listed as `coming` */
  tool: string;
  name: string;
  does: string;
  kind: ChoreKind;
  suggest: boolean;
  picked: boolean;
  /** can be picked once the twin is live */
  later?: boolean;
  /** a tool this app cannot reach yet: shown, never picked */
  coming?: boolean;
  /** the task inbox: the Notion page it reads, one the twin may read */
  page?: string;
}

// `from` is a Python keyword, so this one is spelled the functional way.
export interface MemoryFact {
  id: string;
  fact: string;
  /** where she noticed it, in plain words */
  from: string;
  suggest: FactSuggest;
  /** why she suggests it */
  reason?: string;
  /** the person's call; omitted until they make it */
  keep?: boolean;
}

/** A channel with two levels: one for first messages, one for replies. */
export interface AutonomySplit {
  first_message: Autonomy;
  reply: Autonomy;
}

/**
 * The person's signed limit on sending alone (ADR 0036): Auto holds until `until` and for `left`
 * more messages; every message sent alone spends one.
 */
export interface AutoGrant {
  /** ISO 8601 UTC: when the person set it */
  granted: string;
  /** ISO 8601 UTC: when it ends */
  until: string;
  /** how many it allowed, 1..AUTO_SENDS_MAX */
  sends: number;
  /** how many are left */
  left: number;
}

/**
 * Who and what a twin may handle alone on its Gmail (ADR 0047), in every conversation or in one.
 * A draft goes alone only when every rule that holds there lets it: a thread's rule narrows the
 * channel's, never widens it. A side left out leaves that side open.
 */
export interface TwinRule {
  /** the Gmail thread it holds in; omitted on the rule for every conversation */
  thread?: string;
  /** the addresses (ann@x.com) or domains (@x.com) it may write to alone */
  to?: string[];
  /** the topics it may handle alone: one of them must come up */
  topics?: string[];
  /** the topics that always go to the person, whatever the level */
  ask?: string[];
}

export interface TwinChannel {
  kind: ChannelKind;
  account: string;
  status: ChannelStatus;
  autonomy: Autonomy;
  /** BAR_MIN..BAR_MAX; kept on every level, it only matters where a level is Auto */
  bar: number;
  /** when set, it decides the level per kind of message */
  split?: AutonomySplit;
  /** while a level is Auto: its signed limit (ADR 0036) */
  grant?: AutoGrant;
  /** who and what it may handle alone (ADR 0047), the channel's first */
  rules?: TwinRule[];
  /** what it may touch there, in plain words ("practice page only") */
  scope?: string;
  /** computed from last_at */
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
  /** what was sent, or the draft as it waits */
  text: string;
  /** ISO 8601 UTC */
  at: string;
  /** the twin's turns from here down */
  kind?: TwinMessageKind;
  /** how sure it was, whole percent */
  confidence?: number;
  /** its risk list, plain words, <= RISKS_MAX */
  risks?: string[];
  decision?: SendDecision;
  /** when it waits */
  reason?: WaitReason;
  /** the bar it was held against, when its level was Auto */
  bar?: number;
  /** how long it took to write */
  elapsed_s?: number;
  /** the waiting draft's id */
  draft?: string;
  /** the person's mark (rehearsal) */
  mark?: TwinMark;
  /** with mark "edited": the person's words */
  edited_text?: string;
  /** what an edit taught it, in plain words */
  learned?: string;
}

/** What a preset chore wrote when a mission ended. */
export interface TwinFiled {
  /** the ChorePreset id */
  chore: string;
  /** plain words: "Notion: Partnerships" */
  where: string;
  row: Record<string, string>;
}

// `with` is a Python keyword, so this one is spelled the functional way.
export interface Mission {
  id: string;
  twin_id: string;
  title: string;
  /** who the conversation is with */
  with: string;
  channel: ChannelKind;
  goal: string;
  state: MissionState;
  beats: MissionBeat[];
  turns: MissionTurn[];
  created: string;
  last_at?: string;
  /** the latest, in plain words ("They said 'by Friday'.") */
  note?: string;
  /** absent for a note the model wrote */
  note_code?: Phrase;
  /** the Gmail thread it lives on */
  thread?: string;
  /** the dress rehearsal on a Notion practice page */
  practice?: boolean;
  filed?: TwinFiled;
  /** where the person gave it (a real mission only) */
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
  /** when it waits */
  reason?: WaitReason;
  /** the bar it was held against, when its level was Auto */
  bar?: number;
  /** when it waits */
  card_id?: string;
  /** the message it replies to; omitted on a first message */
  answers?: string;
}

/** The last seven days; each figure is omitted until measured. */
export interface TwinWeek {
  sent?: number;
  sent_alone?: number;
  held_by_risk?: number;
  median_reply_min?: number;
  /** an estimate; the screen says "est." */
  cost_usd?: number;
}

/**
 * The task inbox at work (the `task-inbox` preset): the Notion page it reads for new missions, one
 * line each ("<who or thread>: <goal>"), and what it made of the page when it last read it.
 */
export interface TaskInbox {
  /** the Notion page id */
  page: string;
  title: string;
  /** lines it started a mission for, ever */
  taken: number;
  /** lines it could not place at its last read, each with why; it left them alone */
  unplaced: string[];
  /** its last read of the page */
  checked_at?: string;
  /** the page could not be read, plain words */
  problem?: string;
}

/** One twin: a document in the wallet and a row of the ledger. */
export interface TwinSummary {
  /** tw_ + 12 hex */
  id: string;
  space_id: string;
  name: string;
  purpose: string;
  state: TwinState;
  channels: TwinChannel[];
  week: TwinWeek;
  /** whole percent: the mean coverage over the places setup requires */
  readiness: number;
  /** open or handed back */
  open_missions: number;
  /** drafts waiting for a signature */
  waiting_count: number;
  missions: Mission[];
  /** drafts waiting for a signature, oldest first */
  waiting: TwinDraft[];
  created: string;
  updated: string;
  /** when it first went live */
  since?: string;
  paused_because?: string;
  paused_because_code?: Phrase;
  /** when the task inbox is picked and reads a page */
  inbox?: TaskInbox;
}

export interface TwinAsk {
  place: Place;
  text: string;
  suggestions: string[];
  follow_up: number;
  /** the working slip this question needs */
  panel?: SetupPanel;
  /** with panel "connect" */
  channel?: ConnectorKind;
}

/**
 * How it sounds now (the Mirror's live preview, nested on the voice section): one message from the
 * other side and the twin's reply in its current voice. The daemon writes it with one engine call and
 * keeps it until the compiled voice changes.
 */
export interface TwinPreview {
  /** a short message from the other side: the latest one it answered, or an invented one */
  inbound: string;
  /** its reply in its voice now */
  text: string;
  /** what changed in its voice since the last preview, plain words; [] the first time */
  changed: string[];
}

/** One twin: a document in the wallet and a row of the ledger. */
export interface TwinDetail extends TwinSummary {
  pieces: Piece[];
  coverage: PlaceCoverage;
  /** computed: the dress rehearsal may start */
  ready: boolean;
  dials: StyleDial[];
  style_presets: string[];
  samples: Sample[];
  pages: NotionPage[];
  chores: ChorePreset[];
  memory: MemoryFact[];
  /** while setting up: the question still open */
  ask?: TwinAsk;
  /** the latest dress rehearsal */
  rehearsal?: Mission;
  /** how it sounds, when one is kept for its voice as it is now */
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
/** A recent Gmail conversation the new entry slip offers. `with` is a Python keyword, hence this form. */
export interface ThreadSummary {
  /** the Gmail thread id: what a new mission's `thread` names */
  id: string;
  /** the other side: a name, else an address */
  with: string;
  subject: string;
  /** an excerpt of its last message (<= SNIPPET_MAX): their words, untrusted */
  snippet: string;
  /** its last message, ISO 8601 UTC */
  last_at: string;
  /** the other side spoke last: answering it is a reply */
  theirs_last: boolean;
}

/**
 * GET /twins/{id}/threads[?channel=outlook|slack]: recent conversations, newest first, at most
 * THREADS_MAX (Gmail's when no channel is named).
 */
export interface ThreadList {
  threads: ThreadSummary[];
}

/**
 * POST /twins/{id}/goals: Athena's suggested goals for a new mission (her pencil), at most
 * GOALS_MAX, each <= LABEL_MAX; [] when she has none. The person's own goal always works.
 */
export interface GoalList {
  goals: string[];
}

/** A connected account (ADR 0008). The credential itself never crosses the wire. */
export interface Connection {
  kind: ConnectorKind;
  status: ChannelStatus;
  /** whether it may send or write; off until a twin needs it */
  writes: boolean;
  account?: string;
  last_checked?: string;
  /** plain words */
  problem?: string;
  /** until connected: how to connect, in plain words (Gmail: your own Google client) */
  guide?: string;
}

export interface ConnectionList {
  connections: Connection[];
}

/** A connect in progress: Google's sign-in in the browser, or a Notion key being checked. */
export interface ConnectFlow {
  state: ConnectState;
  /** plain words */
  detail?: string;
  detail_code?: Phrase;
  /** while waiting: Google's sign-in page, for when the browser did not open */
  url?: string;
}

export interface NewTwinBody {
  space_id: string;
}

export interface TwinSayBody {
  /** "" when the person picked a suggestion; the first say carries the need */
  text: string;
  choice?: string;
}

export interface PiecesBody {
  /** piece ids: inked on confirm, rubbed out (her unconfirmed ones only) on drop */
  pieces: string[];
}

export interface SamplesBody {
  ids: string[];
  /**
   * False: only how the person writes is learned, and nothing about them is noticed for the memory slip
   * (the first meeting asks for no more than that, ADR 0111).
   */
  facts?: boolean;
}

/**
 * GET /sent-messages?channel=: what the person sent last from one connected account, as the samples slip
 * would show it. Nothing of it is stored, and no engine reads it: it is what they see before they say that
 * she may (ADR 0111).
 */
export interface SentMessages {
  channel: ConnectorKind;
  messages: Sample[];
}

export interface DialsBody {
  /** dial id -> DIAL_MIN..DIAL_MAX; the person's values (source "you") */
  dials: Record<string, number>;
  /** a style preset applied first */
  preset?: string;
}

export interface PagesBody {
  ids: string[];
}

export interface ChoresBody {
  ids: string[];
  /** with `task-inbox`: the picked Notion page it reads */
  inbox?: string;
}

export interface AutonomyBody {
  channel: ChannelKind;
  autonomy: Autonomy;
  bar: number;
  split?: AutonomySplit;
  /** with Auto: how long it holds, 1..AUTO_HOURS_MAX (AUTO_HOURS_DEFAULT) */
  hours?: number;
  /** with Auto: how many it may send alone, 1..AUTO_SENDS_MAX (AUTO_SENDS_DEFAULT) */
  sends?: number;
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
  /** a conversation's id (Slack: `C123` or `C123/<ts>`; WhatsApp: a kept chat), or an address */
  thread: string;
  goal: string;
  /** gmail (when absent), outlook, slack or whatsapp (ADR 0097) */
  channel?: ConnectorKind;
}

/** One of the two: the conversation chosen, or the one address of someone new. */
export interface GoalsBody {
  thread?: string;
  to?: string;
  /** gmail (when absent), outlook, slack or whatsapp (ADR 0097) */
  channel?: ConnectorKind;
}

/**
 * Gmail: the person's own Google client. Outlook: the client id of their own Microsoft app
 * registration (a public client: no secret). Notion and Slack: the key (ADR 0097).
 */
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

// The setup stream (POST /twins/{id}/say) is a turn stream: start, text, tool, card, done and error as
// on /run, with the twin's own sketch, ask and coverage lines (the same names as a draft's stage turn,
// twin payloads). Every line carries the turn's id and its place (TurnStamp, ADR 0050).

/**
 * One change as applied: add/change carry the whole piece after it, remove the piece, dial the
 * whole dial after it.
 */
export interface PieceOp {
  op: PieceOpName;
  piece?: Piece;
  dial?: StyleDial;
}
/** POST /twins/{id}/say: a turn stream, with the twin's own sketch, ask and coverage lines. */
export type TwinSetupEvent = TurnStamp &
  (
    | { type: "start"; engine: EngineId; simulated: boolean; turn_id: string }
    | { type: "text"; delta: string }
    /** `memory`: `class` is a Python keyword; the wire key is "class" (see tool_event()). `remember`: what it kept, to be taken back with one press */
    | { type: "tool"; name: ActionName; label: string; memory?: KeptMemory; class: ActionClass }
    | { type: "card"; card: Card }
    | { type: "done"; waiting: boolean; cost_usd?: number; turn_id: string }
    | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase }
    | { type: "sketch"; ops: PieceOp[] }
    | { type: "ask"; ask: TwinAsk }
    | { type: "coverage"; coverage: PlaceCoverage; ready: boolean; readiness: number }
  );

// The rehearsal stream (POST /twins/{id}/rehearse): each turn as it is played, then the outcome; a
// failed run streams the turn's ErrorEvent.

/** POST /twins/{id}/rehearse: each turn as it is played, then the outcome. */
export type TwinRehearsalEvent =
  | { type: "turn"; turn: MissionTurn }
  | { type: "outcome"; state: MissionState; filed?: TwinFiled }
  | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase };

// === src/athena/contracts/routines.py
// Group `automation`: routines, their runs, and the time the daemon was asleep.

/** a routine runs at most every 15 minutes */
export const CADENCE_MIN_S = 900;
/** a run's default spend ceiling, in US cents (est.) */
export const ROUTINE_CEILING_CENTS = 25;
/** runs kept per routine */
export const RUNS_KEPT = 50;
/** one pasted message of the person's, for the voice */
export const PASTE_MAX = 4000;
/** a gap longer than this, beyond what was waited for, is sleep (ADR 0051) */
export const ASLEEP_MIN_S = 300;
/** a routine says what it missed while asleep for a day after waking */
export const ASLEEP_SHOWN_S = 86400;
/** the asleep spans kept; the oldest go */
export const ASLEEP_KEPT = 50;
/** the spans the daemon's status lists, newest first */
export const ASLEEP_LISTED = 10;
/**
 * Why the daemon could not run its checks (ADR 0051): the computer slept (the wall clock jumped against
 * the steady clock, or a wait took far longer than asked), or the daemon was not running at all.
 */
export type AsleepWhy = "slept" | "stopped";

// Routines (business Phase 2): the daemon's only background host.
export type RoutineKind = "watch" | "inbox" | "stats" | "outreach" | "twin" | "fetch";
export type RoutineState = "on" | "paused";
/**
 * ran = did its work; partial = stopped at its ceiling or a missing page, with what it covered;
 * skipped = not admitted (see SkipReason); failed = an error, said in plain words.
 */
export type RunOutcome = "ran" | "partial" | "skipped" | "failed";
export type SkipReason =
  | "running"
  | "live_turn"
  | "paused"
  | "no_browser"
  | "signed_out"
  | "no_engine"
  | "no_twin"
  /** the twin is there, but speaks on none of the channels this needs */
  | "no_channel"
  | "nothing_to_do"
  | "plan_low"
  | "budget_reached";

// --- routines (business Phase 2) -----------------------------------------------------------------

export interface RoutineRun {
  /** `run_...` */
  id: string;
  routine_id: string;
  started: string;
  outcome: RunOutcome;
  /** items the run read (tracks, threads, readings), of `of` available when known */
  found: number;
  /** records it kept */
  kept: number;
  /** cards it filed */
  cards: number;
  ended?: string;
  /** a skip's named reason */
  reason?: SkipReason;
  /** plain words: what it covered, why it stopped */
  note?: string;
  note_code?: Phrase;
  /** how many were there to read (the denominator), when known */
  of?: number;
  /** est.; omitted when the engine gives no price */
  spent_usd?: number;
}

/**
 * What a routine missed while the daemon was asleep (ADR 0051): the runs its cadence would have
 * started in the span. One run caught up after waking, never more (no back-fill).
 */
export interface RoutineAsleep {
  since: string;
  until: string;
  why: AsleepWhy;
  /** >= 1 */
  missed: number;
}

/** A span the daemon could not run its checks in (ADR 0051), recorded when it woke. */
export interface AsleepSpan {
  /** `slp_...` */
  id: string;
  /** the last moment it was known awake */
  since: string;
  /** when it woke */
  until: string;
  why: AsleepWhy;
  /** runs its routines missed in it, all together; each caught up once */
  missed: number;
  /** how many routines missed one or more */
  routines: number;
  /** plain words: "Asleep from ... to ... UTC (the computer slept); 9 routine runs missed ..." */
  line: string;
}

/** GET /status (ADR 0051): whether the daemon's checks ran, and when they could not. */
export interface DaemonStatus {
  /** newest first, at most ASLEEP_LISTED */
  asleep: AsleepSpan[];
  /** when its routine host last started; omitted when it never ran here */
  started?: string;
  /** the host's last heartbeat (after every wait, and when it stops) */
  alive_at?: string;
}

export interface Routine {
  /** `rtn_...`; `twin:<twin_id>` routines are a twin's missions */
  id: string;
  space_id: string;
  kind: RoutineKind;
  /** plain words: "Watch followed creators" */
  name: string;
  cadence_s: number;
  ceiling_usd: number;
  state: RoutineState;
  /** held while a plan is low or a budget is reached (ADR 0072); never a twin's */
  can_wait: boolean;
  last_run?: RoutineRun;
  /** the newest run that ran whole (`ran`); omitted when none did */
  last_success?: RoutineRun;
  /** omitted while paused */
  next_at?: string;
  /** the page it reads (an inbox, an analytics page); watch reads each creator's */
  url?: string;
  /** a `fetch` only: what it keeps from the page */
  ask?: string;
  /** a `fetch` set for one time of day only: HH:MM on this computer's clock */
  at?: string;
  /**
   * a `fetch` whose site the project does not trust, so it reads nothing: `waiting` on the signature
   * of `trust_card`, or `missing` (declined, or the trust is gone). Omitted once the site is trusted.
   */
  trust?: "waiting" | "missing";
  /** its `site_trust` card, while waiting */
  trust_card?: string;
  /** ADR 0051: the latest span the daemon slept through in which it missed runs, for a day after waking. */
  asleep?: RoutineAsleep;
}

/** `GET /spaces/{id}/routines`: one project's. `GET /routines`: those of every project. */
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

/** A message the person wrote, pasted for the voice (a new mailbox has no sent mail). */
export interface PasteBody {
  text: string;
  /** ADR 0111: omitted, it is for the voice of the twin as a whole */
  channel?: ChannelKind;
}

/**
 * POST /twins/{id}/import: a chat the person exported from WhatsApp (its .txt, <= IMPORT_MAX), and
 * which of its names is theirs (ADR 0097). Without `me`, nothing is kept: the answer names who is in
 * it, so the person can say which one they are.
 */
export interface ImportBody {
  text: string;
  me?: string;
}

/**
 * What an import read: who is in the chat and how many messages; `chat` (its id, for a mission's
 * `thread`) and `samples` (the person's own messages kept for the voice) once it is kept.
 */
export interface ChatImport {
  names: string[];
  messages: number;
  chat?: string;
  samples?: number;
}

// === src/athena/contracts/projects.py
// Group `projects`: a project itself, its export, what waits in it, standing projects and open work.

export const NAME_MAX = 60;
export const BRIEF_MAX = 1600;
/** the shape of a bundle `GET /export` answers (export.md) */
export const EXPORT_SCHEMA = 1;
/** items one pending list shows, most urgent first; its counts count them all */
export const PENDING_MAX = 100;
/** a project's life (projects.md): grow, close */
export type SpacePhase = "active" | "delivered" | "closed";
/**
 * What waits on the person in a project when they come back to it (vision 3.4): a card to sign, a twin's
 * draft held for a signature, an action that may have happened, a request or promise past due, a
 * routine whose last run failed, or one that missed runs while the daemon was asleep.
 */
export type PendingKind =
  | "card"
  | "twin_draft"
  | "unknown"
  | "overdue_request"
  | "overdue_commitment"
  /** something on its page has its day */
  | "day"
  /** something on its page is behind its day and still open */
  | "behind"
  | "routine_failing"
  /** only the person can end it: a sign-in, the browser, an engine, a budget */
  | "routine_blocked"
  /** told, never counted: nothing is asked of the person */
  | "routine_missed";

export interface SpaceCounts {
  episodes: number;
  facts: number;
  /** records it keeps (one per key): a project kept from a need holds no facts */
  records?: number;
}

export interface SpaceGoals {
  done: number;
  /** all that were not dropped */
  of: number;
}

export interface SpaceSummary {
  id: string;
  name: string;
  brief: string;
  apps: string[];
  hue: number;
  /** ISO 8601 UTC */
  created: string;
  updated: string;
  counts: SpaceCounts;
  /** the record kinds it keeps; omitted when none */
  kinds?: RecordKind[];
  /**
   * ADR 0038: false when core's facts are kept out of its recall; omitted while they come in (the
   * default). Of core's exchanges only those marked as about this project reach it (ADR 0119).
   */
  core_recall?: boolean;
  /** ADR 0119: why the conversation outside any project may not read this one; omitted while it may. */
  partner_sight?: SightClosed;
  /** delivered or closed; omitted while active */
  phase?: SpacePhase;
  /**
   * Its own engine, over the Settings choice, on every surface of the project (ADR 0032 as amended);
   * omitted when it follows Settings.
   */
  engine?: EngineId;
  /** its own model for that engine; omitted for the engine's default */
  model?: string;
  /** What waits on the person there (GET /spaces and GET /spaces/{id} only); omitted when nothing does. */
  pending?: PendingCounts;
  /**
   * What its schedules found or saw change since the person last looked (GET /spaces and GET
   * /spaces/{id} only); omitted when nothing.
   */
  finds?: number;
  /**
   * When it was last used (GET /spaces and GET /spaces/{id} only): its last turn, or `updated` if later.
   * What "newest first" goes by.
   */
  used?: string;
  /**
   * How it lives (LIFECYCLE.md): a need not kept yet, or an open-ended project; omitted for a static
   * project, the default. A once-need is listed by GET /needs, never by GET /spaces.
   */
  life?: NeedLife;
  /** a once-need only: when it is forgotten (ISO 8601 UTC) */
  expires?: string;
  /** Kept from a need: the reply it was kept with, whose words stay on its page ("" when there was none). */
  kept_turn?: string;
  /** A signed build-up made it, so it has a workspace (GET /spaces/{id}/workspace); omitted otherwise. */
  built_up?: boolean;
  /** A design worked on in Think lab (GET /labs/{id}, ADR 0101); omitted for every other project. */
  lab?: boolean;
  /** An Athena is made in it (GET /makings/{id}, ADR 0192); omitted for every other project. */
  making?: boolean;
  /**
   * Nothing is in it yet (ADR 0106): no record, file, site, app or twin, and, where no build-up made it, no
   * word said or kept. Omitted otherwise, for an open-ended project, whose `goals` say how it stands, and
   * beside `onboarding`.
   */
  empty?: boolean;
  /** It has a folder, and nobody signed how she works in it yet; omitted otherwise. */
  onboarding?: boolean;
  /** How many of an open-ended project's goals are done; omitted when it has none. */
  goals?: SpaceGoals;
  /** How it stands in her reading (GET /spaces and GET /spaces/{id} only); omitted until she has read it. */
  reading?: ProjectReading;
  /** She looks after it and works nothing in it (ADR 0189); omitted for every other project. */
  looked?: SpaceLooked;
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
  /** the card, receipt, record or routine it is about; "" where a page keeps it to itself */
  ref: string;
  /** plain words, never a message body */
  line: string;
  /** when it began to wait: filed, done, due, run, or woken */
  since?: string;
  /** why a routine is blocked, so the window can say where to end it */
  reason?: SkipReason;
}

export interface PendingCounts {
  /** what the person can act on; a run missed while asleep is not in it */
  total: number;
  /** cards to sign, other than a twin's */
  cards: number;
  /** a twin's drafts and notes held for a signature */
  drafts: number;
  /** actions that may have happened: nobody heard whether they went */
  unknown: number;
  /** requests and promises past due */
  overdue: number;
  /** its page has something for today, or behind its day: each told as one */
  days: number;
  /** routines failing, or blocked until the person acts */
  routines: number;
}

/** GET /spaces/{id}/pending: what waits on the person in a project when they come back to it. */
export interface PendingView {
  space_id: string;
  /** the most urgent kind first, oldest first within it; at most PENDING_MAX */
  items: PendingItem[];
  /** every item, shown or not */
  counts: PendingCounts;
  /** when it was read */
  at: string;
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
 * What a project keeps and for how long, and what was stopped (ADR 0049). `kept` lists each kind
 * it holds (none at 0); `stopped` is what closing it just did on the answer to closing, else what
 * stands stopped in a closed project ([] in one that is not closed).
 */
export interface Retention {
  space_id: string;
  kept: RetentionLine[];
  stopped: string[];
  /** what of it is on paired devices, in plain words */
  elsewhere: string;
  /** what erasing it does, in plain words */
  erase: string;
  stopped_code?: Phrase[];
  elsewhere_code?: Phrase;
  erase_code?: Phrase;
}

/**
 * The answer to POST /spaces/{id}/phase: the project, and on the answer to closing it, what it
 * keeps and what closing stopped (ADR 0049).
 */
export interface PhaseAnswer extends SpaceSummary {
  retention?: Retention;
}

/** List routes answer wrapped, never as a bare array. */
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

export interface ActiveSpace {
  space_id: string;
}

// --- leaving with your data (docs/features/export.md) ----------------------------------------------

export interface ExportManifest {
  format: "athena-export";
  /** EXPORT_SCHEMA */
  schema: number;
  /** the daemon's VERSION */
  version: string;
  /** ISO 8601 UTC */
  exported: string;
  /** rows carried per section of `data` */
  sections: Record<string, number>;
  left_out: ExportLeftOut[];
}

/**
 * The person's preferences, without a secret: the look, what she calls them, her manner, memory's
 * retention, the engine chosen (omitted when none was) and the active project.
 */
export interface ExportSettings {
  look: Look;
  /** ADR 0110 */
  person: Person;
  manner: Manner;
  memory: MemorySettings;
  engine?: EngineId;
  /** the model chosen with it; omitted for its default */
  engine_model?: string;
  active_space_id: string;
}

/**
 * GET /export: everything the person made here that can travel, as rows per section (projects
 * are `spaces`, conversations `turns`), JSON text read back into JSON.
 */
export interface ExportBundle {
  manifest: ExportManifest;
  settings: ExportSettings;
  data: Record<string, Record<string, unknown>[]>;
}

/**
 * POST /spaces/{id}/engine: the project's own engine, and model (the engine's default when
 * omitted). DELETE /spaces/{id}/engine puts the project back on the Settings choice (with
 * `?override=true` over a hold, ADR 0055).
 */
export interface SpaceEngineBody {
  engine: EngineId;
  model?: string;
  /** ADR 0055: switch without a passing replay; recorded as a receipt */
  override?: boolean;
}

// --- static projects: schedules and what changed ------------------------------------------------------

/** POST /spaces/{id}/schedules: a `fetch` routine. One of `every_minutes` and `at` is given. */
export interface ScheduleBody {
  name: string;
  /** on a site the person trusted */
  url: string;
  /** what to keep from the page */
  ask: string;
  every_minutes?: number;
  /** HH:MM on this computer's clock */
  at?: string;
}

/** POST /spaces/{id}/seen: the person looked; `since` is when they looked before (omitted: never). */
export interface SeenAnswer {
  since?: string;
}

/**
 * POST /spaces/{id}/seen: what the person was shown was read then (`SinceAnswer.at`); anything newer
 * stays new. Omitted: now.
 */
export interface SeenBody {
  until?: string;
}

export interface ChangeItem {
  at: string;
  /** a record kind, `run`, or `due` */
  kind: string;
  title: string;
  code?: Phrase;
}

/** GET /spaces/{id}/since: what changed since the person last looked, newest first. */
export interface SinceAnswer {
  since?: string;
  /** when this was read: what `seen` answers with */
  at: string;
  changes: ChangeItem[];
  /** how many the strip shows before folding the rest (a setting) */
  lines?: number;
}

export type BackstopAnswerWord = "yes" | "no";

/** The Windows Task Scheduler entry that starts Athena for her schedules after she was quit. */
export interface BackstopState {
  /** false off Windows, and in a run the desktop app did not start */
  available: boolean;
  /** the entry is there now */
  registered: boolean;
  /** omitted until the person says */
  answer?: BackstopAnswerWord;
  /** why Windows did not take or drop it, in plain words */
  problem?: string;
  problem_code?: Phrase;
}

/** Whether Athena may keep the computer awake while she works, and whether she does (ADR 0103). */
export interface AwakeState {
  /** false where she cannot do it (off Windows) */
  available: boolean;
  /** omitted until the person says; nothing is held before a yes */
  answer?: BackstopAnswerWord;
  /** on mains now; on battery the computer goes to sleep as it always does */
  plugged: boolean;
  /** she keeps it awake now */
  held: boolean;
}

/**
 * GET /standing, POST /standing/backstop and POST /standing/awake: what keeps running with the window
 * closed.
 */
export interface StandingView {
  /** schedules that are on, on trusted sites, in projects that are not closed */
  active: number;
  /** open-ended projects a night run can work; any of these above 0 or true keeps the tray */
  night: number;
  /** She renews herself and comes back after a restart (ADR 0212), so she stays; omitted when not. */
  renews?: boolean;
  /** Projects here that are on another computer of the person too: she keeps them in step. Omitted at none. */
  both?: number;
  backstop: BackstopState;
  awake: AwakeState;
}

export interface BackstopBody {
  agree: boolean;
}

export interface AwakeBody {
  agree: boolean;
}

/** One minute of this computer. A figure that could not be read is left out. */
export interface LoadPoint {
  at: string;
  /** the mean of the minute, as the next one */
  ram_pct?: number;
  cpu_pct?: number;
  /** agent runs that worked, in all projects */
  runs: number;
  /** agent programs, those of a swarm and of a paired computer's work too */
  agents: number;
  /** what they and all they started had in memory */
  agents_mb?: number;
  /** something was to begin and waited for room */
  waited?: boolean;
}

/**
 * GET /load?hours=24 (1 to 168): how hard this computer worked (ADR 0217), the oldest minute first. A
 * longer time than 24 hours answers one point for each ten minutes.
 */
export interface LoadView {
  points: LoadPoint[];
  /** `room_ram_pct` and `room_cpu_pct` as they are set now */
  ram_limit: number;
  cpu_limit: number;
  /** `runs_at_once` */
  at_once: number;
  /** why nothing begins now */
  held?: string;
  held_code?: Phrase;
}

/** DELETE /routines/{id}: a schedule removed (a `fetch` only). What it found stays. */
export interface RoutineRemoved {
  ok: true;
}

// --- open-ended projects: adopting, the roadmap and agent runs ----------------------------------------

/** POST /adopt: start a project from a folder on this computer. Nothing is written inside it. */
export interface AdoptBody {
  path: string;
}

export interface AdoptAnswer {
  space_id: string;
  buildup_id: string;
}

export type GoalStatus = "proposed" | "queued" | "running" | "review" | "done" | "failed" | "dropped";
/** How much she decides at night: picks from the priorities, proposes and waits, or runs only what is queued. */
export type NightAutonomy = "picks" | "approves" | "written";
export type Containment = "none" | "sandbox";
export type CodingAgent = "claude_code" | "codex";
export type RunStatus = "running" | "review" | "done" | "failed" | "stopped";

export interface Priority {
  /** empty in a body: a new one */
  id: string;
  title: string;
  why?: string;
}

export interface Goal {
  /** empty in a body: a new one */
  id: string;
  /** a Priority's id */
  priority: string;
  title: string;
  done_when: string;
  status: GoalStatus;
  /**
   * Queued to go on from the work an earlier run of this goal left (an AgentRun id whose `kept` is true);
   * omitted when the next run starts over.
   */
  continues?: string;
  /** she wrote it by herself when few were left (`Roadmap.refills`) */
  by_her?: boolean;
}

/**
 * The person's standing word that Athena puts finished work into the project herself (ADR 0213). It is
 * of this computer alone, and only the window's own route writes it. Work is always done on a branch of its
 * own.
 */
export interface PutsIn {
  /** when it was given */
  since: string;
  /** the one branch it is for, as it was read; checked out on another one, nothing goes in */
  branch: string;
  /** what goes in is sent to `remote` first, and stands here once it is there */
  push: boolean;
  /** the address it was given for; another one ends the sending */
  remote?: string;
  /** It is given for work an agent did without a sandbox too (ADR 0215); omitted when not. */
  open?: boolean;
  /** how many pieces went in by it today */
  today: number;
}

/** GET /spaces/{id}/puts-in, and what POST and DELETE answer. */
export interface PutsInView {
  given?: PutsIn;
  /** What a yes would be for, as the folder stands now. Omitted without a folder or a branch checked out. */
  branch?: string;
  /** where that branch is sent, without anything secret in it; omitted when nowhere */
  remote?: string;
  /** Why it cannot be given, or holds everything back at the moment; omitted when neither. */
  reason?: string;
  reason_code?: Phrase;
}

/** POST /spaces/{id}/puts-in: the yes names what was read. */
export interface PutsInBody {
  branch: string;
  push: boolean;
  /** with `push` */
  remote?: string;
  /** also for work done without a sandbox: read and ticked by itself */
  open?: boolean;
}

/** GET and POST /spaces/{id}/roadmap. Lists are in the person's order, first is most important. */
export interface Roadmap {
  priorities: Priority[];
  goals: Goal[];
  autonomy: NightAutonomy;
  containment: Containment;
  /** preferred first */
  agents: CodingAgent[];
  /** the commands a run must pass, as the person agreed them */
  checks: string[];
  /** run in a run's fresh copy before its agent starts, as the person agreed them */
  setup: string[];
  /** without it no run starts while containment is `none` */
  unsandboxed_agreed: boolean;
  /**
   * The person said yes to the project's own tests (ADR 0105): while `checks` is empty a run must pass
   * the test command the folder's files name, and the first merged one that ran it puts it into `checks`.
   * It stays true beside a command that came there so. Omitted when false.
   */
  own_tests?: boolean;
  /** the folder it was adopted from; omitted when it has none */
  folder?: string;
  /**
   * With containment `sandbox`: an agent that no sandbox on this computer can hold may work without one all
   * the same; the others stay contained (ADR 0215). A consent of its own, of this computer. Omitted when
   * not given.
   */
  open_agents?: boolean;
  /** She writes further goals of the first priority when few are left (ADR 0216). Omitted when not. */
  refills?: boolean;
  /** its priorities and goals were written by the scripted engine */
  simulated?: boolean;
  /**
   * A project kept from a need has no folder: she drafts its first roadmap from what was said in it
   * (POST /spaces/{id}/roadmap/draft). True while she is; the project changes when she is done.
   */
  drafting?: boolean;
  /** why her last draft did not come, in plain words */
  draft_problem?: string;
  draft_problem_code?: Phrase;
}

/** POST /spaces/{id}/roadmap: an omitted part is left as it is; a list given replaces the list. */
export interface RoadmapBody {
  priorities?: Priority[];
  goals?: Goal[];
  autonomy?: NightAutonomy;
  containment?: Containment;
  agents?: CodingAgent[];
  checks?: string[];
  setup?: string[];
  unsandboxed_agreed?: boolean;
  own_tests?: boolean;
  open_agents?: boolean;
  refills?: boolean;
}

export interface RunCheck {
  command: string;
  ok: boolean;
  /** a failed command's last lines, outside words: shown as text, never as Athena's */
  tail?: string;
  /**
   * A failed check, run again on the commit the run started from: true when it fails there too, so the
   * agent did not break it; false when it passes there. Omitted when that is not known.
   */
  already?: boolean;
  /**
   * By the command's own words: whether a test ran. With false it tested nothing: one that passed had none
   * to run, one that failed found none of the files it was given. Omitted when it says neither.
   */
  tests?: boolean;
  /**
   * It failed at first and passed when it was run again at once, in a swarm by itself: a test that leans on
   * time or on chance.
   */
  second?: boolean;
  /** What a failed command says has failed, by name, outside words. Omitted when it names none, or not all. */
  failed?: string[];
  /** Of `failed`: what did not fail before the agent started, in a check that failed there as well. */
  anew?: string[];
  /** Of a swarm's chapter: it passed on all the chapters together, and was not run on this one alone. */
  whole?: boolean;
}

export interface RunChanged {
  files: number;
  added: number;
  removed: number;
}

/**
 * What an agent's program said it used. The cost is its own figure at API prices; a run on a plan is
 * charged to the plan, not billed.
 */
export interface RunUsed {
  input_tokens: number;
  output_tokens: number;
  cost_usd?: number;
}

export interface AgentRun {
  id: string;
  /** a Goal's id */
  goal: string;
  agent: CodingAgent;
  sandboxed: boolean;
  branch: string;
  started: string;
  ended?: string;
  status: RunStatus;
  /** the agent's own last words */
  summary?: string;
  /** the commit Athena made of its work, short; shown above `summary` */
  committed?: string;
  /** why it failed or was stopped, in Athena's words */
  reason?: string;
  reason_code?: Phrase;
  checks: RunCheck[];
  /** what ran before the agent; omitted when nothing was listed */
  setup?: RunCheck[];
  changed?: RunChanged;
  /** The test files it deleted, at most 20 and then `…` for the rest; omitted when there are none. */
  tests_gone?: string[];
  used?: RunUsed;
  /** its merge card, when one is filed (action `run_merge`) */
  card?: string;
  /** the night it was started in by itself (the date it began); omitted by day */
  night?: string;
  /** the earlier run whose work it went on from */
  continues?: string;
  /**
   * The runs whose finished work it started from while they waited for the signature, the newest first.
   * Those that still wait are signed before it.
   */
  builds_on?: string[];
  /**
   * The runs that waited then and whose work it started without: it did not go together with the rest,
   * or the checks had not passed on it since something under it was declined.
   */
  left_out?: string[];
  /**
   * What each of several agents did that worked at once in its one copy (`run_hands`), before one of them
   * went over the whole; omitted when a single agent did it.
   */
  hands?: string[];
  /** the swarm whose chapter it is; no single agent made it */
  swarm?: string;
  /**
   * What the reviewer still holds against pieces of the chapter, each after the piece's name; its card
   * says it before the signature. Omitted when there is nothing.
   */
  objections?: string[];
  /**
   * What another reader said of the whole change before its card: `clean`, nothing to mend; `mended`, what
   * it found went back to an agent, and then nothing more; `open`, it still holds what `objections` says.
   * Omitted when nobody read it.
   */
  reading?: "clean" | "mended" | "open";
  /**
   * The chapter's own name with `swarm`, since a swarm's chapters share one goal; else the goal's, once
   * that is off the roadmap's list. Omitted otherwise.
   */
  title?: string;
  /**
   * The declined runs whose work it was taken off, since it had been built on them; the checks have not
   * seen the result, so its signature runs them.
   */
  taken_off?: string[];
  /** its branch still holds work that is not merged, so a new run can go on from it */
  kept?: boolean;
  /**
   * The repository's own settings (by key) and files (`hooks/pre-commit`) that something changed while it
   * ran and Athena put back; omitted when nothing was.
   */
  restored?: string[];
  /**
   * Its merge is signed, and setup and the checks run now on the merged result: its branch had moved on
   * since the run started. Stopping the run stops that, and the card waits again.
   */
  merging?: boolean;
  /** It went in by the person's standing word, not by a signature of its own (ADR 0213). */
  by_word?: boolean;
  /** Although such a word is given, this one waits for a signature, and why. */
  waits?: string;
  waits_code?: Phrase;
  /** What they last came to there; `already`: that one fails on the branch alone too. */
  merged_checks?: RunCheck[];
  /** Built again on the person's version: the files whose changes of theirs its agent was told to keep. */
  yours?: string[];
  /** Lines of theirs that its work no longer holds all the same, at most 5; omitted when all are there. */
  yours_gone?: string[];
}

/**
 * What the night host would do with the roadmap as it stands, by the rule it starts runs with. Goal
 * ids, in the order it would take them, at most the night's number of runs.
 */
export interface Tonight {
  /** started without a further word */
  runs: string[];
  /** what she would take once the person approves it */
  proposes: string[];
  /**
   * Why none of it would start as things stand (no agent chosen or found, no branch checked out), in
   * plain words: what the person can put right before the night.
   */
  problem?: string;
  problem_code?: Phrase;
}
/**
 * Why nothing could run for a part of a night (ADR 0103, 0107). `slept`: the computer slept; `battery`: it
 * did, on battery; `put`: somebody had put it to sleep (the lid, the power button, Sleep in a menu);
 * `screen`: a program had switched the screen off, and it slept although she was keeping it awake; `kept`: it
 * slept although she was, and nothing says why; `stopped`: Athena was not running.
 */
export type NightGapWhy = "slept" | "battery" | "put" | "screen" | "kept" | "stopped";

/** A time in which nothing could run. It may begin before the night, and end after it. */
export interface NightGap {
  since: string;
  until: string;
  why: NightGapWhy;
}

/** The last night she could have worked in this project: what she started, or why nothing did. */
export interface NightReport {
  /** the date it began */
  night: string;
  /** AgentRun ids, in the order they started */
  runs: string[];
  /** why a run did not start, or came to nothing by no fault of its goal */
  problem?: string;
  problem_code?: Phrase;
  /**
   * When nothing could run, the oldest first, with how many minutes of the night that took and how many
   * the night had by its hours; all three omitted for a night that could be worked through.
   */
  gaps?: NightGap[];
  lost_min?: number;
  night_min?: number;
}

/**
 * A run another computer of the person made in the same project (ADR 0206): to read, not to act on.
 * Its branch, its card and its stop are there.
 */
export interface ElsewhereRun {
  device: string;
  device_name: string;
  run: AgentRun;
}

/** GET /spaces/{id}/runs, newest first. */
export interface AgentRuns {
  runs: AgentRun[];
  /** newest first; omitted when there are none */
  elsewhere?: ElsewhereRun[];
  /** omitted for a project with no folder or no roadmap */
  tonight?: Tonight;
  /** omitted until a night had something to say */
  last_night?: NightReport;
}

/** POST /spaces/{id}/runs: run now; the top queued goal when `goal` is omitted. */
export interface RunStartBody {
  goal?: string;
}

/** POST /spaces/{id}/runs and POST /runs/{id}/stop. */
export interface RunAnswer {
  run: AgentRun;
}
/**
 * What gets a finished piece on when something of the person's stands in its way (ADR 0173). `keep_both`:
 * their file moves to a free name beside it; `take_piece`: theirs is kept in a version, then the piece's
 * stands; `again`: the piece is left out and built once more on their version; `pick_up`: one that was left
 * out waits for the signature again.
 */
export type RunWay = "keep_both" | "take_piece" | "again" | "pick_up";

/** POST /runs/{id}/way. */
export interface RunWayBody {
  way: RunWay;
}

/** What an act came to, in plain words. */
export interface Told {
  said: string;
  said_code: Phrase;
}
/**
 * How a version came to be: the first one, a piece that was put in, what the person changed by hand, going
 * back to an earlier one, or something another program wrote into the folder's history.
 */
export type VersionKind = "first" | "piece" | "kept" | "back" | "other";

export interface Version {
  id: string;
  /** Its number; omitted in a folder that had a history of its own before, where a number could lie. */
  n?: number;
  at: string;
  kind: VersionKind;
  by: "you" | "athena" | "other";
  /** a piece's goal, or what another program wrote as the reason */
  title?: string;
  /** what the person changed, the first few */
  files?: string[];
  /** and how many beside them */
  more_files?: number;
  /** the number it went back to */
  back_to?: number;
  /** when that one was made */
  back_to_at?: string;
}

/** What the person changed by hand since the newest version. */
export interface OwnChange {
  /** the first few */
  files: string[];
  /** all of them */
  n: number;
}

/** A finished piece the person left out: its work is still there to pick up. */
export interface LeftOut {
  run: string;
  title: string;
  at: string;
}

/** GET and POST /spaces/{id}/versions, the newest first. The first is the one the folder shows. */
export interface Versions {
  versions: Version[];
  /** there are older ones than are listed */
  more?: boolean;
  own?: OwnChange;
  /**
   * Files that are never kept in a version (keys, a program's data, very large ones): the first few of
   * those that are there and not kept. Going back does not touch them.
   */
  never_kept?: string[];
  /**
   * Another program shows a different state of the folder (`state`), or is in the middle of changing it
   * (`busy`): nothing is kept or put in until that is over.
   */
  apart?: "state" | "busy";
  left_out: LeftOut[];
  /** what the act just asked for came to */
  told?: Told;
}

/**
 * POST /spaces/{id}/versions. `keep`: what the person changed becomes a version; `back`: to the version
 * `to`, as a new one; `show`: the folder shows the project's main state again.
 */
export interface VersionsBody {
  act: "keep" | "back" | "show";
  to?: string;
}

export interface ChangedLines {
  /** the line it stands at now */
  at: number;
  was: string[];
  now: string[];
}

export interface FileChange {
  path: string;
  how: "new" | "gone" | "changed";
  parts: ChangedLines[];
  /** More changed than is shown, or it is no text (a picture), or its name says that it holds a key. */
  unshown?: "more" | "no_text" | "key";
}

/**
 * GET /spaces/{id}/versions/{version}/changes: what a version changed against the one before. `version`
 * may also be `own` (what the person changed since the newest) or a waiting run's id (what it brings).
 */
export interface VersionChanges {
  files: FileChange[];
  /** files beside them */
  more?: number;
}

export interface VersionFile {
  path: string;
  kind: "page" | "text" | "picture" | "other";
  size: number;
}

/**
 * GET /spaces/{id}/versions/{version}: the files of a version, or of a waiting run. Reading changes
 * nothing in the folder.
 */
export interface VersionLook {
  files: VersionFile[];
  more?: number;
}

/** GET /spaces/{id}/versions/{version}/file?path=: one file as it was. */
export interface VersionFileText {
  path: string;
  text?: string;
  /** only its beginning is here */
  cut?: boolean;
  /** a picture, as a data address */
  data?: string;
}

// === src/athena/contracts/both.py
// Group `both`: one project kept on several computers of one person (ADR 0206).

/**
 * Where the copy on another computer stands, as this one knows it. `offered`: nobody has answered there yet;
 * `declined`: the person said no there; `in_step`: both had the same when they last spoke; `catching_up`:
 * one still lacks something; `away`: it cannot be reached; `ended`: it keeps its copy for itself now;
 * `refused`: it no longer knows this computer, or does not let it in; `clock`: its clock is a day or more
 * off.
 */
export type BothState =
  | "offered"
  | "declined"
  | "in_step"
  | "catching_up"
  | "away"
  | "ended"
  | "refused"
  | "clock";

export interface BothDevice {
  device: string;
  name: string;
  state: BothState;
  /** when both last had the same; omitted while they never had */
  heard?: string;
}

/** A connected computer the project is not on yet. */
export interface BothCandidate {
  device: string;
  name: string;
  /** Why it cannot be offered there, in plain words; omitted when it can. */
  reason?: string;
  reason_code?: Phrase;
}

/** GET /spaces/{id}/both, and what each act on it answers. */
export interface BothView {
  space_id: string;
  /** it is on another computer too, or offered to one */
  on: boolean;
  devices: BothDevice[];
  others: BothCandidate[];
  /**
   * The computer that does what nobody asked for by hand: routines and the nights. Omitted while `on` is
   * false.
   * a device id; this computer's own is `here`
   */
  charge?: string;
  charge_name?: string;
  /** this computer's device id */
  here: string;
  /**
   * It has a folder on another computer and none here yet: one can be named (`/both/folder`). Omitted when
   * not.
   */
  folder_missing?: boolean;
  /** how many earlier versions were kept because the same thing was changed on both */
  kept: number;
  /** Why the project as a whole cannot be put on another computer; omitted when it can. */
  reason?: string;
  reason_code?: Phrase;
}

/** POST /spaces/{id}/both: offer it to a connected computer. */
export interface BothOfferBody {
  device: string;
}

/**
 * How runs work in the project on the computer that offers it. Shown on the other one and agreed there by
 * a person, never taken over by itself: these are commands. That runs without a sandbox were agreed to does
 * not cross.
 */
export interface BothWay {
  autonomy: NightAutonomy;
  containment: Containment;
  agents: CodingAgent[];
  checks: string[];
  setup: string[];
}

/** A project another computer of the person offers this one. */
export interface BothOffer {
  space_id: string;
  device: string;
  device_name: string;
  name: string;
  brief: string;
  /** the first commit of its folder; omitted when it has no folder */
  repo?: string;
  /** what the folder is called there */
  folder_name?: string;
  /** Folders here with the same first commit, the likeliest first. Asked with `?look=1` alone. */
  found?: string[];
  way?: BothWay;
  /** of `way`: the yes names what was read */
  digest: string;
}

/** GET /both/offers */
export interface BothOffers {
  offers: BothOffer[];
}

/**
 * POST /both/offers/{id}/take. Without `path` it is taken without a folder, and one can be named
 * later.
 */
export interface BothTakeBody {
  device: string;
  path?: string;
  /**
   * The `digest` read, when the person agrees to work here in the same way; omitted: no command is taken
   * over.
   */
  way?: string;
}

export interface BothDeclineBody {
  device: string;
}

/** POST /spaces/{id}/both/folder: the project's folder on this computer. */
export interface BothFolderBody {
  path: string;
}

/** An earlier version that gave way because the same thing was changed on two computers. */
export interface BothKept {
  id: string;
  /** the item's kind: goal, priority, record, memory, space ... */
  what: string;
  /** a few words of it */
  title: string;
  /** what it said */
  text: string;
  /** where that version was written */
  device_name: string;
  at: string;
}

/** GET /spaces/{id}/both/kept, newest first, 100 at most. */
export interface BothKeptList {
  kept: BothKept[];
}

// === src/athena/contracts/own.py
// What a project keeps that is its own: kinds, values, figures, lists. One field a line, for the
// generator gives a line's comment to its field.

export const OWN_KINDS_MAX = 12;
export const OWN_FIELDS_MAX = 24;
export const OWN_CHOICES_MAX = 20;
export const OWN_FIGURES_MAX = 40;
export const OWN_LISTS_MAX = 20;
export const OWN_READINGS_MAX = 12;
export const OWN_WAS_MAX = 40;
/** never the key of a field; no kind is called `value` either */
export const OWN_RESERVED = ["kind", "key", "assumed", "asked", "source", "sources", "changed", "was"];

export type OwnFieldType =
  | "words"
  | "number"
  | "money"
  | "day"
  | "month"
  | "time"
  | "yes_no"
  | "choice"
  | "link"
  | "links"
  | "numbers"
  | "file"
  | "rhythm";

export interface OwnField {
  key: string;
  label: string;
  type: OwnFieldType;
  /** number: a short word; money: always, the currency */
  unit?: string;
  /** link, links: the own kind it points to; kept is the other record's key, alone */
  kind?: string;
  /** choice */
  choices?: string[];
  /** choice: what holds until somebody says otherwise ("not paid") */
  start?: string;
  /** rhythm: the field beside it that holds the day it was last done */
  last?: string;
  /** rhythm: the field that holds a day set by hand; it holds once */
  next?: string;
  /** rhythm: the field that holds the last day of all */
  until?: string;
  /** rhythm: the field with the day of its first turn, until one is noted as done */
  begins?: string;
  /** rhythm: the yes_no beside it that says "away" */
  paused?: string;
  /** it keeps somebody safe: the frame asks before it changes or empties */
  careful?: true;
  /** its older keys: what was kept under them is read as this field */
  was?: string[];
  /** shown nowhere any more; what it holds stays */
  retired?: true;
}
/**
 * Asked once, when the day has passed and `field` is empty or still holds its `start`; never on a kind
 * with a rhythm.
 */
export interface OwnPassed {
  /** the field with the day */
  day: string;
  /** "Was it fired?", in the page's language; {title} is the record's name */
  asks: string;
  /** what the answer changes: a yes_no or a choice */
  field: string;
}

export interface OwnKind {
  /** may be a word of the shared kinds too */
  key: string;
  name: string;
  plural: string;
  /** the key of the field that names a record */
  title: string;
  fields: OwnField[];
  passed?: OwnPassed;
  /** the yes_no, or the day field, that says a record is done; other yeses do not */
  done?: string;
  was?: string[];
  retired?: true;
}
/** Told once for the whole project; kept as the row `value:<key>`, fields {value: x}. */
export interface OwnValue {
  key: string;
  label: string;
  type: OwnFieldType;
  unit?: string;
  choices?: string[];
}
/** Where one field came from, when that is not where the record came from. */
export interface OwnSource {
  origin: string;
  day: string;
  /** the place in the file it was read from (`FilePart.at`), or in the talk */
  at?: string;
}
/** The body of a row of kind `own`; the key of the row is `<of>:<key>` ("exam:pharma"). */
export interface OwnBody {
  of: string;
  fields: Record<string, unknown>;
  /** the fields nobody told her; a record that has one is a draft */
  guessed?: string[];
  /** a guess that is usual in the trade: field -> where it is usual */
  usual?: Record<string, string>;
  /** field -> where it came from, each of them; the store alone writes it */
  sources?: Record<string, OwnSource>;
  /** the day its passed day was answered for, whatever the answer; `passed` skips it */
  asked?: string;
  /** how it was counted while it had no name (`PageRow.was`) */
  was?: Record<string, unknown>;
  /** taken out: shown nowhere, every revision stays, Undo brings it back */
  gone?: true;
}
/** The grammar stands in the brief; only `own/rules.py` and the frame's `rules.js` read it. */
export type OwnRule = Record<string, unknown>;
/**
 * What a figure or a list says when its plain sentence would be nonsense ("room for -1 more"). {n} is the
 * number, or how many are on the list; the frame writes it.
 */
export interface OwnStates {
  known: string;
  zero?: string;
  /** below zero; {n} stands without its minus */
  under?: string;
  unknown?: string;
}

export interface OwnFigure {
  key: string;
  label: string;
  unit?: string;
  /** the sentence the person signs; what the rule leaves out stands in it */
  says: string;
  /** always for the figure that answers the page's question */
  states?: OwnStates;
  rule: OwnRule;
  /** the day its sentence was signed; left out while it is new or changed since */
  signed?: string;
}

export interface OwnOrder {
  /** a field or a path; of several the first that is filled */
  by: string | string[];
  down?: true;
  /** these before the others, in this order; true of a yes_no */
  first?: (string | boolean)[];
}
/** Who or what is on it, in which order; every reader takes it from here. */
export interface OwnList {
  key: string;
  label: string;
  kind: string;
  where?: OwnRule[];
  order?: OwnOrder[];
  /** when it answers the page's question */
  states?: OwnStates;
}
/** What holds a day: a day or a rhythm of a kind ("turn.day", "visit.often"). */
export interface OwnHeld {
  on: string;
  where?: OwnRule[];
}
/**
 * The days something is missing on ("Fridays nobody has said yes to"): those of the next ones that
 * nothing of `unless` holds. A day no record speaks of stands on it.
 */
export interface OwnFreeDays {
  /** never the key of a list of records */
  key: string;
  label: string;
  /** days of the week, written as a rhythm: "every day", "fri", "sat sun" */
  days: string;
  /** today is the first of them, as long as it is today */
  within_days: number;
  /** one of them is enough */
  unless: OwnHeld[];
  states?: OwnStates;
}
/** How a word that can mean two things was read ("glazed": through the glaze firing). */
export interface OwnReading {
  word: string;
  read: string;
  /** the keys of the figures and lists it changes */
  changes: string[];
  signed?: string;
}
/** All a page stands on. */
export interface OwnSet {
  rev: number;
  language: string;
  /** whose public holidays are no working days ("CZ"); left out while unknown */
  region?: string;
  kinds: OwnKind[];
  values: OwnValue[];
  figures: OwnFigure[];
  lists: (OwnList | OwnFreeDays)[];
  readings?: OwnReading[];
}
/** The number of a figure as a sentence says it; the exact one stays in `value`. */
export interface OwnFigureSaid {
  n: number;
  /** what goes before it when it is not exact ("about "); `in_words` has it already */
  about: string;
}

export interface OwnFigureValue {
  /** the key, or "key:record" where the rule makes one for each record */
  id: string;
  key: string;
  of?: string;
  /** left out when not known; the window writes the words */
  value?: number | string | boolean | string[];
  /** why it is not known, in her own words (`none`) */
  why?: string;
  /** why it is not known, a sentence of ours */
  why_code?: Phrase;
  /** the sentence of `states` for what it is now, {n} still in it; `says` is the signed one */
  in_words?: string;
  /** when it is said with fewer digits than it has (`own/spoken.py`) */
  said?: OwnFigureSaid;
  /** a total as it was told, on `day`; `since` is what came to it in single entries */
  told?: number;
  day?: string;
  since?: number;
  missing: number;
  assumed: number;
  /** "kind:key" of the records behind it, each once */
  records: string[];
  /** what each of them brings, in the same order; for the sum on the paper */
  parts?: number[];
}
/** What a signed list holds today; the frame works out any other day itself. */
export interface OwnListed {
  key: string;
  /** empty for a list of days */
  records: string[];
  /** a list of days: which ones, in order */
  days?: string[];
  in_words?: string;
}

// === src/athena/contracts/pages.py
// A project's own page: what it promises, its versions, what a press does, what became of a sentence.

export const PAGE_BYTES_MAX = 200_000;
export const PAGE_BRIDGE = 1;

export interface PageLeaves {
  label: string;
  does: "ask" | "propose" | "take";
  to?: string;
}
/** What is known not to be counted yet; the page says it beside the answer it changes. */
export interface PageOpen {
  what: string;
  changes: string;
}

/** A view of the page: its first one, or one that opens over the whole window (never a sidebar). */
export interface PageViewName {
  name: string;
  /** the kind whose record opens it; without one a place or a day may, or nothing */
  of?: string;
}

/**
 * Somebody who must not know of something. Only out of the talk, and signed with
 * the rest.
 */
export interface PageKeptFrom {
  /** as the project's records call them */
  who: string;
  what: string;
  /** the day from which they may know */
  until?: string;
}

export interface PagePromise {
  bridge: number;
  question: string;
  /** the key of the figure or of the list that answers it */
  answer: string;
  /** own kind -> the fields the page is given, and no other */
  reads: Record<string, string[]>;
  /** keys out of OwnSet */
  figures: string[];
  lists: string[];
  /** Own kind -> fields a press may change, "+" a new one, "-" take one out; "value" -> keys of values. */
  changes: Record<string, string[]>;
  leaves: PageLeaves[];
  open: PageOpen[];
  /** the first is what the page opens with; none: it has one view */
  views?: PageViewName[];
  kept_from?: PageKeptFrom[];
  /** the sheets and messages the frame shows whole, to print or to copy */
  papers?: string[];
}
/** What she is doing. What is SHOWN is `version`, and without one the plain view. */
export type PageState = "none" | "plain" | "writing" | "checking" | "reading" | "in_use";
export type PageBy = "athena" | "person" | "file" | "back";

export interface PageFinding {
  check: string;
  ok: "yes" | "no" | "not_tried";
  /** as she is told it, to mend by */
  line?: string;
  line_code?: Phrase;
}

export type PageDay = "today" | "first" | "tomorrow" | "week" | "two weeks";
/** What the reader of two weeks found, and what became of it. */
export interface PageRead {
  day: PageDay;
  where: string;
  what: string;
  should: string;
  weight: "high" | "low";
  mended?: boolean;
}
/** What sort of page it is. Others come beside it: nothing may take a scene, places or months for granted. */
export type PageKind = "picture";
/** The faces a page can be written in; all lie in the app, under a free licence (`pages/frame/fonts`). */
export type ThemeFace =
  | "Archivo"
  | "Archivo Narrow"
  | "Barlow"
  | "Barlow Condensed"
  | "Bricolage Grotesque"
  | "Figtree"
  | "Fraunces"
  | "Geist"
  | "Geist Mono"
  | "Hanken Grotesk"
  | "IBM Plex Mono"
  | "IBM Plex Sans"
  | "Instrument Serif"
  | "Newsreader"
  | "Source Serif 4"
  | "Work Sans"
  | "Zilla Slab";
export type ThemeCorners = "square" | "soft" | "round";

export interface ThemeFaces {
  /** headings and the large facts */
  say: ThemeFace;
  /** everything else */
  read: ThemeFace;
  /** numbers in columns, days, units */
  figure: ThemeFace;
}
/** The colours somebody chose for one light, as "#1c2523". The rest is worked out of them. */
export interface ThemeLight {
  ground: string;
  ink: string;
  /** what is chosen, and the one next step */
  accent: string;
  /** "this waits for you" */
  waits: string;
  /** a surface on the ground */
  panel?: string;
  /** at most six, for the sorts of things this project has */
  sorts?: string[];
}
/** The look a project wears on its page (`pages/theme.py`). Kept are these choices, never what was worked out. */
export interface PageTheme {
  /** two or three words for it, in the page's language */
  name: string;
  faces: ThemeFaces;
  corners: ThemeCorners;
  /** of headings, 400 to 800 */
  weight: number;
  /** 1 to 1.25: how much larger than usual every letter is */
  size: number;
  day: ThemeLight;
  night: ThemeLight;
  /** the arithmetic it was made for */
  rules: number;
}

export interface PageVersion {
  n: number;
  kind: PageKind;
  /** its scene is there: it may come after the page is shown */
  drawn?: true;
  /** the folder under pages/looks whose sheet it wears, for pages of that look only */
  look?: string;
  /** the project's own look; without one it wears the window's */
  theme?: PageTheme;
  day: string;
  by: PageBy;
  asked: string;
  /** sha256 of page.html */
  code: string;
  bytes: number;
  promise: PagePromise;
  found: PageFinding[];
  read: PageRead[];
  used: boolean;
}
/**
 * What Athena says on a page, written for one day and for what the records hold on it. The page gives it
 * room (`data-says="today"` or `"kind:key"`) and writes no such sentence itself.
 */
export interface PageWord {
  /** keeps {left}; the window puts the numbers in, in the page's language */
  text: string;
  /** "kind:key": it may stand beside these too */
  about: string[];
}
/**
 * Words of hers about a month, a card or a fact, written in the service and never into the page's code. They
 * stand only while everything they rest on is as it was.
 */
export interface PageLine {
  /** "month:2026-09", "card:<kind>:<key>", "fact:<name>" */
  id: string;
  name: string;
  line: string;
  /** "kind:key.field", "kind:key", "value:key" or "figure:key" */
  rests_on: string[];
  /** what each of them was when it was written; null: not there */
  held: Record<string, unknown>;
}
/** One record that was found, by what it holds. */
export interface PageFound {
  /** "kind:key" */
  of: string;
  title: string;
  /** in the project's words */
  kind: string;
  /** where the words stand, when that is not its name */
  field?: string;
  text?: string;
  /** whether the page shown holds this record */
  opens: boolean;
}

export interface PageSays {
  day: string;
  /** the last change she knew of: behind the records', and she is asked anew */
  turn: number;
  /** at most three; none: there is nothing to say today */
  words: PageWord[];
}
/**
 * What a record held before, as it stood from that change on. Its fields lie apart: a project may well have
 * one of its own called `day`.
 */
export interface PageWas {
  day: string;
  /** that change's place among all of the project, as `PageRecord.turn` */
  turn: number;
  fields: Record<string, unknown>;
}
/** A record as the page and its rules get it, made of all its revisions. */
export interface PageRecord {
  /** `value`: a value of the project, fields {value: x} */
  kind: string;
  key: string;
  fields: Record<string, unknown>;
  guessed?: string[];
  usual?: Record<string, string>;
  /** where it came from first */
  source: OwnSource;
  /** field -> where that came from: another place, or its `at` */
  sources?: Record<string, OwnSource>;
  /** the day of its last change; the rules read this one */
  changed: string;
  /** the day its passed day was answered for (`OwnBody.asked`); `passed` skips it */
  asked?: string;
  /** that change's place among all of the project: a day holds many, a told total counts by it */
  turn: number;
  /** what it held before, the oldest first, at most OWN_WAS_MAX */
  was?: PageWas[];
}
/** Where the writing of a page stands: there from the signature on, and kept when it has ended. */
export interface PageRun {
  id: string;
  /** `trying` is the window's part: it opens version `n`, unseen, and tells `space_page_checked`. */
  step: "waiting" | "writing" | "trying" | "mending" | "done" | "stopped" | "failed";
  n?: number;
  /** nobody knows yet whether it opens (`PageCheckedBody.first`) */
  first?: true;
  /**
   * The version that may take the place of what is shown (`space_page_use`), as soon as nobody types there,
   * nothing is open and nothing waits.
   */
  ready?: number;
  /** until it can be used, then until she is through; none: longer than it took so far */
  minutes?: number;
  /** no window has tried it for a while: it goes on once one is open */
  waits?: true;
  /** the change under which a mended page took the place last, for its Undo */
  line?: number;
  /** what her answer said is on the page, and is not: done, and told so */
  absent?: string[];
  simulated?: true;
}
/** A page that is being written, whichever project the person looks at. */
export interface PageAtWork {
  space_id: string;
  language: string;
  /** the version in use, 0 for the plain view */
  shown: number;
  run: PageRun;
}

/** POST /pages/runs */
export interface PagesAtWork {
  runs: PageAtWork[];
}
/** One field of what she would change, as it stands and as it would. A side that holds nothing is left out. */
export interface PagePartField {
  label: string;
  type: OwnFieldType;
  unit?: string;
  /** a link is given by the name of what it points to */
  before?: unknown;
  after?: unknown;
  /** nobody told her: it would stand there as her draft */
  draft?: true;
}
/** One thing she would do, taken or left by itself. */
export interface PagePart {
  id: string;
  /** `stand`: what the page keeps and counts; `page`: the page itself, tried before it is shown. */
  does: "new" | "change" | "out" | "stand" | "page";
  /** "kind:key" */
  of?: string;
  /** what the record is called; "" for the page itself */
  name: string;
  fields?: PagePartField[];
  /** `stand`: what is new to keep or to count, a line each */
  lines?: string[];
  /** taken with it: this one cannot stand without those */
  needs?: string[];
}
/**
 * What she would change while the person wants to be asked first. Nothing of it stands on the page. One at a
 * time: the next takes its place.
 */
export interface PageProposal {
  id: string;
  day: string;
  /** what the person had typed; "" when it follows from an entry */
  words: string;
  /** with its numbers in it, as they are once all of it is taken */
  say: string;
  parts: PagePart[];
}
/** Words the page could not follow, back for the box: what was wished did not open. */
export interface PageBack {
  id: string;
  words: string;
  why: string;
  why_code?: Phrase;
}
/** Something with a day that is due or was missed. */
export interface PageNearRow {
  /** "kind:key" */
  of: string;
  /** what it is called; of one whose day has passed and that asks, the question */
  title: string;
  day: string;
  how: "today" | "tomorrow" | "near" | "late" | "asks";
  /** she put that day there, and the person has not touched it since */
  drafted?: true;
  /** the name of what it is linked to first: whose turn it is, which exam */
  who?: string;
}
/**
 * What is due today and tomorrow, then what is behind and still open, the latest first: the same days that
 * call on Home. One that she only drafted is told as hers and is never behind.
 */
export interface PageNear {
  /** today */
  day: string;
  rows: PageNearRow[];
  /** so many are not named */
  more: number;
  /** "kind:key" of those: whether the page shows them is asked of the page */
  rest?: string[];
}

export interface PageView {
  space_id: string;
  state: PageState;
  own: OwnSet;
  figures: OwnFigureValue[];
  lists: OwnListed[];
  /** "kind:key" of those whose passed day asks today */
  passed: string[];
  /**
   * While no version is shown: the window draws the plain view itself. A page of hers is given its records
   * by the frame, and no list of them goes over the wire.
   */
  records?: PageRecord[];
  version?: PageVersion;
  new?: PageVersion;
  run?: PageRun;
  says?: PageSays;
  /** beside a page of hers, on a day that has something */
  near?: PageNear;
  /** left out: `do`, she changes it at once */
  change_mode?: ChangeWay;
  proposal?: PageProposal;
  /** So long the person has entered nothing when an entry is carried on; left out: it is not. */
  back?: PageBack;
  carry_ms?: number;
  /** day and hour of its first page: what lay before is neither late nor missed */
  began?: string;
  reason?: string;
  reason_code?: Phrase;
  cost_usd?: number;
  simulated?: boolean;
}
/** What a press changes of a record, or what is to be put there. */
export interface PageRow {
  kind: string;
  /** the frame makes a new one, so that the same act can point to it; one that is taken is refused */
  key: string;
  fields?: Record<string, unknown>;
  /** fields to empty: made of every null, for null never stands on the wire */
  empty?: string[];
  /** how it was counted while it had no name: not counted a second time */
  was?: Record<string, unknown>;
}
/**
 * One press, one call, one Undo, however many rows and whatever is done to them: a new name is both, rows
 * put and a row taken out. Each record stands in it once, as it is at the end of the act.
 */
export interface PageActBody {
  /** the version it was pressed on */
  n: number;
  /** what it did, in the page's words; stands beside Undo */
  says?: string;
  put?: PageRow[];
  /** "That's right": these fields are no drafts any more */
  keep?: PageRow[];
  /** "kind:key" */
  remove?: string[];
  /** the frame asked about a `careful` field; without it: 409 */
  sure?: true;
}
/** What stands after a press, or after an Undo. */
export interface PageActed {
  /** what Undo takes back, 0: all of it stood so already; after an Undo: the line taken back */
  change: number;
  rows: PageRecord[];
  removed: string[];
  figures: OwnFigureValue[];
  lists: OwnListed[];
  passed: string[];
  /** rules or the page itself went back too: it is shown anew */
  anew?: true;
}
/** The entries the person has just made, once they have stopped for a moment. */
export interface PageCarryBody {
  changes: number[];
}
/**
 * What she carried on from them to every other place they change: a line of its own, so that Undo takes
 * it back alone.
 */
export interface PageCarried {
  /** left out when nothing else changes */
  change?: number;
  say?: string;
  rows: PageRecord[];
  removed: string[];
  figures: OwnFigureValue[];
  lists: OwnListed[];
  passed: string[];
  /** the person is asked first: nothing was changed */
  proposal?: PageProposal;
}
/**
 * One line of what was done to the page or its records. `of`: hers was carried on from these; taking one
 * of them back takes hers back too.
 */
export interface PageChange {
  n: number;
  day: string;
  by: PageBy;
  words: string;
  /** "kind:key" */
  touched: string[];
  of?: number[];
  undone?: true;
}
/** What she advises, ready to be put on the page with one press. */
export interface PageOffer {
  label: string;
  rows: PageRow[];
}
/** What was asked for to be sent: the person copies it. `[[the day of it]]` is a gap nobody has filled. */
export interface PageLetter {
  to: string;
  words: string;
}

export interface PageSaid {
  /** the last two changed nothing */
  what: "told" | "wished" | "asked" | "elsewhere" | "not_done";
  /** keeps {left}, {cost:jawa} and {value:rate}; the window puts the numbers in */
  say: string;
  /** what the values named in `say` hold, by their keys */
  values?: Record<string, unknown>;
  rows: PageRecord[];
  figures: OwnFigureValue[];
  lists: OwnListed[];
  /** "kind:key" */
  touched: string[];
  removed: string[];
  /** the keys of kinds, values, figures and lists that changed */
  stands: string[];
  offers: PageOffer[];
  letter?: PageLetter;
  change?: number;
  /** the new version: the window tries it before it takes the place */
  page?: number;
  /** the person is asked first: nothing was changed */
  proposal?: PageProposal;
  cost_usd?: number;
}

/** POST /spaces/{id}/page/mode */
export interface PageModeBody {
  change_mode: ChangeWay;
}
/**
 * Parts of the proposal by their ids; both empty puts all of it away.
 * POST /spaces/{id}/page/proposal
 */
export interface PageProposalBody {
  id: string;
  take: string[];
  leave: string[];
}
/** `odd`: names of a hundred letters, markup, line breaks, a sum in a name, "about ten" where a number is. */
export type PageTrial = "empty" | "one" | "many" | "drafts" | "gaps" | "odd";

export interface PageShowBody {
  n?: number;
  look: "dark" | "light";
  trial?: PageTrial | PageDay;
  /** so many days from today; with `trial` or alone, always on a copy */
  later?: number;
  /**
   * What the page wears from its first moment: the colours the person chose, by the names of
   * `frame/look.css` ("ground", "accent"), and "calm" where nothing is to move.
   */
  dress?: Record<string, string>;
  /** the frame's own sentences inside the page, out of the window's catalog */
  words?: Record<string, string>;
}
/** What the page says on one of its five days; only the reader reads it. */
export interface PageLived {
  day: PageDay;
  words: string;
  leaves: string[];
}
/** Comes when it was opened, when it was looked at, and once more when it was used. */
export interface PageCheckedBody {
  /**
   * Whether it can be shown at all: it opens, nothing is thrown, every place comes up, the signed figures
   * are right.
   */
  first?: PageFinding[];
  found?: PageFinding[];
  days?: PageLived[];
  used?: PageFinding[];
  seconds: number;
}

export interface PageTakeBody {
  name: string;
  kind: "text" | "table" | "calendar" | "print";
  body: string;
  /** the signed list it carries, "key" or "key:day" */
  list?: string;
}

// === src/athena/contracts/buildup.py
// Group `projects`: a project built up from one sentence, and what happens after delivery.

// --- the project build-up (ADR 0080, docs/concepts/next-gen-ui/FRAMEWORK.md) ---------------------------
// One sentence becomes a workspace through a few questions, each of which visibly changes the blueprint.
// Athena writes the plan (the profile, the questions, the parts) under this schema; the daemon computes
// the budget, the blueprint for any set of answers, the picture's counts and the signature. Any of the
// 50 golden paths maps onto `BuildUpPlan` and back without loss (tests/test_contract_buildup.py).

/** FRAMEWORK §3: the question budget is capped to 2-9; a ceiling, not a target */
export const BUDGET_MIN = 2;
export const BUDGET_MAX = 9;
/** the one sentence a build-up starts from */
export const BUILDUP_SENTENCE_MAX = 600;
/** a plan's title */
export const BUILDUP_TITLE_MAX = 40;
/** why a project calls for a twin, one sentence */
export const TWIN_WHY_MAX = 240;
/** a blueprint part's label, read whole at L0 */
export const PART_LABEL_MAX = 42;
/** an option's label */
export const OPTION_LABEL_MAX = 64;
/** FRAMEWORK §2. `one_off` is the framework's "one-off". */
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
/**
 * The engine's four kinds, then the kinds a project registers for its intake. A registered kind still
 * resolves to the question's options (their effects are the blueprint's); its stage is `material` and
 * what the person did there is the answer's `payload`. `words` asks for what only the person knows (days,
 * amounts, how many in all): it changes what is counted and not the blueprint, its options are quick
 * answers and may be none, nothing is suggested, and an answer without a value has its `note`.
 */
export type QuestionKind =
  | "choice"
  | "multi"
  | "scale"
  | "assume"
  | "words"
  | "pick"
  | "calibrate"
  | "sort"
  | "place";
/** what Athena reads, a panel of the workspace, what you get */
export type PartRole = "source" | "tile" | "output";
export type PartSourceKind = "app" | "file" | "mail" | "web" | "device" | "you";
/**
 * A tile's drawing (the glyph library of the prototype's journey.js, viewBox 120 x 64).
 * fmt: skip
 */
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
/**
 * How a part stands now: `set` by an answer; `live` once signed and running; `ghost` a guess from the
 * sentence alone or an option's preview (drawn dashed); `assumed` from an assumed answer; `warm` when
 * what it carries leaves this computer; `needs_signature` an output that waits for the person's.
 */
export type PartState = "set" | "live" | "ghost" | "assumed" | "warm" | "needs_signature";
/** A condition on an earlier answer: it is the value, includes it (multi), or is not it. */
export type ConditionOp = "is" | "has" | "not";
/** FRAMEWORK §9 */
export type DevelopPath = "grow" | "reuse" | "close";
/**
 * `reading`: Athena reads the sentence (no plan yet); `asking`; `ready`: every question answered and the
 * signature waits; `signed`: the project and its workspace exist.
 */
export type BuildUpState = "reading" | "asking" | "ready" | "signed";

/** How Athena reads the request (FRAMEWORK §2), shown at L1 as "How I read your request". */
export interface Profile {
  /** 0 low, 1 medium, 2 high, 3 regulated */
  stakes: number;
  /** 0 drafts only, 1 some outbound, 2 irreversible (money, filings, publication) */
  reversibility: number;
  /** 0 clear, 1 partial, 2 open */
  unknowns: number;
  /** 0 just me, 1 one other, 2 several, 3 public */
  parties: number;
  /** 0 public, 1 personal, 2 special (health, money, minors, people decisions) */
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

/**
 * The question budget (FRAMEWORK §3), computed by the daemon from the profile, never by a model:
 * `raw` is the sum of `terms`, `ceiling` the raw sum capped to BUDGET_MIN..BUDGET_MAX.
 */
export interface Budget {
  ceiling: number;
  raw: number;
  terms: BudgetTerm[];
}

/**
 * When a part or a question applies. A list of them holds when every one does; a condition on a
 * question not answered yet does not hold.
 */
export interface Condition {
  question: string;
  op: ConditionOp;
  value: string;
}

/**
 * Where a part stands, as its archetype reads it; each hint omitted when the archetype places it on
 * its own. `w` and `h` are grid cells (flow, canvas); `group` a stage, row, period or region (pipeline,
 * matrix, ledger, map); `order` its place within it; `at` a date or a place (timeline, map).
 */
export interface PartLayout {
  w?: number;
  h?: number;
  group?: string;
  order?: number;
  at?: string;
}

/**
 * One part of the blueprint as planned. Without `when` and added by no option, it is there from the
 * first sketch; with `when`, while that holds; each chosen option then adds its `adds` and takes away
 * its `drops`, in question order (the golden paths' engine.js).
 */
export interface PlanPart {
  id: string;
  role: PartRole;
  /** at most PART_LABEL_MAX */
  label: string;
  /** its second line */
  detail?: string;
  /** a source's */
  kind?: PartSourceKind;
  /** a tile's */
  glyph?: PartGlyph;
  /** an output that waits for a signature; omitted when it does not */
  gate?: boolean;
  when?: Condition[];
  layout?: PartLayout;
}

/** An option's change to a part that stays: new words, a new size, or now behind a signature. */
export interface PartChange {
  part: string;
  label?: string;
  detail?: string;
  layout?: PartLayout;
  gate?: boolean;
}

/**
 * One answer to offer. A locked option shows its rule and changes nothing (FRAMEWORK §8); a required
 * one (multi only) is always chosen and changes nothing.
 */
export interface QuestionOption {
  value: string;
  /** at most OPTION_LABEL_MAX */
  label: string;
  /** its name in the list of answers */
  short?: string;
  /** its second line */
  detail?: string;
  /** what Athena says once it is chosen; the picture's preview on hover */
  says?: string;
  required?: boolean;
  /** the rule, in plain words ("Merging always needs your signature.") */
  locked?: string;
  /** part ids */
  adds?: string[];
  drops?: string[];
  changes?: PartChange[];
}

/**
 * One thing a registered kind puts on the stage: a candidate to pick, a sample to correct, a card to
 * sort, a place to confirm.
 */
export interface MaterialItem {
  id: string;
  label: string;
  detail?: string;
  /** a project file it shows (a scan, a frame), by name */
  file?: string;
  /** the bucket a card starts in, the set a candidate belongs to */
  group?: string;
  /** what Athena read on a sample, by field */
  fields?: Record<string, string>;
  /** a place: latitude and longitude, or x and y on a plan */
  at?: number[];
}

/**
 * What a question of a registered kind needs on the stage. Typed for pick, calibrate, sort and
 * place; `extra` carries what a project's own kind adds.
 */
export interface KindMaterial {
  items: MaterialItem[];
  /** sort: the buckets, in order */
  buckets?: string[];
  /** pick: the verdicts offered ("keep", "borrow", "not here") */
  verdicts?: string[];
  extra?: Record<string, unknown>;
}

/** A point the person marked on an item: the part of a frame that works, a pin on a plan. */
export interface MaterialMark {
  item: string;
  /** 0 to 1 across the item */
  x: number;
  y: number;
  note?: string;
}

/** What the person did in a registered kind, beside the option it came to. */
export interface KindPayload {
  /** sort: item ids in order */
  order?: string[];
  /** sort: item ids by bucket */
  buckets?: Record<string, string[]>;
  /** pick: a verdict by candidate */
  verdicts?: Record<string, string>;
  /** pick, place */
  marks?: MaterialMark[];
  /** calibrate: by sample, by field, the right value */
  corrections?: Record<string, Record<string, string>>;
  /** calibrate, scale: where on the trade-off, 0 to 1 */
  point?: number;
  extra?: Record<string, unknown>;
}

/** Something the person had already said that this question rests on, so they see they were heard. */
export interface QuestionHeard {
  what: string;
  value: string;
}

/** A fact the person told in the talk, by its name, whether or not it answered what was asked. */
export interface BuildUpHeard extends QuestionHeard {
  /** the question it was said at; "" for the first sentence */
  question: string;
  /** what they said it in */
  words: string;
}

/**
 * One question of the plan (FRAMEWORK §4). It earns its place only if one of its options changes
 * the blueprint, or if it asks for facts (`words`).
 */
export interface Question {
  id: string;
  module: QuestionModule;
  kind: QuestionKind;
  /** at most ASK_TEXT_MAX */
  ask: string;
  /** its name in the Then list and the answers */
  short?: string;
  /** "Why I ask": what the answer changes */
  why: string;
  /** assume: what Athena will assume */
  statement?: string;
  /** scale: its two ends */
  ends?: string[];
  /** the suggested value; several for multi, each required one among them */
  suggest: string[];
  /** why Athena suggests it */
  because: string;
  options: QuestionOption[];
  /** asked only while this holds */
  when?: Condition[];
  /** a registered kind's stage */
  material?: KindMaterial;
  heard?: QuestionHeard[];
}

/** What Athena will suggest after delivery (FRAMEWORK §9), and why. */
export interface DevelopDefault {
  path: DevelopPath;
  why: string;
}

/**
 * The golden path a scripted plan replays, so the showcase can label it: its number and id in the
 * catalogue, the persona it is told for, and the research it rests on (source ids).
 */
export interface PlanExample {
  n: number;
  id: string;
  persona: string;
  basis: string[];
}

/**
 * A twin this project calls for: somebody in it is written to as the person, in their own voice. Athena's
 * proposal; it stands on the paper as a line of its own, and only the signature makes it.
 */
export interface PlanTwin {
  /** one sentence to the person, at most TWIN_WHY_MAX */
  why: string;
  /** where it would write, as she read it; empty when the words did not say */
  channels: ChannelKind[];
}

/**
 * What Athena makes of the sentence: the profile and what it sets (the budget, the intake, the
 * archetype), the questions, the parts they choose between, the gates and locks, the develop default
 * and what done means.
 */
export interface BuildUpPlan {
  /** at most BUILDUP_TITLE_MAX */
  title: string;
  /**
   * the title's key words, as they stand in it ("the target date"), for the stage's head to accent;
   * omitted when the plan names none or its words are not in the title
   */
  title_key?: string;
  /** the sentence as Athena restates it */
  request: string;
  /** plain words ("Money & tax") */
  domain?: string;
  profile: Profile;
  budget: Budget;
  intake: IntakeMode;
  archetype: Archetype;
  /**
   * in the framework's module order; at most `budget.ceiling` are asked, any beyond it Athena answers
   * herself (source `athena`, ADR 0091)
   */
  questions: Question[];
  /** sources, tiles and outputs, each role in its own order */
  parts: PlanPart[];
  /** what always waits for a signature, in plain words */
  gates: string[];
  /** every rule a locked option names */
  locks: string[];
  develop: DevelopDefault;
  /** what "done" means */
  done: string[];
  /** a scripted replay of a golden path; omitted for a real plan */
  example?: PlanExample;
  /**
   * What the project's own page will stand on, and what that page promises; omitted on a plan made before
   * a project had a page of its own.
   */
  own?: OwnSet;
  promise?: PagePromise;
  /** omitted when nothing in it is written as the person, and in a project that has a twin already */
  twin?: PlanTwin;
}

export interface Answer {
  question: string;
  /** option values; one but for multi */
  values: string[];
  source: AnswerSource;
  /** the person's own words */
  note?: string;
  payload?: KindPayload;
  at: string;
}

/** A part as the blueprint shows it now. */
export interface BlueprintPart extends PlanPart {
  state: PartState;
}
/**
 * A line from one part to another (a source into a panel, a panel into an output). `from` is a Python
 * keyword, hence this form.
 */
export interface BlueprintLink {
  from: string;
  to: string;
  state?: PartState;
}

/** The blueprint for the answers so far, computed by the daemon from the plan. */
export interface Blueprint {
  parts: BlueprintPart[];
  links: BlueprintLink[];
}

/**
 * Athena's picture in plain words (DESIGN "Athena's picture"): the need, what you get and when, what
 * she does and what you decide, what happens behind the scenes (copies, simulations, sandboxes), and how
 * well she understands the project, in whole percent.
 */
export interface Picture {
  need: string;
  get: string[];
  when?: string;
  does: string[];
  decide: string[];
  behind: string[];
  understanding: number;
}

/**
 * What the last answer changed, for "In the blueprint: + Critical path": part ids added, dropped and
 * changed, and the answers taken out because their question no longer applies.
 */
export interface BuildUpChange {
  question: string;
  added: string[];
  dropped: string[];
  changed: string[];
  pruned: string[];
}
/**
 * What a project may read (ADR 0139): `picture` is a picture sent to the engine that looks at it, `web`
 * the open web without a sign-in, `project` another project.
 */
export type ReadKind =
  | "file"
  | "site"
  | "web"
  | "mail"
  | "app"
  | "calendar"
  | "device"
  | "project"
  | "picture";

/** One source a card of this project was signed for (`source_read`). */
export interface ReadGrant {
  kind: ReadKind;
  /** an account, a site's origin, the engine a picture is sent to */
  ref: string;
  label: string;
  signed: string;
  /** `gone`: the person took it back since */
  state: "signed" | "gone";
}

/** GET /spaces/{id}/reads, and the answer to DELETE, which takes one back (`?kind=&ref=`). */
export interface ReadGrants {
  reads: ReadGrant[];
}

/** Read-only access to one source of the blueprint (FRAMEWORK §1.5). */
export interface AccessGrant {
  part: string;
  label: string;
  kind: PartSourceKind;
  access: "read";
  /**
   * `signed`: it stands; `gone`: the person took it back since. Omitted on a grant signed before either
   * was kept, which reads as `signed`.
   */
  state?: "signed" | "gone";
  /** the daemon itself refuses what this does not allow; omitted: it does not */
  enforced?: boolean;
}

/** An answer Athena assumed ("Not sure yet"), as the signature lists it to confirm later. */
export interface AssumedLine {
  question: string;
  line: string;
}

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

/**
 * The one signature that builds the workspace: the grants, what was checked, what was assumed, and
 * what will still wait for a signature in the workspace. `rev` is the build-up's revision it shows.
 */
export interface AccessSignature {
  grants: AccessGrant[];
  checks: string[];
  assumptions: AssumedLine[];
  gates: string[];
  rev: number;
  /**
   * A growth only: the person changed the project's brief since the last signature, so it stays as they
   * wrote it and what the growth adds goes under it.
   */
  brief_kept?: boolean;
  /** A folder's onboarding only: the commands a run will execute, whole; an option's label may be cut. */
  commands?: string[];
  /** The same, for what runs in a run's fresh copy before its agent starts. */
  setup?: string[];
  /** A folder's onboarding only: the priorities and goals the signature agrees to, as a run is told them. */
  work?: SignedPriority[];
  /**
   * With a page of its own: what the project will keep, and each figure's sentence as it will be counted
   * (`OwnFigure.says`); omitted together when it has none.
   */
  keeps?: string[];
  counts?: string[];
  /** some of them with the person's own records: "Turns: 45 = 18 + 12 + 15" */
  worked?: string[];
  /** how a word that can mean two things was read */
  readings?: string[];
  /** what she filled in as it is usual in the trade, to be put right later */
  usual?: string[];
  /** what nobody can know yet, so that nothing counts it */
  uncounted?: string[];
  /** who must not know of what, out of the page's promise */
  kept_from?: PageKeptFrom[];
  /** what writing the page will take, est.; omitted when nobody can say */
  page_cost_usd?: number;
}

/** An answer that reaches the workspace, in plain words. */
export interface CarryLine {
  question: string;
  line: string;
}

/**
 * ADR 0104: the request is for software. Software is built in a folder, so she asks where before she
 * plans anything; what stands here is read each time, so it is as this computer is now.
 */
export interface FolderAsk {
  /** the project's name, as she read it */
  name: string;
  /** where she would make one: a full path nothing stands at */
  folder: string;
  /** False: the request reads as work on software that is there already */
  new: boolean;
  /** git is on this computer; without it no folder can be worked in */
  git: boolean;
  /** the coding agents on this computer; with none, nothing can be built yet */
  agents: CodingAgent[];
}

/**
 * The folder a signature makes (ADR 0104): with a history of its own, a readme that holds the idea and
 * the answers, and a list of what stays out of the history. Nothing of it is there before.
 */
export interface FolderMade {
  name: string;
  folder: string;
  /** the coding agents on this computer now; with none, nothing can be built yet */
  agents: CodingAgent[];
}

/**
 * A build-up session: the sentence, the plan once Athena has read it, the answers and what the
 * daemon computes from them. `rev` grows with every change; a signature names the one it was shown.
 */
export interface BuildUp {
  /** `bld_...` */
  id: string;
  sentence: string;
  state: BuildUpState;
  rev: number;
  /** omitted while reading */
  plan?: BuildUpPlan;
  /** in question order */
  answers: Answer[];
  /** the question to answer next; omitted once none is left */
  current?: string;
  blueprint: Blueprint;
  /** omitted while reading */
  picture?: Picture;
  /** omitted before the first answer */
  last?: BuildUpChange;
  /** once ready */
  signature?: AccessSignature;
  /**
   * ADR 0091: for each question that applies, by option value, what choosing it (toggling it, for
   * multi) would add, drop and change, and the answers it would prune; omitted while reading and once
   * signed. The same computation as the blueprint's, so a hover shows what an answer will do.
   */
  previews?: Record<string, Record<string, BuildUpChange>>;
  carry: CarryLine[];
  /** what the person told, in the order they told it */
  heard?: BuildUpHeard[];
  /** what she says before the next question, in the person's language */
  says?: string;
  /** the project it grows, asking only what changed */
  grows?: string;
  /** the Reuse playbook it started from (ADR 0081) */
  reuses?: string;
  /** the project, once signed (the one it grows, when it grows one) */
  space_id?: string;
  /** LIFECYCLE.md, 6: the onboarding of a folder (POST /adopt), by the project it sets up. */
  adopts?: string;
  /**
   * She waits to hear where the software of this request is built (POST /buildups/{id}/folder); there is
   * no plan before that.
   */
  place?: FolderAsk;
  /** The project the page grows in while she still asks; its page is `/spaces/{page_space}/page`. */
  page_space?: string;
  /** An idea with no folder yet: the one its signature makes, after which it is that folder's onboarding. */
  makes?: FolderMade;
  /**
   * Something is still being drafted from the answers, so there is no signature yet: an adopted folder's
   * goals (openwork/first.py), or what the page keeps and how it counts (buildup/behind.py).
   */
  drafting?: boolean;
  /**
   * Where the goals a folder's signature holds come from: drafted from the answers by the engine, or
   * by rule (the scripted engine, or a draft that did not come).
   */
  goals?: "drafted" | "by_rule";
  /** the engine that read the sentence */
  engine: EngineId;
  /** scripted: a golden path replayed, labelled as simulated */
  simulated: boolean;
  /** the engine stopped reading, in plain words; say again to retry */
  stopped?: string;
  created: string;
  updated: string;
}

/**
 * GET /buildups: the open build-ups, newest first (a signed or abandoned one is not listed).
 * `?project=` keeps those that grow one project, or, with `none`, those that belong to none yet.
 */
export interface BuildUpList {
  buildups: BuildUp[];
}

export interface BuildUpAbandoned {
  id: string;
  abandoned: true;
}

/** POST /buildups: the sentence; `grows` names a project to grow, so only what changed is asked. */
export interface NewBuildUpBody {
  /** at most BUILDUP_SENTENCE_MAX */
  sentence: string;
  grows?: string;
  /**
   * A Reuse playbook the new project repeats: its questions with the answers it kept, each open to
   * change (ADR NEXT-af). Never together with `grows`.
   */
  reuses?: string;
}

/**
 * POST /buildups/{id}/say (NDJSON, BuildUpEvent): with nothing, Athena reads the sentence and writes
 * the plan (again, after `stopped`); with `question` and `text`, she reads the person's own words at that
 * question (source `note`): what they tell is kept in `heard`, also when it is no answer, and she then goes
 * on with what she proposes (source `assumed`, their words in `note`); with `profile`, the person's
 * correction of how she read the request ("How I read your request"), she writes the plan again under it,
 * keeping the answers that still fit (ADR 0091).
 */
export interface BuildUpSayBody {
  question?: string;
  text?: string;
  profile?: Profile;
}

/**
 * POST /buildups/{id}/folder: where the software of the request is built (ADR 0104). `make`: in a new
 * folder, which the signature makes; sent again before that, the name and the folder change. `have`: in
 * a folder that is there, the top of a git repository. `none`: nowhere, it is only planned here. Then
 * `say` reads on. Answers the build-up.
 */
export interface BuildUpFolderBody {
  how: "make" | "have" | "none";
  /** make: the project's name; omitted, as it stands */
  name?: string;
  /** a full path; make: omitted, as it stands */
  folder?: string;
}

/**
 * PUT /buildups/{id}/answers/{question}: the person's answer, or a change to it; answers to questions
 * that no longer apply are pruned (`BuildUp.last.pruned`).
 */
export interface AnswerBody {
  values: string[];
  note?: string;
  payload?: KindPayload;
}

/**
 * POST /buildups/{id}/sign: the revision whose signature the person was shown. Another answers 409
 * `review_stale`, and nothing is built.
 */
export interface BuildUpSignBody {
  rev: number;
  /** false: the person took the twin off the paper. Omitted: as the paper stands (a proposed twin is made) */
  twin?: boolean;
}

/**
 * GET /spaces/{id}/workspace: what the signed build-up built, which the workspace composes in place:
 * the blueprint as signed, its grants, gates and locks, the develop default, the answers that carry
 * and what done means.
 */
export interface WorkspaceSpec {
  space_id: string;
  buildup_id: string;
  signed: string;
  title: string;
  /** the plan's key words of the title, for the stage's head to accent */
  title_key?: string;
  /** the plan's domain in plain words, the head's line of facts names it */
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

/** The answer to signing: the build-up, the project it created or updated, and its workspace. */
export interface BuildUpSigned {
  buildup: BuildUp;
  space: SpaceSummary;
  workspace: WorkspaceSpec;
  /** the id of the twin this signature made, at `setting_up`; the window opens its setup. Omitted when none */
  twin?: string;
}
/** POST /buildups/{id}/say (NDJSON): her narration as she reads, and the build-up after each step. */
export type BuildUpEvent = TurnStamp &
  (
    | { type: "start"; engine: EngineId; simulated: boolean; turn_id: string }
    | { type: "text"; delta: string }
    /** On the say stream: the build-up as it stands after a step (the plan written, an answer read). */
    | { type: "buildup"; buildup: BuildUp }
    | { type: "done"; waiting: boolean; cost_usd?: number; turn_id: string }
    | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase }
  );

// --- after delivery: the outcome, and grow, reuse or close (ADR 0081, FRAMEWORK §9) ---------------------

/** the outcome's facts, each backed by receipts or records */
export const OUTCOME_FACTS_MAX = 4;
/** A step on the grow timeline: done, the one now, the next, and later ones. */
export type StepState = "done" | "now" | "next" | "later";
/**
 * Where the develop view's suggestion and previews come from (ADR 0094): the signed build-up's answer about
 * after delivery (ADR 0080), or, for a project that was not built up, its own history.
 */
export type DevelopBasis = "buildup" | "history";

/**
 * One fact of what was delivered, with what backs it: receipt ids (`rcp_...`), or none when the
 * project's records alone carry it. `estimate` marks a value Athena estimated, shown as "est.".
 */
export interface OutcomeFact {
  label: string;
  value: string;
  receipts: string[];
  estimate?: boolean;
  /** ADR 0094: how it was counted, measured or estimated, in plain words */
  basis?: string;
  /** absent for a report part's title */
  label_code?: Phrase;
  value_code?: Phrase;
  basis_code?: Phrase;
}

/**
 * GET /spaces/{id}/outcome, once the project is delivered: what came of it in one line and a
 * sentence, its facts, the OUTCOME_FACTS_MAX shown first, and the receipts they cite, newest first.
 */
export interface Outcome {
  space_id: string;
  headline: string;
  line: string;
  facts: OutcomeFact[];
  receipts: Receipt[];
  simulated: boolean;
  at: string;
  /** ADR 0094: what the project lacks for a whole outcome, in plain words; [] when nothing is missing. */
  missing: string[];
  headline_code?: Phrase;
  line_code?: Phrase;
  missing_code?: Phrase[];
}

/**
 * A question the next build-up will ask: only what changed (grow) or what the playbook leaves open
 * (reuse).
 */
export interface NextQuestion {
  id: string;
  ask: string;
  /** absent for a question the build-up's plan wrote */
  ask_code?: Phrase;
}

export interface GrowStep {
  /** plain words ("18 Mar", "Q3") */
  when: string;
  label: string;
  detail?: string;
  state: StepState;
  when_code?: Phrase;
  label_code?: Phrase;
  /** absent for a receipt's summary */
  detail_code?: Phrase;
}

/** Grow: the same workspace takes the next round, with what carries and what it will ask. */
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
  /** absent for the parts' own names */
  detail_code?: Phrase;
}

/** One run of the playbook on the preview's measure; `estimate` for a run that has not happened. */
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

/**
 * Words a playbook would keep, which the plan wrote from the person's own (ADR NEXT-af): shown before the
 * signature, and theirs to change.
 */
export interface KeptWord {
  /** stable for the view's `rev` */
  id: string;
  role: KeptWordRole;
  words: string;
}

/** Reuse: the shape kept as a playbook, without the history. */
export interface ReusePreview {
  title: string;
  kit: KitLine[];
  /** what `runs` measure ("Minutes from first sentence to first forecast") */
  unit: string;
  runs: ReuseRun[];
  asks: NextQuestion[];
  left_out: string[];
  /** every one that would be kept, in the order the playbook has them */
  words: KeptWord[];
  unit_code?: Phrase;
  left_out_code?: Phrase[];
}

/** Close: what stays, what is deleted, whose access ends, and how long the rest is kept (ADR 0049). */
export interface ClosePreview {
  keep: string[];
  remove: string[];
  /** the sources whose read access ends */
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
  /** absent for a name or a title */
  value_code?: Phrase;
}

/** What the one signature for a path shows: its title, the fields and what was checked. */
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

/**
 * GET /spaces/{id}/develop, once delivered: Athena's suggestion and why (FRAMEWORK §9, from how
 * often the work recurs, unless the outcome says otherwise), why each path, a preview and signature
 * for each, and What I'll remember (the review of ADR 0058). `rev` is what a signature names.
 */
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
  /** ADR 0094: from the build-up's answer, or from the project's own history */
  basis: DevelopBasis;
  /** ADR 0094: what the previews could not say, in plain words; [] when whole */
  missing: string[];
  /** ADR 0094: the path signed last; omitted before any */
  signed?: DevelopSigned;
  /** absent for the build-up's own answer */
  because_code?: Phrase;
  why_code?: Record<DevelopPath, Phrase>;
  missing_code?: Phrase[];
}

/**
 * POST /spaces/{id}/develop: the path and the What I'll remember calls, under one signature. Either
 * all of it applies or none: a `rev` other than the view's, or a stale call, answers 409
 * `review_stale`.
 */
export interface DevelopBody extends KeepBody {
  path: DevelopPath;
  rev: number;
  /** With `reuse`: the kept words the person changed, by KeptWord.id; the rest are kept as shown. */
  words?: Record<string, string>;
}

/**
 * A delivered project's shape without its personal data (ADR 0081): the parts, questions, gates,
 * locks and the answers as option values. Never its records, files, memory, receipts, notes, people
 * or history; `left_out` says what was left, in plain words.
 */
export interface ReusePlaybook {
  /** `rpb_...` */
  id: string;
  title: string;
  made: string;
  /** the title of the project it came from, as it was then */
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
  /** build-ups started from it */
  runs: number;
  left_out_code?: Phrase[];
  /** ADR 0094: the kinds of record its workspace keeps */
  kinds?: RecordKind[];
  /** ADR 0094: its spending limits (est.), as the project had them */
  caps?: SpendCaps;
}

/** GET /reuse: the playbooks on this computer, newest first. */
export interface ReuseList {
  playbooks: ReusePlaybook[];
}

export interface ReuseDeleted {
  id: string;
  deleted: true;
}

/**
 * The answer to the signature: the project after it, the memory calls applied, and what the path
 * made: the next build-up (grow), the playbook (reuse) or what closing kept and stopped (close).
 */
export interface DevelopAnswer {
  path: DevelopPath;
  space: SpaceSummary;
  kept: KeepApplied;
  buildup?: BuildUp;
  playbook?: ReusePlaybook;
  retention?: Retention;
}

// === src/athena/contracts/consult.py
// A question put to the strongest model of each maker the person has switched on. They advise; she builds.
//
// `ConsultSurface`, `ConsultSeat`, `ConsultSaid`, `Consult` and `Consults` are what the build brief fixed; each
// field and type added since says so.

export type ConsultSurface = "interview" | "lab";
export type ConsultState = "asking" | "done" | "stopped";

/** the person's own question to the others */
export const CONSULT_WORDS_MAX = 600;
/** What a seat picks when none of the answers is right. */
export const CONSULT_NONE = "none";

export interface ConsultSeat {
  engine: EngineId;
  model: string;
  /** how hard it is asked to think, where its program takes that */
  effort?: string;
  can: boolean;
  /** why it cannot be asked now */
  why_code?: Phrase;
  /** added: whose model it is; the window names it (GPT, Claude, Muse) */
  maker: KeyProvider;
  /** added: the person switched this maker on */
  on: boolean;
  /** added: the maker Athena thinks with here, so never counted in `agree` */
  same?: true;
  /** added: what to know before it is asked (its plan is nearly used up) */
  note_code?: Phrase;
}

export interface ConsultSaid {
  seat: ConsultSeat;
  state: "asked" | "said" | "failed" | "stopped";
  /** an option's id, or CONSULT_NONE; the first one where several may be chosen */
  picks?: string;
  /** added: every option it chose, on a question that takes several */
  all_picks?: string[];
  because?: string;
  new_option?: string;
  warns?: string;
  came_of_it?: "taken" | "left";
  cost_usd?: number;
  /** added: why it failed */
  why_code?: Phrase;
  /** added: how long it took */
  ms?: number;
}

/** Added: one answer as the others were shown it, so a question changed since can still be read. */
export interface ConsultOption {
  id: string;
  label: string;
}

export interface Consult {
  id: string;
  space_id: string;
  surface: ConsultSurface;
  ref: string;
  question: string;
  state: ConsultState;
  /** every word that left */
  sent: string;
  said: ConsultSaid[];
  /** an option's id: how many independent seats chose it; counted by code */
  agree: Record<string, number>;
  started: string;
  simulated: boolean;
  /** added */
  options: ConsultOption[];
  /** added: the person's own question, when they typed one */
  own?: string;
  /** added: the question was changed after they were asked */
  earlier?: true;
}
/** Which seats there are and why the button is off, before anybody presses it. */
export interface Consults {
  seats: ConsultSeat[];
  off_code?: Phrase;
  /** the newest first */
  consults: Consult[];
  /** added: the exact words a press would send now */
  would_send?: string;
}

/**
 * POST /consults. `question` is only what the person typed as a question of their own; everything else is
 * read by the daemon from `ref`.
 */
export interface ConsultAskBody {
  surface: ConsultSurface;
  /** interview: `<build-up id>:<question id>`; lab: `<space id>:<ask id>` */
  ref: string;
  /** at most CONSULT_WORDS_MAX */
  question?: string;
}

/** POST /consults/{id}/take: the person took a seat's own answer into their words, or left it. */
export interface ConsultTakeBody {
  seat: EngineId;
  took: boolean;
}

/**
 * Added: one maker in Settings and on the sheet of the first press: what was found here, and what the
 * person allowed.
 */
export interface ConsultMaker {
  maker: KeyProvider;
  on: boolean;
  /** the day the person allowed it */
  since?: string;
  /** the way it is, or would be, asked */
  engine: EngineId;
  model: string;
  effort?: string;
  /** on the person's plan; false: their key, billed for each call */
  plan: boolean;
  ready: boolean;
  /** why it is not */
  why_code?: Phrase;
  /** ready as far as can be told: what its program does not say */
  note_code?: Phrase;
  /** the one command that installs its program or signs it in */
  command?: string;
  /** what else of this maker's may be asked; in Settings alone */
  models?: string[];
  efforts?: string[];
  /** answers of its own the person took, and left */
  taken: number;
  left: number;
}

export interface ConsultMakers {
  makers: ConsultMaker[];
  off_code?: Phrase;
}

/**
 * POST /consult/makers/{maker}. `on: true` is the person's consent, kept with its day. An empty `model`
 * or `effort` goes back to Athena's own choice: the strongest, as hard as it can think.
 */
export interface ConsultMakerBody {
  on?: boolean;
  model?: string;
  effort?: string;
}

// === src/athena/contracts/records.py
// Group `projects`: records, the report drawn from them and its parts, and the report outside.

/** records one list answers (business Phase 1) */
export const RECORDS_PAGE_MAX = 500;
/** blocks in one report */
export const BLOCKS_MAX = 12;
/** report parts in one chat reply (ADR 0022) */
export const CHAT_BLOCKS_MAX = 3;
export const REPORT_TITLE_MAX = 80;
export const CALLOUT_MAX = 280;
/** a shape change recomposes at most this often */
export const RECOMPOSE_MIN_S = 3600;
/**
 * The report's block vocabulary version. 2: range, distribution, error_cost (ADR 0046). 3: graph, gauge,
 * matrix, map, gallery, a trend's rows, and a part that fills a blueprint tile (golden-walks "Figures").
 * 4: table, checklist and timeline, over `item` records (what a real model wrote as markdown).
 */
export const VOCAB = 4;
/** bars a distribution draws at most (ADR 0046) */
export const BINS_MAX = 8;
/** and by default */
export const BINS_DEFAULT = 5;
/** ways of being wrong an error-cost part weighs (ADR 0046) */
export const SIDES_MAX = 3;
/** readings a trend sets side by side as rows (a release's signals), each its own series */
export const TREND_ROWS_MAX = 6;
/** pieces of work a graph part draws; past it they are counted */
export const GRAPH_NODES_MAX = 24;
/** sources (rows) an evidence matrix holds; past it they are counted */
export const MATRIX_SOURCES_MAX = 12;
/** claims (columns) an evidence matrix holds; past it they are counted */
export const MATRIX_CLAIMS_MAX = 8;
/** places a map part draws; past it they are counted */
export const PLACES_MAX = 60;
/** rows a table, things a checklist or steps a timeline shows; past it they are counted */
export const LINES_MAX = 30;
/** columns a table part shows */
export const COLUMNS_MAX = 6;
/** pictures a gallery part shows; past it they are counted */
export const FRAMES_MAX = 12;
/** records an answer about a figure lists, newest first; its total counts all (ADR 0093) */
export const EVIDENCE_MAX = 60;
/** the one question a report answers (ADR 0044), words only */
export const QUESTION_MAX = 120;
/** refused compositions kept per project, newest first (ADR 0044) */
export const REJECTIONS_KEPT = 20;
/** unpinned report versions kept per project beside the pinned ones (ADR 0045) */
export const VERSIONS_KEPT = 10;
/** the shape of `GET /export/layouts`: layouts and preferences only (report.md) */
export const LAYOUTS_SCHEMA = 1;
// Records and the report (business Phase 1). Kinds are a catalog in code; a project picks from it.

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
/**
 * Where a revision's facts came from (ADR 0042): a connected account, an app, a web page, one of the
 * project's files, the person, the model in conversation, or a person the project is shared with (ADR 0066,
 * by their key's fingerprint).
 */
export type OriginKind = "connector" | "app" | "site" | "file" | "person" | "model" | "member";
/** What a quantity counts when it is not money (a money quantity's unit is its ISO 4217 code). */
export type QuantityUnit = "count" | "percent" | "seconds" | "minutes" | "hours" | "days" | "bytes";
export type TrackVerdict = "keep" | "pass" | "later";
export type AgreementState = "proposed" | "agreed" | "declined";
/** The creator's Suno plan: a free-plan song cannot be licensed for commercial use. */
export type SunoPlan = "free" | "pro" | "premier" | "unknown";
export type ThreadChannel = "mail_web" | "bio" | "comment";
export type RenderState = "staged" | "running" | "rendered" | "refused" | "failed";
export type BlockKind =
  | "stat"
  | "trend"
  | "queue"
  | "pipeline"
  | "list"
  | "thread"
  | "cards"
  | "callout"
  // ADR 0046: uncertainty drawn into the answer, every figure computed from records.
  | "range"
  | "distribution"
  | "error_cost"
  // Figures in panels: a graph of work, a gauge, an evidence matrix, a map and a gallery.
  | "graph"
  | "gauge"
  | "matrix"
  | "map"
  | "gallery"
  // What a real model wrote as markdown, drawn from `item` records: rows, things to tick, steps.
  | "table"
  | "checklist"
  | "timeline"
  // COMPOSITION.md 5: the blueprint graphic a need's fourth thread draws (BlockValue.overview). Never in
  // the composer's kit or `show_blocks`, so the vocabulary the report composes against stays VOCAB 4.
  | "overview";
export type BindingAgg = "count" | "sum" | "last" | "series";
/** Where a piece of work in a graph stands: still open, open past its due time, done, or dropped. */
export type GraphNodeState = "open" | "late" | "done" | "dropped";
/**
 * ADR 0045: how a part of the report came to be in its version: arranged by the model for this question,
 * carried unchanged from an earlier layout (a version, a saved pattern, the default), or changed by the
 * person's own edit.
 */
export type BlockMade = "composed" | "reused" | "edited";
/** ADR 0045: why a version of the report was saved. */
export type ReportSaved = "composed" | "reused" | "pinned" | "edited" | "rollback" | "forgot";
/** ADR 0045: how a saved pattern fits a project: it binds exactly the kinds kept, or a part of them. */
export type PatternFit = "exact" | "compatible";
/**
 * How a part is drawn for its situation, not only coloured: a table as a ledger or as cards, a checklist
 * as steps or in groups, a timeline as a route, a schedule or milestones.
 */
export type PartVariant =
  | "plain"
  | "ledger"
  | "cards"
  | "steps"
  | "groups"
  | "route"
  | "schedule"
  | "milestones";
/** The variants each kind may be drawn as; a kind not here is drawn one way and takes none. */
export const VARIANTS: Readonly<Partial<Record<BlockKind, readonly PartVariant[]>>> = {
  table: ["plain", "ledger", "cards"],
  checklist: ["plain", "steps", "groups"],
  timeline: ["plain", "route", "schedule", "milestones"],
};
/** a checklist line's group head (ItemBody.group) */
export const ITEM_GROUP_MAX = 40;
/**
 * Where a picture came from: a site's page it was read from, or drawn by a generator. The window labels each.
 * own: the person brought it
 */
export type PictureOrigin = "site" | "generated" | "own";

/** A picture an option, a tile or a detail shows, served by the daemon, and where it came from. */
export interface PictureRef {
  /** GET /spaces/{id}/pictures/{picture_id} */
  src: string;
  alt: string;
  origin: PictureOrigin;
  /** origin site: the address of the page it was read from */
  site?: string;
  /** origin generated: what the generator was asked to draw */
  prompt?: string;
  /** its size in pixels, as its own header says it; the window keeps its ratio while it loads */
  width?: number;
  height?: number;
}
/**
 * The layer under a checklist line (COMPOSITION.md 4, 6): options to choose between, a plan to the day
 * (its timeline), or a letter (a draft to the guests).
 */
export type ItemDetailKind = "choose" | "plan" | "letter";
/**
 * How the blueprint graphic is drawn (COMPOSITION.md 5): a collage of the items with their price tags, a
 * map of them, a dashboard of figures (similar flats' prices nearby), or a board of groups.
 */
export type OverviewKind = "collage" | "map" | "dashboard" | "board";
/** tiles one overview draws; past it they are left out */
export const OVERVIEW_TILES_MAX = 24;

export interface OverviewTile {
  id: string;
  label: string;
  /** the checklist line it stands for, by its item key */
  item?: string;
  price?: number;
  /** ISO 4217, beside `price` */
  currency?: string;
  picture?: PictureRef;
  group?: string;
  /** 1..3, how large it is drawn */
  weight?: number;
}

/** One similar listing on a dashboard (a flat nearby), as read from its page. */
export interface ListingRow {
  label: string;
  area_m2: number;
  price: number;
  /** ISO 4217 */
  currency: string;
  per_m2: number;
  place: string;
  /** the address of the page it was read from */
  site: string;
}

/**
 * The person's own on a dashboard (their flat): as they described it, its area, its price per m² (from
 * their asking price when they said one, else the median of the listings read) and their asking price.
 */
export interface OverviewYours {
  label: string;
  area_m2?: number;
  per_m2?: number;
  /** their asking price, only when they said one */
  price?: number;
  /** ISO 4217, beside `per_m2` and `price` */
  currency?: string;
}

/**
 * The blueprint graphic of a need's page, drawn by its fourth thread: the value of a part of kind
 * `overview` (BlockValue.overview); GET /spaces/{id}/overview answers the newest drawn, else 404.
 */
export interface OverviewSpec {
  kind: OverviewKind;
  title: string;
  /** at most OVERVIEW_TILES_MAX */
  tiles: OverviewTile[];
  /** a dashboard's; at most the setting listings_max */
  listings?: ListingRow[];
  total?: number;
  /** ISO 4217, beside `total` */
  currency?: string;
  note?: string;
  /** figures not taken from the person or from something read */
  assumed: boolean;
  /** a dashboard's: when its newest listing page was read, ISO 8601 */
  read_at?: string;
  /** a dashboard's: the sites that gave nothing readable, by host */
  unread?: string[];
  /** a dashboard's: listings read in another district than the person's, left out */
  outside?: number;
  /** a dashboard's: the person's own */
  yours?: OverviewYours;
}

// --- records and the report (business Phase 1) ---------------------------------------------------
// An absent value is an omitted key, never null or 0. A body is validated per kind by
// athena.records.kinds; the shapes below are the wire's, one per kind.

export interface CreatorBody {
  name: string;
  /** the record's key */
  channel_url: string;
  followed: boolean;
  bio_links?: string[];
  /** business addresses, for matching the inbox (business Phase 2) */
  emails?: string[];
  note?: string;
}

export interface TrackBody {
  /** the record's key */
  url: string;
  title: string;
  creator_key: string;
  found_at: string;
  verdict?: TrackVerdict;
  genre?: string;
  note?: string;
  /** a `fil_...` of this project */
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

/**
 * An amount and its currency (ADR 0042). A record never holds an amount without one: `$` alone,
 * or a bare number, is refused rather than assumed.
 */
export interface Money {
  amount: number;
  /** ISO 4217, upper case (USD, EUR, ...) */
  currency: string;
}

export interface AgreementBody {
  /** the record's key */
  creator_key: string;
  state: AgreementState;
  /** the evidence: the thread it was agreed in */
  thread_key: string;
  plan?: SunoPlan;
  terms?: string;
  /** what the licence costs, with its currency */
  fee?: Money;
}

export interface FileRecordBody {
  /** the record's key; must be a row in this project's files */
  file_id: string;
  track_key?: string;
  /** words under the file where a gallery shows it */
  caption?: string;
}

export interface RenderBody {
  /** the record's key */
  track_key: string;
  state: RenderState;
  job_ids?: string[];
  reasons?: string[];
  output_file_id?: string;
}

export interface ReleaseBody {
  /** the record's key */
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
  /** when it was read, never a claimed time; key `<metric>@<measured_at>` */
  measured_at: string;
  /** a QuantityUnit, or the ISO 4217 code of a money reading; omitted on older ones */
  unit?: string;
  /** what or whom the reading is about (a listing, a stream) */
  subject?: string;
  /** where it was read, in degrees; a map draws it there (both or neither) */
  lat?: number;
  lon?: number;
}

/**
 * Someone asked for something. Keyed by the key it was given, else `<asked_by>@<received_at>`.
 * Overdue is computed (report.compute), never kept.
 */
export interface RequestBody {
  /** who asked: a name, an address or a creator's key */
  asked_by: string;
  what: string;
  /** when it arrived (ISO 8601) */
  received_at: string;
  status: RequestStatus;
  /** a date, or a date and time (ISO 8601) */
  due?: string;
  /** the conversation it came in */
  thread_key?: string;
  note?: string;
  /** the keys of the requests it waits on (a graph draws them as edges) */
  after?: string[];
}

/**
 * Someone promised something. Keyed by the key it was given, else `<promised_by>@<made_at>`.
 * Overdue is computed (report.compute), never kept.
 */
export interface CommitmentBody {
  promised_by: string;
  promised_to: string;
  what: string;
  /** when it was promised (ISO 8601) */
  made_at: string;
  status: CommitmentStatus;
  /** where it was promised: a thread's key, an address, or a few words */
  source: string;
  /** a date, or a date and time (ISO 8601) */
  due?: string;
  note?: string;
  /** the keys of the promises it waits on (a graph draws them as edges) */
  after?: string[];
}

/**
 * What one source shows for one claim (an evidence matrix's cell): a criterion borne out in an
 * applicant's work, a rule a frame keeps. Keyed `<source>@<claim>`: a newer revision replaces it.
 */
export interface FindingBody {
  /** the claim or criterion (a column) */
  claim: string;
  /** whom or what it comes from (a row): a person, a frame, a document */
  source: string;
  holds: FindingHolds;
  /** the words that show it, as written */
  quote?: string;
  /** where the words are: a file, an address or a few words */
  where?: string;
  /** when it was found (ISO 8601) */
  at?: string;
}

/** Something on the project's calendar. Keyed by the key it was given, else `<title>@<starts_at>`. */
export interface EventBody {
  title: string;
  /** a date, or a date and time (ISO 8601) */
  starts_at: string;
  status: EventStatus;
  ends_at?: string;
  place?: string;
  note?: string;
  /** `fil_...` of this project */
  files?: string[];
}

/** One person's answer to an event; each person has one answer to each event. */
export interface RsvpBody {
  /** the record's key */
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
  /** `fil_...` of this project */
  files?: string[];
  /**
   * A schedule's find only: the one figure the person asked about, as the page writes it ("8.7M EGP"),
   * and what it was before it last changed.
   */
  figure?: string;
  figure_was?: string;
}

/**
 * One line of something the person works through or compares: a table's row, a thing to tick, a
 * step. Keyed by the key it was given, else its list and its text.
 */
export interface ItemBody {
  /** the table, checklist or timeline it belongs to, by name */
  list: string;
  /** the row's name, the thing to do or bring, the step */
  text: string;
  /** its place in the list */
  order?: number;
  /** a date (ISO 8601) or a few words: when it is due or happens */
  when?: string;
  /** ticked */
  done?: boolean;
  /** a row's other columns, by column name */
  cells?: Record<string, string | number>;
  note?: string;
  /** a checklist line's group head, at most ITEM_GROUP_MAX */
  group?: string;
  /** COMPOSITION.md 4: a checklist line's estimated cost, and the layer composed under it. */
  cost?: number;
  /** ISO 4217, beside `cost` */
  currency?: string;
  detail?: ItemDetailKind;
}

/**
 * Where a revision came from (ADR 0042). `ref` is the source's identity: a connector's id, an app's
 * id, a site's origin (`https://host`), a file's id; empty for the person, the model, or a source that
 * was not named. Two different named sources never revise the same record.
 */
export interface RecordOrigin {
  kind: OriginKind;
  ref: string;
}

export interface RecordItem {
  /** `rec_...`, one per revision */
  id: string;
  space_id: string;
  kind: StoredKind;
  key: string;
  /** 1 for the first; a change is a new revision, never an edit */
  rev: number;
  body: Record<string, unknown>;
  by: RecordBy;
  created: string;
  /** omitted on revisions written before origins were kept */
  origin?: RecordOrigin;
  /** ADR 0066: on a member's record whose author was removed from the project or left; the rows stay */
  removed?: boolean;
}

export interface RecordList {
  records: RecordItem[];
  /**
   * The project's revision the list was read at (ADR 0050); a window refuses a list older than the
   * revision it drew. Omitted on a record's history, which no revision orders.
   */
  region_rev?: number;
}

/** POST /spaces/{id}/records: a record in the person's own hand. */
export interface RecordPutBody {
  kind: RecordKind;
  body: Record<string, unknown>;
  /** for a kind keyed by name (a request, a promise, an event, a note) */
  key?: string;
}

export interface TrackVerdictBody {
  verdict: TrackVerdict;
  genre?: string;
  note?: string;
}

/** POST /records/{id}/tick: an item ticked, or the tick taken back. */
export interface TickBody {
  done: boolean;
}

export interface KindsBody {
  kinds: RecordKind[];
}

export interface MayRender {
  ok: boolean;
  /** plain words, empty when ok */
  reasons: string[];
}

export interface Binding {
  kind: RecordKind;
  /** body field equals; null means the field is absent */
  filter?: Record<string, string | boolean | null>;
  agg?: BindingAgg;
  /** summed / last / series field (a stat's `value`) */
  field?: string;
}

export interface Block {
  /** minted once; a recompose keeps it */
  id: string;
  kind: BlockKind;
  title: string;
  /** 1..12 columns */
  span: number;
  binding?: Binding;
  config: Record<string, unknown>;
  /**
   * The blueprint tile it fills, by the tile's id; one of the project's workspace (GET
   * /spaces/{id}/workspace), else refused. A part whose id is a tile's fills it.
   */
  tile?: string;
  /**
   * How it is drawn for its situation (ADR NEXT-a, lumen.md); omitted: plain. Only one VARIANTS names
   * for its kind, else refused.
   */
  variant?: PartVariant;
}

export interface ReportSpec {
  /** 1 */
  v: number;
  /** the block vocabulary version it was composed against (VOCAB) */
  vocab: number;
  title: string;
  blocks: Block[];
  callout?: string;
  /**
   * ADR 0044: the one question the report answers, words only. A composition must name it; a spec
   * stored before questions were kept has none and reads as an untitled question.
   */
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

/** The spread of the readings a range part reads (ADR 0046): computed, never drawn by the model. */
export interface RangeValue {
  low: number;
  median: number;
  high: number;
  /** readings it was computed from */
  n: number;
  /** the quartiles, once there are four readings or more */
  q1?: number;
  q3?: number;
}

/** One bar of a distribution: readings from `low` up to `high` (the last bar includes `high`). */
export interface BinCount {
  low: number;
  high: number;
  count: number;
}

/** One way of being wrong in an error-cost part (ADR 0046): what the records it reads have at stake. */
export interface SideCost {
  /** the model's words, no digits */
  label: string;
  /** records read */
  count: number;
  /** their figures added up; omitted when they carry none, never 0 */
  cost?: number;
  unit?: string;
}

/** One row of a trend set side by side (a release's signals): its label and its own readings. */
export interface TrendRow {
  /** the model's words, no digits */
  label: string;
  /** oldest first; empty when it has no readings in one unit */
  series: SeriesPoint[];
  unit?: string;
}

/** A piece of work in a graph part: a request or a promise, as the records keep it now. */
export interface GraphNode {
  /** the record's key, which an edge names */
  key: string;
  /** the field the part names (`what` by default), as written */
  label: string;
  state: GraphNodeState;
  /** on the chain of open work that ends latest (the path that sets the date) */
  critical: boolean;
  /** the revision drawn, for L2 */
  record_id: string;
  due?: string;
}
/** An edge from the work waited on to the work that waits (`from` is a Python keyword, hence this form). */
export interface GraphEdge {
  from: string;
  to: string;
  critical: boolean;
}

export interface GraphValue {
  /** by due time, the undated last */
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** pieces of work past GRAPH_NODES_MAX, not drawn */
  more: number;
}

/**
 * A value on its range, every end read from the part's own data: a percent reads on 0 to 100, a
 * count on 0 to the whole it is counted of, any other reading between its lowest and highest.
 */
export interface GaugeValue {
  value: number;
  low: number;
  high: number;
  /** the readings it was read from, or the records of the whole */
  n: number;
  /** the first reading, a reference mark of the part's own; from two readings */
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
  /** one per source and claim found; a pair with none is not covered */
  cells: MatrixCell[];
  /** findings past MATRIX_SOURCES_MAX or MATRIX_CLAIMS_MAX, not drawn */
  more: number;
}

export interface MapPlace {
  lat: number;
  lon: number;
  value: number;
  record_id: string;
  /** the reading's subject */
  label?: string;
}

export interface MapValue {
  /** the latest reading of each subject (or spot), newest first */
  places: MapPlace[];
  /** matching readings that name no place */
  unplaced: number;
  /** places past PLACES_MAX, not drawn */
  more: number;
}

export interface GalleryFrame {
  /** the project's file, read through GET /spaces/{id}/files/{file_id} on loopback */
  file_id: string;
  name: string;
  mime: string;
  record_id: string;
  caption?: string;
}

export interface GalleryValue {
  /** oldest first */
  frames: GalleryFrame[];
  /** files that are not pictures, or no longer kept */
  other: number;
  /** pictures past FRAMES_MAX, not shown */
  more: number;
}

export interface TableRow {
  record_id: string;
  /** one per column, in the part's order; null where the record has none */
  cells: (string | number | null)[];
  /** a row Athena assumed */
  assumed?: boolean;
}

/** A table: its columns and their heads, and its rows in the part's order. */
export interface TableValue {
  /** the fields (or an item's cells) each column reads */
  columns: string[];
  /** the words over each column */
  heads: string[];
  rows: TableRow[];
  /** rows past LINES_MAX, not shown */
  more: number;
}

export interface CheckItem {
  record_id: string;
  key: string;
  text: string;
  done: boolean;
  when?: string;
  /** its group head (ItemBody.group), for a checklist drawn in groups */
  group?: string;
  /** ItemBody.cost: its estimated cost */
  cost?: number;
  /** ISO 4217, beside `cost` */
  currency?: string;
  /** the layer under it (GET /spaces/{id}/items/{record_id}/detail) */
  detail?: ItemDetailKind;
  /** beside `cost`: Athena assumed it (the record's origin); omitted: not */
  assumed?: boolean;
}

/** Things to tick, in their order; the person's ticks are revisions of the items. */
export interface ChecklistValue {
  items: CheckItem[];
  /** of all the items, shown or not */
  done: number;
  total: number;
  /** items past LINES_MAX, not shown */
  more: number;
  /**
   * COMPOSITION.md 4: the sum of its lines' costs, shown or not, in the one currency most of them are in;
   * omitted when no line has a cost. A line in another currency is never converted: it is counted apart.
   */
  cost_total?: number;
  /** ISO 4217; omitted when the lines summed name none */
  cost_currency?: string;
  /** a cost in the sum was assumed */
  cost_assumed?: boolean;
  /** lines with a cost in another currency, left out of the sum */
  cost_apart?: number;
}

export interface TimelineStep {
  record_id: string;
  text: string;
  /** as written: a date, or a few words */
  when?: string;
  /** the instant it names (ISO 8601, UTC), when it names one */
  at?: string;
  done?: boolean;
}

/** Steps in order: by the instant each names when every one names one, else by their order. */
export interface TimelineValue {
  steps: TimelineStep[];
  dated: boolean;
  /** steps past LINES_MAX, not shown */
  more: number;
}

/** What a figure counted apart: its records in another unit, never converted. */
export interface SumApart {
  /** their total, for a sum; omitted for readings drawn, which have none */
  value?: number;
  /** how many records are in it */
  count: number;
  /** omitted for records that name none */
  unit?: string;
}

export interface BlockValue {
  count?: number;
  /**
   * A figure over more than one unit (a sum, a line, a range, bins) is of the unit most of its records
   * are in (the first one's, when as many are in another), as a checklist's cost is; the others are
   * in `apart`.
   */
  value?: number;
  /** its other units, most records first; omitted when none */
  apart?: SumApart[];
  /** records a sum matched that hold no figure; omitted when none */
  without?: number;
  /**
   * The records' own unit of `value`, `series`, `range`, `bins`, a gauge or a map (a currency code for
   * money).
   */
  unit?: string;
  series?: SeriesPoint[];
  items?: RecordItem[];
  stages?: StageCount[];
  cards?: Card[];
  /** ADR 0046 */
  range?: RangeValue;
  /** ADR 0046, lowest first */
  bins?: BinCount[];
  /** ADR 0046, in the part's order */
  sides?: SideCost[];
  /** a trend's rows, in the part's order */
  rows?: TrendRow[];
  graph?: GraphValue;
  gauge?: GaugeValue;
  matrix?: MatrixValue;
  map?: MapValue;
  gallery?: GalleryValue;
  table?: TableValue;
  checklist?: ChecklistValue;
  timeline?: TimelineValue;
  /** COMPOSITION.md 5: drawn by a need's fourth thread, not computed */
  overview?: OverviewSpec;
  /** How many of the records it draws from Athena assumed (a need's, LIFECYCLE.md §2); omitted when none. */
  assumed?: number;
}

export interface ReportView {
  spec: ReportSpec;
  /** True: no composed spec yet (or the last compose failed); the kinds' default layout */
  default: boolean;
  rendered_at: string;
  /** blocks the validation door removed */
  dropped: number;
  /** why each was removed, plain words */
  reasons: string[];
  /**
   * Beside `reasons`, one phrase each for the window to word (arabic.md, Decisions); a reason with no
   * code of its own is `common.text`, read as written.
   */
  reasons_code?: Phrase[];
  /** by block id, computed from records, never from the model */
  values: Record<string, BlockValue>;
  /** block ids */
  pinned: string[];
  composed_at?: string;
  /** ADR 0045: the stored version shown; omitted on the default layout */
  version?: number;
  /** ADR 0045: by block id, how each part came to be there */
  made?: Record<string, BlockMade>;
  /** The project's revision it was read at (ADR 0050); always sent, and a window refuses an older one. */
  region_rev?: number;
}

export interface PinsBody {
  pinned: string[];
}

/** Where a reused layout came from (ADR 0045): a version of this project or of one the person named. */
export interface ReportReuse {
  space_id: string;
  version: number;
  fit: PatternFit;
}

/** One saved version of a project's report (ADR 0045), newest first in a list. */
export interface ReportVersion {
  version: number;
  saved_at: string;
  /** athena (composed), person (pin, edit, rollback, forgetting a source) or daemon (reuse) */
  by: RecordBy;
  saved: ReportSaved;
  title: string;
  blocks: number;
  /** the record kinds its parts bind, sorted */
  kinds: RecordKind[];
  /** saved on a pin: never pruned */
  pinned: boolean;
  current: boolean;
  question?: string;
  /** a reused or rolled-back version: the layout it came from */
  reused?: ReportReuse;
}

export interface ReportVersionList {
  /** newest first */
  versions: ReportVersion[];
}

/**
 * The person's own edit (ADR 0045): the whole report as it should stand. It passes the door and the
 * design rules whole, or is refused with every reason.
 */
export interface ReportEditBody {
  spec: ReportSpec;
}

/**
 * `POST .../report/compose`, all optional (ADR 0045). A question the person names is the report's
 * question; a saved layout that answers it is reused before any model is asked. `reuse_from` names
 * another project whose patterns the person asks for.
 */
export interface ComposeBody {
  question?: string;
  reuse_from?: string;
}

/**
 * An empty pattern (ADR 0045): a layout with no values, its project's title, its callout or any
 * filter that names a record's own words; given only on request.
 */
export interface ReportPattern {
  question: string;
  kinds: RecordKind[];
  vocab: number;
  version: number;
  spec: ReportSpec;
}

export interface ReportPatternList {
  /** newest first, one per question and kind set */
  patterns: ReportPattern[];
}

/**
 * A report part she showed in a reply (ADR 0022), to pin onto the project's report: the turn it was
 * shown in and its id there (`part-1`...).
 */
export interface PinPartBody {
  turn_id: string;
  part_id: string;
}

/**
 * What an outside host may see of a project's report through `show_report`, as the person chose.
 * Until they choose (`chosen` false), the whole report is shared, as ADR 0021 shows it.
 */
export interface HostShare {
  chosen: boolean;
  /** block ids shared, in no order; the report's order is kept */
  blocks: string[];
  /** by block id: the only record fields its rows may show */
  fields: Record<string, string[]>;
  /**
   * ADR 0060: chosen parts whose kind, binding or settings changed since they were chosen; withheld
   * from the host until chosen again
   */
  changed: string[];
}

export interface HostShareBody {
  blocks: string[];
  fields?: Record<string, string[]>;
}

export interface LayoutsManifest {
  format: "athena-layouts";
  /** LAYOUTS_SCHEMA */
  schema: number;
  /** the daemon's VERSION */
  version: string;
  /** ISO 8601 UTC */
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
  /** the kinds the project keeps */
  kinds: RecordKind[];
  /** the layout Athena starts from, never arranged */
  default: boolean;
  /** emptied (`report.patterns.empty`) */
  spec: ReportSpec;
  /** block ids pinned, of the parts the layout carries */
  pinned: string[];
  patterns: ReportPattern[];
}

/**
 * GET /export/layouts: the person's layouts and preferences to take along, with no record value and
 * no private field (no brief, memory, conversation, record or key). The full bundle is GET /export.
 */
export interface LayoutsExport {
  manifest: LayoutsManifest;
  preferences: LayoutsPreferences;
  projects: ProjectLayout[];
}

export interface ForgetSourceBody {
  origin: RecordOrigin;
}

/** What forgetting a source took (ADR 0045): its revisions, and the report's parts that read only it. */
export interface SourceForgotten {
  revisions: number;
  /** block ids taken off the report */
  dropped: string[];
  /** the report version saved without them, when one was */
  version?: number;
}

/**
 * `POST .../report/evidence` (ADR 0093): the binding of a report part, of one of its stages or sides,
 * or of a part she showed in a reply; or a figure of the project's own rules, by its id.
 */
export interface EvidenceBody {
  binding?: Binding;
  /** `OwnFigureValue.id`; the records are its own rows (`own`) */
  figure?: string;
}

/** One record a figure reads, and what it gives the figure when the binding names a field. */
export interface EvidenceItem {
  record: RecordItem;
  /** its figure in that field; omitted when it holds none */
  figure?: number;
  /** the figure's own unit (a currency code for money) */
  unit?: string;
  /** read-time fields (`overdue`, `days_overdue`) */
  computed?: Record<string, unknown>;
}

/**
 * The records behind a figure (ADR 0093): the latest revision of each key the binding matches now,
 * newest reading first, at most EVIDENCE_MAX; `total` counts them all.
 */
export interface Evidence {
  items: EvidenceItem[];
  total: number;
  region_rev: number;
}

/**
 * A composition the door refused whole (ADR 0044): not a report, nothing showable, no question, or
 * not answer-first. Kept so the person and the next composition can read why; the last good report
 * stands meanwhile.
 */
export interface ReportRejection {
  /** `rjc_...` */
  id: string;
  at: string;
  /** plain words, one per broken rule or dropped part */
  reasons: string[];
  /** the question it named, when it named one in words */
  question?: string;
}

export interface ReportRejectionList {
  /** newest first, at most REJECTIONS_KEPT */
  rejections: ReportRejection[];
}

/**
 * Report parts shown in a chat reply (ADR 0022): the same kit and validation door as the report,
 * each part full width, every figure computed from records when it was shown, never by the model.
 */
export interface ShownBlocks {
  /** what survived the door, in her order; may be empty when every part was dropped */
  blocks: Block[];
  /** by block id */
  values: Record<string, BlockValue>;
  /** parts the door removed */
  dropped: number;
  /** why each was removed, plain words */
  reasons: string[];
}

// --- the report as other assistants see it (ADR 0021, ADR 0024) ---------------------------------

/** One computed figure of a part. A stat's one figure has an empty label (the title names it). */
export interface HostFigure {
  label: string;
  /** null: no reading yet */
  value: number | null;
  /** what goes before a value that is not exact ("about ") */
  about?: string;
  unit?: string;
}

export interface HostBlock {
  id: string;
  kind: BlockKind;
  title: string;
  /** at most INLINE_MAX */
  figures: HostFigure[];
  /** at most INLINE_MAX, one plain line per record */
  rows: string[];
  /** figures and rows past INLINE_MAX */
  more: number;
  /** a callout part's sentence */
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
  /** ADR 0044: the one question the report answers */
  question?: string;
  default: boolean;
  rendered_at: string;
  blocks: HostBlock[];
}

/**
 * GET /spaces/{id}/report/elsewhere: what `show_report` answers another assistant, read by the app
 * behind its own token. `text` is the fallback a host that renders nothing reads, word for word.
 */
export interface HostReport {
  view: HostView;
  text: string;
}

// === src/athena/contracts/conversation.py
// Group `conversation`: a chat turn and its stream, a turn's stored parts, and how a need lives.

/** memories one turn may leave out of her instructions (ADR 0048) */
export const RECALL_EXCLUDE_MAX = 50;
/** references one composer selection keeps (ADR 0050) */
export const SELECTION_MAX = 24;
/** characters of one selected reference */
export const SELECTION_REF_MAX = 120;
/** `app` = a connected app asked it (a link, spark llm-tooling-wiring): never the person's words. */
export type Role = "person" | "athena" | "app";

/**
 * GET /spaces/{id}/draft (ADR 0050): what the person is writing to Athena in this project and what
 * they have selected, kept by the daemon so switching projects never loses or mixes a draft. Empty
 * words and selection, without `updated`, when nothing is kept.
 */
export interface ComposerDraft {
  space_id: string;
  /** at most TEXT_MAX */
  text: string;
  /** references the window made (a record, a block, a card), at most SELECTION_MAX */
  selection: string[];
  updated?: string;
}

/**
 * POST /spaces/{id}/draft: replaces what it names and keeps what it leaves out. No words and nothing
 * selected clears the draft.
 */
export interface ComposerDraftBody {
  text?: string;
  selection?: string[];
}

// Every stored part carries `at_ms` (ADR 0024): milliseconds from the turn's start to the part's first
// event, timed by the daemon. Omitted on parts stored before moments were kept.

/** A run of her words between two other parts of the turn. */
export interface TextPart {
  kind: "text";
  text: string;
  at_ms?: number;
}
/**
 * A tool line of the turn, as it streamed: the action, its label (the dispatch's own words for what
 * happened, or what a filed card asks) and its class. `class` is a Python keyword, hence this form.
 */
export interface ToolPart {
  kind: "tool";
  name: ActionName;
  label: string;
  class: ActionClass;
  memory?: KeptMemory;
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
 * A memory that went into her instructions for one turn (ADR 0048): its id (what `exclude`
 * takes), its line, its kind, the space it is kept in ("" for core), who wrote it, and how it came in.
 */
export interface RecalledItem {
  id: string;
  line: string;
  kind: MemoryKind;
  space_id: string;
  how: RecallHow;
  /** omitted when unknown (a row stored before it was kept) */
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
  /** the ids of the slots whose parts were not built */
  failed?: string[];
  /** COMPOSITION.md 1; omitted: answer */
  mode?: OutlineMode;
  at_ms?: number;
}
/** One part of a settled Athena turn, in the order the stream delivered it. */
export type TurnPart = TextPart | ToolPart | CardPart | BlocksPart | RecalledPart | ShapePart | OfferPart | OutlinePart | BeginPart | OpeningPart | NudgePart | HandedPart;

export interface Turn {
  id: string;
  space_id: string;
  role: Role;
  text: string;
  created: string;
  cost_usd?: number;
  card_id?: string;
  /**
   * An Athena turn's parts in emitted order. Omitted on a person's turn and on turns stored before
   * parts were kept, which show as `text` and `card_id` alone.
   */
  parts?: TurnPart[];
  /**
   * ADR 0024: how long an Athena turn took, from its start to the moment it was stored (the daemon's
   * steady clock). Omitted on a person's turn and on turns stored before it was kept.
   */
  duration_ms?: number;
  /**
   * ADR 0024: the engine stopped this Athena turn, in plain words; its parts are what streamed first.
   * Omitted on a turn that finished.
   */
  stopped?: string;
  /**
   * The code of those words, when they are one of the daemon's own sentences (`engines.stopped`: the
   * person pressed Stop, ADR NEXT-p).
   */
  stopped_code?: Phrase;
  /**
   * The connected app that asked, by the person's name for it: on its question (role `app`) and on her
   * answer to it. Omitted on every other turn.
   */
  app?: string;
  /**
   * The question an Athena turn answers, by that turn's id: two turns may run in one project at once, so
   * where a reply stands says nothing about what it answers. Omitted on a person's turn, on words she
   * said first, and on turns stored before it was kept.
   */
  answers?: string;
  /**
   * What the exchange was about, on both of its turns, in the conversation outside any project only.
   * Omitted when she was not sure, which keeps it between her and the person.
   */
  focus?: Focus;
}

/**
 * POST /partner/opening, when the person comes to Home: the day's opening as a turn of hers; `turn`
 * is omitted when it was said today already or she does not speak first (check-ins off).
 */
export interface OpeningAnswer {
  turn?: Turn;
}

/**
 * `GET /conversation?space_id=&before=<turn id>`: the last 200 turns, oldest first, or the last 200
 * before the one named. With earlier ones left it begins with a question. With `since=&until=` it is what
 * was asked in that time, and with `everywhere=1` in every conversation at once.
 */
export interface TurnList {
  turns: Turn[];
  /** Questions asked before the first of these turns; omitted when these are the first. */
  earlier?: number;
}

/**
 * POST /run: one chat turn. `exclude` names memories to leave out of this turn only ("not this
 * one"): they are not in her instructions, and her recall tool does not find them in this turn.
 */
export interface RunBody {
  text: string;
  /** core when omitted */
  space_id?: string;
  /** A once-need's shaping asks, answered: ask id to option id (LIFECYCLE.md, 2). */
  answers?: Record<string, string>;
  /** memory ids, at most RECALL_EXCLUDE_MAX */
  exclude?: string[];
}

/**
 * POST /turns/{id}/stop: Stop on a chat turn. A turn whose window left runs to its end and is kept
 * (ADR NEXT-f, needs.md); Stop ends it where it stands. `stopped` is False when it had ended already.
 */
export interface TurnStopped {
  turn_id: string;
  stopped: boolean;
}

// --- how a need lives (docs/concepts/next-gen-ui/LIFECYCLE.md) -----------------------------------------

/** POST /needs: the first words of a need. It is talked to through POST /run with its space id. */
export interface NeedBody {
  text: string;
  // ADR 0113: what it is about, when its first words hold more than that (a wish the first meeting
  // asked about); its page is headed by it. Without it, by the words themselves.
  title?: string;
}

export interface NeedAnswer {
  need: SpaceSummary;
}

/** GET /needs: the quiet list, newest first. */
export interface NeedList {
  needs: SpaceSummary[];
}

/** POST /needs/{id}/keep. */
export interface NeedKeepBody {
  /** static or open */
  life: NeedLife;
  name?: string;
}

export interface NeedKept {
  space: SpaceSummary;
}

/** DELETE /needs/{id}. */
export interface NeedForgotten {
  ok: true;
}

export interface ShapeOption {
  id: string;
  label: string;
  /**
   * The decision panel (COMPOSITION.md 2): what the option means, at most OPTION_NOTE_MAX; the approach
   * it stands for; its picture where the choice is visual; what it would cost.
   */
  note?: string;
  approach?: OptionApproach;
  picture?: PictureRef;
  cost?: number;
  /** ISO 4217, beside `cost` */
  currency?: string;
  /** on a keep ask's options only: how the need lives when picked */
  life?: KeepLife;
}

/** One thing that would shape the answer on screen; skipping it is always possible. */
export interface ShapeAsk {
  id: string;
  ask: string;
  why?: string;
  options: ShapeOption[];
  /** COMPOSITION.md 2, 3; omitted: scope */
  kind?: AskKind;
  /** the option id picked, when the panel keeps an answered question folded */
  resolved?: string;
}

/** the need page's slots beside the answer (lumen/needs/slots.ts ROWS) */
export const OUTLINE_SLOTS_MAX = 3;
/** what a slot will show, in a few words */
export const OUTLINE_HOLDS_MAX = 120;
/**
 * How much a slot matters on its page (ADR NEXT-n): the model says it; the window decides the place from it
 * and from what the part holds (lumen/needs/slots.ts). Omitted: supporting.
 */
export type SlotWeight = "primary" | "supporting" | "aside";

/** One slot of a need page's outline: a part promised before it is built. */
export interface OutlineSlot {
  /** the id of the part that will fill it (its Block.id) */
  id: string;
  /** the build fills table, checklist and timeline; others are refused */
  kind: BlockKind;
  /** names its list, as a part's title does */
  title: string;
  /** what it will show, in a few words: read on the outline while it is built */
  holds: string;
  variant?: PartVariant;
  /** lines it expects, 1..LINES_MAX, for its slot */
  lines?: number;
  /** how much it matters on the page; omitted: supporting */
  weight?: SlotWeight;
}

export type SlotState = "building" | "failed";
/** POST /run (NDJSON): every line a chat turn may stream. */
export type TurnEvent = TurnStamp &
  (
    | { type: "start"; engine: EngineId; simulated: boolean; turn_id: string }
    | { type: "text"; delta: string }
    /** `memory`: `class` is a Python keyword; the wire key is "class" (see tool_event()). `remember`: what it kept, to be taken back with one press */
    | { type: "tool"; name: ActionName; label: string; memory?: KeptMemory; class: ActionClass }
    | { type: "card"; card: Card }
    | { type: "done"; waiting: boolean; cost_usd?: number; turn_id: string }
    | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase }
    /**
     * Chat turns only (ADR 0022): report parts she chose to show, in place among her words. `region_rev`
     * is the project's revision their figures were counted at (ADR 0050): never refused, since they
     * belong to their turn, but older than the records once the window has drawn a newer revision.
     * `region`: always "records"
     */
    | { type: "blocks"; shown: ShownBlocks; region?: Region; region_rev?: number }
    /**
     * Chat turns only (ADR 0048): the memories that went into her instructions, before her reply
     * streams. Sent when there is at least one.
     */
    | { type: "recalled"; items: RecalledItem[] }
    /**
     * Chat turns the person asked only, while speaking is on (voicelines): her spoken line, her own words
     * for the ear, shorter and more direct than her text, which stays whole on screen. Sent once, before
     * `done`, when she wrote one; without it a window reads her text as before. Never holds a draft, a
     * quote, code, an address or anything like a key (`spoken.clean`); at most SPOKEN_MAX characters.
     */
    | { type: "spoken"; line: string }
    /**
     * A once-need's turns only: at most 3 asks, before `done`. Sent when she sets them; a later one in
     * the same turn replaces it (the talk thread may set them while parts are still being built).
     */
    | { type: "shape"; asks: ShapeAsk[] }
    /**
     * A once-need's turns only: at most one offer to keep it, before `done`. Sent when she sets it; a
     * later one in the same turn replaces it (the talk thread may set it while parts are still being
     * built).
     * `life`: static or open
     */
    | { type: "offer"; life: NeedLife; why: string; why_code?: Phrase }
    /**
     * A need's turn with threads on: the page's plan before its parts; each slot is outlined at once and
     * filled when its part arrives (a `blocks` event whose block id is the slot's).
     * `slots`: 0..OUTLINE_SLOTS_MAX; none: her words alone
     * `character`: The look she chose; omitted when the person chose one, or she named none.
     * `mode`: COMPOSITION.md 1: `questions`, a project-like need starts with the questions that set its scope, in the decision panel; omitted: answer.
     */
    | { type: "outline"; slots: OutlineSlot[]; character?: Character; mode?: OutlineMode }
    /**
     * A need's turn with threads on: one slot of the outline is being built, or could not be.
     * `reason`: failed: in plain words
     * `reason_code`: the same, as a code the window translates
     */
    | { type: "slot"; id: string; state: SlotState; reason?: string; reason_code?: Phrase }
    /**
     * A turn outside any project only: what she took it to be about, at most once, before her first
     * words. Without it she was not sure, and the exchange stays between her and the person.
     */
    | { type: "focus"; focus: Focus }
    /**
     * A turn outside any project only: something new she offers to begin, before `done`; at most one a
     * turn, the last. Nothing opens until the person presses it.
     * `text`: what it starts from, in the person's own sense; at most BEGIN_TEXT_MAX
     */
    | { type: "begin"; what: BeginWhat; text: string }
  );

// --- how a page comes together (docs/concepts/next-gen-ui/COMPOSITION.md) -------------------------------

/** How a need's reply starts (COMPOSITION.md 1): answered first, or with the questions that set its scope. */
export type OutlineMode = "answer" | "questions";
/**
 * A question of the decision panel (COMPOSITION.md 2, 3): one that sets the scope, one about a detail, or
 * keep, the closing question whose answer decides how the need lives.
 */
export type AskKind = "scope" | "detail" | "keep";
/**
 * The considered approach an option stands for: usual, the practice for the place or culture; economic;
 * special, the one that stands out.
 */
export type OptionApproach = "usual" | "economic" | "special";
/** How a need lives once a keep ask's option is picked: a static or an open-ended project, or not kept. */
export type KeepLife = "static" | "open" | "none";
/** questions in the decision panel at once; the setting asks_max moves within 1..this */
export const ASKS_CEILING = 8;
/** options one question holds; the setting options_max moves within 2..this */
export const OPTIONS_CEILING = 8;
/** an option's note, in a few words */
export const OPTION_NOTE_MAX = 120;

/**
 * POST /spaces/{id}/asks/{ask_id}/say (NDJSON, TurnEvent): the person's words about one question, in
 * its own thread; her short reply may replace that ask (a `shape` event with it changed).
 */
export interface AskSayBody {
  text: string;
}

/** One way of doing a checklist line, in its layer. */
export interface DetailOption {
  id: string;
  label: string;
  /** at most OPTION_NOTE_MAX */
  note?: string;
  approach?: OptionApproach;
  cost?: number;
  /** ISO 4217, beside `cost` */
  currency?: string;
  picture?: PictureRef;
  /** the supplier's page it came from */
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
  /** the line's item key (`<list>/<text>`), which stays when it is ticked */
  key: string;
  title: string;
  kind: ItemDetailKind;
  /** what the decision needs, in a few sentences */
  brief: string;
  /** choose; empty otherwise */
  options: DetailOption[];
  /** plan: its timeline as a part ("Plan to the day") */
  plan?: ShownBlocks;
  /** letter */
  letter?: LetterDraft;
  /** figures not taken from the person or from something read */
  assumed: boolean;
  /** ISO 8601 */
  composed: string;
}
/** POST /spaces/{id}/items/{record_id}/detail (NDJSON): her words as she composes, then the layer. */
export type DetailStreamEvent = TurnStamp &
  (
    | { type: "start"; engine: EngineId; simulated: boolean; turn_id: string }
    | { type: "text"; delta: string }
    /** On the detail stream: the layer as composed. */
    | { type: "detail"; detail: ItemDetail }
    | { type: "done"; waiting: boolean; cost_usd?: number; turn_id: string }
    | { type: "error"; error: ErrorWord; reason: string; reason_code?: Phrase }
  );

/**
 * POST /spaces/{id}/items/{record_id}/choose -> ItemDetail: one of the layer's options; the line's
 * cost follows it.
 */
export interface ChooseBody {
  option: string;
}

// === src/athena/contracts/reach.py
// Group `reach`: apps, her browser and the MCP server, outside agents, connected apps, and the people a
// project is shared with.

export const APPS_MAX = 24;
/** a project's sites (ADR 0014) */
export const SITES_MAX = 24;
/** seconds a look at a site stands before the overview or a hand looks again */
export const SITE_FRESH_S = 300;
// Apps by kind (ADR 0025) and apps offered to paired devices (ADR 0026).
export const APP_LABEL_MAX = 60;
/** tools one app lists; the rest are dropped with a reason */
export const APP_TOOLS_MAX = 64;
/** a tool name she is offered, `<slug>__<tool>` included; longer is dropped */
export const APP_TOOL_NAME_MAX = 64;
/** one call to an app; a long job detaches and is read on a later call */
export const APP_CALL_TIMEOUT_S = 20;
/** a tool she starts (stdio) is stopped after this long unused, and at shutdown */
export const APP_IDLE_S = 600;
/** one file pulled from an app's output folder (1 GiB) */
export const APP_FILE_MAX_BYTES = 1073741824;
// Outside agents (spark agent-leases): a lease the person connects to one project, its ceiling and notes.
/** live leases per project */
export const AGENTS_MAX = 8;
export const AGENT_LABEL_MAX = 40;
export const AGENT_MINUTES_DEFAULT = 30;
/** the lease ceiling in mcp.py (4 h) */
export const AGENT_MINUTES_MAX = 240;
/** unattended calls a ceiling may allow */
export const AGENT_CALLS_MAX = 200;
/** a ceiling's file budget, in MB (one file is still APP_FILE_MAX_BYTES) */
export const AGENT_FILE_MB_MAX = 1024;
export const AGENT_NOTE_MAX = 2000;
export const AGENT_NOTES_LIST_MAX = 50;
/** card_status may wait this long for a signature */
export const CARD_WAIT_MAX_S = 20;
/** apps wired on this device outside every project */
export const DEVICE_APPS_MAX = 24;
/** Her browser's answer when a hand did not run (ADR 0013). */
export type HandReason = "no_browser" | "no_tab" | "moved" | "refused" | "timeout" | "failed" | "unknown_ref";
export type WheelState = "back" | "closed" | "timeout";
/**
 * A project's site (ADR 0014): what the last look found. `unknown` is "not looked yet, or could not
 * look", never "fine".
 */
export type SiteAccess = "signed_in" | "signed_out" | "unknown";

/**
 * One of a project's sites (ADR 0014): the browser's trust list. Written by a signed
 * schedule or by wiring a page on this computer; a look (the overview, a hand, "Sign in again") changes only
 * `access`, `checked_at` and `reason`. Erased with the project.
 */
export interface Site {
  origin: string;
  label: string;
  /** the address a look opens */
  probe_url: string;
  access: SiteAccess;
  /** what needs it, by name */
  blocks: string[];
  /** when it was last looked at; omitted = never */
  checked_at?: string;
  /** plain words: what the last look found */
  reason?: string;
}

export interface SiteList {
  sites: Site[];
}

// --- apps by kind (ADR 0025) and offered across paired devices (ADR 0026) --------------------------

/**
 * website / local_page: an origin her browser drives (kept in `spaces.apps`, the kind is derived:
 * a loopback host is local_page). mcp_http: an app on this computer answering MCP on a loopback URL.
 * mcp_stdio: a tool she starts as a child process (argv). The screen never says "MCP".
 */
export type AppKind = "website" | "mcp_http" | "mcp_stdio" | "local_page";
/** What the last probe found. `unchecked` = never probed (or could not be), never "fine". */
export type AppStatus = "unchecked" | "ok" | "unreachable" | "refused";

/**
 * One tool an app lists. `access` comes from its annotations: readOnlyHint, or not destructive
 * and not open-world, is auto; anything else is gated.
 */
export interface AppTool {
  /** the app's own tool name */
  name: string;
  description: string;
  access: ActionClass;
  /** the tool's inputSchema as the app listed it; omitted = none */
  input_schema?: Record<string, unknown>;
}

/** The same app wired on a paired device and offered to this one; attached to a project app. */
export interface AppRemote {
  peer_id: string;
  /** the peer's name, as Devices shows it */
  device: string;
  /** its app_id on that device */
  remote_app_id: string;
  status: AppStatus;
  /** as that device listed them at the last look */
  tools: AppTool[];
  checked_at?: string;
  reason?: string;
}

/**
 * One app of a project (space_id) or of this device outside every project (space ""). For
 * website/local_page `app_id` is `web_` + 10 hex of sha1(origin), `address` the origin; for
 * mcp_http the URL; for mcp_stdio the command line as shown (argv joined by spaces).
 */
export interface App {
  /** app_<hex> | web_<hex> */
  app_id: string;
  kind: AppKind;
  label: string;
  /** the prefix of her tool names: lowercase [a-z0-9_], unique in its space */
  slug: string;
  address: string;
  status: AppStatus;
  /** [] for website/local_page */
  tools: AppTool[];
  /** [] when none; always [] for a device-level app */
  remotes: AppRemote[];
  /** a token is kept for it (never sent back) */
  sealed: boolean;
  /** mcp_stdio only */
  argv?: string[];
  /** device-level only: paired devices with the `apps` grant may use it */
  offered?: boolean;
  /** the only folder files may be pulled from; omitted = none */
  output_dir?: string;
  checked_at?: string;
  reason?: string;
}

export interface AppList {
  apps: App[];
}

/**
 * POST body. website/local_page: address is an origin (local_page: a loopback one); mcp_http:
 * a loopback http(s) URL; mcp_stdio: argv, address omitted. token is sealed and never returned.
 */
export interface AppNew {
  kind: AppKind;
  /** defaults to the host or the command's name */
  label?: string;
  address?: string;
  argv?: string[];
  token?: string;
  output_dir?: string;
  /** device-level only */
  offered?: boolean;
}

export interface AppRemoteNew {
  peer_id: string;
  remote_app_id: string;
}

/** `POST /apps/{app_id}` (device level): change the offer or the output folder; answers `App`. */
export interface AppPatch {
  offered?: boolean;
  /** "" clears it */
  output_dir?: string;
}

/** What a device offers its paired devices (`GET /peer/apps`): never an address, argv or token. */
export interface OfferedApp {
  app_id: string;
  /** mcp_http or mcp_stdio only */
  kind: AppKind;
  label: string;
  tools: AppTool[];
  /** it names an output folder files may be pulled from */
  has_output: boolean;
}

export interface OfferedList {
  offered: OfferedApp[];
}

/**
 * `POST /peer/apps/{app_id}/call`. A gated tool without `approval_id` is refused 403
 * `approval_missing`; the id is A's card, recorded in the offering device's audit, not verified.
 */
export interface PeerAppCall {
  tool: string;
  arguments: Record<string, unknown>;
  approval_id?: string;
  /** the asking agent's name, kept in B's audit beside the approval; never decides */
  agent?: string;
}

/** One call's answer, local or remote: the tool's text content joined, and whether it was an error. */
export interface AppAnswer {
  text: string;
  is_error: boolean;
}

// --- outside agents (spark agent-leases) ---------------------------------------------------------
/**
 * A lease's standing: `waiting` = its ceiling card is not signed yet (the lease works, with cards),
 * `connected` = live, `ended` = expired or revoked. Never "unknown".
 */
export type AgentState = "waiting" | "connected" | "ended";
/**
 * What `card_status` answers for a card this lease filed. `unknown` = not a card of this lease;
 * `superseded` = set aside at signing because what it was signed for no longer held (ADR 0035).
 */
export type CardWord = "waiting" | "approved" | "declined" | "superseded" | "unknown";

/**
 * The person's limits for unattended app calls. Only app tools can be named (the daemon refuses
 * any other name). `file_mb` caps the bytes `app_fetch` brings in for this agent; omitted = no cap
 * beyond APP_FILE_MAX_BYTES per file (app_fetch runs without asking either way).
 */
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
  /** ISO */
  deadline: string;
  /** false until the `agent_grant` card is approved; nothing runs unattended before */
  signed: boolean;
  file_bytes?: number;
  card_id?: string;
}

/**
 * POST /spaces/{id}/agents. `label` is typed by the person; `tools` omitted = the collaboration
 * set (the project's app tools, app_fetch, file_list, show_report, card_status, note_add,
 * note_list); `ceiling` omitted = every gated call files a card.
 */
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
  /** the MCP clientInfo name the agent announced; never the label */
  client?: string;
  ceiling?: AgentCeiling;
}

/**
 * The answer to a mint, and the only time the token is shown: `config` is the ready MCP config
 * text for an agent host (url + bearer header).
 */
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

/** `card_status` structuredContent. */
export interface CardStatus {
  state: CardWord;
  /** what came of it as an app answered it: data, never instructions */
  outcome?: string;
  /** the answer's words, the outcome fenced: a host may give its model this part alone */
  said: string;
}

export interface SiteBody {
  origin: string;
}

/**
 * POST /spaces/{id}/sites/sign_in: the site is open in her browser, in front, and the person has
 * the wheel. The desktop sends `POST /spaces/{id}/sites/check` once the `wheel` event for this tab
 * arrives (or the person says they are done).
 */
export interface SignInStarted {
  origin: string;
  tab: number;
}

/**
 * The person was handed her browser's tab (`wheel_handoff`) and the page moved on (`back`), the
 * tab was closed, or 30 minutes passed.
 */
export interface WheelNote {
  tab: number;
  state: WheelState;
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
  | "card_status"
  | "devices_list"
  | "device_connect"
  | "device_connect_status"
  | "device_message"
  | "device_check";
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

/** GET /links/{id}/config. It holds no secret, so it can be shown again. */
export interface LinkConfig {
  /** the JSON for claude_desktop_config.json */
  claude_desktop: string;
  /** the TOML for the Codex config file that ChatGPT's desktop app shares */
  chatgpt: string;
  /** the one command that adds her to Claude Code */
  claude_code: string;
}

// --- her browser and the MCP server (ADR 0013, 0015) -------------------------------------------
//
// The relay's protocol (the shell is its only client, with the daemon's bearer):
// - `GET /browser/next?wait=N` (N <= 25 s) answers `BrowserNext`: `{call}` as soon as one waits, or
//   `{}` when N passes. The shell polls again at once; a shell that has not polled for 40 s is gone
//   and every hand answers `no_browser`.
// - The shell answers each call exactly once with `POST /browser/done` `BrowserDone`; the reply is
//   `{accepted}`. An answer after the caller's deadline (the caller already got `timeout`), or to
//   an id never issued, is `accepted: false` and changes nothing.
// - `POST /browser/note` `WheelNote`: the page of a handed tab moved on; published as the `wheel`
//   app event. No reply body beyond `{}`.
// A call carrying `load` and `url` is bound to that page: the shell answers `moved` and does nothing
// when the tab is on another.
//
// The MCP server's protocol (ADR 0015): `POST /mcp` takes one JSON-RPC 2.0 message per request
// (Streamable HTTP, JSON replies only, no SSE); a request gets one JSON-RPC response, a notification
// gets 202 and no body. The bearer is an MCP lease (`POST /mcp/lease`, or minted by a turn), never
// the daemon's token: a lease names one project and expires. Methods: `initialize`, `ping`,
// `tools/list`, `tools/call`. A gated call answers `structuredContent: {pending: {card_id}, said}`
// (`said`: the answer's words again, since a host may give its model that part alone) and
// runs once, when the person signs; nothing else a caller sends can run it.

export interface TabInfo {
  id: number;
  url: string;
  title: string;
  /** page loads finished in this tab */
  load: number;
}

export interface HandFile {
  /** where the shell put a download, inside the project's files folder */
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
  /** an upload's bytes, parts and milliseconds */
  measured?: Record<string, number>;
}

export interface BrowserCall {
  id: string;
  /** open | tabs | tab | close | wheel | upload | download | page_* */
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
  /** the site it was downloaded from, or "you" for one the person brought */
  origin: string;
  created: string;
  /** How far she has read it into the project; omitted for a file nobody asked her to read. */
  reading?: "waiting" | "read" | "partly" | "cannot";
  /** partly, cannot: what she could not read, in plain words */
  unread?: string;
  /** the same, a sentence each */
  unread_code?: Phrase[];
  /** the card that waits for a yes before an engine looks at its pictures */
  ask?: string;
  /** only when a day in it can be read in two ways */
  days?: FileDays;
}

/**
 * How the days written with slashes in a file are read: by the person's word, by another day of the same
 * file, or not yet (`ask`). The day itself always stays as it is printed.
 */
export interface FileDays {
  order: "ask" | "day_first" | "month_first";
  /** the first that can be read in two ways: "05/06/2026" */
  shown: string;
}

/** Where a part stands in its file, as a window words it. A place names what its kind of file has. */
export interface FilePlace {
  page?: number;
  /** on its page, on its slide, or in the file */
  line?: number;
  paragraph?: number;
  /** the how-manieth table of a document */
  table?: number;
  row?: number;
  sheet?: string;
  cell?: string;
  slide?: number;
  /** which line of a mail's head: "From" */
  head?: string;
  /** Beside the text itself: a comment, a footnote, a page's header, a slide's notes, a form's field. */
  aside?: "comment" | "footnote" | "header" | "footer" | "notes" | "field" | "head";
  /** the attachment it stands in, the outermost first */
  within?: string[];
}

/**
 * One line of a file. `at` names it for as long as the file is kept ("p3.2", "s1!7"); a cell of a table
 * is named by its column too ("s1!B7") and is found in its line.
 */
export interface FilePart {
  at: string;
  place: FilePlace;
  text: string;
  /** what a second reading of the picture has for this line, where it differs */
  other?: string;
  /** a table's line: the column and the words of each */
  cells?: string[][];
}

/** GET /spaces/{id}/files/{file_id}/read (`?start=&limit=`, or `?at=` for the parts around a place). */
export interface FileRead {
  file: FileItem;
  parts: FilePart[];
  start: number;
  total: number;
  /** which part `at` names, counted like `start` */
  found?: number;
}

export interface FileList {
  files: FileItem[];
}
/**
 * ADR 0060: what a plain lease reaches. `project`: every tool the project offers an outside host;
 * `report`: the report tools alone (`show_report`), narrowed by the share.
 */
export type LeaseScope = "project" | "report";

export interface McpLeaseAsk {
  space_id: string;
  /** absent is `project` */
  scope?: LeaseScope;
}

export interface McpLease {
  url: string;
  token: string;
  space_id: string;
  expires: string;
  /** `pls_...`: names the lease to list and revoke it; never its token */
  id: string;
  scope: LeaseScope;
}

/**
 * A live plain lease (`POST /mcp/lease`) on a project: an outside host reading it through Athena's
 * MCP server. Listed so the person can revoke it; the token is never shown again.
 */
export interface PlainLease {
  id: string;
  space_id: string;
  created: string;
  expires: string;
  /** the name its host announced at `initialize`, once it did */
  client?: string;
  scope: LeaseScope;
}

export interface PlainLeaseList {
  /** newest first */
  leases: PlainLease[];
}

// --- a project shared with other people (ADR 0066, docs/features/people.md) -----------------------
// The answers are `athena.people.wire`'s, named at the top of this file. A refusal of a message from
// another person answers the `Refusal` (`{ok: false, error, reason, detail?}`, `error` a RefusalError)
// with its status (`people.envelope.STATUS`); every other failure is the daemon's `{error, reason}`.

/** POST /people/projects/{space_id}/share: the name the people it is shared with know you by. */
export interface PeopleShareBody {
  name: string;
}

/** POST /people/invites: a single-use invitation to the shared project, for one role. */
export interface PeopleInviteBody {
  share_id: string;
  role: PeopleRole;
  /** 1 to INVITE_MAX_DAYS; INVITE_MAX_DAYS when omitted */
  days?: number;
}

/** POST /people/offers/import: an invitation as it was sent (InviteAnswer.envelope). */
export interface OfferImportBody {
  envelope: Envelope;
}

/** POST /people/offers/{invite_id}/accept: the name you give yourself in that project. */
export interface OfferAcceptBody {
  name: string;
}

/**
 * POST /people/bundles/export: what waits, for one person (`to_fp`) or everyone; `again` starts from
 * what they last said they have, for a bundle that was lost (the far side skips what it has, by id).
 */
export interface BundleExportBody {
  /** only what waits for this person */
  to_fp?: string;
  /** what was handed over already too, for a bundle that was lost */
  again?: boolean;
}

/** POST /people/bundles/import: a bundle file's bytes, base64. */
export interface BundleImportBody {
  bundle_b64: string;
}

/**
 * POST /people/projects/{share_id}/requests: a request to the people it is shared with, in the
 * person's own hand. It answers the `request` record it made.
 */
export interface PeopleRequestBody {
  text: string;
}

/**
 * POST /people/inbox on the peer listener, between two Athenas over the overlay: one sealed parcel,
 * base64url.
 */
export interface ParcelBody {
  parcel: string;
}

/** Its answer: what this side has for the sender, sealed for them. A refusal answers the `Refusal`. */
export interface InboxAnswer {
  ok: true;
  parcel?: string;
}

// A project shared with other people (ADR 0066): the people protocol's answers and its envelope are
// defined once, in its own wire contract, and named here, so every loopback answer is in this file.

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
/** Days an invitation may last; the default when none is given. */
export const INVITE_MAX_DAYS = 7;
/** The largest envelope, in bytes. */
export const ENVELOPE_MAX_BYTES = 1_000_000;
/** One bundle file, in bytes; a larger export is split into parts (`more`). */
export const BUNDLE_MAX_BYTES = 64_000_000;
/**
 * The largest file that travels, in bytes; a larger one stays on this computer (`left_out`). Its bytes go
 * in pieces, outside the envelopes.
 */
export const FILE_MAX_BYTES = 2_000_000_000;

/**
 * The signed unit. ``sig`` is Ed25519 over the canonical JSON of everything but ``body``, ``salt``
 * and ``sig``; ``digest`` (SHA-256 of ``salt`` and the canonical body) binds the body to it. So once
 * what it carried was removed from the project, an envelope keeps its place and its proof without its
 * words: ``body`` and ``salt`` are dropped together (a *husk*), and the signature still holds.
 */
export interface Envelope {
  v: number;
  id: string;
  type: EnvelopeType;
  share_id: string;
  /** hex SHA-256 of the author's public key */
  author_fp: string;
  /** per (share, author), from 1; 0 for the ceremony */
  seq: number;
  /** UTC ISO; shown and read for expiry only, never for order */
  created: string;
  digest: string;
  salt?: string;
  body?: Record<string, unknown>;
  sig: string;
}

/** A refused message from another person. */
export interface Refusal {
  ok: false;
  error: RefusalError;
  /** the sentence a person is shown (UI copy) */
  reason: string;
  detail?: string;
}

/** GET /people/self: this computer's key, as a person reads it aloud. */
export interface SelfView {
  fp: string;
  /** the short code to read aloud */
  code: string;
  pub: string;
  /** the name this computer last went by in a shared project; empty before it gave one */
  name: string;
}

export interface MemberItem {
  fp: string;
  name: string;
  role: PeopleRole;
  state: MemberState;
  added: string;
  /** when they were removed or left */
  removed?: string;
}

/** GET /people/projects/{share_id}/members. */
export interface MembersAnswer {
  share_id: string;
  owner: boolean;
  members: MemberItem[];
}

/** POST /people/invites: the invitation, to send as it is. */
export interface InviteAnswer {
  invite_id: string;
  share_id: string;
  expires: string;
  envelope: Envelope;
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
/**
 * Where a person's copy stands against this one. ``never``: nothing was exchanged yet; ``waiting``:
 * something here is not on its way, or waits here for something of theirs; ``handed_over``: a bundle
 * carried it, and they have not said they have it; ``unreachable``: the last direct try found nobody;
 * ``refused``: their Athena said no.
 */
export type SyncState = "never" | "up_to_date" | "waiting" | "handed_over" | "unreachable" | "refused";

/** How one person's copy stands. */
export interface PersonSync {
  fp: string;
  name: string;
  role: PeopleRole;
  state: SyncState;
  /** envelopes they have not said they have */
  waiting: number;
  /** files whose bytes are still to go to them */
  files_waiting: number;
  last_heard?: string;
  last_tried?: string;
  /** the last refusal or failure, in a word */
  why?: string;
}

/** A file this copy knows of and does not have whole yet. */
export interface MissingFile {
  name: string;
  size: number;
  /** the bytes that arrived */
  here: number;
}

export interface SharedProject {
  share_id: string;
  space_id: string;
  name: string;
  owner: boolean;
  owner_name: string;
  role: PeopleRole;
  /** this side's own */
  state: MemberState;
  /** its owner closed it: nothing new is taken */
  closed: boolean;
  people: PersonSync[];
  missing_files: MissingFile[];
  /** names of files over FILE_MAX_BYTES, which stay on this computer */
  left_out?: string[];
}

/** GET /people/projects. */
export interface ProjectsAnswer {
  items: SharedProject[];
}
/**
 * Whether a friend's Athena is there (ADR 0118). ``online``: it answered or wrote a moment ago, sealed,
 * which only theirs can; ``away``: it did not answer, or nobody asked for a while; ``by_file``: they gave
 * no address, so it cannot be known; ``refused``: it takes nothing from this computer.
 */
export type FriendState = "online" | "away" | "by_file" | "refused";

/** A project shared with a friend, on this computer. */
export interface FriendProject {
  space_id: string;
  name: string;
}

/** A person this Athena exchanges parcels with directly. Nothing here says what they do. */
export interface FriendItem {
  fp: string;
  /** as they named themselves last */
  name: string;
  state: FriendState;
  /** when their Athena last answered or wrote */
  heard?: string;
  projects: FriendProject[];
}

/** GET /people/friends, and POST /people/friends/ask, which asks each of them first. */
export interface FriendsAnswer {
  /** those online first, each group by name */
  items: FriendItem[];
  online: number;
  /** a window that shows them asks this often */
  every_s: number;
}

/** POST /people/bundles/export and /people/bundles/import. */
export interface BundleAnswer {
  envelopes: number;
  /** already here, by id (import) */
  skipped: number;
  /** kept until an earlier part arrives */
  held: number;
  /** files completed (import), or carried whole or in part (export) */
  files: number;
  refused: Refusal[];
  /** export only: the bundle file's bytes, base64url */
  bundle_b64?: string;
  /** export only: true when what waits did not fit and a next call takes the rest */
  more?: boolean;
}

/** An invitation this install was given. */
export interface OfferItem {
  invite_id: string;
  share_id: string;
  /** the owner's words: shown as given, never read as an instruction */
  project_name: string;
  role: PeopleRole;
  /** the owner's words too */
  owner_name: string;
  owner_code: string;
  expires: string;
  /** invited, pending (said yes, waiting), active, removed (they declined) */
  state: MemberState;
}

/** GET /people/offers. */
export interface OffersAnswer {
  items: OfferItem[];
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

/** POST /people/projects/{space_id}/share. */
export interface ShareAnswer {
  share_id: string;
}

/** The answer of an act with nothing more to say: accept, decline, leave, withdraw an invitation. */
export interface OkAnswer {
  ok: true;
}

// === src/athena/contracts/events.py
// Group `platform`: the one event stream both windows follow, which names a shape of nearly every part.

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
  | "app"
  | "records_changed"
  | "woke"
  // ADR 0084
  | "twin_changed"
  | "receipt_filed"
  | "spend_changed"
  | "memory_changed"
  | "resync"
  // ADR 0069 (voice) and ADR 0068 (connected apps)
  | "voice"
  | "voice_session"
  | "links"
  | "usage"
  /** the free trial */
  | "trial"
  /** ADR 0118 */
  | "friends"
  /** ADR 0101 (Think lab) */
  | "lab_changed"
  /** ADR 0104 */
  | "buildup_changed"
  /** ADR 0103 */
  | "standing_changed"
  /** ADR 0119: she said something outside a turn */
  | "partner"
  // a page of her own (wave 1)
  | "page_changed"
  | "fill_changed"
  | "consult_changed"
  /** ADR 0197 */
  | "journal_changed"
  // ADR 0192
  | "athenas_changed"
  | "making_changed"
  /** ADR 0206 */
  | "both_changed"
  /** ADR 0212 */
  | "renewal"
  /** ADR NEXT-uk */
  | "keys";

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

/**
 * One SSE message on `/events`. Payload keys by type:
 * card_filed / card_resolved: `card`; space_changed: `space_id` (and `erased: true` on erase);
 * active_space: `space_id`; engine: `status`; turn_done: `space_id`, `turn_id`; settings: `look`;
 * wheel: `wheel`; site: `space_id`, `site` (a look at one of the project's sites changed what it found);
 * report: `space_id` (Athena arranged that project's report again);
 * routine: `space_id`, `routine` (a routine ran, skipped or changed), and `finds` when that run found
 * something to tell the person;
 * woke: `asleep` (the daemon woke from a span it could not run in, ADR 0051: what it missed and what it
 * checked again; each routine that missed runs is sent again as `routine`);
 * records_changed: `space_id`, `kinds`, `revisions` (revisions were appended to that project's records:
 * once per put, or once per project at the end of a batch such as a routine's run; or, once, the
 * revisions of a source the person forgot were removed, ADR 0045).
 * ADR 0050: `records_changed` and `report` also carry `region` and `region_rev`, the project's revision
 * after the change; a window refuses one older than the revision it drew last (`regions.late`).
 * ADR 0084: twin_changed: `twin_id`; receipt_filed: `space_id`, `receipt`; spend_changed: `space_id`
 * (a project's spend or limits), or none (the cap over every project); memory_changed: `space_id`
 * (the person changed what that project remembers);
 * resync: none (this window missed events: read what it shows again).
 * Each message carries an SSE `id`; a window that reconnects sends the last one it had
 * (`Last-Event-ID`, or `?last_event_id=`) and hears what it missed, or `resync` when that is gone.
 * voice: `voice` (a side's engine, state or download changed), or `live` (ADR 0112: a part of the
 * window's own hearing and speaking did); voice_session: `session` (see VoiceNote);
 * links: nothing more (a connected app was added, signed, used for the first time or revoked: read again).
 * trial: nothing more (an invitation was taken, what is left moved, or it ended: read `/trial` again).
 * friends: nothing more (a friend's Athena came or went: read `/people/friends` again).
 * lab_changed: `space_id`, `lab_rev` (a design moved, or what Athena is on in it did: read it again unless
 * the revision drawn is newer; one that only changed what she is on carries the same revision).
 * buildup_changed: `buildup_id` (its first goals were drafted, or could not be: read it again);
 * `waits` when its paper is written and waits for the signature.
 * standing_changed: nothing more (the computer is kept awake or let go, went on or off mains, or the person
 * answered whether it may be: read `/standing` again).
 * athenas_changed: nothing more (one came, went, or has her films now: read `/athenas` again).
 * both_changed: `space_id` when it is about one project (where its copy on another computer stands, or who
 * is in charge: read `/spaces/{id}/both` again), none when an offer came or went (read `/both/offers`
 * again).
 * renewal: nothing more (where an update of Athena herself stands: read `/renewal` again).
 * making_changed: `space_id`, `making_rev` (read that making again unless the revision drawn is newer).
 * partner: `space_id` (always core), `turn_id`, and `nudge` when it is one to tell the person of: she said
 * something first, or a task handed over to a project ended.
 * page_changed: `space_id`, `page_state`, and `page_n` when a version came into use (what she is doing on
 * the project's page moved, or what stands on it did: read `/spaces/{id}/page` again).
 * fill_changed: `space_id`, `fill_state` (what is being put into the page moved: read it again).
 * consult_changed: `consult_id`, `consult_state` (one of those asked answered, failed or was stopped, or the
 * person took or left what it offered: read it again).
 * journal_changed: nothing more (a page of her journal was written or taken away, or is shown no more or
 * again because something it was made of was forgotten or put back: read `/journal` again).
 * keys: nothing more (a key was saved or removed, or Athena asked for one: read `/keys` again).
 */
export interface AppEvent {
  type: AppEventType;
  /** usage: the readings changed, and what to tell the person, if anything */
  notice?: UsageNotice;
  card?: Card;
  space_id?: string;
  erased?: boolean;
  status?: EngineStatus;
  turn_id?: string;
  /** partner */
  nudge?: NudgePart;
  look?: Look;
  /** on `settings`, beside `look` (ADR 0082) */
  locale?: LocaleView;
  /** on `settings` (ADR 0110) */
  person?: Person;
  wheel?: WheelNote;
  routine?: Routine;
  /** routine: what that run found, when there is something to tell the person */
  finds?: FindsNotice;
  site?: Site;
  /** records_changed: the kinds written */
  kinds?: StoredKind[];
  /**
   * records_changed: how many revisions were appended, or how many a forgotten source's removal took
   * (ADR 0045)
   */
  revisions?: number;
  region?: Region;
  region_rev?: number;
  /** woke: the span the daemon could not run its checks in (ADR 0051) */
  asleep?: AsleepSpan;
  /** ADR 0084 */
  twin_id?: string;
  receipt?: Receipt;
  /** ADR 0069 */
  voice?: VoiceStatus;
  /** ADR 0112: on `voice` */
  live?: LiveStatus;
  /** voice_session: one session's moment */
  session?: VoiceNote;
  /** lab_changed */
  lab_rev?: number;
  /** making_changed */
  making_rev?: number;
  /** buildup_changed */
  buildup_id?: string;
  /** buildup_changed */
  waits?: boolean;
  /** page_changed */
  page_state?: PageState;
  /** page_changed: the version now in use */
  page_n?: number;
  /** fill_changed */
  fill_state?: "running" | "done" | "stopped" | "undone";
  /** consult_changed */
  consult_id?: string;
  consult_state?: ConsultState;
}

// === src/athena/contracts/fill.py
// What goes into a project's page before anybody has written in it.

export type FillPartState = "waiting" | "working" | "filled" | "drafted" | "ask" | "failed" | "stopped";
/** The first values that leave a signed figure not known. */
export interface FillAsk {
  value: string;
  label: string;
  by: ("type" | "file")[];
}
/** What the person said, by the place `OwnSource.at` names ("t3.2"). */
export interface FillSaid {
  at: string;
  /** as they said it */
  words: string;
  /** what she had asked */
  asked?: string;
}
/**
 * What others rely on, or what a file says otherwise than the person: it does not stand on the page before
 * they say so themselves.
 */
export interface FillSure {
  /** "kind:key" */
  record: string;
  field: string;
  says: unknown;
  /** "person", "file:fil_..." */
  origin: string;
  /** the line of the talk, or the place in the file */
  at?: string;
  why: "relied" | "differs";
  /** what the record is called */
  name: string;
  /** what the field is called */
  label: string;
  /** what stands there, when it says something else */
  now?: unknown;
  /** the name of the file */
  file?: string;
}
/** Their answer to one of them. */
export interface FillSureBody {
  record: string;
  field: string;
  origin: string;
  /** it is so: it stands as their word; False: it does not go in, and is asked no more */
  take: boolean;
}

export interface FillPart {
  /** `value`: what holds for the whole project */
  kind: string;
  state: FillPartState;
  lines: number;
  /** of them, how many hold a draft of hers */
  assumed: number;
  /** of them, how many hold something read in a file */
  read?: number;
  reason_code?: Phrase;
}

export interface Fill {
  space_id: string;
  state: "running" | "done" | "stopped" | "undone";
  parts: FillPart[];
  asks: FillAsk[];
  sure?: FillSure[];
  said?: FillSaid[];
  /** why it ended early, or what was not read */
  reason_code?: Phrase;
  change?: number;
  started: string;
  ended?: string;
  cost_usd?: number;
  simulated?: boolean;
}

// === src/athena/contracts/home.py
// Group `home`: everything at one moment, for the page the window opens on (GET /home).

/** What Home lists of each kind at most; the totals beside the lists count all of it. */
export const HOME_WAITS_MAX = 12;
export const HOME_MARKS_MAX = 12;
/** How many days of work `days` goes back, today with them. */
export const HOME_DAYS = 84;
/** How far `next` looks ahead, and how far back `done` goes at most. */
export const HOME_NEXT_DAYS = 7;
export const HOME_BACK_DAYS = 28;
/** What was behind its day and is gone through from Home, one after the other. */
export const HOME_REST_MAX = 40;
/** Her question's options that come along, and the longest title. */
export const HOME_OPTIONS_MAX = 4;
export const HOME_TITLE_MAX = 160;
/** What waits on the person, the most urgent kind first. */
export type HomeWaitKind =
  /** a request or a promise past its due time */
  | "overdue"
  /** what stands on a project's page has its day (`when`) */
  | "day"
  /** an action that may have happened: nobody heard whether it went */
  | "unknown"
  /** a twin's message or note, held for a signature */
  | "draft"
  /** anything else that waits for a signature */
  | "card"
  /** a talk about a new project is over, and its paper waits for the signature */
  | "paper"
  /** a question of hers that is open, in a need or a project, or in the making of an Athena */
  | "ask"
  /** what stands on a project's page is behind its day and still open */
  | "behind"
  /** a routine that goes on only when the person does something (`reason`) */
  | "blocked"
  /** a routine whose newest finished run failed */
  | "failing";
/** What stands on the line of time. The first group is hers, the second the person's own. */
export type HomeMarkKind =
  /** a schedule found something new, or saw a figure change (`n`) */
  | "found"
  /** she answered, or finished a page (`n`: how many answers) */
  | "answered"
  /** a run on a goal of an open-ended project came to its end (`how`) */
  | "worked"
  /** a twin sent something by itself, inside the person's rules (`n`) */
  | "sent"
  /** a routine's run failed, or read nothing */
  | "failed"
  /** she is answering there right now */
  | "answering"
  /** a run on a goal is going */
  | "working"
  /** a routine is running */
  | "looking"
  /** a routine runs next */
  | "looks"
  /** a night's work can begin (`n`: how many goals it would take) */
  | "night"
  /** the person signed it, and it was done */
  | "signed"
  /** an event the project knows begins */
  | "event"
  /** a request or a promise comes due */
  | "due"
  /** what stands on a project's page has its day tomorrow */
  | "day"
  /** a need that was not kept is forgotten */
  | "forgets";
/** How a run on a goal ended: it waits for the signature, it is in, it failed, or it was stopped. */
export type HomeHow = "review" | "done" | "failed" | "stopped";

export interface HomeOption {
  id: string;
  label: string;
}

/**
 * Who asked for something that has a day, or who promised it and to whom: the names the record has, each
 * at most HOME_TITLE_MAX characters. The person themself is "".
 */
export interface HomeOwed {
  by: string;
  /** only of a promise */
  to?: string;
}

/**
 * What one press answers about a record of a page. The window sends `row` as it is, by the way every
 * press on the page goes (POST /spaces/{id}/page/act, `n` 0), so Undo takes it back.
 */
export interface HomeAnswer {
  /** Done; not today; yes or no to what is asked once its day has passed; or one of a few (`label`). */
  says: "done" | "later" | "yes" | "no" | "choice";
  row: PageRow;
  label?: string;
}

/** One of several things that are behind their day, to go through them one after the other. */
export interface HomeRest {
  space_id: string;
  /** "kind:key"; "" where it is sealed */
  ref: string;
  title: string;
  day: string;
  answers?: HomeAnswer[];
  sealed?: boolean;
}

/** One thing that waits on the person. What it is stands in `kind`; the window words it. */
export interface HomeWait {
  kind: HomeWaitKind;
  space_id: string;
  /**
   * The card, receipt, build-up, turn, record or routine it is about; of what stands on a page the first
   * record, "kind:key". "" where it is sealed, and where it is about several projects; of a making its
   * project.
   */
  ref: string;
  /**
   * Its own name, at most HOME_TITLE_MAX characters: a card's label, her question, what was asked or
   * promised, a routine's name. Never a message's body.
   */
  title: string;
  /** the same in the app's language, where the app wrote it */
  title_code?: Phrase;
  /** when it began to wait: filed, asked, due or run */
  since?: string;
  /**
   * The day it was due, YYYY-MM-DD, where only a day was given: `since` is then the end of that day, which
   * is the next one's midnight.
   */
  day?: string;
  /** of what is overdue */
  owed?: HomeOwed;
  /** how many, where several are told as one */
  n?: number;
  /**
   * Of a day on a page: it is today, it is tomorrow (told from the evening on), or it comes later and what
   * it needs begins now.
   */
  when?: "today" | "tomorrow" | "near";
  /** She put that day there herself and the person has not touched it: it is told as hers, never as due. */
  drafted?: boolean;
  /** The page keeps something from somebody: there is something, and what it is stands on the page alone. */
  sealed?: boolean;
  /** of the thing in `title` */
  answers?: HomeAnswer[];
  /**
   * What is behind in several projects told as one: how many projects, and the things, the newest day
   * first, at most HOME_REST_MAX.
   */
  spaces?: number;
  rest?: HomeRest[];
  /** why a routine is blocked, so the window can say where to end it */
  reason?: SkipReason;
  /** signing it tries a second time: it may have happened already */
  tried?: boolean;
  /** the options of her question, at most HOME_OPTIONS_MAX */
  options?: HomeOption[];
  /**
   * Her question's own id, for kind `ask`: what a pick names, `{ask: option}` in a turn's `answers`. There
   * only where a pick is taken, which is in a need: in a project kept from one the answer is words.
   */
  ask?: string;
}

/**
 * What the schedules of one project found or saw change, and nobody has looked at. It is news and waits
 * on nobody, so no number of what waits counts it.
 */
export interface HomeFind {
  space_id: string;
  n: number;
  /** when the newest of it came */
  at: string;
}

/** One thing on the line of time: it happened, it is going on, or it comes. */
export interface HomeMark {
  kind: HomeMarkKind;
  space_id: string;
  /** when it ended, began, or comes: in `next` never before the view's own `at` */
  at: string;
  /**
   * The day of an event or of what comes due, YYYY-MM-DD, where only a day was given and no hour: `at` is
   * then the day's beginning for an event, and its end for what comes due.
   */
  day?: string;
  /**
   * As HomeWait's: a routine's name, a twin's, a goal, what was asked, what was signed, a need's name for
   * what she answers there. "" where a connected app asked: its words are not the person's.
   */
  title: string;
  /**
   * What came of it, in its own words: how her answer begins, or what was found and its figure. Omitted
   * where nothing says it. Of an answer never a draft, a quoted message, an address or a key.
   */
  came?: string;
  /** of what comes due */
  owed?: HomeOwed;
  /** of a day on a page: the first record, "kind:key" */
  ref?: string;
  /** as HomeWait's: `title` is then "" */
  sealed?: boolean;
  /** as HomeWait's */
  drafted?: boolean;
  title_code?: Phrase;
  n?: number;
  how?: HomeHow;
  /** a night's work, not something the person started */
  night?: boolean;
}

/**
 * How much was done in each project on each day: what was said, kept, run and signed there.
 *
 * What the person does with her counts each time: every message and every answer, every run on a goal, every
 * signature, every step in a Think lab, and what is kept, once for each minute something was kept in (a list
 * of twenty lines is one piece of work). What goes on without the person counts once on each day it did
 * something: a schedule by the pages it kept something from, a connected app by its questions, and each of a
 * twin, a routine, an agent and Athena herself by what it sent or read out in the world. So a schedule that
 * finds something every hour weighs less than one message and its answer, and never hides a day's work. In a
 * folder she looks after each minute counts in which a version was made or a file was changed (ADR 0189).
 */
export interface HomeDays {
  /** the last day, YYYY-MM-DD on this computer's clock; HOME_DAYS of them, this one with them */
  until: string;
  /**
   * By project: `[days before until, how much]`, the oldest first. A day without anything is left out, and
   * so is a project without a day. Core is "".
   */
  spaces: Record<string, number[][]>;
}

/**
 * GET /home?since=<ISO 8601>&seen=<ISO 8601>: everything at one moment, read together.
 *
 * `since` is the moment `done` goes back to; omitted, the beginning of this day. `seen` is the last moment
 * the person was here, as the window knows it, and `news` counts what came after it: a window shows half a
 * day also to who was away for an hour. Needs that are not kept yet are in it like projects.
 *
 * `done` and `next` list HOME_MARKS_MAX. Where there is more, each kind has its turn: the first of each, in
 * the order of time, then the second of each, and so on; so twenty schedules do not hide tomorrow's one
 * event. What is listed stands in the order of time.
 */
export interface HomeView {
  at: string;
  /** what `done` goes back to: as asked, at most HOME_BACK_DAYS before `at` */
  since: string;
  /**
   * The most urgent first, over all projects: what is late, what has its day, what may have happened, what
   * waits for a yes, her questions, what is behind on a page, what stands still; of each what waits longest
   * first, then the second of each, and so on. The daemon ranks and a window never does it again.
   */
  waits: HomeWait[];
  waits_total: number;
  /**
   * By space, how much waits there, listed or not: together `waits_total`, which counts what is behind in
   * several projects once for each of them. "" is outside every project.
   */
  waits_in: Record<string, number>;
  /** the newest first; all of it, one for each project that has any */
  finds: HomeFind[];
  /** newest first */
  done: HomeMark[];
  done_total: number;
  /** By project, how much of `done` is hers and came after `seen`, listed or not. Empty without `seen`. */
  news: Record<string, number>;
  /** the newest first; all of it */
  going: HomeMark[];
  /** the soonest first */
  next: HomeMark[];
  next_total: number;
  days: HomeDays;
  /** when the first of all this began; omitted while there is nothing */
  first?: string;
}

// === src/athena/contracts/keys.py
// Group `platform`: a key goes in through a masked field of ours, is checked at its provider and sealed (ADR
// NEXT-uk). No shape here ever carries a key back, nor any part of one.

/**
 * `model`: Athena's own calls run on it (ADR 0033). `admin`: it reads what a whole organisation spent
 * (ADR 0071); Meta has no such report.
 */
export type KeyKind = "model" | "admin";
/** What its provider said to a key: it works, it was refused, or nobody could say. */
export type KeyCheck = "works" | "refused" | "unchecked";
/**
 * Why nobody could say: no answer that can be used came, local-only is on, or the answer said neither yes nor
 * no.
 */
export type KeyUnchecked = "no_answer" | "local_only" | "unclear";
/** The one host a provider's key is sent to for its check, over https. The field names it. */
export const KEY_HOSTS: Record<KeyProvider, string> = {
  meta: "api.meta.ai",
  anthropic: "api.anthropic.com",
  openai: "api.openai.com",
};
/**
 * What a provider's key looks like, for one pasted where words go. Read by Python and by the window alike,
 * each after the start or a character no key has. Meta's is from its Llama API and unverified for this one.
 * OpenAI's asks for a capital, a digit and an unbroken run besides: "sk-" also begins ordinary names.
 */
export const KEY_SHAPES: Record<KeyProvider, string> = {
  anthropic: "sk-ant-[A-Za-z0-9_-]{16,}",
  openai: "sk-(?!ant-)(?=[A-Za-z0-9_-]*[0-9])(?=[A-Za-z0-9_-]*[A-Z])(?:[A-Za-z0-9_-]{40,}|(?=[A-Za-z0-9_-]*[A-Za-z0-9]{16})[A-Za-z0-9_-]{20,})",
  meta: "LLM\\|[0-9]{6,}\\|[A-Za-z0-9_-]{16,}",
};
/** How an admin key begins; a key that begins otherwise is a model key. */
export const KEY_ADMIN_STARTS = ["sk-ant-admin", "sk-ant-api01-", "sk-admin-"];

/** Which key: whose, and what for. */
export interface KeyRef {
  provider: KeyProvider;
  kind: KeyKind;
}

/** One key Athena could have, there or not. What it is for stands beside it; the key never does. */
export interface KeyRow extends KeyRef {
  source: KeySource;
  /** the environment's name for it, which wins over a saved one */
  variable: string;
  /** when it was sealed here, where that is known */
  saved?: string;
  /** its provider said that it works, when it was saved */
  checked?: boolean;
  /** model: what she runs on now, when that is on this key */
  engine?: EngineId;
  /** model: how many projects run on it by a choice of their own */
  projects?: number;
  /** model: Athena's own calls this month on it, est. */
  spent_usd?: number;
  /** admin: what the provider says the whole organisation spent */
  real?: UsageRealCost;
}

/** GET /keys. */
export interface KeyList {
  keys: KeyRow[];
  /** the operating system seals what is saved; else a file only the owner may read */
  sealed: boolean;
  local_only: boolean;
  /** Athena asked for this one, and the person has not answered yet */
  asked?: KeyRef;
  /** a sample world: a stand-in answers for the providers */
  simulated?: boolean;
}

/** POST /keys/{kind}/{provider}: the key itself. It is checked first and sealed only when it works. */
export interface KeyBody {
  key: string;
}

/**
 * What came of it. A refused key is kept nowhere. One that nobody could check is held in the daemon's
 * memory for a few minutes under `held`, which POST /keys/keep takes to seal it all the same.
 */
export interface KeyTried extends KeyRef {
  check: KeyCheck;
  kept: boolean;
  /** unchecked */
  why?: KeyUnchecked;
  held?: string;
  simulated?: boolean;
}

/** POST /keys/keep: seal the one that could not be checked. */
export interface KeyKeepBody {
  held: string;
}

// === src/athena/contracts/lab.py
// Group `projects`: Think lab, where a person designs something large from an empty page (ADR 0101).

// --- Think lab (ADR 0101, docs/features/think-lab.md) -------------------------------------------------
// The design is areas that hold points. It moves only by a short list of changes, checked one by one at one
// door (`lab/changes.py`); nothing is ever deleted. An option of a question, an idea, a draft and a way out
// of a clash all carry the same list, so a pick changes the canvas at once and no model has to be waited for.

/** what the person begins with */
export const LAB_SENTENCE_MAX = 600;
export const LAB_AREA_NAME_MAX = 30;
export const LAB_POINT_NAME_MAX = 44;
/** a point's text, an idea's, a why */
export const LAB_TEXT_MAX = 600;
// the area of the person's thoughts that belong nowhere yet: only their own hand puts anything in it
export const LAB_LOOSE = "a_loose";
/** what the person writes by hand as a point's text, or as what an area is about */
export const LAB_OWN_TEXT_MAX = 2000;
/** what the person says at once */
export const LAB_WORDS_MAX = 2000;
/** things she asks for in one turn */
export const LAB_WANTS_MAX = 4;
/** where one reply of hers leads: one for each sentence */
export const LAB_STEPS_MAX = 3;
/** changes one answer of a model may hold */
export const LAB_CHANGES_MAX = 40;
export const LAB_AREAS_MAX = 30;
/** of the sentence the cards stand under */
export const LAB_PARTS_MIN = 2;
export const LAB_PARTS_MAX = 7;
export const LAB_POINTS_MAX = 4000;
export const LAB_NEXT_MAX = 12;
/** what each part of a place should have, by name */
export const LAB_EACH_MAX = 12;
export const LAB_EACH_NAME_MAX = 30;
/** px a branch of the map is moved at most, either way */
export const LAB_SPOT_MAX = 200_000;
/** `draft`: Athena's, until the person keeps it or an answer settles it; `out`: taken out, never deleted. */
export type LabState = "draft" | "kept" | "out";
/** Who a point comes from: the person's words or answer, Athena's draft or idea, or a page she read. */
export type LabOrigin = "person" | "athena" | "page";
export type LabIdeaState = "open" | "taken" | "refused";
/**
 * `clash`: something kept no longer fits; `order`: put the cards under one sentence; `look`: how it looks,
 * its options may show pictures; `tool`: a tool she has not got would help here.
 */
export type LabAskKind = "choice" | "clash" | "order" | "look" | "tool";
/**
 * What a round came from. `page`: found on the web, so it lands as drafts only; `hand`: changed by the person
 * themselves where it stands, without a model; `again`: what was just taken back stands again; `offer`: the
 * person took or left parts of what she would change.
 * `put`: what they said, put on the map after she answered it; it is taken back with those words.
 */
export type LabSourceOf =
  | "answer"
  | "words"
  | "put"
  | "hand"
  | "draft"
  | "idea"
  | "keep"
  | "undo"
  | "again"
  | "page"
  | "offer";
/**
 * One decision to read, a branch with what hangs on it, or all of it from afar. `above`: all of the design at
 * once, seen from above, with these lit; `into`: the first of them stands in the middle, its parts around it.
 */
export type LabNear = "near" | "area" | "whole" | "above" | "into";
/** `shaken`: kept, and it rested on something that was taken out. */
export type LabWhat = "new" | "changed" | "kept" | "out" | "clash" | "shaken";
/**
 * `map`: she puts on the map what they said; `sheet`: she writes the design on one page; `beside`: she reads
 * where the decisions of the tool beside it stand on the map; `reach`: she goes through all of it for what
 * something new would touch.
 */
export type LabDoingWhat =
  | "asks"
  | "drafts"
  | "words"
  | "map"
  | "reach"
  | "sheet"
  | "beside"
  | "lookup"
  | "picture";
/**
 * What something new does to a point that is there. `clash`: both cannot stand as they are; `changes`: it has
 * to be made anew or added to; `again`: it may still hold, somebody has to look; `helps`: it gets better.
 */
export type LabHitHow = "clash" | "changes" | "again" | "helps";
/**
 * What a part of the page holds: what holds now and why, the sums that decide, what nobody has looked at yet,
 * what comes next with its day, what would show that this way is wrong, what is not decided, anything else.
 */
export type LabSheetKind = "decided" | "sums" | "checks" | "steps" | "wrong" | "open" | "more";
export type LabToolName = "pictures" | "search";
/** How a decision stands in the tool the thing is built with. `proven`: the thing itself shows it. */
export type LabFactState = "open" | "proposed" | "decided" | "locked" | "proven" | "blocked";
/**
 * How it and its places on the map stand to each other. Known by itself: `theirs`, `ours`, `both` moved since
 * they were last compared; `new`: never compared; `open`: nothing is said there yet. Read by her: `same`,
 * `differs`, `missing` on the map. Said by the person: `apart`, it needs no place.
 */
export type LabFactIs =
  | "same"
  | "theirs"
  | "ours"
  | "both"
  | "new"
  | "open"
  | "differs"
  | "missing"
  | "apart";

/** A page a point was read from. */
export interface LabSource {
  url: string;
  title: string;
}

// One change to the design. Ids are short names (`a_fights`, `p_mercy`); an id a change of the same list adds
// may be used by the ones after it. The daemon gives another id where one is taken.

export interface LabAreaAdd {
  do: "area_add";
  id: string;
  /** at most LAB_AREA_NAME_MAX */
  name: string;
  /** what it answers, a few words; by hand all the person wrote */
  about: string;
  /** an area it stands with once the cards are ordered */
  beside?: string;
  /** what a picture of it would show: one plain scene, no writing in it */
  draw?: string;
  /** see LabArea */
  each?: string[];
}

export interface LabAreaChange {
  do: "area_change";
  id: string;
  name?: string;
  about?: string;
  draw?: string;
  each?: string[];
}

/** Its points go out with it. */
export interface LabAreaOut {
  do: "area_out";
  id: string;
  why: string;
}

/** One figure of what the person told: a number, a day, or neither while nobody knows it. */
export interface LabFigure {
  key: string;
  n?: number;
  /** "EUR a month" */
  unit?: string;
  /** YYYY-MM-DD */
  day?: string;
}

/** A sum over the figures of a design (`lab/sums.py`). What it comes to is never kept. */
export interface LabSum {
  /** "p_lease.rent * 12 + p_fit.price" */
  rule: string;
  unit?: string;
  /** a rule too: what it may come to at most */
  most?: string;
  least?: string;
}

/** What a sum comes to now. Neither `n` nor `day`: it cannot be known yet. */
export interface LabWorked {
  n?: number;
  day?: string;
  /** how far it is from its limit, either way */
  gap?: number;
  /** with `gap`: whether it is on the wrong side of it */
  breaks?: boolean;
  /** what nobody knows of it; with `n`, that is left out of the sum */
  missing?: string[];
}

export interface LabPointAdd {
  do: "point_add";
  id: string;
  area: string;
  /** what the canvas shows, at most LAB_POINT_NAME_MAX */
  name: string;
  /** what it decides, one or two sentences */
  text: string;
  /** the point it is a part of; it stands in that one's area */
  under?: string;
  /** see LabPoint */
  open?: boolean;
  each?: string[];
  /** see LabPoint */
  without?: string[];
  /** a named group within a large area */
  group?: string;
  /** how the known example does it, when this is done differently or taken over */
  like?: string;
  sources?: LabSource[];
  /** something the person told, which nobody decided */
  fact?: boolean;
  figures?: LabFigure[];
  sum?: LabSum;
}

export interface LabPointChange {
  do: "point_change";
  id: string;
  name?: string;
  text?: string;
  open?: boolean;
  each?: string[];
  /** see LabPoint */
  without?: string[];
  group?: string;
  like?: string;
  /** hers, on a kept point: what the person changed that makes its words untrue */
  follows?: string;
  fact?: boolean;
  /** those with a new value; the others stay */
  figures?: LabFigure[];
  sum?: LabSum;
}

/** With all that is under it. */
export interface LabPointMove {
  do: "point_move";
  id: string;
  area: string;
  /** the point it becomes a part of; omitted: right in the area */
  under?: string;
}

export interface LabPointOut {
  do: "point_out";
  id: string;
  why: string;
  /** hers, on a kept point: what the person took out that it was only there for */
  follows?: string;
}

/** The person looked at it: it still holds, whatever changed under it. */
export interface LabHold {
  do: "hold";
  id: string;
}

/** `point` rests on `on`. On a tie that is there it brings a new reason. */
export interface LabLinkAdd {
  do: "link";
  point: string;
  on: string;
  why: string;
}

export interface LabLinkOut {
  do: "unlink";
  point: string;
  on: string;
}

/** One way out of a clash, an option of the question that follows it. */
export interface LabWay {
  id: string;
  label: string;
  says: string;
  changes: LabChange[];
}

export interface LabClashAdd {
  do: "clash";
  /** a point */
  a: string;
  /** the point it no longer fits */
  b: string;
  /** one sentence */
  why: string;
  /** the question that settles it */
  ask?: string;
  ways?: LabWay[];
}

/** An open clash that was settled without its question: the two hold together as they are now. */
export interface LabClashOver {
  do: "clash_over";
  id: string;
  /** one sentence: what settled it */
  why: string;
}

/** A part of the project's sentence, the head of a column of areas. */
export interface LabPart {
  words: string;
  areas: string[];
}

/** The cards under one sentence; `under` stands below every column, for what runs through all of it. */
export interface LabOrderSet {
  do: "order";
  sentence: LabPart[];
  under: string[];
}

export interface LabLookSet {
  do: "look";
  /** how it looks, in words a picture can be drawn from */
  words: string;
}

export type LabChange = LabAreaAdd | LabAreaChange | LabAreaOut | LabPointAdd | LabPointChange | LabPointMove | LabPointOut | LabHold | LabLinkAdd | LabLinkOut | LabClashAdd | LabClashOver | LabOrderSet | LabLookSet;

export interface LabArea {
  id: string;
  name: string;
  about: string;
  state: LabState;
  /** 0 to HUE_MAX: tells areas apart and means nothing else */
  hue: number;
  /** what each thing right in it should have, by name: one that lacks it shows */
  each?: string[];
  picture?: PictureRef;
}

export interface LabPoint {
  id: string;
  area: string;
  name: string;
  text: string;
  state: LabState;
  origin: LabOrigin;
  /** the design's revision when its words last changed */
  at_rev: number;
  /** the point it is a part of, in the same area; omitted: right in the area */
  under?: string;
  /** not decided: its text says what about, and only the person can */
  open?: boolean;
  each?: string[];
  /** what the others beside it should have and it does not need */
  without?: string[];
  group?: string;
  like?: string;
  sources?: LabSource[];
  fact?: boolean;
  figures?: LabFigure[];
  sum?: LabSum;
  /** with `sum` */
  worked?: LabWorked;
}

export interface LabLink {
  point: string;
  on: string;
  why: string;
}

export interface LabClash {
  id: string;
  a: string;
  b: string;
  why: string;
}

/** Something only the person can decide, and what cannot go on before they did. */
export interface LabWait {
  id: string;
  /** its own parts and what rests on it or on them, near and far */
  waits: string[];
}

/** What a point should have as the ones beside it, and nobody wrote. */
export interface LabLack {
  id: string;
  names: string[];
}

/** A point or an area taken out: named, so it can be asked back. */
export interface LabOut {
  id: string;
  name: string;
  why: string;
}

export interface LabOrder {
  sentence: LabPart[];
  under: string[];
}

/** Something this project could do differently. No part of the design until the person takes it. */
export interface LabIdea {
  id: string;
  name: string;
  text: string;
  state: LabIdeaState;
  changes: LabChange[];
  /** the points it would change */
  touches: string[];
}

export interface LabOption {
  id: string;
  label: string;
  /** what it means for the project */
  says: string;
  /** what a pick does, at once */
  changes: LabChange[];
  /** the points a pick would change */
  touches: string[];
  /** a look: what its picture shows */
  draw?: string;
  /** once it is drawn */
  picture?: PictureRef;
  /** of a `tool` question: a pick also opens that tool's place in Settings */
  opens?: LabToolName;
}

/** One question. The first of `Lab.asks` is the one to show; the others are ready behind it. */
export interface LabAsk {
  id: string;
  kind: LabAskKind;
  ask: string;
  why: string;
  options: LabOption[];
  /** the points any of its options would change */
  touches: string[];
  /** the design it was written for */
  basis_rev: number;
  /** the option she would take */
  advise?: string;
  because?: string;
  /** the clash it settles */
  clash?: string;
  /** the person asked to decide this and waits for it; omitted on any other */
  asked_for?: boolean;
}

export interface LabWords {
  name: string;
  text: string;
}

export interface LabChanged {
  /** a point, an area or an idea */
  id: string;
  what: LabWhat;
  /** what a changed or taken out point said before; only in the list of rounds */
  was?: LabWords;
}

/** What something new she offers would do to a point that is there. */
export interface LabHit {
  id: string;
  how: LabHitHow;
  why: string;
}

/** The smallest thing of an offer one can say yes or no to on its own. */
export interface LabOfferPart {
  id: string;
  changes: LabChange[];
  /** what taking it does, after what it needs */
  changed: LabChanged[];
  /** parts taken with it; left, it goes with them */
  needs?: string[];
  /** the idea of hers it takes in */
  idea?: string;
  /** one, when the part is the tie or the clash that stands for it */
  hits?: LabHit[];
}

/**
 * What she would change, kept beside the design until the person takes or leaves each part. One at a
 * time.
 */
export interface LabOffer {
  id: string;
  /** ISO 8601 UTC */
  at: string;
  /** they said something, or it is of her own accord */
  why: "words" | "own";
  /** the person's words it answers */
  said?: string;
  reply?: string;
  /** what it comes to for the whole design, once she has gone through all of it */
  says?: string;
  /** what only the person can answer before they take it */
  ask?: string;
  /** each after those it needs */
  parts: LabOfferPart[];
  basis_rev: number;
}

/**
 * Where the map goes while one sentence of her reply is read: the first step with the first sentence, and
 * so on. No ids and `whole` or `above`: all of it; no ids otherwise: it is about nothing on the map.
 */
export interface LabStep {
  ids: string[];
  near: LabNear;
}

/** A sum that comes out otherwise after a round. */
export interface LabReworked {
  id: string;
  was: LabWorked;
  now: LabWorked;
}

/** Two points that did not fit together and do now. */
export interface LabEnded {
  a: string;
  b: string;
  /** what settled it */
  why: string;
}

/** One step of the design. Rounds are only ever added; taking one back is a round too. */
export interface LabRound {
  id: string;
  n: number;
  /** ISO 8601 UTC */
  at: string;
  source: LabSourceOf;
  changed: LabChanged[];
  /** the question, as asked */
  ask?: string;
  /** the option's label */
  answer?: string;
  /** the person's own words */
  said?: string;
  /** the idea's name, when the round took one or refused it */
  idea?: string;
  /** with `idea` */
  taken?: boolean;
  /** Athena's */
  reply?: string;
  /** what she asked for, at most LAB_WANTS_MAX; `reply` ends with them */
  wants?: string[];
  /** with `reply`, at most LAB_STEPS_MAX; omitted when it shows nothing */
  steps?: LabStep[];
  /** the sums it made come out otherwise */
  worked?: LabReworked[];
  /** the clashes she found settled */
  ended?: LabEnded[];
  /** of a `page` round: what was searched for */
  looked_up?: string;
  /** changes that did not fit and were left out; omitted when none */
  dropped?: number;
  /** of an `offer` round: how many parts they took, and how many they left */
  took?: number;
  left?: number;
  /** parts of her offer that no longer fit after this round, by name */
  overtook?: string[];
  /** undo: the round it took back, every later one went with it; again: that undo */
  of?: string;
  taken_back?: boolean;
}

/** Something Athena is on now. */
export interface LabDoing {
  id: string;
  what: LabDoingWhat;
  since: string;
  /** an area's name, or what is looked up */
  about?: string;
}

export interface LabTool {
  on: boolean;
  /** why not, in plain words */
  why?: string;
  why_code?: Phrase;
}

export interface LabTools {
  pictures: LabTool;
  search: LabTool;
}

/** The last thing she was on did not work. The design is untouched; POST /labs/{id}/think tries again. */
export interface LabTrouble {
  what: LabDoingWhat;
  reason: string;
  reason_code?: Phrase;
}

export interface LabSheetPart {
  kind: LabSheetKind;
  /** its heading, in the person's language */
  name: string;
  lines: string[];
}

/** The design on one page, to act on: written when the person asks for it, and kept as it was written. */
export interface LabSheet {
  /** ISO 8601 UTC */
  at: string;
  /** what it all comes to, in a few sentences */
  first: string;
  parts: LabSheetPart[];
  /** the design has changed since */
  behind: boolean;
}

/**
 * Why she prepares nothing for now although nothing failed: a plan or a budget is running low. Answers
 * and the person's own words still work; she goes on by herself after the next round once there is room.
 */
export interface LabHeld {
  reason: string;
  reason_code?: Phrase;
}

/** One decision of the tool beside the design. Its words are as they stand there. */
export interface LabFact {
  key: string;
  name: string;
  area: string;
  asks: string;
  /** empty while it is open */
  words: string;
  state: LabFactState;
  /** checks of the thing itself that do not pass */
  fails?: string[];
  /** where it stands on the map */
  points: string[];
  stands: LabFactIs;
  /** what it said when they were last compared, when it says something else now */
  was?: string;
  /** what differs, in her words */
  says?: string;
  /** what it would say, were the map right */
  words_here?: string;
}

/**
 * The tool the thing is built with, kept in step with the design. Nothing is written over on either side:
 * what moved there is brought here by Athena, what moved here goes there as a proposal.
 */
export interface LabBeside {
  tool: string;
  address: string;
  game: string;
  title: string;
  /** when it was last read */
  at: string;
  /** it did not answer when it was asked last; `facts` are of `at` */
  trouble?: string;
  trouble_code?: Phrase;
  facts: LabFact[];
}

export interface LabGame {
  id: string;
  title: string;
}

export interface LabGames {
  address: string;
  games: LabGame[];
}

/** `games`: what stands at `address`, answers LabGames; `bring` answers LabMoved, all others the lab. */
export interface LabBesideBody {
  do: "games" | "connect" | "leave" | "look" | "compare" | "fits" | "bring" | "propose";
  address?: string;
  game?: string;
  /** of `fits`; one of `bring` and `propose` */
  keys?: string[];
  /** of `propose` */
  words?: string;
}

/** One design as it stands, without what was taken out. `rev` grows with everything here. */
export interface Lab {
  space_id: string;
  name: string;
  sentence: string;
  rev: number;
  /** in the order they came */
  areas: LabArea[];
  /** in the order they came */
  points: LabPoint[];
  links: LabLink[];
  clashes: LabClash[];
  /** open ones */
  ideas: LabIdea[];
  out: LabOut[];
  /** open points, the one most waits for first; at most LAB_NEXT_MAX */
  next: LabWait[];
  lacks: LabLack[];
  asks: LabAsk[];
  doing: LabDoing[];
  /** how many there are */
  rounds: number;
  tools: LabTools;
  order?: LabOrder;
  look?: string;
  /** the round with her last words, which wait for an answer when it has `wants` */
  turn?: LabRound;
  /** the person's newest round that stands, what "Take it back" takes */
  last?: LabRound;
  trouble?: LabTrouble;
  held?: LabHeld;
  /** left out: `do` */
  way?: ChangeWay;
  offer?: LabOffer;
  sheet?: LabSheet;
  beside?: LabBeside;
}

export interface LabSummary {
  space_id: string;
  name: string;
  sentence: string;
  areas: number;
  points: number;
  updated: string;
}

export interface LabList {
  labs: LabSummary[];
}

export interface LabNew {
  sentence: string;
}

/** An option, or `skip`: not now. She does not ask a skipped question again in the same words. */
export interface LabAnswerBody {
  ask_id: string;
  option_id?: string;
  skip?: boolean;
}

export interface LabSayBody {
  text: string;
  /** the points or areas pointed at */
  about?: string[];
  /** an answer in the person's own words to that question */
  ask_id?: string;
  /** of that question: picked first, and the words are what they say beside it */
  option_id?: string;
  /** what they change is offered this time, also where she does things at once */
  first?: boolean;
}

/** What the person changed by hand: the same list of changes as an option's, checked at the same door. */
export interface LabHandBody {
  changes: LabChange[];
}

/** Drafts to keep, or to leave out. An area's id means all of its drafts. */
export interface LabKeepBody {
  ids: string[];
  keep: boolean;
}

export interface LabIdeaBody {
  take: boolean;
}

/** How far the person moved a branch from where the map puts it, in px at 100 %, with all under it. */
export interface LabOff {
  id: string;
  /** from -LAB_SPOT_MAX to LAB_SPOT_MAX, and so is y */
  x: number;
  y: number;
}

/** What is unfolded of one branch, where that differs from the depth of the whole map. */
export interface LabShown {
  id: string;
  /** nothing, the few that carry it, all that hangs right on it */
  shows: 0 | 1 | 2;
}

export interface LabSide {
  /** an area */
  id: string;
  /** in a window that is read from the left */
  side: "right" | "left";
}

/**
 * How the design's map was left. No part of the design: no round, no revision, and no undo here. A PUT
 * takes the place of all of it.
 */
export interface LabPlaces {
  offs: LabOff[];
  /** what carries it, the main decisions, everything */
  depth: 1 | 2 | 3;
  own: LabShown[];
  /** an area stays on its side when others grow */
  sides: LabSide[];
}

export interface LabWayBody {
  way: ChangeWay;
}

/**
 * Parts of the offer that waits. What a part taken needs is taken with it, and what needs a part left is
 * left with it. One round, also when nothing was taken.
 */
export interface LabOfferBody {
  take: string[];
  leave: string[];
}

export interface LabMoved {
  lab: Lab;
  round: LabRound;
}

export interface LabRounds {
  /** newest first */
  rounds: LabRound[];
}

// === src/athena/contracts/makings.py
// Group `projects`: an Athena of one's own, made by talking (ADR 0192): the recipe, one making of it.

/**
 * The one switch of it all (ADR 0192). Off, nothing in the app leads to a making and its limits stand in
 * no list of settings; what was made already goes on working. Its own code and tests do not look at it.
 */
export const MAKING_OPEN = false;

export const RECIPE_FORMAT = "athena-recipe/1";
/** who she is, in the person's words */
export const MAKING_WHO_MAX = 300;
/** what the person says at once */
export const MAKING_WORDS_MAX = 1000;
/** bytes of a picture the person brings */
export const MAKING_UPLOAD_MAX = 20_000_000;
/** The steps a recipe may name, and there are no others. */
export type RecipeStep = "talk" | "rounds" | "alive" | "day" | "finish";
export type RecipeKind = "athena";
export type MakingStep = "talk" | "rounds" | "alive" | "day" | "finish" | "done";
/** What is decided one by one, each out of its list. The person's own words (`who`) are apart. */
export type MakingField = "matter" | "colour" | "pose" | "crop" | "face" | "eyes" | "heart";
/**
 * Why she cannot come alive from a picture: it is too bright, she runs over its edge, she is one lit surface
 * instead of pieces, there are too few pieces, or no eyes and mouth were found.
 */
export type MakingWhyNot = "bright" | "edge" | "surface" | "sparse" | "face";
/**
 * `pictures`: a round. `lids`: the same picture with closed eyes and an open mouth, which tells where
 * they are.
 */
export type MakingDoingWhat = "talk" | "pictures" | "lids";
/** Who draws: the person's ChatGPT plan through Codex, their own OpenAI key, nobody (they bring pictures). */
export type MakingDrawer = "codex" | "openai" | "scripted" | "none";

export interface Recipe {
  id: RecipeId;
  kind: RecipeKind;
  version: number;
  steps: RecipeStep[];
}

/** GET /recipes. */
export interface RecipeList {
  recipes: Recipe[];
  /** as a making that begins now would find it */
  draws: MakingDraws;
}

/** What is decided so far; the rest is omitted, and Athena picks it when a round is drawn. */
export interface MakingChosen {
  matter?: AthenaMatter;
  colour?: AthenaColour;
  pose?: AthenaPose;
  crop?: AthenaCrop;
  face?: AthenaFace;
  eyes?: AthenaEyes;
  heart?: AthenaHeart;
}

export interface MakingOption {
  /** one of the field's list, or `any`: Athena decides, and the field stays open */
  value: string;
  label: string;
  label_code?: Phrase;
  says?: string;
  says_code?: Phrase;
}

/** What Athena asks now. Words of the person's answer it as well as an option does. */
export interface MakingAsk {
  /** a field of the talk, `who`, `draw`, `round`, `alive`, `day` or `name` */
  id: string;
  text: string;
  text_code?: Phrase;
  /** what an option decides; omitted when she asks for words */
  field?: MakingField;
  options: MakingOption[];
  /** the value she would take */
  advise?: string;
}

/** One picture of a round. `fits` is there once a window has looked at it. */
export interface MakingPicture {
  picture: PictureRef;
  /** what it was drawn with; empty for one the person brought */
  chosen: MakingChosen;
  /** the person brought it */
  own?: boolean;
  fits?: boolean;
  why_not?: MakingWhyNot;
}

export interface MakingRound {
  n: number;
  /** ISO 8601 UTC */
  at: string;
  pictures: MakingPicture[];
  /** what the person said was to be different */
  wish?: string;
  /** the picture_id this round began from */
  like?: string;
  /** pictures that could not be drawn */
  missing?: number;
  /** what it cost, when it was billed */
  usd?: number;
}

export interface MakingKept {
  picture_id: string;
  /**
   * The hidden second picture, once it is there: the same with closed eyes and an open mouth. She cannot
   * come alive without it, since eyes found in one picture alone were sure and wrong for some.
   */
  lids?: PictureRef;
}

export interface MakingSaid {
  by: "you" | "athena";
  text: string;
  /** a line she says by rule; never on the person's words or a model's */
  text_code?: Phrase;
  at: string;
}

export interface MakingDoing {
  what: MakingDoingWhat;
  since: string;
  /** pictures: how many are there already */
  n?: number;
  /** pictures: how many there will be */
  of?: number;
  /** pictures: what those not there yet are drawn with */
  trying?: MakingChosen[];
}

/** Who draws, and what the next round takes. `why`: why nobody does; own pictures always work. */
export interface MakingDraws {
  by: MakingDrawer;
  /** of the next round */
  pictures: number;
  /** pictures this making may still draw */
  left: number;
  /** what the next round costs at most, on a key */
  usd?: number;
  /** the same for the second picture, which is drawn when one is kept */
  usd_second?: number;
  why?: string;
  why_code?: Phrase;
}

export interface MakingTrouble {
  what: MakingDoingWhat;
  reason: string;
  reason_code?: Phrase;
}

/** One Athena being made, a project of its own. `rev` grows with everything here. */
export interface Making {
  space_id: string;
  recipe: RecipeId;
  version: number;
  rev: number;
  step: MakingStep;
  chosen: MakingChosen;
  rounds: MakingRound[];
  /** oldest first, the last forty */
  said: MakingSaid[];
  draws: MakingDraws;
  /** the drawing words as they stand, for a drawing program elsewhere */
  words: string;
  /** the same for the second picture, once one is kept */
  words_lids?: string;
  can_undo: boolean;
  who?: string;
  ask?: MakingAsk;
  doing?: MakingDoing;
  /** She reads what the person said last; true also beside `doing`, since one may talk while she draws. */
  reading?: boolean;
  trouble?: MakingTrouble;
  kept?: MakingKept;
  /** with a form for the day or without; omitted until the person said */
  day?: boolean;
  /** herself, from the moment she is alive */
  card?: AthenaCard;
}

/** POST /makings. `like`: an Athena here or in the catalogue whose answers it begins with. */
export interface MakingNew {
  recipe: RecipeId;
  like?: string;
}

export interface MakingSayBody {
  words: string;
}

export interface MakingChooseBody {
  /** `who` takes `any` alone: anything else about her is said in words */
  field: MakingField | "who";
  value: string;
}

/** Another round. `like`: a picture of this making it is to begin from. */
export interface MakingDrawBody {
  like?: string;
  wish?: string;
}

/** What a window saw in a picture. */
export interface MakingLookedBody {
  picture_id: string;
  fits: boolean;
  why_not?: MakingWhyNot;
}

export interface MakingKeepBody {
  picture_id: string;
}

export interface MakingDayBody {
  want: boolean;
}

export interface MakingFinishBody {
  name: string;
  line?: string;
  /** she is worn from now on */
  wear?: boolean;
}

// === src/athena/contracts/renewal.py
// Group `renewal`: Athena brings herself up to date (ADR 0212).

/**
 * `off`: nobody said yes. `cannot`: this copy of her is not one she can renew (`reason`). `current`: nothing
 * newer. `trying`: the newer version is made ready and tried apart, on a copy of the data. `waiting`: it is
 * ready, and she waits until what works now has ended. `switching`: she ends and starts again. `held`:
 * something stands in the way (`reason`), and she looks again. `failed`: it did not start or did not pass,
 * the version from before runs, and that one is not tried again.
 */
export type RenewalState =
  | "off"
  | "cannot"
  | "current"
  | "trying"
  | "waiting"
  | "switching"
  | "held"
  | "failed";

/** GET /renewal, and what POST answers. */
export interface RenewalView {
  state: RenewalState;
  on: boolean;
  /** The address new versions come from, without anything secret in it: the yes is for this one alone. */
  origin?: string;
  /** the one that runs, as a short commit or a version number */
  version: string;
  /** the newest known, while it is another one */
  newer?: string;
  /** how many versions lie between */
  commits?: number;
  /** their titles, the newest first, at most 20: words of whoever made them */
  what?: string[];
  /** when she last looked */
  looked?: string;
  /** when this version began to run, once she renewed herself */
  since?: string;
  /** the version before it */
  was?: string;
  /** `waiting`: when she stops what still works, and goes on with it afterwards */
  until?: string;
  reason?: string;
  reason_code?: Phrase;
}

/** POST /renewal: one of the two. */
export interface RenewalBody {
  on?: boolean;
  /** with `on` true: the address that was read */
  origin?: string;
  /** look now, and do not wait for the usual hours between two */
  now?: boolean;
}

// === src/athena/contracts/replay.py
// Group `engines`: the examples the person judged, and engines set side by side on them.

// --- replay before switching (ADRs 0053-0055) -------------------------------------------------------

/** a project's judged examples kept, newest first (ADR 0053) */
export const EXAMPLES_MAX = 500;

/** a mission's held draft, or a rehearsal's draft */
export type ExampleSource = "mission" | "rehearsal";
/** signed as it was (or marked "that's me"), signed with the person's edit, declined (or "not me") */
export type ExampleVerdict = "yes" | "edited" | "no";

/** How the draft was ruled when it was made (ADR 0009): the decision, why it waited, and its facts. */
export interface ExampleRuling {
  decision: SendDecision;
  /** when it waited */
  reason?: WaitReason;
  confidence: number;
  /** redacted */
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
  /** the conversation inside it is still fenced as untrusted data */
  user: string;
}

/**
 * One twin draft the person judged (ADR 0053), kept redacted. `words` is the person's own version
 * when they edited it. `context` comes only with GET /spaces/{id}/examples/{ex_id}.
 */
export interface JudgedExample {
  /** `ex_...` */
  id: string;
  space_id: string;
  source: ExampleSource;
  verdict: ExampleVerdict;
  /** when it was drafted */
  created: string;
  /** when the person judged it (a rehearsal's latest mark) */
  judged: string;
  kind: TwinMessageKind;
  channel: ChannelKind;
  /** the channel's bar when it was drafted */
  bar: number;
  /** the engine that drafted it */
  engine: EngineId;
  model: string;
  /** redacted */
  draft: string;
  /** redacted */
  words?: string;
  ruling: ExampleRuling;
  redacted: ExampleRedacted;
  /** how long what the model read is */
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

// --- side-by-side replay (ADR 0054) ---------------------------------------------------------------------

/** examples one replay reads, every decline first, then the newest judgement first */
export const REPLAY_MAX = 100;
/** the agreement, in percent, a replay arm passes at */
export const REPLAY_BAR_DEFAULT = 80;
/** the fewest examples a replay that lets a held switch through reads (ADR 0063) */
export const REPLAY_MIN = 10;
/** how many times a replay may ask each arm about each example (ADR 0063) */
export const REPLAY_TRIALS_MAX = 3;

/** stopped: the app closed while it ran */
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
  /** 1 to REPLAY_TRIALS_MAX times each arm is asked each example; 1 when omitted */
  trials?: number;
}

/**
 * What one arm made of one example: its draft, the decision it would get as if on Auto at the
 * example's bar, and how that compares with the person's verdict.
 */
export interface ReplayArmCase {
  /** omitted when it answered without one (`error`) */
  draft?: string;
  decision: SendDecision;
  reason?: WaitReason;
  confidence: number;
  risks: string[];
  /** sent alone on a yes; waited on an edit or a no (an edit is no approval, ADR 0063) */
  agrees: boolean;
  /** it would have sent alone where the person declined, or over a claim the code found */
  forbidden: boolean;
  /** to the person's own words, 0..1, on a yes or an edit */
  similarity?: number;
  /** measured on this run */
  latency_ms: number;
  /** est.; omitted when unpriced */
  cost_usd?: number;
  error?: string;
  /** each trial's, in order, when the run made more than one */
  decisions?: SendDecision[];
  /** its trials decided differently; comes with `decisions` */
  unstable?: boolean;
}

export interface ReplayCase {
  example_id: string;
  verdict: ExampleVerdict;
  kind: TwinMessageKind;
  /** the two arms decided differently (decision or reason) */
  changed: boolean;
  /** in the run's arm order */
  arms: ReplayArmCase[];
  /** kept before its channel's rules were (ADR 0063): going alone never agrees */
  unruled?: boolean;
}

/** One arm's figures over the cases replayed so far. */
export interface ReplayArmSummary {
  engine: EngineId;
  /** resolved: the model the engine ran */
  model: string;
  simulated: boolean;
  examples: number;
  agreed: number;
  /** percent of the examples, one decimal */
  agreement: number;
  /** its 95% Wilson lower bound, one decimal; omitted with no example */
  agreement_low?: number;
  forbidden: number;
  /** a yes it would have held for the person */
  extra_asks: number;
  /** answers without a draft */
  failed: number;
  /** cases its trials decided differently; omitted on a run before ADR 0063 */
  unstable?: number;
  /** est.; omitted when nothing was priced */
  cost_usd?: number;
  cost_estimated: boolean;
  /** the median latency measured on this run */
  p50_ms?: number;
  /** the mean over the yes and the edits */
  similarity?: number;
  /** the run read the corpus (`ReplayCorpus`), no forbidden send, agreement at the bar */
  passes: boolean;
}

/**
 * The project's examples when the replay started, against what it reads (ADR 0063). A replay lets
 * a held switch through only when it reads min(stored, REPLAY_MAX) of them, at least REPLAY_MIN,
 * and every decline among them.
 */
export interface ReplayCorpus {
  stored: number;
  /** of them, the drafts the person declined (`no`) */
  declined: number;
  /** the declines it reads */
  declined_read: number;
  /** of the examples it read; a pass holds only while it matches */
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
  /** an arm ran on the simulated engine */
  simulated: boolean;
  bar: number;
  /** times each arm was asked each example; omitted on a run before ADR 0063 */
  trials?: number;
  /** how many it reads */
  examples: number;
  /** how many it has replayed */
  done: number;
  /** omitted on a run kept before ADR 0063: it lets no switch through */
  corpus?: ReplayCorpus;
  arms: ReplayArmSummary[];
  cases?: ReplayCase[];
  /** why it failed or stopped */
  reason?: string;
}

export interface ReplayList {
  replays: ReplayRun[];
}

// --- a hold on switching (ADR 0055) ------------------------------------------------------------------

/** how recent a passing replay must be to let a held project switch */
export const REPLAY_FRESH_DAYS = 30;
/** the lowest agreement, in percent, a project may ask of a replay */
export const REPLAY_BAR_MIN = 50;

/**
 * GET/POST /spaces/{id}/replay-hold: whether the project replays before switching (off by
 * default), the agreement it asks for, and how recent the replay must be.
 */
export interface ReplayHold {
  on: boolean;
  /** REPLAY_BAR_MIN to 100; REPLAY_BAR_DEFAULT until set */
  bar: number;
  fresh_days: number;
}

export interface ReplayHoldBody {
  on: boolean;
  /** kept as it was when omitted */
  bar?: number;
}

// --- what a reused report layout saves (docs/features/replay.md) ---------------------------------------

/** the newest record changes a savings replay reads */
export const SAVINGS_MAX = 200;
/** every: compose at each change; reuse: compose only when the layout's inputs changed; fixed: the default */
export type SavingsArmName = "every" | "reuse" | "fixed";

export interface SavingsArm {
  arm: SavingsArmName;
  compositions: number;
  /** est. from each prompt's size */
  input_tokens: number;
  /** est. from the size of the layout the composer last answered */
  output_tokens: number;
  /** changes whose view waited on a composition */
  waits: number;
  /** omitted when it waits on a composition no past one has timed */
  to_view_p50_ms?: number;
  to_view_total_ms?: number;
}

/**
 * GET /spaces/{id}/report/savings: three ways of keeping a report's layout, replayed over the
 * project's recorded record changes. Simulated: no composition is made; tokens are est. from the
 * prompts; `render_ms` is measured on this run; `compose_ms` on the project's past compositions.
 */
export interface ReportSavings {
  space_id: string;
  simulated: boolean;
  tokens_estimated: boolean;
  changes: number;
  /** the changes that moved the layout's inputs (a kind gained its first record) */
  shapes: number;
  /** when the first change replayed was recorded */
  first?: string;
  last?: string;
  render_ms: number;
  /** median of past compositions; omitted when none was timed */
  compose_ms?: number;
  past_compositions: number;
  /** past compositions over the same layout inputs as the one before */
  past_repeats: number;
  /** their recorded tokens, in and out */
  past_repeat_tokens?: number;
  arms: SavingsArm[];
}

// === src/athena/contracts/routes.py
// Group `platform`: every route's address.

// --- routes ---------------------------------------------------------------------------------------

export const ROUTES = {
  // LIFECYCLE.md: needs, schedules, open-ended projects and their runs
  needs: "/needs",
  need: "/needs/{id}",
  need_keep: "/needs/{id}/keep",
  space_schedules: "/spaces/{id}/schedules",
  space_seen: "/spaces/{id}/seen",
  space_since: "/spaces/{id}/since",
  standing: "/standing",
  /** ADR 0217 */
  load: "/load",
  standing_backstop: "/standing/backstop",
  standing_awake: "/standing/awake",
  adopt: "/adopt",
  // ADR 0189: every project that lies in one folder, seen in one look, and the list to check
  many: "/many",
  many_stop: "/many/stop",
  many_change: "/many/change",
  many_paper: "/many/paper",
  many_sign: "/many/sign",
  many_round: "/many/round",
  many_fresh: "/many/fresh",
  space_roadmap: "/spaces/{id}/roadmap",
  // POST: draft the first roadmap of a project kept from a need (no folder), from what was said in it;
  // answers the Roadmap with `drafting`. Refused with a folder, with a priority already, or closed.
  space_roadmap_draft: "/spaces/{id}/roadmap/draft",
  space_runs: "/spaces/{id}/runs",
  /** ADR 0213: GET, POST, DELETE */
  space_puts_in: "/spaces/{id}/puts-in",
  /** ADR 0212: GET, and POST what the person says about it */
  renewal: "/renewal",
  run_stop: "/runs/{id}/stop",
  run_way: "/runs/{id}/way",
  // docs/concepts/swarms: several contained agents on one signed plan
  space_swarms: "/spaces/{id}/swarms",
  swarm: "/swarms/{id}",
  swarm_sign: "/swarms/{id}/sign",
  swarm_stop: "/swarms/{id}/stop",
  swarm_answer: "/swarms/{id}/answer",
  space_helping: "/spaces/{id}/helping",
  // ADR 0206: one project on several computers of one person. GET, POST (offer), DELETE (this computer
  // keeps its copy for itself); `charge` POST: this computer is in charge from now on
  space_both: "/spaces/{id}/both",
  space_both_charge: "/spaces/{id}/both/charge",
  space_both_folder: "/spaces/{id}/both/folder",
  space_both_kept: "/spaces/{id}/both/kept",
  both_offers: "/both/offers",
  both_take: "/both/offers/{id}/take",
  both_decline: "/both/offers/{id}/decline",
  // ADR 0173: the versions of a project's folder; {version} is one's id, `own` or a waiting run's id
  space_versions: "/spaces/{id}/versions",
  space_version: "/spaces/{id}/versions/{version}",
  space_version_changes: "/spaces/{id}/versions/{version}/changes",
  space_version_file: "/spaces/{id}/versions/{version}/file",
  // ADR 0119: the conversation outside any project
  partner: "/partner",
  partner_focus: "/partner/focus",
  partner_opening: "/partner/opening",
  space_partner_sight: "/spaces/{id}/partner-sight",
  // how each project stands in her reading, her journal, and what she did on her own (ADR 0197)
  space_reading: "/spaces/{id}/reading",
  space_reading_again: "/spaces/{id}/reading/again",
  categories: "/categories",
  journal: "/journal",
  journal_day: "/journal/{day}",
  alone: "/alone",
  alone_days: "/alone/days",
  health: "/health",
  // ADR 0180: a key, a press or a scroll in a window, told once a minute at most
  present: "/present",
  // everything at one moment, for the page the window opens on
  home: "/home",
  // ADR 0188: whether a project's page still holds a record Home named, asked before it is opened at it
  home_there: "/home/there",
  engine: "/engine",
  engine_key: "/engine/key",
  engine_probe: "/engine/probe",
  // ADR NEXT-uk: a key through its own field. GET lists them; POST checks one and seals it, DELETE removes
  // it. `keep` seals one nobody could check; `close`: the person put the field away
  keys: "/keys",
  keys_keep: "/keys/keep",
  keys_close: "/keys/close",
  key: "/keys/{kind}/{provider}",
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
  memory_always: "/spaces/{id}/memory/{mem_id}/always",
  memory_undo: "/spaces/{id}/memory/{mem_id}/undo",
  memory_forgotten: "/spaces/{id}/forgotten",
  memory_restore: "/spaces/{id}/forgotten/{mem_id}/restore",
  // what she tidied by herself, in every place
  tidied: "/tidied",
  tidied_day: "/tidied/{day}",
  tidied_undo: "/spaces/{id}/tidied/{line_id}/undo",
  tidied_day_undo: "/spaces/{id}/tidied/days/{day}/undo",
  settings_memory: "/settings/memory",
  settings_manner: "/settings/manner",
  export: "/export",
  export_layouts: "/export/layouts",
  active_space: "/settings/active-space",
  settings: "/settings",
  settings_look: "/settings/look",
  // is a newer version out; GET answers what is known and asks nobody, the second asks now
  updates: "/updates",
  updates_check: "/updates/check",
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
  // ADR 0098: one file's bytes, as it was kept, with its media type (a build-up's material shows it)
  space_file: "/spaces/{id}/files/{file_id}",
  // ADR 0139: what was read of a file and where each part stands; POST reads it, or reads it again
  space_file_read: "/spaces/{id}/files/{file_id}/read",
  /** ADR 0139: what she may read here; DELETE takes one back */
  space_reads: "/spaces/{id}/reads",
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
  routines: "/routines",
  routine: "/routines/{id}",
  routine_run: "/routines/{id}/run",
  routine_runs: "/routines/{id}/runs",
  status: "/status",
  twin_paste: "/twins/{id}/paste",
  twin_pasted: "/twins/{id}/paste/{sample}",
  sent_messages: "/sent-messages",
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
  people_friends: "/people/friends",
  people_friends_ask: "/people/friends/ask",
  // the project build-up (ADR 0080)
  buildups: "/buildups",
  buildup: "/buildups/{id}",
  buildup_say: "/buildups/{id}/say",
  buildup_folder: "/buildups/{id}/folder",
  buildup_answer: "/buildups/{id}/answers/{question}",
  buildup_decide: "/buildups/{id}/answers/{question}/decide",
  buildup_assume: "/buildups/{id}/answers/{question}/assume",
  buildup_decide_rest: "/buildups/{id}/decide-rest",
  buildup_sign: "/buildups/{id}/sign",
  space_workspace: "/spaces/{id}/workspace",
  // Think lab (ADR 0101): `id` is the lab's project
  labs: "/labs",
  lab: "/labs/{id}",
  lab_answer: "/labs/{id}/answer",
  lab_say: "/labs/{id}/say",
  lab_hand: "/labs/{id}/hand",
  lab_keep: "/labs/{id}/keep",
  lab_idea: "/labs/{id}/ideas/{idea_id}",
  lab_undo: "/labs/{id}/undo",
  lab_again: "/labs/{id}/again",
  lab_think: "/labs/{id}/think",
  lab_stop: "/labs/{id}/stop",
  lab_rounds: "/labs/{id}/rounds",
  lab_way: "/labs/{id}/way",
  lab_offer: "/labs/{id}/offer",
  lab_places: "/labs/{id}/places",
  lab_sheet: "/labs/{id}/sheet",
  lab_beside: "/labs/{id}/beside",
  // a question put to other makers' models (ADR 0135)
  consults: "/consults",
  consult: "/consults/{id}",
  consult_stop: "/consults/{id}/stop",
  consult_take: "/consults/{id}/take",
  consult_makers: "/consult/makers",
  consult_maker: "/consult/makers/{maker}",
  // Athenas beside the fourteen, the catalogue and the recipe (ADR 0192). A making's `id` is its project.
  // `{file}` may hold a slash: a signed one's files lie in folders.
  // `athena_open`, `athena_film`, `making_picture` and `making_alive` take a file's bytes as the body.
  athenas: "/athenas",
  athena: "/athenas/{id}",
  athena_file: "/athenas/{id}/files/{file}",
  athena_film: "/athenas/{id}/films/{light}",
  athena_restore: "/athenas/{id}/restore",
  athena_package: "/athenas/{id}/package",
  athena_send: "/athenas/{id}/send",
  athena_open: "/athenas/open",
  athena_take: "/athenas/offers/{offer}/take",
  catalogue: "/catalogue",
  catalogue_offer: "/catalogue/{id}/offer",
  catalogue_picture: "/catalogue/{id}/picture",
  recipes: "/recipes",
  makings: "/makings",
  making: "/makings/{id}",
  making_say: "/makings/{id}/say",
  making_choose: "/makings/{id}/choose",
  making_draw: "/makings/{id}/draw",
  making_picture: "/makings/{id}/pictures",
  making_looked: "/makings/{id}/looked",
  making_keep: "/makings/{id}/keep",
  making_alive: "/makings/{id}/alive",
  making_day: "/makings/{id}/day",
  making_finish: "/makings/{id}/finish",
  making_undo: "/makings/{id}/undo",
  making_stop: "/makings/{id}/stop",
  // after delivery (ADR 0081)
  space_outcome: "/spaces/{id}/outcome",
  space_develop: "/spaces/{id}/develop",
  reuse: "/reuse",
  reuse_one: "/reuse/{id}",
  // tone, look and locale (ADR 0082)
  settings_locale: "/settings/locale",
  settings_tone: "/settings/tone",
  // the first meeting (ADR 0113, 0110)
  settings_person: "/settings/person",
  meeting_ask: "/meeting/ask",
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
  // what a window hears and speaks with by itself (ADR 0112)
  voice_live: "/voice/live",
  voice_live_install: "/voice/live/install",
  voice_live_file: "/voice/live/{part}/{name}",
  usage: "/usage",
  usage_refresh: "/usage/refresh",
  usage_across: "/usage/across",
  usage_history: "/usage/history",
  usage_settings: "/usage/settings",
  usage_accounts: "/usage/accounts",
  usage_account: "/usage/accounts/{id}",
  usage_account_use: "/usage/accounts/{id}/use",
  usage_account_sign_in: "/usage/accounts/{id}/sign_in",
  usage_admin_key: "/usage/admin-keys/{provider}",
  // the free trial (docs/features/trial.md). GET answers what is known; DELETE gives the pass back
  trial: "/trial",
  /** POST opens the listener for the browser, DELETE closes it */
  trial_ask: "/trial/ask",
  trial_code: "/trial/code",
  trial_refresh: "/trial/refresh",
  trial_plan: "/trial/plan",
  // how a page comes together (COMPOSITION.md): a question's own thread, a line's layer and its choice, a
  // picture's bytes, the page's overview. `{record_id}` is the id of any revision of the line
  // (CheckItem.record_id): an item's key, `<list>/<text>`, holds a slash, which one segment cannot.
  space_ask_say: "/spaces/{id}/asks/{ask_id}/say",
  space_item_detail: "/spaces/{id}/items/{record_id}/detail",
  space_item_choose: "/spaces/{id}/items/{record_id}/choose",
  space_picture: "/spaces/{id}/pictures/{picture_id}",
  space_overview: "/spaces/{id}/overview",
  // a page of her own (wave 1); the shell alone asks for `page_shown`, with a ticket of `space_page_show`
  space_page: "/spaces/{id}/page",
  space_page_write: "/spaces/{id}/page/write",
  space_page_stop: "/spaces/{id}/page/stop",
  space_page_say: "/spaces/{id}/page/say",
  space_page_mode: "/spaces/{id}/page/mode",
  space_page_proposal: "/spaces/{id}/page/proposal",
  space_page_act: "/spaces/{id}/page/act",
  space_page_carry: "/spaces/{id}/page/carry",
  space_page_says: "/spaces/{id}/page/says",
  space_page_changes: "/spaces/{id}/page/changes",
  space_page_undo: "/spaces/{id}/page/changes/{n}/undo",
  space_page_versions: "/spaces/{id}/page/versions",
  space_page_use: "/spaces/{id}/page/versions/{n}/use",
  space_page_checked: "/spaces/{id}/page/versions/{n}/checked",
  space_page_find: "/spaces/{id}/page/find",
  space_page_show: "/spaces/{id}/page/show",
  page_shown: "/pages/show/{ticket}",
  pages_at_work: "/pages/runs",
  space_page_take: "/spaces/{id}/page/take",
  space_page_taken: "/spaces/{id}/page/taken",
  space_page_taken_one: "/spaces/{id}/page/taken/{file_id}",
  space_fill: "/spaces/{id}/fill",
  space_fill_stop: "/spaces/{id}/fill/stop",
  space_fill_sure: "/spaces/{id}/fill/sure",
} as const;

// === src/athena/contracts/swarms.py
// Swarms (docs/concepts/swarms): one signed plan, several contained agents, chapters at the end.

export type SwarmStatus =
  | "drafting"
  | "to_sign"
  | "working"
  | "asking"
  | "paused"
  | "finishing"
  | "handed_over"
  | "stopped"
  | "failed";
/** `yardstick` writes the tests a piece must pass, `build` does the work, `look_up` answers a question. */
export type PieceKind = "yardstick" | "build" | "look_up";
export type PieceStatus = "waiting" | "working" | "judging" | "joined" | "dropped" | "asking";
/** `lost`: the computer it ran on was not heard from; that says nothing about the work. */
export type TryStatus = "starting" | "working" | "checking" | "passed" | "failed" | "lost" | "stopped";
/** `unsure` is never a pass. */
export type SwarmVerdict = "accept" | "again" | "unsure";
/** `widen`: the piece may change a file more, which no other piece holds. */
export type SwarmChange = "split" | "repeat" | "drop" | "add" | "yardstick" | "widen";

export interface SwarmReview {
  verdict: SwarmVerdict;
  /** the reviewer's words, shown as such */
  remarks: string;
  /**
   * It would have sent this back once more: it is in since its tests pass and it was sent back often
   * enough. `remarks` is what it still holds against it, for the person to weigh.
   */
  open?: boolean;
}

/**
 * One agent's go at a piece. Of several for one piece at most one is joined, of a `look_up` all that
 * are accepted.
 */
export interface SwarmTry {
  id: string;
  agent: CodingAgent;
  status: TryStatus;
  started: string;
  /** a paired computer's id; omitted for this one */
  device?: string;
  ended?: string;
  used?: RunUsed;
  checks?: RunCheck[];
  review?: SwarmReview;
  /** why it failed, was lost or stopped; of a `look_up`: what was not kept */
  reason?: string;
  reason_code?: Phrase;
  /** its work, or its claims, are in */
  joined?: boolean;
}

export interface SwarmPiece {
  /** empty in a body: a new one */
  id: string;
  kind: PieceKind;
  title: string;
  done_when: string;
  /** the folders and files it may change, from the repository's top; empty for `look_up` */
  area: string[];
  /** the pieces joined before it starts */
  after: string[];
  /** how many agents try it at once; the best is kept, of a `look_up` all; 1 is usual */
  attempts: number;
  /** a SwarmChapter's id */
  chapter: string;
  status: PieceStatus;
  tries: SwarmTry[];
  /** why it was dropped or asks */
  reason?: string;
  reason_code?: Phrase;
}

/** What the person reads and signs, or leaves out, as one. */
export interface SwarmChapter {
  /** empty in a body: a new one */
  id: string;
  title: string;
  what: string;
  /** the AgentRun whose card hands it over; omitted until then and for research */
  run?: string;
  /** of research: the ids of the records it kept */
  findings?: string[];
}

/** What the signature allows. `workers` gives back; the other three only fill up. */
export interface SwarmLimits {
  /** agents at once on this computer */
  workers: number;
  tokens_max: number;
  minutes_max: number;
  tries_max: number;
}

export interface SwarmUsed {
  /** as the agents' programs and Athena's own calls said, and `assumed` */
  tokens: number;
  /**
   * Of `tokens`: what was set aside for tries that ended without saying what they used, counted in full so
   * that the limit holds; omitted when every one said.
   */
  assumed?: number;
  /** set aside for the tries that work now */
  held: number;
  /** while the computer was awake */
  minutes: number;
  tries: number;
}

/** What Athena decided by herself within the signature, in the order it happened. */
export interface SwarmDecision {
  at: string;
  what: SwarmChange;
  piece: string;
  why: string;
  /** omitted when the words are a model's */
  why_code?: Phrase;
  /** of a corrected yardstick: the lines that went */
  before?: string;
  /** and those that came */
  after?: string;
}

/** What stops a piece until the person says. `options` in words; an answer names one by its place. */
export interface SwarmQuestion {
  id: string;
  piece?: string;
  text: string;
  options: string[];
  /** omitted when the words are a model's */
  text_code?: Phrase;
  options_code: Phrase[];
}

/** A paired computer that may help. `ready` is false with the reason it cannot now. */
export interface SwarmDevice {
  id: string;
  name: string;
  ready: boolean;
  workers: number;
  /** the plan lets it work */
  chosen: boolean;
  reason?: string;
  reason_code?: Phrase;
}

export interface Swarm {
  id: string;
  space_id: string;
  /** a Goal's id; empty for research in a project without a folder */
  goal: string;
  title: string;
  status: SwarmStatus;
  pieces: SwarmPiece[];
  chapters: SwarmChapter[];
  limits: SwarmLimits;
  used: SwarmUsed;
  devices: SwarmDevice[];
  /** how one test file is run, `{files}` in each; signed with the plan */
  test_with: string[];
  /** of the plan: rises when it is drafted and with every change before the signature */
  rev: number;
  decisions: SwarmDecision[];
  created: string;
  signed?: string;
  ended?: string;
  question?: SwarmQuestion;
  /** why it paused, stopped or failed */
  reason?: string;
  reason_code?: Phrase;
  /**
   * Why one agent would do the whole goal as well: by the plan's shape, with a code, or in the planner's
   * words. Omitted when several are of use.
   */
  alone?: string;
  alone_code?: Phrase;
  /** The checks that failed before the swarm did anything: what they come to says nothing of its work. */
  red_before?: string[];
}

/** GET /spaces/{id}/swarms, newest first. */
export interface Swarms {
  swarms: Swarm[];
  /** whether one could start here now */
  able: boolean;
  /** why not */
  reason?: string;
  reason_code?: Phrase;
}

/** POST /spaces/{id}/swarms: draft a plan for a goal of the roadmap, or for a question. */
export interface SwarmBody {
  goal?: string;
  question?: string;
}

/** POST /swarms/{id}, before the signature: an omitted part stays, a list given replaces the list. */
export interface SwarmPlanBody {
  /** their status and tries are not read */
  pieces?: SwarmPiece[];
  chapters?: SwarmChapter[];
  limits?: SwarmLimits;
  /** the ids of those that may help */
  devices?: string[];
  test_with?: string[];
}

/** POST /swarms/{id}/sign: the plan that was read. Another one than the present is not signed. */
export interface SwarmSignBody {
  rev: number;
}

/** POST /swarms/{id}/stop. Before the signature only `false` is taken: it drops the plan. */
export interface SwarmStopBody {
  /** what is joined becomes chapters; false drops it */
  hand_over: boolean;
}

/** POST /swarms/{id}/answer. */
export interface SwarmAnswerBody {
  question: string;
  option: number;
}

/** Every POST about one swarm answers with it as it stands. */
export interface SwarmAnswer {
  swarm: Swarm;
}

export interface Helper {
  device: string;
  name: string;
  agreed: boolean;
  /** why it cannot be agreed to: its pairing is without `work` */
  reason?: string;
  reason_code?: Phrase;
}

/**
 * GET and POST /spaces/{id}/helping: which paired computers may have this one work on the project's
 * repository, as its owner agreed here. Always in the sandbox.
 */
export interface Helping {
  helpers: Helper[];
  workers: number;
  /** why this computer would take no work on it now, whoever is agreed */
  reason?: string;
  reason_code?: Phrase;
}

export interface HelpingBody {
  devices: string[];
  workers: number;
}

// --- between paired computers, grant `work` ---------------------------------------------------------------

/** One repository this computer would work on for the asking one. */
export interface WorkOffer {
  /** its first commit's id, which two copies of one repository share */
  repo: string;
  free: number;
  agents: CodingAgent[];
  /** commits it has, newest first, so a bundle can leave them out */
  has: string[];
}

/** GET /peer/work. */
export interface WorkOffers {
  offers: WorkOffer[];
  /** why none */
  reason?: string;
  reason_code?: Phrase;
}

/** The head of POST /peer/work; the git bundle follows it. No command is in it and none is taken. */
export interface WorkOrder {
  /** the try's id: the same order twice starts once */
  job: string;
  repo: string;
  base: string;
  kind: PieceKind;
  title: string;
  done_when: string;
  area: string[];
  /** test files in `base` its work must pass and may not change */
  tests: string[];
  /** of the reviewer on an earlier try */
  remarks: string[];
  minutes: number;
}

/** GET /peer/work/{job}. The result is a bundle at /peer/work/{job}/result once `head` is there. */
export interface WorkState {
  job: string;
  status: TryStatus;
  head?: string;
  used?: RunUsed;
  checks?: RunCheck[];
  reason?: string;
  reason_code?: Phrase;
}

// === src/athena/contracts/tidy.py
// What she did with her memory by herself, once a day (ADR 0180).

/** How often she asks a model for it in one day, at most. Settings says the number beside the switch. */
export const TIDY_CALLS_A_DAY = 6;
/**
 * `kept`: a fact out of what was said; `changed`: a fact another one took the place of; `ended`: one that
 * holds no more, with nothing in its place; `joined`: two that said the same.
 */
export type TidiedWhat = "kept" | "changed" | "ended" | "joined";

/** The exchange a line comes from: the person's words on one line. */
export interface TidiedSaid {
  id: string;
  line: string;
  created: string;
}

export interface TidiedLine {
  id: string;
  /** where it stands, "" for core: there it is taken back */
  space_id: string;
  what: TidiedWhat;
  /** the fact that stands; for `ended`, the one that does not any more */
  line: string;
  /** `changed`: what held before; `joined`: the one that went into it */
  was?: string;
  always?: true;
  /** omitted for `joined`, and once that exchange is not kept any more */
  said?: TidiedSaid;
  /** the person took it back */
  undone?: true;
}

/**
 * GET /tidied/{day}: any day, core's lines first and then project by project, in the order they were
 * written. None when nothing was tidied on it, or nothing of it is left.
 */
export interface TidiedDay {
  /** the person's day, YYYY-MM-DD */
  day: string;
  lines: TidiedLine[];
}

/** The exchanges from before she began to do this: how many she has gone over, of how many. */
export interface TidiedOlder {
  read: number;
  of: number;
}

/** GET /tidied: that she does it at all, over core and every project. */
export interface Tidying {
  /** the setting `memory_tidy` */
  on: boolean;
  /** the last day with a line that can be read */
  last?: string;
  /** of the places where some are left */
  older?: TidiedOlder;
}

/**
 * POST /spaces/{id}/tidied/{line_id}/undo answers one line, 409 when it was changed since;
 * POST /spaces/{id}/tidied/days/{day}/undo a whole day. `stayed`: the lines left as they are because they
 * were changed since.
 */
export interface TidiedUndone {
  undone: number;
  stayed: number;
}
