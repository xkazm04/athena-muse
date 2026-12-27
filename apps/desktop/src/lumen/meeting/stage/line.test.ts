// A line at rest is not drawn again, which only works when everything that can be asked of it wakes it up. The canvas
// only pretends here; how it looks is seen on the bench.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLine, type DrawnLine } from "./line";

let line: DrawnLine;
let draws = 0;
/** The lowest place a stroke went to since it was asked. */
let lowest = 0;

/** Answers everything, and has nothing to show. */
function pretend(): CanvasRenderingContext2D {
  const own: Record<string, unknown> = {
    clearRect: () => (draws += 1),
    measureText: () => ({ width: 40, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 40, actualBoundingBoxAscent: 30, actualBoundingBoxDescent: 0 }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    quadraticCurveTo: (_x: number, y: number) => (lowest = Math.max(lowest, y)),
  };
  return new Proxy(own, { get: (t, k) => (String(k) in t ? t[String(k)] : () => {}) }) as unknown as CanvasRenderingContext2D;
}

/** So many seconds of pictures. Says how many of them were drawn. */
function go(seconds: number): number {
  const before = draws;
  for (let t = 0; t < seconds; t += 1 / 60) line.frame(1 / 60, null, { on: false, level: 0, wave: null });
  return draws - before;
}
function open(calm: boolean): void {
  line = createLine(document.createElement("canvas"), { calm, light: "night" });
  line.size(1280, 720, 1);
  line.goto(360.5, true);
  go(2);
}

beforeEach(() => {
  draws = 0;
  vi.stubGlobal("Path2D", class {
    moveTo() {}
    lineTo() {}
    addPath() {}
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => pretend()) as never);
});
afterEach(() => {
  line.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ASKED: Record<string, () => void> = {
  "to go somewhere": () => line.goto(500.5),
  "to be somewhere": () => line.goto(500.5, true),
  "to change a number": () => line.to({ her: 1 }),
  "to have a number": () => line.jump({ warm: 1 }),
  "to flash": () => line.run("warm"),
  "to lift under a card": () => line.bump("card", 640, 100, 6),
  "to write a word": () => line.word("Anna", { h: 90 }),
  "for another light": () => line.light("day"),
  "for another window": () => line.size(1700, 960, 1),
  "to take a pen": () => line.penDown(600, 350),
  "for some letters of a signature": () => line.approve(0.5),
};

describe.each([false, true])("a line at rest, asked for less movement: %s", (calm) => {
  beforeEach(() => open(calm));

  it("is not drawn again", () => {
    expect(go(2)).toBe(0);
  });

  it.each(Object.keys(ASKED))("is drawn when it is asked %s", (what) => {
    ASKED[what]!();
    expect(go(0.2)).toBeGreaterThan(0);
  });
});

describe("a line that is hit", () => {
  it("swings, and comes to rest again", () => {
    open(false);
    line.hit(500, 30, 20);
    expect(go(0.5)).toBeGreaterThan(20);
    go(8);
    expect(go(1)).toBe(0);
  });

  it("stands still for somebody who asked for that", () => {
    open(true);
    line.hit(500, 30, 20);
    line.pointer(500, 300, true);
    expect(go(1)).toBe(0);
  });
});

describe("a voice on the line", () => {
  /** How far below the line your voice reaches. */
  const dips = (): number => {
    const wave = Float32Array.from({ length: 256 }, (_, i) => Math.sin(i));
    lowest = 0;
    for (let i = 0; i < 40; i++) line.frame(1 / 60, null, { on: true, level: 0.8, wave });
    return lowest - line.y;
  };

  it("swings both ways, and only rises while something hangs there", () => {
    open(false);
    line.jump({ you: 1 });
    expect(dips()).toBeGreaterThan(4);
    line.jump({ up: 1 });
    expect(dips()).toBeLessThan(1);
  });
});

describe("ATHENA", () => {
  it("closes into the mark, and says how large that is", async () => {
    open(true);
    line.word("ATHENA", { h: 122, col: "hot" });
    const { height, stroke } = await line.theta();
    expect(height).toBeCloseTo(122);
    expect(stroke).toBeGreaterThan(1);
    line.drop();
    go(1);
    expect(line.spelled()).toBeNull();
  });
});
