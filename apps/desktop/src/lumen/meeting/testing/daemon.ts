// A small daemon for tests of the conversation. It answers as the real one does (`page/daemon.ts`), keeps what it
// is told in the same settings, and writes down every call that changes something or lets something go out.

import type {
  CandidateProbe,
  EngineId,
  EngineOption,
  KeyOwner,
  KeyTried,
  LiveStatus,
  MeetingAnswer,
  MeetingDraws,
  MeetingPicture,
  SettingsView,
  TrialView,
  VoiceStatus,
} from "../../../lib/contract";
import { lookAfter } from "../../settings/testing/look";
import type { Daemon } from "../talk/meet";

const option = (id: EngineId, over: Partial<EngineOption>): EngineOption => ({
  id,
  readiness: "ready",
  provider: "Anthropic",
  version: 1,
  destination: "cloud",
  billing: "plan",
  auth: "cli_sign_in",
  capabilities: ["usage"],
  hosts: [],
  ...over,
});

/** What each engine can do on this computer. Claude is signed in, the rest is still to be got. */
export const engines = (over: Partial<Record<EngineId, Partial<EngineOption>>> = {}): EngineOption[] => [
  option("claude_code", { sign_in: "signed_in", ...over.claude_code }),
  option("codex", { readiness: "not_installed", provider: "OpenAI", reason: "Codex is not installed: run `npm install -g @openai/codex`.", ...over.codex }),
  option("muse_code", { readiness: "not_installed", provider: "Meta", reason: "Muse Code is not installed: put `muse` on PATH.", ...over.muse_code }),
  option("muse", { readiness: "no_key", provider: "Meta", billing: "own_key", auth: "api_key", reason: "No Meta key is kept.", ...over.muse }),
  option("claude_api", { readiness: "no_key", billing: "own_key", auth: "api_key", reason: "No Anthropic key is kept.", ...over.claude_api }),
  option("openai_api", { readiness: "no_key", provider: "OpenAI", billing: "own_key", auth: "api_key", reason: "No OpenAI key is kept.", ...over.openai_api }),
  option("local", { readiness: "ready", provider: "This computer", destination: "device", billing: "none", auth: "none", ...over.local }),
  option("scripted", { readiness: "simulated", provider: "Athena", destination: "device", billing: "none", auth: "none", ...over.scripted }),
];

export const settings = (all: EngineOption[] = engines()): SettingsView => ({
  look: { theme: "auto", type_scale: "standard", motion: "system", palette: "lumen", light_by: "hand", form: "flock", effects: "auto" },
  person: { name: "" },
  locale: { locale: "en", dir: "ltr" },
  tone: {
    writing: { warmth: 2, brevity: 2, challenge: 2, initiative: 1 },
    talking: { mode: "text", speed: 1, detail: "short", delivery: "plain" },
    hearing: { mode: "type", hold_key: "ControlRight" },
  },
  manner: { length: "balanced", warmth: "friendly", challenge: "sometimes", checkins: "off" },
  memory: {},
  engine: "scripted",
  source: "default",
  local_only: false,
  keys: { meta: "absent", anthropic: "absent", openai: "absent" },
  engines: all,
  projects_max: 3,
});

const absent = (size_mb: number) => ({ state: "absent" as const, size_mb });

export const voiceHere = (hear = absent(149), speak = absent(356)): VoiceStatus => ({
  hear: { engine: "off", state: "off" },
  speak: { engine: "off", state: "off" },
  voice: "",
  voices: [],
  rate: 100,
  here: { hear, speak },
});

/** Her first thought about whatever they wrote. */
export const THOUGHT = "Good to be here. I am best at long lists and loose ends, so tell me first what you do all day.";

const probe = (engine: EngineId, text: string, over: Partial<CandidateProbe> = {}): CandidateProbe => ({
  ok: true,
  engine,
  model: "a-model",
  latency_ms: 0,
  sent: { to: "Anthropic", credential: "your Claude plan", text, framing: "You are Athena.", characters: text.length, tokens: 12, cost: "part of your plan", not_sent: "Nothing else.", left: false },
  ...over,
});

/** The fifth way, where this Athena knows a service it can be taken to. */
export const invited = (over: Partial<EngineOption> = {}): EngineOption =>
  option("athena_trial", { readiness: "no_pass", provider: "Athena's trial, through our service to Anthropic", billing: "gift", auth: "invitation", reason: "No invitation was taken on this computer.", ...over });
const NO_TRIAL: TrialView = { offered: true, state: "none", in_use: false, plan_offered: false, grants: [] };
/** What a pass has when it is new. */
export const TAKEN: Partial<TrialView> = { state: "active", left_usd: 5, granted_usd: 5, spent_usd: 0, grants: [{ kind: "gift", granted_usd: 5, spent_usd: 0 }] };

