// What her voice does to her (ADR 0113). The sounds of what she says, with their times, become shapes of a
// mouth, stresses become small nods, and loudness becomes a history that travels outwards through the lines of
// the ground and through her. The sound itself is played elsewhere: this only reads where it is.

import type { Track, VoiceNow } from "../types";
import { ease } from "./springs";

/** How the mouth stands, each 0 to about 1: how far the jaw drops, lips forward or rounded, rolled in, pressed,
 *  teeth showing above and below, corners pulled apart, corners up. */
export const SHAPE = ["jaw", "funnel", "pucker", "rollLow", "rollUp", "press", "upper", "lower", "stretch", "corners"] as const;
export type MouthShape = Record<(typeof SHAPE)[number], number>;

/** One row for each group of sounds: the ten numbers of a shape, and how strongly it pulls. A closed mouth
 *  pulls hardest, because that is what the eye checks. */
const ROWS: readonly (readonly [sounds: string, ...shape: number[]])[] = [
  ["pbm", 0, 0, 0.05, 0.3, 0.22, 0.55, 0, 0, 0, 0, 3.2],
  ["fv", 0.06, 0, 0, 0.62, 0, 0, 0.28, 0, 0.05, 0, 2.6],
  ["θð", 0.13, 0, 0, 0, 0, 0, 0.14, 0.22, 0.1, 0, 1.2],
  ["tdnlɾʔ", 0.12, 0, 0, 0, 0, 0, 0.1, 0.22, 0.12, 0.02, 0.8],
  ["sz", 0.06, 0.05, 0, 0, 0, 0, 0.16, 0.3, 0.22, 0.04, 1.1],
  ["ɹɜɚ", 0.14, 0.24, 0.16, 0, 0, 0, 0.05, 0.12, 0, 0, 1.2],
  ["ʃʒʧʤ", 0.09, 0.4, 0.1, 0, 0, 0, 0.14, 0.22, 0, 0, 1.6],
  ["kɡŋh", 0.17, 0, 0, 0, 0, 0, 0.04, 0.12, 0.06, 0, 0.5],
  ["w", 0.05, 0.08, 0.52, 0, 0, 0, 0, 0, 0, 0, 1.8],
  ["j", 0.1, 0, 0, 0, 0, 0, 0.05, 0.12, 0.24, 0.12, 0.8],
  ["i", 0.1, 0, 0, 0, 0, 0, 0.1, 0.16, 0.36, 0.22, 1.1],
  ["ɪ", 0.17, 0, 0, 0, 0, 0, 0.08, 0.14, 0.22, 0.1, 1],
  ["ɛ", 0.32, 0, 0, 0, 0, 0, 0.08, 0.16, 0.18, 0.06, 1.1],
  ["æa", 0.46, 0, 0, 0, 0, 0, 0.1, 0.18, 0.22, 0.04, 1.2],
  ["ɑ", 0.52, 0.04, 0, 0, 0, 0, 0, 0.14, 0, 0, 1.2],
  ["ɔɒ", 0.42, 0.28, 0.06, 0, 0, 0, 0, 0.1, 0, 0, 1.2],
  ["ʌ", 0.33, 0.04, 0, 0, 0, 0, 0.04, 0.12, 0.04, 0, 1],
  ["əɐᵊᵻ", 0.2, 0.04, 0, 0, 0, 0, 0.04, 0.1, 0.04, 0, 0.6],
  ["u", 0.09, 0.16, 0.46, 0, 0, 0, 0, 0, 0, 0, 1.4],
  ["ʊ", 0.15, 0.16, 0.28, 0, 0, 0, 0, 0.05, 0, 0, 1.1],
];
const PULL = SHAPE.length;
const SOUNDS = new Map<string, readonly number[]>(ROWS.flatMap(([sounds, ...shape]) => [...sounds].map((c) => [c, shape] as const)));
/** Kokoro writes these with one letter, and the mouth makes two shapes. */
const GLIDES: Readonly<Record<string, string>> = { A: "ɛɪ", I: "aɪ", O: "ɔʊ", Q: "əʊ", W: "aʊ", Y: "ɔɪ" };
const FIRST_SHARE = 0.58;
const LENGTHS = "ˈˌː";
const PAUSES = ".?,! ";

/** Ms a sound reaches beyond its own time, and how much earlier than the sound the mouth is there. */
const SPREAD = 62;
const LEAD = 34;
/** Ms around now in which sounds can still matter. */
const BEFORE = 140;
const AFTER = 170;

/** The history: this many steps of loudness, this many a second. */
export const STEPS = 40;
const STEP_RATE = 42;

/** The shape of the mouth at `t` ms into what she says. */
export function mouthAt(track: Track | null, t: number, out: Float32Array = new Float32Array(SHAPE.length)): Float32Array {
  out.fill(0);
  if (!track) return out;
  const { ph, at } = track;
  let sum = 0;
  const pull = (shape: readonly number[] | undefined, from: number, to: number) => {
    if (!shape) return;
    const share = nearness(t, from, to, SPREAD) * shape[PULL]!;
    if (!share) return;
    for (let i = 0; i < SHAPE.length; i++) out[i]! += shape[i]! * share;
    sum += share;
  };
  for (let j = 0; j < ph.length; j++) {
    const [from, to] = [at[j], at[j + 1]];
    if (from === undefined || to === undefined || from >= t + AFTER) break;
    if (to < t - BEFORE) continue;
    const c = ph[j]!;
    if (LENGTHS.includes(c)) continue;
    const glide = GLIDES[c];
    if (glide) {
      const half = from + (to - from) * FIRST_SHARE;
      pull(SOUNDS.get(glide[0]!), from, half);
      pull(SOUNDS.get(glide[1]!), half, to);
    } else if (SOUNDS.has(c)) pull(SOUNDS.get(c), from, to);
    // a pause closes the mouth: it takes its share and brings no shape
    else if (PAUSES.includes(c)) sum += nearness(t, from, to, 50);
  }
  const scale = sum > 0 ? 1 / Math.max(sum, 0.55) : 0;
  for (let i = 0; i < SHAPE.length; i++) out[i]! *= scale;
  return out;
}

