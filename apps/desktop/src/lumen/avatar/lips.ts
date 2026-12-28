// Her lips where no sound of hers reaches the window (ADR 0123): her replies are read or written there, so her
// mouth says a sentence of its own, over and over. Sounds as meeting/stage/speech.ts reads them, about twelve a
// second. Nothing is heard, and nothing claims to be.

import type { Track, VoiceNow } from "../meeting/types";

const SAID = "ðə wɪnd kˈʌmz əlˈɔŋ ðə wˈɔːl, ænd ˈɛvɹi bˈɜɹd nˈoʊz ɪt. ";
const SOUND_MS = 82;
const LIPS: Track = { ph: SAID, at: Array.from({ length: SAID.length + 1 }, (_, i) => i * SOUND_MS), w: [], c: [] };
const LIPS_MS = SAID.length * SOUND_MS;
export const WAVE = new Float32Array(200);

/** What she says at this second of it. */
export function says(t: number): VoiceNow {
  const ms = (t * 1000) % LIPS_MS;
  const quiet = ".?,! ".includes(SAID[Math.floor(ms / SOUND_MS)] ?? " ");
  const loud = quiet ? 0.08 : 0.42 + 0.22 * Math.sin(t * 9.1) + 0.12 * Math.sin(t * 23);
  for (let i = 0; i < WAVE.length; i++) WAVE[i] = loud * 0.5 * Math.sin(i * 0.34 + t * 31) * Math.sin(i * 0.051 + t * 7);
  return { t: ms, loud, wave: WAVE, talking: true, track: LIPS };
}

const FLAT = new Float32Array(200);
export const SILENT: VoiceNow = { t: null, loud: 0, wave: FLAT, talking: false, track: null };
