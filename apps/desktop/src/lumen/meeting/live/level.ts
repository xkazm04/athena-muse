// What the line on the page shows of what she hears: how loud it is, and the shape of the sound. The shape is
// drawn at the same height for a quiet person and a loud one, so the loudest of the last seconds sets the scale.

import type { EarsNow } from "../types";

export interface Level {
  /** The newest 32 ms. `somebody`: a person speaks; anything else stays small. */
  hear(loud: number, wave: Float32Array, somebody: boolean): void;
  rest(): void;
  now(on: boolean): EarsNow;
}

export function createLevel(): Level {
  let level = 0;
  let scale = 0.03;
  let shape: Float32Array | null = null;
  return {
    hear(loud, wave, somebody) {
      const most = wave.reduce((m, x) => Math.max(m, Math.abs(x)), 0.004);
      scale += (Math.max(most, 0.025) - scale) * (most > scale ? 0.6 : 0.03); // up at once, down slowly
      if (shape?.length !== wave.length) shape = new Float32Array(wave.length);
      for (let i = 0; i < wave.length; i++) shape[i] = wave[i]! / scale;
      const goal = somebody ? Math.min(1, 0.3 + loud * 9) : Math.min(0.22, loud * 5);
      level += (goal - level) * 0.4;
    },
    rest() {
      level = 0;
      shape = null;
    },
    now: (on) => ({ on, level: on ? level : 0, wave: on ? shape : null }),
  };
}
