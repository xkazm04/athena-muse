// What an answer changes in her (ADR 0113). She changes at once, and the daemon keeps it: every choice of the
// meeting is an ordinary setting, written the moment it is made, so nothing is lost when the meeting ends
// early. A setting the daemon refuses is not claimed: its label goes back to open, the reason stands on the
// page, and she brings it up again at the end.

import type { EngineId, LookBody, Tone, VoiceDirection, VoiceStatus, WritingTone } from "../../../lib/contract";
import { nameOf } from "../../athenas/known";
import { comma, wholeUsdOf } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";
import { isForm, DEFAULT_FORM } from "../forms";
import type { ShortStep, StepId } from "../kept";
import { LIGHT_OF, lightAt, PALETTE_OF } from "../lights";
import type { AthenaForm, LabelId, Light, VoiceId } from "../types";
import { NO_LABEL, type LabelView, type MarkId } from "../view";
import type { Meet } from "./meet";

/** A light, or the clock's. */
export type LightPick = Light | "sun";
export type CandourPick = "push" | "once" | "along";
/** How warm and how full, each 0 to 2, in two digits: "10" is even and short. */
export type MannerPick = `${0 | 1 | 2}${0 | 1 | 2}`;

export interface Picks {
  engine?: MindPick;
  voice?: VoiceId;
  light?: LightPick;
  form?: AthenaForm;
  manner?: MannerPick;
  candour?: CandourPick;
  hear?: HearNow;
}
/** How the two of them talk every day: both aloud, only she aloud, through ChatGPT, or in writing. */
export type HearPick = "here" | "half" | "openai" | "text";
/** The same as the settings may have it. `ear` is on no card: she listens on this computer, and writes back. */
export type HearNow = HearPick | "ear";
export type MakerPick = "claude" | "chatgpt" | "muse";
/** "A key" is no engine yet: she still asks whose it is. */
export type EnginePick = MakerPick | "key" | "local" | "invite";
/** In a showcase window only the simulated engine may answer, and everything it writes says so (ADR 0098). */
export type MindPick = Exclude<EnginePick, "key"> | "simulated";

export const isMaker = (v: string | null): v is MakerPick => v === "claude" || v === "chatgpt" || v === "muse";
const isMind = (v: string): v is MindPick => isMaker(v) || v === "local" || v === "invite" || v === "simulated";
const isEnginePick = (v: string): v is EnginePick => v === "key" || (isMind(v) && v !== "simulated");
const isLightPick = (v: string): v is LightPick => v === "sun" || v === "night" || v === "dusk" || v === "day";
const isCandour = (v: string): v is CandourPick => v === "push" || v === "once" || v === "along";
const isHear = (v: string): v is HearPick => v === "here" || v === "half" || v === "openai" || v === "text";
export const isManner = (v: string): v is MannerPick => /^[012][012]$/.test(v);

// ---------- between her manner and the dials the daemon keeps (src/athena/manner.py) ----------
// Each of the nine places, and each of the three candours, is a different instruction in her mind: a dial
// has five steps, and the instruction changes from 1 to 2 and from 2 to 3.

const WARMTH = [1, 2, 3] as const;
const BREVITY = [3, 2, 1] as const;
const CHALLENGE: Record<CandourPick, number> = { along: 1, once: 2, push: 3 };

const near = (steps: readonly number[], dial: number): 0 | 1 | 2 => {
  let best: 0 | 1 | 2 = 0;
  for (const i of [1, 2] as const) if (Math.abs(steps[i]! - dial) < Math.abs(steps[best]! - dial)) best = i;
  return best;
};
export const mannerOf = (w: WritingTone): MannerPick => `${near(WARMTH, w.warmth)}${near(BREVITY, w.brevity)}`;
export const candourOf = (w: WritingTone): CandourPick => (w.challenge <= 1 ? "along" : w.challenge === 2 ? "once" : "push");
export const dialsOf = (m: MannerPick) => ({ warmth: WARMTH[Number(m[0])]!, brevity: BREVITY[Number(m[1])]! });

/** What a way of talking needs on this computer. */
const SIDES: Record<HearPick, readonly VoiceDirection[]> = { here: ["hear", "speak"], half: ["speak"], openai: [], text: [] };

/** The sides whose files are not here, and not on their way either. */
export function missing(status: VoiceStatus | null, pick: HearPick): { side: VoiceDirection; mb: number }[] {
  const here = status?.here;
  if (!here) return [];
  return SIDES[pick].filter((s) => here[s].state !== "ready" && here[s].state !== "installing").map((side) => ({ side, mb: here[side].size_mb }));
}

