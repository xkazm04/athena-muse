// The setup's walk: the answers the person gave on the way through engine, tone and twin, how each came
// (theirs, Athena's, Not sure yet, a default), and which steps are done. It is kept on this computer
// (ADR 0090, 6): it describes the walk through the screens, not a setting. Everything that changes
// Athena (the engine, the key, the cap, the tone, the twin) goes to the daemon when it is confirmed.
// A hovered option is a preview, never an answer: the blueprint reads it through `val`.

import { create } from "zustand";
import { localKey } from "../../lib/local";

export type SetupPhase = "engine" | "tone" | "twin";
export const SETUP_PHASES: readonly SetupPhase[] = ["engine", "tone", "twin"];

/** How an answer came: the person's own, Athena's (Decide for me), Not sure yet, or a default. */
export type How = "you" | "athena" | "assumed" | "default" | "skipped";

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
export type Answers = Record<string, Json>;

export interface Walk {
  v: 1;
  /** The greeting was passed. */
  seen: boolean;
  a: Record<SetupPhase, Answers>;
  how: Record<SetupPhase, Record<string, How>>;
  done: Partial<Record<SetupPhase, boolean>>;
  /** When each signature was made (ISO 8601). */
  signed: Partial<Record<SetupPhase, string>>;
  /** Scratch a step keeps between visits: the dials, a round's picks, the key's last four. */
  x: Record<string, Json>;
  /** The twin this setup made (ADR 0090, 5). */
  twinId?: string;
  /** "Not now" on the twin. */
  twinSkipped?: boolean;
}

export const STORE_KEY = "athena.lumen.setup";

export const blank = (): Walk => ({
  v: 1,
  seen: false,
  a: { engine: {}, tone: {}, twin: {} },
  how: { engine: {}, tone: {}, twin: {} },
  done: {},
  signed: {},
  x: {},
});

function isWalk(v: unknown): v is Walk {
  if (!v || typeof v !== "object") return false;
  const w = v as Partial<Walk>;
  return w.v === 1 && !!w.a && !!w.how && typeof w.a === "object" && typeof w.how === "object";
}

export function readWalk(): Walk {
  try {
    const raw = window.localStorage.getItem(localKey(STORE_KEY));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!isWalk(parsed)) return blank();
    const b = blank();
    return { ...b, ...parsed, a: { ...b.a, ...parsed.a }, how: { ...b.how, ...parsed.how } };
  } catch {
    return blank();
  }
}

function writeWalk(w: Walk): void {
  try {
    window.localStorage.setItem(localKey(STORE_KEY), JSON.stringify(w));
  } catch {
    // storage blocked: the walk holds for this session only
  }
}

/** A hovered option, previewed in the blueprint. */
export interface Preview {
  phase: SetupPhase;
  id: string;
  v: Json;
}

/** What the last answer changed in the blueprint, named at the top of the next question. */
export interface Landed {
  slot: string;
  label: string;
  /** The step it is shown above; set when the next question renders. */
  at: string | null;
}

interface WalkState {
  walk: Walk;
  pv: Preview | null;
  landed: Landed | null;
  /** A part that just took an answer, numbered so the same part pulses again. */
  pulse: { slot: string; n: number } | null;
  /** The blueprint has the whole stage (B). */
  exposed: boolean;
  /** L1 and L2: what a part or Details opened, over the stage. */
  layer: Layer | null;
  set: (fn: (w: Walk) => void) => void;
  reset: (phase: SetupPhase) => void;
  forget: () => void;
}

export interface Layer {
  /** The part or step it opened from. */
  from: string;
  title: string;
  /** L2: a record opened from L1. */
  record: { title: string; id: string } | null;
}

export const useWalk = create<WalkState>()((set, get) => ({
  walk: typeof window === "undefined" ? blank() : readWalk(),
  pv: null,
  landed: null,
  pulse: null,
  exposed: false,
  layer: null,
  set: (fn) => {
    const next = JSON.parse(JSON.stringify(get().walk)) as Walk;
    fn(next);
    writeWalk(next);
    set({ walk: next });
  },
  reset: (phase) =>
    get().set((w) => {
      w.a[phase] = {};
      w.how[phase] = {};
      w.done[phase] = false;
      delete w.signed[phase];
      for (const k of Object.keys(w.x)) if (k.startsWith(`${phase}.`)) delete w.x[k];
      if (phase === "twin") w.twinSkipped = false;
    }),
  forget: () => {
    writeWalk(blank());
    set({ walk: blank(), pv: null, landed: null, pulse: null, exposed: false, layer: null });
  },
}));

/** Tests start from what storage holds now. */
export function rereadWalk(): void {
  useWalk.setState({ walk: readWalk(), pv: null, landed: null, pulse: null, exposed: false, layer: null });
}

// ---------- reading the walk (the blueprint reads a preview first) ----------

export function val(phase: SetupPhase, id: string, s: Pick<WalkState, "walk" | "pv"> = useWalk.getState()): Json | undefined {
  if (s.pv && s.pv.phase === phase && s.pv.id === id) return s.pv.v;
  return s.walk.a[phase][id];
}

export const isPv = (phase: SetupPhase, id: string, s: Pick<WalkState, "pv"> = useWalk.getState()) =>
  !!s.pv && s.pv.phase === phase && s.pv.id === id;

export const howOf = (phase: SetupPhase, id: string, s: Pick<WalkState, "walk"> = useWalk.getState()) => s.walk.how[phase][id];

export const has = (phase: SetupPhase, id: string, s: Pick<WalkState, "walk" | "pv"> = useWalk.getState()) =>
  val(phase, id, s) !== undefined;

/** A part's state from one answer: previewed, assumed (Not sure yet), set or still empty. */
export function stateOf(phase: SetupPhase, id: string, s: Pick<WalkState, "walk" | "pv"> = useWalk.getState()): PartState {
  if (isPv(phase, id, s)) return "ghost";
  if (howOf(phase, id, s) === "assumed") return "assumed";
  return has(phase, id, s) ? "set" : "empty";
}

/** How a part of the blueprint reads: dashed and empty, previewed, set, live, a default, warm, or later. */
export type PartState = "empty" | "ghost" | "set" | "live" | "assumed" | "default" | "warm" | "later" | "faint";

export function setPreview(pv: Preview | null): void {
  const cur = useWalk.getState().pv;
  if (cur === pv || (cur && pv && cur.phase === pv.phase && cur.id === pv.id && JSON.stringify(cur.v) === JSON.stringify(pv.v))) return;
  useWalk.setState({ pv });
}

export function pulse(slot: string | null | undefined): void {
  if (!slot) return;
  const n = (useWalk.getState().pulse?.n ?? 0) + 1;
  useWalk.setState({ pulse: { slot, n } });
}

/** Every "Not sure yet", as [phase, step id]: the summary's Revisit later lists them. */
export function assumed(w: Walk): [SetupPhase, string][] {
  return SETUP_PHASES.flatMap((p) => Object.entries(w.how[p]).filter(([, h]) => h === "assumed").map(([id]) => [p, id] as [SetupPhase, string]));
}
