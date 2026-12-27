// The shape of a voice on its card: the sentence it says there, with its real timing, drawn at that voice's
// own pitch. A higher voice has narrower waves, and where it pauses the line is flat.

import { recordings, type Recording } from "../live/recordings";
import type { VoiceId } from "../types";

/** The middle pitch of each voice in Hz, measured on its recordings. */
const PITCH: Record<VoiceId, number> = { af_heart: 190, af_bella: 195, bf_emma: 183, am_michael: 111, bm_george: 145 };

const VOWELS = "iɪɛæaɑɔɒʌəɐᵊᵻuʊAIOQWYɜɚ";
const QUIET = "ˈˌː .,?";
/** How many moments of the sentence are told apart, and how many points the line has. */
const MOMENTS = 60;
const POINTS = 264;
const WIDTH = 132;
const MIDDLE = 17;
const HEIGHT = 15;

/** How loud each moment is, from the sounds that are said in it. */
function loudness(r: Recording): Float32Array {
  const out = new Float32Array(MOMENTS);
  [...r.ph].forEach((sound, i) => {
    const loud = VOWELS.includes(sound) ? 1 : QUIET.includes(sound) ? 0.06 : 0.4;
    const from = Math.max(0, Math.floor((r.at[i]! / r.ms) * MOMENTS));
    const to = (r.at[i + 1]! / r.ms) * MOMENTS;
    for (let k = from; k < to && k < MOMENTS; k++) out[k] = Math.max(out[k]!, loud);
  });
  return out;
}

function draw(voice: VoiceId, r: Recording): string {
  const loud = loudness(r);
  let d = `M0 ${MIDDLE}`;
  let now = 0;
  for (let i = 0; i <= POINTS; i++) {
    now += (loud[Math.min(MOMENTS - 1, Math.floor((i / POINTS) * MOMENTS))]! - now) * 0.16;
    const x = i / 2;
    const ends = Math.min(1, x / 8, (WIDTH - x) / 8);
    const y = MIDDLE - Math.sin((x / WIDTH) * Math.PI * 2 * (PITCH[voice] / 9)) * now * HEIGHT * ends;
    d += `L${x} ${y.toFixed(1)}`;
  }
  return d;
}

const drawn = new Map<VoiceId, string>();

/** The line for a card. A voice whose sentence is not here has a flat one. */
export function shapeOf(voice: VoiceId): string {
  const known = drawn.get(voice);
  if (known) return known;
  const r = recordings.get("v.pv", voice);
  if (!r) return `M0 ${MIDDLE}H${WIDTH}`;
  const d = draw(voice, r);
  drawn.set(voice, d);
  return d;
}
