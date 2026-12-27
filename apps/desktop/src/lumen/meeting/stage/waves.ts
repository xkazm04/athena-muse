// What the line carries (ADR 0113): her voice where she sits on it, and yours in the middle. Both are the
// real shape of the sound at this moment, so what you see is what is heard. Offsets are shares, the line
// gives them their height.

import type { EarsNow, LineGoals } from "../types";
import { POINTS } from "./string";

const LAST = POINTS - 1;
/** Her wave has this many numbers, and its middle is the moment that is heard. */
const HER = 200;
/** How much of the wave a point of the line steps over. */
const PACE = 0.164;
/** What is left of a wave after one sixtieth of a second when nothing feeds it any more. */
const FADE = 0.6;

const bell = (d: number, sharp: number) => Math.exp(-d * d * sharp);
/** The share to go towards a goal in `dt`, when it is `per60` in one sixtieth of a second. */
const share = (per60: number, dt: number) => 1 - (1 - per60) ** (dt * 60);

export class Waves {
  readonly her = new Float32Array(POINTS);
  readonly you = new Float32Array(POINTS);
  /** How loud you are, smoothed: quick to rise, slow to fall. */
  hum = 0;
  private t = 0;

  move(dt: number, wave: Float32Array | null, ears: EarsNow, s: Pick<LineGoals, "her" | "you" | "cx" | "cw">): void {
    this.t += dt;
    this.hers(dt, wave, s);
    const level = ears.on ? ears.level : 0;
    if (ears.on && ears.wave) this.yours(dt, ears.wave, level, s.you);
    else this.standIn(dt, level, s.you);
  }

  private hers(dt: number, wave: Float32Array | null, s: Pick<LineGoals, "her" | "cx" | "cw">): void {
    const left = FADE ** (dt * 60);
    for (let i = 0; i < POINTS; i++) {
      const o = i - s.cx * LAST;
      const j = Math.floor((o * PACE) / s.cw + HER / 2);
      this.her[i] = wave && j >= 0 && j < HER ? wave[j]! * bell(o / (POINTS * s.cw), 1.3) * s.her : this.her[i]! * left;
    }
  }

  private yours(dt: number, wave: Float32Array, level: number, strength: number): void {
    this.hum += (level - this.hum) * share(level > this.hum ? 0.5 : 0.16, dt);
    const last = wave.length - 1;
    const near = Math.min(1, dt * 34);
    for (let i = 0; i < POINTS; i++) {
      const d = (i - LAST / 2) / (POINTS * 0.17);
      const q = (d / 3.1 + 0.5) * last;
      const a = Math.floor(q);
      const here = a >= 0 && a < last ? wave[a]! + (wave[a + 1]! - wave[a]!) * (q - a) : 0;
      this.you[i]! += (here * bell(d, 1.25) * this.hum * strength - this.you[i]!) * near;
    }
  }

  /** Somebody else does the listening and only says how loud it is: a wave that stands for yours. */
  private standIn(dt: number, level: number, strength: number): void {
    this.hum += (level - this.hum) * share(0.3, dt);
    for (let i = 0; i < POINTS; i++) {
      const d = (i - LAST / 2) / (POINTS * 0.16);
      const wave = Math.sin(i * 0.31 + this.t * 9) * 0.55 + Math.sin(i * 0.17 - this.t * 13) * 0.45;
      this.you[i] = wave * bell(d, 1.4) * this.hum * strength;
    }
  }

  get resting(): boolean {
    return this.hum < 0.003 && this.her.every((h) => Math.abs(h) < 0.002);
  }
}
