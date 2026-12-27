// Made-up voices for tests, at 16 kHz: tones that rise and fall like syllables. Two seeds are two people.

import { FRAME } from "../tape";

export function babble(seed: number, ms: number): Float32Array {
  let s = seed * 7919;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out = new Float32Array(ms * 16);
  for (let hz = 180; hz < 6000; hz *= 1.35) {
    const turn = random() * 6;
    let level = 0;
    let goal = 0;
    for (let i = 0; i < out.length; i++) {
      if (i % 1280 === 0) goal = random() ** 2;
      level += (goal - level) / 200;
      out[i]! += Math.sin((2 * Math.PI * hz * i) / 16000 + turn) * level * 0.05;
    }
  }
  return out;
}

/** What the microphone sends: 32 ms of what it hears, then the same 32 ms of what she plays. */
export function* frames(heard: Float32Array, own?: Float32Array) {
  for (let i = 0; i + FRAME <= heard.length; i += FRAME) {
    const both = new Float32Array(2 * FRAME);
    both.set(heard.subarray(i, i + FRAME));
    if (own) both.set(own.subarray(i, i + FRAME), FRAME);
    yield both;
  }
}

/** Several sounds at once: each with how loud it is, and by how many ms it is late. */
export function together(ms: number, ...parts: [sound: Float32Array, loud: number, late: number][]): Float32Array {
  const out = new Float32Array(ms * 16);
  for (const [sound, loud, late] of parts) for (let i = 0; i < sound.length && i + late * 16 < out.length; i++) out[i + late * 16]! += sound[i]! * loud;
  return out;
}