/** It can be settled by a word alone: nothing has to be downloaded for it, and no voice leaves this computer. Anything
 *  else is a question, with a size or a destination in it. */
export const plainly = (status: VoiceStatus | null, pick: string): boolean => pick === "text" || ((pick === "here" || pick === "half") && !!status?.here && !missing(status, pick).length);

/** They write to her: she needs no microphone for it. */
export const writes = (pick: string): boolean => pick === "text" || pick === "half";

/** How they talk now, as the settings have it (ADR 0096). */
export function hearOf({ hearing, talking }: Tone): HearNow {
  if (hearing.mode === "system") return "openai";
  if (hearing.mode === "whisper") return talking.mode === "text" ? "ear" : "here";
  return talking.mode === "text" ? "text" : "half";
}

const PICK_OF: Partial<Record<EngineId, MindPick>> = {
  claude_code: "claude",
  codex: "chatgpt",
  muse_code: "muse",
  claude_api: "claude",
  openai_api: "chatgpt",
  muse: "muse",
  athena_trial: "invite",
  local: "local",
  scripted: "simulated",
};
/** It is paid for by use, on a key of the person's own. */
export const onKey = (id: EngineId | null): boolean => id === "claude_api" || id === "openai_api" || id === "muse";
export const enginePickOf = (id: EngineId): MindPick | null => PICK_OF[id] ?? null;

const MIND_MARK: Record<Exclude<MindPick, "simulated">, MarkId> = { claude: "claude", chatgpt: "openai", muse: "meta", local: "local", invite: "theta" };
/** The mark of whoever makes it; of a simulated one, none but her own. */
export function markOf(id: EngineId): MarkId {
  const pick = enginePickOf(id);
  return pick && pick !== "simulated" ? MIND_MARK[pick] : "theta";
}

/** How much of her is decided by each answer, in whatever order it comes. */
const SHARE: Partial<Record<StepId, number>> = {
  engine: 0.2,
  sign: 0.17,
  voice: 0.1,
  light: 0.1,
  form: 0.1,
  manner: 0.1,
  candour: 0.08,
  hear: 0.1,
};

const PART: Partial<Record<StepId, LabelId>> = {
  engine: "mind",
  voice: "voice",
  light: "light",
  form: "form",
  manner: "tone",
  candour: "tone",
  hear: "hear",
};

export interface Her {
  /** She had her first thought: her eyes are open. */
  readonly awake: boolean;
  /** She can think from now on. `eyes: false`: they open in a moment, in a scene of their own. */
  wake(how?: { eyes?: false }): void;
  /** Another mind is being tried. The one she has still counts, should the window close before that one answered. */
  asleep(): void;
  readonly picks: Readonly<Picks>;
  enginePick(id: string): EnginePick | null;
  hearPick(id: string): HearPick | null;
  manner(): MannerPick | undefined;

  /** Whose turn her eyes are. */
  attend(): void;
  /** It can be asked here at all: without her on the stage there is no form to choose. */
  can(step: ShortStep): boolean;

  /** An answer: she changes, its label says so, and the daemon keeps it. `now`: without a scene. `hers`: it was
   *  left to her, so whatever the settings say already stays as it was set, to the last dial. */
  set(step: StepId, id: string, how?: { now?: boolean; keep?: boolean; hers?: boolean }): void;
  /** What holds when it is left to her: what is in force, else what the app starts with. */
  usual(step: StepId): string;
  /** Put off: she works with what is usual, and that part of her stays a drawing. */
  postpone(step: StepId): void;
  /** A step is asked again: its answer no longer counts. */
  reopen(step: StepId): void;
  /** Everything the daemon already knows, as picks (a meeting that goes on, or is opened again). */
  recall(): void;

  /** The names of all her parts, still open. */
  names(): void;
  /** No label at all. */
  dark(): void;
  label(id: LabelId, what: { value: string; mark?: MarkId } | "open" | "later"): void;
  /** It lights up for a moment, or until the next one does (0). */
  lit(id: LabelId, ms?: number): void;
  unlit(): void;
  busy(id: LabelId, words: string): void;
  /** What is still open in her stays a drawing. */
  bare(): void;
  progress(): void;
  /** A store the daemon refused. */
  refused(step: StepId, e: unknown): void;
  dispose(): void;
}

