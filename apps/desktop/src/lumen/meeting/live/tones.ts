// The small sounds of the page: a tick, a plucked string, a chord that opens. Each is quieter than her voice.

import type { Desk } from "./desk";

/** D minor, five tones to the octave: any two of them agree, so a hand may run along the line. */
const SCALE = [146.83, 174.61, 196, 220, 261.63, 293.66, 349.23, 392, 440, 523.25, 587.33];

/** A string's overtones: how high, how strong, how long. */
const STRING = [
  [1, 1, 2.6],
  [2, 0.42, 1.7],
  [3, 0.22, 1.1],
  [4.02, 0.1, 0.7],
  [5.03, 0.06, 0.45],
] as const;

/** Opens a gain at `at` and lets it die away. Zero first: a new gain stands at 1 until its first event. */
function swell(gain: AudioParam, at: number, attack: number, peak: number, decay: number) {
  gain.value = 0;
  gain.setValueAtTime(0.0001, at);
  gain.linearRampToValueAtTime(peak, at + attack);
  gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
}

export function tick({ ac, small }: Desk, strength: number, hz: number) {
  const at = ac.currentTime;
  const tone = ac.createOscillator();
  const gain = ac.createGain();
  tone.frequency.setValueAtTime(hz, at);
  tone.frequency.exponentialRampToValueAtTime(hz * 0.55, at + 0.05);
  swell(gain.gain, at, 0.002, 0.045 * strength, 0.07);
  tone.connect(gain).connect(small);
  tone.start(at);
  tone.stop(at + 0.2);
}

/** `height` 0 to 1 walks up the scale. */
export function pluck({ ac, small }: Desk, height: number, strength: number) {
  const hz = SCALE[Math.max(0, Math.min(SCALE.length - 1, Math.floor(height * SCALE.length)))]!;
  const at = ac.currentTime + 0.005;
  STRING.forEach(([over, loud, long], i) => {
    const tone = ac.createOscillator();
    const gain = ac.createGain();
    tone.type = i ? "sine" : "triangle";
    // a string is a hair too high in the moment it is struck
    tone.frequency.setValueAtTime(hz * over * 1.006, at);
    tone.frequency.exponentialRampToValueAtTime(hz * over, at + 0.06);
    swell(gain.gain, at, 0.004, 0.11 * strength * loud, long * (0.6 + strength));
    tone.connect(gain).connect(small);
    tone.start(at);
    tone.stop(at + 4);
  });
}

/** Each tone twice, a little apart, under a filter that opens and closes again. */
export function chord({ ac, small }: Desk, tones: readonly number[], strength: number, attack: number, decay: number, step: number) {
  const at = ac.currentTime;
  tones.forEach((hz, i) =>
    [-4, 4].forEach((cents) => {
      const tone = ac.createOscillator();
      const gain = ac.createGain();
      const shade = ac.createBiquadFilter();
      tone.type = "sawtooth";
      tone.detune.value = cents;
      tone.frequency.value = hz;
      shade.type = "lowpass";
      shade.frequency.setValueAtTime(180, at);
      shade.frequency.linearRampToValueAtTime(hz * 3.2, at + attack);
      shade.frequency.linearRampToValueAtTime(200, at + attack + decay);
      swell(gain.gain, at + i * step, attack, strength, decay);
      tone.connect(shade).connect(gain).connect(small);
      tone.start(at + i * step);
      tone.stop(at + i * step + attack + decay + 0.2);
    }),
  );
}
