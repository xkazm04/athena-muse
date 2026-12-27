// @vitest-environment node
import { describe, expect, it } from "vitest";
import { type Moment, Teller, type Vector } from "./signals";
import { mouthAt, STEPS } from "./speech";

const vector = (): Vector => ({
  t: 0,
  dt: 0,
  wake: 0,
  head: { yaw: 0, pitch: 0, roll: 0 },
  eyes: { left: 0, right: 0, x: 0, y: 0 },
  brow: 0,
  mouth: { open: 0, wide: 0, round: 0, press: 0, teeth: 0 },
  voice: { on: 0, loud: 0, beat: 0, hist: new Float32Array(64), wave: new Float32Array(128) },
  hear: { on: 0, loud: 0, hist: new Float32Array(64) },
  think: 0,
  parts: { mind: 1, eyes: 1, voice: 1, tone: 1, hear: 1, draw: 1 },
  touch: { x: 0, y: 0, on: 0 },
  light: { night: 0, dusk: 0, day: 0 },
  col: { bg: [0, 0, 0], ink: [0, 0, 0], cool: [0, 0, 0], hot: [0, 0, 0], you: [0, 0, 0] },
  calm: false,
  detail: 0,
});
const quiet: Moment = {
  dt: 1 / 60,
  yaw: 0,
  pitch: 0,
  roll: 0,
  eyes: [0, 0],
  lid: 0,
  blink: 0,
  brow: 0,
  nodding: 0,
  shape: mouthAt(null, 0),
  talking: false,
  loud: 0,
  beat: 0,
  heard: new Float32Array(STEPS),
  wave: null,
  you: 0,
  think: 0,
  parts: { mind: 1, eyes: 1, voice: 1, tone: 1, hear: 1, draw: 1 },
  touch: [0, 0, 0],
  light: "night",
  colours: { bg: [0.1, 0.1, 0.1], cool: [0.2, 0.2, 0.2], hot: [0.3, 0.3, 0.3], you: [0.4, 0.4, 0.4] },
  leaving: false,
  calm: false,
  detail: 0,
};
/** What she is told after so many pictures of the same moment. */
const told = (more: Partial<Moment>, pictures = 1, teller = new Teller(vector())): Vector => {
  for (let i = 0; i < pictures; i++) teller.tell({ ...quiet, ...more });
  return teller.s;
};
const sound = (ph: string) => mouthAt({ ph, at: [0, 100], w: [], c: [] }, 50);

describe("what a living form is told", () => {
  it("has the head in degrees, up and to her left as she reads them", () => {
    const { head } = told({ yaw: 0.1, pitch: 0.1, roll: 0.1 });
    expect(head.yaw).toBeCloseTo(5.73);
    expect(head.pitch).toBeCloseTo(-5.73);
    expect(head.roll).toBeCloseTo(-5.73);
  });

  it("never sends an eye beyond its end", () => {
    const { eyes } = told({ eyes: [2, -2] });
    expect([eyes.x, eyes.y]).toEqual([1, -1]);
  });

  it("closes the lids for a blink, for sleep, and a little for a look down", () => {
    expect(told({}).eyes.left).toBe(0);
    expect(told({ blink: 1 }).eyes.left).toBe(1);
    expect(told({ lid: 1 }).eyes.right).toBe(1);
    const down = told({ eyes: [0, -0.3] }).eyes.left;
    expect(down).toBeGreaterThan(0.1);
    expect(down).toBeLessThan(0.5);
  });

  it("keeps her lips closed on an m, however loud she is", () => {
    // on the way from an open sound the jaw is still down when the lips meet
    const both = sound("m").map((v, i) => Math.max(v, sound("a")[i]!));
    const m = told({ shape: both, loud: 1, talking: true }).mouth;
    const a = told({ shape: sound("a"), loud: 0.6, talking: true }).mouth;
    expect(m.press).toBe(1);
    expect(m.open).toBeLessThan(0.1);
    expect(a.open).toBeGreaterThan(0.8);
    expect(a.press).toBe(0);
  });

  it("carries her loudness on from the stage's forty steps to her sixty-four", () => {
    const heard = new Float32Array(STEPS).map((_, i) => 1 - i / STEPS);
    const { hist } = told({ heard }).voice;
    expect(hist[0]).toBe(1);
    expect(hist[20]).toBeCloseTo(1 - 21 / STEPS, 2);
    expect(hist[63]).toBe(0);
  });

  it("lets her hear the person while they speak, and for a moment after", () => {
    const teller = new Teller(vector());
    told({ you: 0.5 }, 40, teller);
    expect(teller.s.hear.on).toBeGreaterThan(0.9);
    expect(teller.s.hear.hist[3]).toBeGreaterThan(0.4);
    told({}, 6, teller);
    expect(teller.s.hear.on).toBeGreaterThan(0.4);
    told({}, 90, teller);
    expect(teller.s.hear.on).toBeLessThan(0.02);
  });

  it("brings another light little by little, and at once when the page has changed at once", () => {
    const slow = new Teller(vector());
    told({ light: "night" }, 1, slow);
    expect(slow.s.light).toEqual({ night: 1, dusk: 0, day: 0 });
    told({ light: "dusk" }, 6, slow);
    expect(slow.s.light.dusk).toBeGreaterThan(0.2);
    expect(slow.s.light.dusk).toBeLessThan(0.6);
    slow.relight();
    told({ light: "day" }, 1, slow);
    expect(slow.s.light).toEqual({ night: 0, dusk: 0, day: 1 });
  });

  it("leaves whoever is on her way out in the colours she had", () => {
    const teller = new Teller(vector());
    told({}, 1, teller);
    told({ leaving: true, colours: { ...quiet.colours, bg: [1, 1, 1] } }, 1, teller);
    expect(teller.s.col.bg[0]).toBe(0.1);
  });

  it("goes on in her other form with the voice she has", () => {
    const [night, day] = [new Teller(vector()), new Teller(vector())];
    told({ talking: true, loud: 0.7, heard: new Float32Array(STEPS).fill(0.7) }, 30, night);
    day.follow(night.s);
    expect(day.s.t).toBe(night.s.t);
    expect(day.s.voice.on).toBe(night.s.voice.on);
    expect(day.s.voice.hist).toEqual(night.s.voice.hist);
    expect(day.s.voice.hist).not.toBe(night.s.voice.hist);
  });
});
