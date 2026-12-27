// What her mouth and the line need of a piece of speech: how loud it is right now, and the shape of the sound
// that is heard right now. Only numbers, no sound card.

import type { Track } from "../types";

/** One piece of speech as samples, with its loudness every 10 ms (its own loudest moment is 1). */
export interface Samples {
  y: Float32Array;
  hz: number;
  loud: Float32Array;
  /** Silence in front that does not belong to it, in ms. */
  lead: number;
}

/** How many numbers the shape of the sound has (`VoiceNow.wave`). */
export const WAVE = 200;

export function samplesOf(y: Float32Array, hz: number, lead = 0): Samples {
  const hop = Math.round(hz / 100);
  const loud = new Float32Array(Math.ceil(y.length / hop));
  let most = 0.001;
  for (let i = 0; i < loud.length; i++) {
    let sum = 0;
    const end = Math.min(y.length, (i + 1) * hop);
    for (let j = i * hop; j < end; j++) sum += y[j]! * y[j]!;
    loud[i] = Math.sqrt(sum / hop);
    most = Math.max(most, loud[i]!);
  }
  for (let i = 0; i < loud.length; i++) loud[i] = Math.min(1, (loud[i]! / most) * 1.05);
  return { y, hz, loud, lead };
}

function loudAt(s: Samples, ms: number): number {
  const at = (ms + s.lead) / 10;
  const i = Math.floor(at);
  if (i < 0 || i >= s.loud.length - 1) return 0;
  return s.loud[i]! + (s.loud[i + 1]! - s.loud[i]!) * (at - i);
}

/** Eases `wave` towards the sound at `ms`. It starts where the sound rises through zero, so that a vowel
 *  stands still on the line instead of running along it. */
function waveAt(s: Samples, ms: number, wave: Float32Array) {
  const { y, hz } = s;
  const from = Math.floor(((ms + s.lead) / 1000) * hz);
  const last = Math.min(y.length - 2, from + Math.floor(hz / 90));
  let zero = from;
  while (zero > 0 && zero < last && !(y[zero]! <= 0 && y[zero + 1]! > 0)) zero++;
  const step = (hz / 24000) * 3.4;
  let soft = 0;
  for (let i = 0; i < wave.length; i++) {
    const at = Math.floor(zero + (i - wave.length / 2) * step);
    soft += ((y[at] ?? 0) - soft) * 0.5;
    wave[i]! += (soft * 3.4 - wave[i]!) * 0.55;
  }
}

const VOWELS = "iɪɛæaɑɔɒʌəɐᵊᵻuʊAIOQWYɜɚ";
const SOFT = "mnŋlɹwjvðzʒ";

/** How far a sound opens the mouth, where nothing can be heard and only its name is known. */
function openness(sound: string): number {
  if (VOWELS.includes(sound)) return 0.8;
  if ("ˈˌː".includes(sound)) return 0.7;
  if (SOFT.includes(sound)) return 0.45;
  if (" .,?".includes(sound)) return 0;
  return 0.22;
}

export interface Mouth {
  readonly wave: Float32Array;
  /** The loudness at `ms` of this piece; `wave` follows. Without samples both are made up from its sounds. */
  read(samples: Samples | null, track: Track, ms: number, length: number): number;
  /** She is silent: the shape lies down. */
  rest(): void;
}

export function createMouth(): Mouth {
  const wave = new Float32Array(WAVE);
  let open = 0;

  const mime = (track: Track, ms: number, length: number) => {
    let i = 0;
    while (i < track.ph.length && (track.at[i + 1] ?? Infinity) < ms) i++;
    const goal = ms < 0 || ms > length ? 0 : openness(track.ph[i] ?? " ");
    open += (goal - open) * 0.3;
    for (let k = 0; k < WAVE; k++) {
      const x = k - WAVE / 2;
      wave[k] = Math.sin(x * 0.19 + ms * 0.021) * 0.5 * open + Math.sin(x * 0.41 - ms * 0.034) * 0.25 * open;
    }
    return open;
  };

  return {
    wave,
    read(samples, track, ms, length) {
      if (!samples) return mime(track, ms, length);
      waveAt(samples, ms, wave);
      return loudAt(samples, ms);
    },
    rest() {
      for (let i = 0; i < WAVE; i++) wave[i]! *= 0.8;
    },
  };
}
