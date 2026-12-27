// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Track, VoiceNow } from "../types";
import { mouthAt, SHAPE, Speech, stressIn } from "./speech";

/** Each sound takes 100 ms. */
const track = (ph: string): Track => ({ ph, at: Array.from({ length: ph.length + 1 }, (_, i) => i * 100), w: [], c: [] });
const at = (t: number, ph: string, name: (typeof SHAPE)[number]) => mouthAt(track(ph), t)[SHAPE.indexOf(name)]!;
const saying = (t: number | null, tr: Track | null, loud = 0.5): VoiceNow => ({ t, loud, wave: new Float32Array(200), talking: t !== null, track: tr });

describe("the shape of her mouth", () => {
  it("is closed on an m and open on an a", () => {
    expect(at(50, "m", "press")).toBeGreaterThan(0.4);
    expect(at(50, "m", "jaw")).toBeCloseTo(0);
    expect(at(50, "a", "jaw")).toBeGreaterThan(0.4);
    expect(at(50, "a", "press")).toBe(0);
  });

  it("is nearly closed on a b between two open sounds", () => {
    expect(at(150, "aba", "jaw")).toBeLessThan(at(50, "aba", "jaw") * 0.5);
    expect(at(150, "aba", "press")).toBeGreaterThan(0.25);
  });

  it("closes a little in a pause, however short", () => {
    const jaw = (ph: string) => mouthAt({ ph, at: [0, 100, 140, 240], w: [], c: [] }, 120)[0]!;
    expect(jaw("a.a")).toBeLessThan(jaw("aaa") * 0.6);
  });

  it("makes two shapes of a sound that is two", () => {
    expect(at(20, "O", "jaw")).toBeGreaterThan(at(90, "O", "jaw"));
    expect(at(90, "O", "pucker")).toBeGreaterThan(at(20, "O", "pucker"));
  });

  it("is at rest before, after and without words", () => {
    for (const shape of [mouthAt(track("a"), -500), mouthAt(track("a"), 900), mouthAt(null, 0)]) expect(Math.max(...shape)).toBe(0);
  });
});

describe("a stress", () => {
  it("counts once, when it begins", () => {
    const t = track("əˈa ˌa");
    expect(stressIn(t, 90, 110)).toBe(1);
    expect(stressIn(t, 110, 130)).toBe(0);
    expect(stressIn(t, 390, 410)).toBe(0.35);
  });
});

describe("her voice in her", () => {
  it("moves her lips only when she has a mind", () => {
    const [with_, without] = [new Speech(), new Speech()];
    const tr = track("aaaa");
    for (let t = 0; t < 300; t += 16) {
      with_.move(0.016, saying(t, tr), true);
      without.move(0.016, saying(t, tr), false);
    }
    expect(with_.shape[0]).toBeGreaterThan(0.3);
    expect(without.shape[0]).toBe(0);
    expect(without.level).toBeGreaterThan(0.3);
  });

  it("travels outwards and is gone a second after she stops", () => {
    const s = new Speech();
    const tr = track("a".repeat(20));
    for (let t = 0; t < 400; t += 16) s.move(0.016, saying(t, tr), true);
    expect(s.history[2]).toBeGreaterThan(0.3);
    expect(s.history[39]).toBe(0);
    expect(s.resting).toBe(false);
    for (let i = 0; i < 100; i++) s.move(0.016, saying(null, null, 0), true);
    expect(s.resting).toBe(true);
  });
});