function nearness(t: number, from: number, to: number, spread: number): number {
  const d = Math.abs(t - (from + to) / 2) / ((to - from) / 2 + spread);
  return d >= 1 ? 0 : 0.5 + 0.5 * Math.cos(d * Math.PI);
}

/** The mouth for a voice of which only the sound is known: louder opens it, and how often the sound turns around
 *  says whether it is a wide one with teeth or a round one. */
export function mouthOf(loud: number, wave: Float32Array, out: Float32Array): Float32Array {
  out.fill(0);
  let turns = 0;
  for (let i = 1; i < wave.length; i++) if (wave[i - 1]! < 0 !== wave[i]! < 0) turns++;
  const bright = Math.min(1, (turns / Math.max(1, wave.length)) * BRIGHT);
  const set = (part: (typeof SHAPE)[number], share: number) => (out[SHAPE.indexOf(part)] = share * Math.min(1, loud * 1.3));
  set("jaw", 0.5 - 0.2 * bright);
  set("pucker", 0.34 * (1 - bright) ** 2);
  set("stretch", 0.26 * bright);
  set("lower", 0.24 * bright);
  set("upper", 0.12 * bright);
  return out;
}
/** A sound that turns around at every so-many-eth of its numbers is as bright as speech gets. */
const BRIGHT = 5;
/** So much louder than a moment ago is a stress. */
const STRESSED = 0.22;

/** The strongest stress that begins between two moments: 1, 0.35 or 0. */
export function stressIn(track: Track, from: number, to: number): number {
  let most = 0;
  for (let j = 0; j < track.ph.length; j++) {
    const at = track.at[j];
    if (at === undefined || at < from || at >= to) continue;
    const c = track.ph[j];
    most = Math.max(most, c === "ˈ" ? 1 : c === "ˌ" ? 0.35 : 0);
  }
  return most;
}

export class Speech {
  /** She says something right now, and where in it she is. */
  talking = false;
  loud = 0;
  /** Loudness, smoothed, and its last second, newest first. */
  level = 0;
  readonly history = new Float32Array(STEPS);
  /** Jumps up on a stressed syllable and fades. */
  beat = 0;
  /** How hard a stress hits right now: the head nods with it. */
  stress = 0;
  readonly shape = new Float32Array(SHAPE.length);
  private readonly ring = new Float32Array(STEPS);
  private readonly goal = new Float32Array(SHAPE.length);
  private step = 0;
  private last = 0;
  private track: Track | null = null;

  /** `lips`: her mouth moves. Before she has a mind only her voice is there. */
  move(dt: number, voice: VoiceNow | null, lips: boolean): void {
    const t = voice?.talking ? voice.t : null;
    this.loud = voice?.loud ?? 0;
    this.talking = lips && t !== null;
    const before = this.level;
    this.travel(dt);
    this.stress = 0;
    this.beat *= Math.exp(-dt * 5.5);
    if (this.talking && voice?.track && t !== null) this.follow(voice.track, t);
    else this.track = null;
    if (this.talking && voice && !voice.track) {
      mouthOf(voice.loud, voice.wave, this.goal);
      if (this.loud - before > STRESSED && this.beat < 0.2) this.beat = this.stress = 0.5 + 0.5 * this.loud;
    } else mouthAt(this.talking ? this.track : null, (t ?? 0) + LEAD, this.goal);
    const near = ease(30, dt);
    for (let i = 0; i < SHAPE.length; i++) this.shape[i]! += (this.goal[i]! - this.shape[i]!) * near;
  }

  private follow(track: Track, t: number): void {
    if (track !== this.track || t < this.last) this.last = 0;
    this.track = track;
    this.stress = stressIn(track, this.last, t);
    this.last = t;
    if (this.stress) this.beat = Math.max(this.beat, this.stress * (0.55 + 0.45 * this.loud));
  }

  /** Loudness travels: each step hands on what it had. */
  private travel(dt: number): void {
    this.level += (this.loud - this.level) * ease(26, dt);
    this.step += dt * STEP_RATE;
    while (this.step >= 1) {
      this.step--;
      this.ring.copyWithin(1, 0, STEPS - 1);
      this.ring[0] = this.level;
    }
    for (let i = 0; i < STEPS; i++) {
      const older = this.ring[i]!;
      const newer = i ? this.ring[i - 1]! : this.level;
      this.history[i] = i < STEPS - 1 ? older + (newer - older) * this.step : older;
    }
  }

  /** Nothing is said and nothing of it is left in the lines. */
  get resting(): boolean {
    return !this.talking && this.level < 0.002 && this.history.every((h) => h < 0.002);
  }
}
