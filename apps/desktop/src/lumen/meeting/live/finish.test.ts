// What the model gives back becomes a line of hers. The "speech" here is a tone for each sound.

import { describe, expect, it } from "vitest";
import { finish, RATE } from "./finish";

const STEP = 600; // 25 ms
type Tone = "voice" | "hiss" | "quiet";

/** Each letter as a tone of so many steps, with two steps of quiet around all of them. */
function raw(letters: [letter: string, tone: Tone, steps: number][], loud = 0.3) {
  const steps = [2, ...letters.map(([, , n]) => n), 2];
  const y = new Float32Array(steps.reduce((a, b) => a + b) * STEP);
  let at = 2 * STEP;
  for (const [, tone, n] of letters) {
    const hz = tone === "voice" ? 200 : 5000;
    if (tone !== "quiet") for (let i = at; i < at + n * STEP; i++) y[i] = Math.sin((2 * Math.PI * hz * i) / RATE) * loud;
    at += n * STEP;
  }
  return { sounds: letters.map(([l]) => l).join(""), raw: { y, steps, letters: letters.map((_, i) => i) } };
}
/** How loud it is from one ms to another. */
const loudness = (y: Float32Array, from: number, to: number) => {
  const part = y.subarray(from * 24, to * 24);
  return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
};

describe("a sentence that was just made", () => {
  const two = raw([["a", "voice", 10], [".", "quiet", 4], [" ", "quiet", 1], ["b", "voice", 10]]);

  it("pauses at a full stop as long as her recorded lines do", () => {
    const { y, times, sounds, ms } = finish(two.raw, two.sounds, false);
    expect(sounds).toBe("a.b");
    const [a, , b, end] = times as [number, number, number, number];
    expect(Math.abs(b - (a + 250) - 400)).toBeLessThan(40);
    expect(end).toBeLessThanOrEqual(ms);
    expect(loudness(y, a + 300, b - 40)).toBeLessThan(0.001);
  });

  it("is as loud as they are, whatever the model gave, and never too loud", () => {
    for (const loud of [0.02, 0.3, 0.9]) {
      const { raw: r, sounds } = raw([["a", "voice", 20]], loud);
      const { y, times } = finish(r, sounds, false);
      expect(loudness(y, times[0]! + 50, times[1]! - 50)).toBeCloseTo(0.105, 2);
      expect(y.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThanOrEqual(0.921);
    }
  });

  it("begins and ends with nearly nothing, and without a click", () => {
    const { y, times, ms } = finish(two.raw, two.sounds, false);
    expect(times[0]).toBeLessThan(60);
    expect(ms - times.at(-1)!).toBeLessThan(140);
    expect([Math.abs(y[0]!), Math.abs(y.at(-1)!)]).toEqual([0, 0]);
  });

  it("knows when each word is heard", () => {
    const { heard, times } = finish(two.raw, two.sounds, false);
    expect(heard(0, 1)).toEqual([times[0], times[0]! + 250]);
    expect(heard(3, 4)![0]).toBe(times[2]);
    expect(heard(7, 9)).toBeNull();
  });
});

describe("the small uh behind a British line", () => {
  // "cats", and after the s a voice again
  const cats = raw([["k", "hiss", 2], ["a", "voice", 6], ["t", "quiet", 2], ["s", "hiss", 5], [".", "voice", 4]]);
  it("is cut off", () => {
    const { y, ms } = finish(cats.raw, cats.sounds, true);
    expect(loudness(y, ms - 60, ms)).toBeLessThan(0.005);
    expect(ms).toBeLessThan(finish(cats.raw, cats.sounds, false).ms - 40);
  });
  it("is not looked for where a line ends in a vowel", () => {
    const { raw: r, sounds } = raw([["k", "hiss", 2], ["a", "voice", 6], [".", "voice", 4]]);
    expect(finish(r, sounds, true).ms).toBe(finish(r, sounds, false).ms);
  });
});