export interface SmallDaemon extends Daemon {
  /** The settings as they are by now. */
  view: SettingsView;
  /** Everything that was changed or sent out, in order. */
  readonly calls: { what: string; with: unknown }[];
  /** What was asked for, by name. */
  told<T = unknown>(what: string): T[];
  /** These calls are refused, with this reason. A test may fill it in at any moment. */
  readonly refuse: Partial<Record<string, string>>;
  /** So long her mind takes. */
  think: number;
  thought: string;
  /** What she says when she is asked something. */
  answer: string;
  practising: boolean;
  spent: number | null;
  /** What a maker says to the next key. */
  key: Pick<KeyTried, "check" | "kept" | "why" | "held">;
  /** Who draws, as the settings have it, and whether Leonardo's key is here. */
  draws: MeetingDraws;
  leonardo: boolean;
  /** So long a picture takes, and what is said of it. */
  drawn: MeetingPicture;
  /** How the free trial stands. A service for it is there once `engines` has one. */
  trial_: TrialView;
  /** The browser came back with this. */
  tellTrial(trial: Partial<TrialView>): void;
  /** The models a server on this computer has; null: no server answers. */
  local: readonly string[] | null;
  live_: LiveStatus;
  voice_: VoiceStatus | null;
  /** What the daemon tells every window. */
  tellLive(status: LiveStatus): void;
  tellVoice(status: VoiceStatus): void;
}

export class Refused extends Error {
  constructor(
    readonly call: string,
    readonly reason: string,
  ) {
    super(reason);
  }
}

