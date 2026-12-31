// What the first meeting remembers while it is going on (ADR 0113): the order of its steps, and how far
// this person got. The answers themselves live where every other part of Athena reads them, in the daemon's
// settings; here stands only what the settings cannot say: which questions were asked, and which were put
// off. It is kept in the webview's storage, so a meeting that was interrupted goes on
// where it was, and it is emptied when the meeting is over.

import { localKey } from "../../lib/local";
import { VOICES } from "./voices";
import type { VoiceId } from "./types";

/** The meeting, in its order. */
export const ORDER = [
  "ears", // she asks whether she may hear you
  "name",
  "engine", // what she thinks with; the only step nobody can skip
  "sign", // her first message, which goes out when you sign it, and her first thought
  "draw", // who draws her pictures, and one of herself, for whoever wants it
  "pace", // the short questions, or she chooses
  "voice",
  "light",
  "form",
  "manner",
  "candour",
  "hear", // how you talk with each other every day
  "summary",
  "next", // she becomes the mark on the line, and the app is theirs
] as const;

export type StepId = (typeof ORDER)[number];

/** The short questions about how she should be: any of them may be put off, and she can answer them all. */
export const SHORT = ["voice", "light", "form", "manner", "candour", "hear"] as const satisfies readonly StepId[];
export type ShortStep = (typeof SHORT)[number];

const at = (s: StepId): number => ORDER.indexOf(s);
/** `a` comes before `b` in the meeting. */
export const before = (a: StepId, b: StepId): boolean => at(a) < at(b);

export interface Kept {
  /** The step the meeting stands at. */
  at: StepId;
  name: string;
  /** The voice of this meeting, once they chose one: speaking may still be off in the settings. */
  voice?: VoiceId;
  /** Answered, by the person or by her for them. */
  did: StepId[];
  /** Put off: she works with a default, and brings it up again. */
  later: StepId[];
  /** Her first message went out and came back: she is awake. */
  awake: boolean;
  /** The person answers fast, so she speaks shorter. */
  quick: boolean;
  /** They went on to the plain pages in the middle. */
  left?: true;
  /** The meeting came to its end. */
  done: boolean;
}

export const FRESH: Kept = { at: "ears", name: "", did: [], later: [], awake: false, quick: false, done: false };

export const KEPT_KEY = "athena.meeting";

const isStep = (v: unknown): v is StepId => typeof v === "string" && (ORDER as readonly string[]).includes(v);
const steps = (v: unknown): StepId[] => (Array.isArray(v) ? [...new Set(v.filter(isStep))] : []);
/** Where an earlier Athena asked something that is asked no more: whoever stopped there goes on after it, and is not
 *  asked again what they had answered already. */
const GONE: Readonly<Record<string, StepId>> = { wish: "engine", twin: "summary" };
const standsAt = (v: unknown): StepId => (isStep(v) ? v : typeof v === "string" && Object.hasOwn(GONE, v) ? GONE[v]! : FRESH.at);

/** What storage holds, made whole: a step this version no longer has, or a value it does not know, is left out. */
export function parseKept(raw: string | null): Kept {
  let v: Partial<Record<keyof Kept, unknown>> = {};
  try {
    v = (raw ? JSON.parse(raw) : {}) as typeof v;
  } catch {
    // storage that cannot be read starts afresh
  }
  if (!v || typeof v !== "object") v = {};
  return {
    at: standsAt(v.at),
    name: typeof v.name === "string" ? v.name : "",
    ...(VOICES.some((x) => x.id === v.voice) ? { voice: v.voice as VoiceId } : {}),
    did: steps(v.did),
    later: steps(v.later),
    awake: v.awake === true,
    quick: v.quick === true,
    ...(v.left === true ? { left: true } : {}),
    done: v.done === true,
  };
}

export function readKept(): Kept {
  try {
    return parseKept(localStorage.getItem(localKey(KEPT_KEY)));
  } catch {
    return { ...FRESH };
  }
}

export function writeKept(kept: Kept): void {
  try {
    // once it is over, nothing the person said stays here
    localStorage.setItem(localKey(KEPT_KEY), JSON.stringify(kept.done ? { ...FRESH, at: "next", done: true } : kept));
  } catch {
    // storage blocked: the meeting still works, it only cannot be picked up again
  }
}

/** What the page begins with: where they were, or from the beginning when that meeting was over. */
export function keptToGoOn(): Kept {
  const kept = readKept();
  if (kept.done) return { ...FRESH };
  delete kept.left;
  return kept;
}

/** It ended before she had a mind: only without an engine does it go on. */
const asleepToTheEnd = (kept: Kept): boolean => kept.at === "summary" && !kept.awake;

/** The window was closed in the middle of a meeting that had begun: it goes on where it was. */
export function brokenOff(): boolean {
  const kept = readKept();
  if (kept.done || kept.left || asleepToTheEnd(kept)) return false;
  return kept.name !== "" || kept.did.length > 0;
}

/** They left it in the middle, and are at home now: it is over, and nothing that was said in it stays here. */
export function closeLeft(): void {
  const kept = readKept();
  if (kept.left && !kept.done) writeKept({ ...kept, done: true });
}

/** She has a mind by now that did not come from the first message: nobody goes on with the meeting that waited for it. */
export function closeAsleep(): void {
  const kept = readKept();
  if (!kept.done && asleepToTheEnd(kept)) writeKept({ ...kept, done: true });
}

/** The short questions still to come. `can`: which of them can be asked at all (no form without a stage). */
export function left(kept: Kept, can: (s: ShortStep) => boolean = () => true): ShortStep[] {
  return SHORT.filter((s) => !kept.did.includes(s) && can(s));
}

/** The step a meeting that was interrupted goes on with: where it stood, and never past something it needs. */
export function resumeAt(kept: Kept, engine: boolean): StepId {
  if (!engine && !before(kept.at, "engine")) return "engine";
  return kept.at;
}