export function createHer(m: Meet): Her {
  const { scene, sound, live, daemon } = m.out;
  const picks: Picks = {};
  let awake = m.kept.awake;
  const timers = new Map<LabelId, ReturnType<typeof setTimeout>>();

  /** A download goes on while the meeting does: its label says how far it is. */
  const off = daemon.onVoice((status: VoiceStatus) => {
    const coming = [status.hear, status.speak].filter((s) => s.state === "installing");
    const share = coming.reduce((sum, s) => sum + (s.progress ?? 0), 0) / (coming.length || 1);
    her.busy("hear", coming.length ? t("meet.hear.coming", { n: Math.round(share) }) : "");
  });

  const patch = (id: LabelId, p: Partial<LabelView>) => {
    const labels = m.view.getState().labels;
    m.view.setState({ labels: { ...labels, [id]: { ...labels[id], ...p } } });
  };

  function toneWords(): string {
    const words: string[] = [];
    if (picks.manner && !m.kept.later.includes("manner")) words.push(mannerWords(picks.manner));
    if (picks.candour && !m.kept.later.includes("candour")) words.push(t(`meet.tone.${picks.candour}` as MessageKey));
    if (!words.length) return "";
    const all = words.join(comma());
    return all[0]!.toUpperCase() + all.slice(1);
  }

  /** What the label of a step says. */
  function wordsFor(step: StepId): { value: string; mark?: MarkId } | null {
    switch (step) {
      case "engine": {
        if (!picks.engine) return null;
        if (picks.engine === "simulated") return { value: t("meet.engine.simulated") };
        const name = t(picks.engine === "invite" ? "meet.engine.invite.set" : `meet.engine.${picks.engine}`);
        return { value: m.cap && onKey(m.engine) ? t("meet.engine.cap", { name, cap: wholeUsdOf(m.cap) }) : name, mark: MIND_MARK[picks.engine] };
      }
      case "voice":
        return picks.voice ? { value: t(`meet.voice.${picks.voice}` as MessageKey) } : null;
      case "light":
        return picks.light ? { value: picks.light === "sun" ? t("meet.light.clock") : t(`meet.light.${picks.light}` as MessageKey) } : null;
      case "form":
        return picks.form ? { value: nameOf(picks.form) } : null;
      case "manner":
      case "candour": {
        const value = toneWords();
        return value ? { value } : null;
      }
      case "hear": {
        if (!picks.hear) return null;
        const mark = ({ here: "talk", half: "tell", openai: "openai", text: "type", ear: "ear" } as const)[picks.hear];
        return { value: t(`meet.hear.set.${picks.hear}`), mark };
      }
      default:
        return null;
    }
  }

  /** Hearing and speaking are one choice here and two settings there, and which of the two ways she speaks
   *  is the tone's (ADR 0096). */
  async function storeHear(pick: HearPick): Promise<void> {
    const speaks = pick === "here" || pick === "half";
    await daemon.setVoice({
      hear: pick === "here" ? "on_device" : pick === "openai" ? "chatgpt" : "off",
      speak: speaks ? "on_device" : pick === "openai" ? "chatgpt" : "off",
      ...(speaks ? { voice: m.voice } : {}),
    });
    if (pick !== "text") await daemon.setTone({ talking: { mode: pick === "half" ? "summaries" : "talk" } });
  }

  /** Written in this meeting: the settings this window knows may not have it yet. */
  const written = new Set<StepId>();
  /** The settings say it already, or null when nobody here can tell. */
  function holds(step: StepId): boolean | null {
    const view = daemon.settings();
    if (!view) return null;
    if (written.has(step)) return false;
    const { look, tone } = view;
    switch (step) {
      case "light":
        return picks.light === "sun" ? look.light_by === "clock" : look.light_by === "hand" && LIGHT_OF[look.palette] === picks.light;
      case "form":
        return look.form === picks.form;
      case "manner":
        return mannerOf(tone.writing) === picks.manner;
      case "candour":
        return candourOf(tone.writing) === picks.candour;
      case "hear":
        return hearOf(tone) === picks.hear;
      default:
        // a voice kept for the day she speaks again is not told while she is silent (src/athena/tone.py)
        return null;
    }
  }

  /** Hands a choice to the daemon. */
  function store(step: StepId): void {
    let sent: Promise<unknown> | null = null;
    if (step === "light" && picks.light) {
      const body: LookBody = picks.light === "sun" ? { light_by: "clock", palette: PALETTE_OF[lightAt(m.out.now())] } : { light_by: "hand", palette: PALETTE_OF[picks.light] };
      sent = daemon.setLook(body);
    } else if (step === "form" && picks.form) sent = daemon.setLook({ form: picks.form });
    else if (step === "voice" && picks.voice) sent = daemon.setTone({ talking: { voice: picks.voice } });
    else if (step === "manner" && picks.manner) sent = daemon.setTone({ writing: dialsOf(picks.manner) });
    else if (step === "candour" && picks.candour) sent = daemon.setTone({ writing: { challenge: CHALLENGE[picks.candour] } });
    else if (step === "hear" && picks.hear && picks.hear !== "ear") sent = storeHear(picks.hear);
    if (sent) written.add(step);
    sent?.catch((e: unknown) => her.refused(step, e));
  }

  function take(step: StepId, id: string): void {
    if (step === "engine" && isMind(id)) picks.engine = id;
    else if (step === "voice") picks.voice = id as VoiceId;
    else if (step === "light" && isLightPick(id)) picks.light = id;
    else if (step === "form" && isForm(id)) picks.form = id;
    else if (step === "manner" && isManner(id)) picks.manner = id;
    else if (step === "candour" && isCandour(id)) picks.candour = id;
    else if (step === "hear" && (isHear(id) || id === "ear")) picks.hear = id;
  }

  /** How she looks and sounds with it. */
  function wear(step: StepId, now: boolean): void {
    const { stage } = scene;
    if (step === "engine") stage.set("mind", true, now);
    if (step === "light" && picks.light) void m.lights.stay(picks.light === "sun" ? lightAt(m.out.now()) : picks.light);
    if (step === "form" && picks.form) void m.cast.wear(picks.form);
    if (step === "voice" && picks.voice) {
      stage.set("voice", true, now);
      m.voice = picks.voice;
      sound.voice = picks.voice;
      live.warm(picks.voice);
      m.keep({ voice: picks.voice });
    }
    if (step === "manner" && picks.manner) {
      stage.set("tone", true, now);
      stage.to({ smile: [0.03, 0.14, 0.34][Number(picks.manner[0])]! });
      if (picks.manner[1] === "0") m.keep({ quick: true });
      if (picks.manner[1] === "2") m.keep({ quick: false });
    }
    if (step === "candour") stage.set("tone", true, now);
    if (step === "hear") stage.set("hear", true, now);
  }

  const her: Her = {
    get awake() {
      return awake;
    },
    wake(how = {}) {
      awake = true;
      m.keep({ awake: true });
      m.view.setState({ works: true });
      if (how.eyes === false) return;
      scene.stage.set("eyes", true);
      scene.stage.to({ lid: 0 });
      her.progress();
    },
    asleep() {
      awake = false;
      scene.stage.to({ lid: 1 }, 3);
    },
    get picks() {
      return picks;
    },
    enginePick: (id) => (isEnginePick(id) ? id : null),
    hearPick: (id) => (isHear(id) ? id : null),
    manner: () => picks.manner,

    attend() {
      const { stage } = scene;
      const { page } = m.out;
      if (!awake) return stage.look("you");
      if (page.field.text()) {
        const { w, h } = page.size();
        return stage.look([w / 2, h - 40]);
      }
      stage.look(m.seal.holding || m.asks.hand !== null ? "pointer" : "you");
    },
    can: (step) => step !== "form" || scene.stage.form !== null,

    set(step, id, how = {}) {
      take(step, id);
      m.keep({ did: m.kept.did.includes(step) ? m.kept.did : [...m.kept.did, step], later: m.kept.later.filter((s) => s !== step) });
      wear(step, !!how.now);
      const part = PART[step];
      const words = wordsFor(step);
      if (part && words) her.label(part, words);
      her.progress();
      // what is left to her stays as it is, and a dial may stand between two of the places they can point at
      const same = how.hers ? holds(step) !== false : (step === "manner" || step === "candour") && holds(step) === true;
      if (how.keep !== false && !same) store(step);
      if (part && !how.now) {
        her.lit(part, 2600);
        if (awake) scene.stage.nod(0.5);
        scene.line.run("hot", 1);
      }
    },
    usual(step) {
      const view = daemon.settings();
      switch (step) {
        case "voice":
          return picks.voice ?? m.voice;
        case "light":
          return picks.light ?? (view?.look.light_by === "clock" && !m.lights.touched ? "sun" : m.lights.stands);
        case "form":
          return picks.form ?? m.cast.who;
        case "manner":
          return picks.manner ?? (view ? mannerOf(view.tone.writing) : "11");
        case "candour":
          return picks.candour ?? (view ? candourOf(view.tone.writing) : "once");
        case "hear":
          return picks.hear ?? (view ? hearOf(view.tone) : "text");
        default:
          return "";
      }
    },
    postpone(step) {
      const id = her.usual(step);
      if (id) take(step, id);
      m.keep({ later: m.kept.later.includes(step) ? m.kept.later : [...m.kept.later, step], did: m.kept.did.includes(step) ? m.kept.did : [...m.kept.did, step] });
      const part = PART[step];
      if (part) her.label(part, part === "tone" && toneWords() ? { value: toneWords() } : "later");
      her.progress();
    },
    reopen(step) {
      m.keep({ did: m.kept.did.filter((s) => s !== step), later: m.kept.later.filter((s) => s !== step) });
    },
    recall() {
      // whoever was awake when the window closed opens her eyes when she is found again
      scene.stage.set("eyes", awake);
      scene.stage.to({ lid: awake ? 0 : 1 }, 3);
      const view = daemon.settings();
      if (!view) return;
      const w = view.tone.writing;
      if (m.kept.did.includes("light")) picks.light = view.look.light_by === "clock" ? "sun" : LIGHT_OF[view.look.palette];
      if (m.kept.did.includes("form")) picks.form = isForm(view.look.form) ? view.look.form : DEFAULT_FORM;
      if (m.kept.did.includes("manner")) picks.manner = mannerOf(w);
      if (m.kept.did.includes("candour")) picks.candour = candourOf(w);
      if (m.kept.did.includes("hear")) picks.hear = hearOf(view.tone);
      if (m.kept.did.includes("voice") && m.kept.voice) picks.voice = m.kept.voice;
      const engine = m.engine ? enginePickOf(m.engine) : null;
      if (m.kept.did.includes("engine") && engine) picks.engine = engine;
      for (const step of m.kept.did) {
        const part = PART[step];
        wear(step, true);
        if (m.kept.later.includes(step)) {
          if (part) her.label(part, "later");
          continue;
        }
        const words = wordsFor(step);
        if (part && words) her.label(part, words);
      }
      her.progress();
    },

    names() {
      const { labels } = m.view.getState();
      const next = { ...labels };
      for (const id of Object.keys(next) as LabelId[]) if (!next[id].at) next[id] = { ...next[id], at: "open" };
      m.view.setState({ labels: next });
    },
    dark() {
      const { labels } = m.view.getState();
      m.view.setState({ labels: Object.fromEntries(Object.keys(labels).map((id) => [id, NO_LABEL])) as typeof labels, about: null });
    },
    label(id, what) {
      if (what === "open") patch(id, { ...NO_LABEL, at: "open" });
      else if (what === "later") patch(id, { at: "later", value: t("meet.label.later"), mark: undefined });
      else patch(id, { at: "set", value: what.value, mark: what.mark });
    },
    lit(id, ms = 1800) {
      clearTimeout(timers.get(id));
      patch(id, { lit: true });
      if (ms) timers.set(id, setTimeout(() => patch(id, { lit: false }), ms));
    },
    unlit() {
      for (const id of timers.keys()) clearTimeout(timers.get(id));
      const { labels } = m.view.getState();
      m.view.setState({ labels: Object.fromEntries(Object.entries(labels).map(([id, l]) => [id, { ...l, lit: false }])) as typeof labels });
    },
    busy(id, words) {
      if (m.view.getState().labels[id].busy !== words) patch(id, { busy: words });
    },
    bare() {
      const open = (step: StepId) => !m.kept.did.includes(step) || m.kept.later.includes(step);
      scene.stage.set("mind", !open("engine"));
      scene.stage.set("eyes", awake);
      scene.stage.set("voice", !open("voice"));
      scene.stage.set("tone", !open("manner"));
      scene.stage.set("hear", !open("hear"));
      scene.stage.set("draw", !open("engine"));
    },
    progress() {
      let share = 0;
      for (const [step, s] of Object.entries(SHARE) as [StepId, number][]) {
        if (step === "sign" ? awake : m.kept.did.includes(step) && !m.kept.later.includes(step)) share += s;
      }
      scene.stage.to({ prog: Math.min(0.97, share) });
    },
    refused(step, e) {
      const part = PART[step];
      if (part) her.label(part, "later");
      if (!m.kept.later.includes(step)) m.keep({ later: [...m.kept.later, step] });
      her.progress();
      m.view.setState({ note: { text: daemon.why(e) } });
      m.mind.soon("g.unkept");
    },
    dispose: off,
  };
  return her;
}

/** "Even and short", as the field and the label name a place of it. */
export function mannerWords(pick: MannerPick): string {
  const warmth = t((["meet.manner.plain", "meet.manner.even", "meet.manner.kind"] as const)[Number(pick[0])]!);
  if (pick[1] === "1") return warmth;
  return t(pick[1] === "0" ? "meet.manner.and.short" : "meet.manner.and.full", { warmth });
}