export function smallDaemon(over: Partial<SmallDaemon> = {}): SmallDaemon {
  const lives = new Set<(status: LiveStatus) => void>();
  const voices = new Set<(status: VoiceStatus) => void>();
  const later = (ms: number, signal?: AbortSignal) =>
    new Promise<void>((r, no) => {
      const timer = setTimeout(r, ms);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        no(new Error("aborted"));
      });
    });
  /** Every call goes through here: it is written down, takes a moment, and may be refused. */
  const on = async (what: string, body: unknown, ms = 5, signal?: AbortSignal): Promise<void> => {
    d.calls.push({ what, with: body });
    await later(ms, signal);
    const why = d.refuse[what];
    if (why !== undefined) throw new Refused(what, why);
  };
  const engine = (id: EngineId) => d.view.engines.find((e) => e.id === id)!;
  const blocked = (id: EngineId): string | null => {
    const e = engine(id);
    if (e.readiness !== "ready" && e.readiness !== "simulated") return e.reason ?? "Not here.";
    return e.sign_in === "signed_out" ? (e.sign_in_reason ?? "Signed out.") : null;
  };
  const sealed = (provider: KeyOwner): void => {
    if (provider === "leonardo") return void (d.leonardo = true);
    const id: EngineId = provider === "anthropic" ? "claude_api" : provider === "openai" ? "openai_api" : "muse";
    d.view = { ...d.view, engines: d.view.engines.map((e) => (e.id === id ? { ...e, readiness: "ready", reason: undefined } : e)) };
  };
  const d: SmallDaemon = {
    view: settings(),
    calls: [],
    told: <T,>(what: string) => d.calls.filter((c) => c.what === what).map((c) => c.with as T),
    refuse: {},
    think: 1200,
    thought: THOUGHT,
    answer: "Only what you give me.",
    practising: false,
    spent: null,
    key: { check: "works", kept: true },
    draws: { by: "none", why: "Nobody was chosen to draw." },
    leonardo: false,
    drawn: { engine: "codex", ms: 41_000, simulated: false, mime: "image/png" },
    drawing: {
      who: async () => d.draws,
      async by(who) {
        await on("drawer", who);
        d.draws = who === "openai" ? { by: who, usd: 0.06 } : { by: who };
        d.drawn = { ...d.drawn, engine: who === "openai" ? "openai_api" : who, ...(who === "openai" ? { usd: 0.05, usd_estimated: true } : who === "leonardo" ? { usd: 0.02, usd_estimated: false } : {}) };
      },
      leonardo: async () => d.leonardo,
      async draw(signal) {
        await on("draw", d.draws.by, d.drawn.ms, signal);
        return { how: d.drawn, image: new Blob(["a picture"], { type: "image/png" }) };
      },
    },
    trial_: NO_TRIAL,
    tellTrial(trial) {
      d.trial_ = { ...NO_TRIAL, ...trial };
      if (trial.left_usd !== undefined) d.view = { ...d.view, engines: d.view.engines.map((e) => (e.id === "athena_trial" ? { ...e, readiness: "ready" as const, reason: undefined } : e)) };
    },
    local: null,
    live_: { ears: { ...absent(92), offered: true }, voice: { ...absent(84), offered: false } },
    voice_: voiceHere(),
    tellLive(status) {
      d.live_ = status;
      for (const tell of [...lives]) tell(status);
    },
    tellVoice(status) {
      d.voice_ = status;
      for (const tell of [...voices]) tell(status);
    },

    practice: () => d.practising,
    settings: () => d.view,
    async read() {
      return d.view;
    },
    async preview(id, text = "Reply with the word ready.", model = "") {
      await later(5);
      const why = blocked(id);
      const named = model ? { model } : {};
      return why === null ? probe(id, text, named) : probe(id, text, { ok: false, error: why, ...(id === "local" ? { model: "llama3.2" } : {}), ...named });
    },
    async send(id, text, model, signal) {
      await on("send", { engine: id, text, ...(model ? { model } : {}) }, d.think, signal);
      return probe(id, text, { reply: d.thought, latency_ms: d.think, ...(model ? { model } : {}) });
    },
    models: async (id) =>
      d.local ? { engine: id, source: "provider", models: d.local.map((label, i) => ({ id: label, label, default: i === 0 })) } : { engine: id, source: "declared", models: [] },
    async choose(id, { model, insist }) {
      await on("choose", { engine: id, ...(model ? { model } : {}), ...(insist ? { insist } : {}) });
      d.view = { ...d.view, engine: id, choice: id, source: "setting", ...(model ? { choice_model: model } : {}) };
    },
    async signIn(id) {
      await on("signIn", id);
      return true;
    },
    async tryKey(provider, key) {
      await on("tryKey", { provider, letters: key.length });
      const tried = { provider, kind: provider === "leonardo" ? ("drawing" as const) : ("model" as const), ...d.key };
      if (tried.kept) sealed(provider);
      return tried;
    },
    async keepKey(held) {
      await on("keepKey", held);
      const { provider } = d.told<{ provider: KeyOwner }>("tryKey").at(-1)!;
      sealed(provider);
      return { provider, kind: provider === "leonardo" ? "drawing" : "model", check: "unchecked", kept: true };
    },
    trial: {
      read: async () => d.trial_,
      async ask() {
        await on("askTrial", null);
        return (d.trial_ = { ...NO_TRIAL, state: "asking", asking: { url: "https://trial.example/try", until: "2026-12-30T10:10:00Z" } });
      },
      async unask() {
        await on("unaskTrial", null);
        return (d.trial_ = NO_TRIAL);
      },
      async code(code) {
        await on("trialCode", code);
        d.tellTrial(TAKEN);
        return d.trial_;
      },
    },
    cap: async () => d.spent,
    async setCap(usd) {
      await on("setCap", usd);
      d.spent = usd;
    },
    async setLook(body) {
      await on("setLook", body);
      d.view = { ...d.view, look: lookAfter(d.view.look, body) };
    },
    async setTone(body) {
      await on("setTone", body);
      const { writing, talking, hearing } = d.view.tone;
      d.view = { ...d.view, tone: { writing: { ...writing, ...body.writing }, talking: { ...talking, ...body.talking }, hearing: { ...hearing, ...body.hearing } } };
    },
    async setPerson(name) {
      await on("setPerson", name);
      d.view = { ...d.view, person: { name } };
    },
    async ask(body, signal): Promise<MeetingAnswer> {
      await on("ask", body, d.think, signal);
      return { text: d.answer, ms: d.think, engine: d.view.engine, model: "a-model", simulated: d.view.engine === "scripted" };
    },
    live: async () => d.live_,
    async installLive(part, size_mb) {
      await on("installLive", { part, size_mb });
      d.live_ = { ...d.live_, [part]: { ...d.live_[part], state: "installing", progress: 0 } };
      return d.live_;
    },
    onLive(tell) {
      lives.add(tell);
      return () => void lives.delete(tell);
    },
    voice: async () => d.voice_,
    onVoice(tell) {
      voices.add(tell);
      return () => void voices.delete(tell);
    },
    async setVoice(body) {
      await on("setVoice", body);
      const { hearing, talking } = d.view.tone;
      const mode = body.hear === "on_device" ? "whisper" : body.hear === "chatgpt" ? "system" : body.hear === "off" ? "type" : hearing.mode;
      d.view = { ...d.view, tone: { ...d.view.tone, hearing: { ...hearing, mode }, talking: { ...talking, ...(body.speak === "off" ? { mode: "text" as const } : {}) } } };
    },
    installVoice: (side, size_mb) => on("installVoice", { side, size_mb }),

    why: (e) => (e instanceof Refused ? e.reason : "Something went wrong here."),
    is: (e, code) => e instanceof Refused && e.reason === code,
    limit: (e) => e instanceof Refused && e.reason.includes("limit"),
    ...over,
  };
  return d;
}
