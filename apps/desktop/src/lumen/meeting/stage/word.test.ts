import { beforeAll, describe, expect, it, vi } from "vitest";
import { barOf, glyphs } from "./letters";
import { joined, layout, Word } from "./word";

const ROOM = 1280;
const PICTURE = 1 / 60;
const go = (w: Word, seconds: number) => {
  for (let t = 0; t < seconds; t += PICTURE) w.move(PICTURE);
};
const spelled = (text: string) => glyphs(text).map((g) => g.c);

beforeAll(() => {
  // no canvas here: whatever is not drawn as strokes is as wide as a guess
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal("Path2D", class {});
});

describe("the letters of a name", () => {
  it("are capitals, each with its accents apart", () => {
    expect(glyphs("Šárka")).toEqual([
      { c: "S", marks: ["\u030c"] },
      { c: "A", marks: ["\u0301"] },
      { c: "R", marks: [] },
      { c: "K", marks: [] },
      { c: "A", marks: [] },
    ]);
  });

  it("are the same however the accent was typed", () => {
    expect(glyphs("Zoe\u0308")).toEqual(glyphs("Zoë"));
  });

  it("lose an accent nobody drew, and never the letter under it", () => {
    expect(glyphs("ạ")).toEqual([{ c: "A", marks: [] }]);
  });

  it("know what has no accent but another shape, and what is two letters", () => {
    expect(spelled("Øł-Đ")).toEqual(["Ø", "Ł", "-", "Đ"]);
    expect(spelled("Weiß")).toEqual(["W", "E", "I", "S", "S"]);
  });

  it("stay together in a script whose letters hold on to each other", () => {
    expect(spelled(" محمد علي ")).toEqual(["محمد علي"]);
    expect(spelled("นภา")).toEqual(["นภา"]);
  });
});

describe("a word on the line", () => {
  it("stands in the middle of the window and keeps to its share of it", () => {
    const { spots, height, from, to } = layout(glyphs("Maximiliane-Theodora"), { h: 96, fit: 0.8 }, ROOM);
    expect(height).toBeLessThan(96);
    expect(to - from).toBeCloseTo(ROOM * 0.8);
    expect(from + to).toBeCloseTo(ROOM);
    expect(spots.map((s) => s.x)).toEqual(spots.map((s) => s.x).sort((a, b) => a - b));
  });

  it("rises, stands, and is nothing to draw any more", () => {
    const w = new Word(false);
    w.set("ATHENA", { h: 122, step: 0.055 }, ROOM);
    go(w, 0.1);
    expect(w.resting).toBe(false);
    go(w, 2.5);
    expect(w.resting).toBe(true);
    w.set("", {}, ROOM);
    go(w, 1.5);
    expect(w.empty).toBe(true);
  });

  it("opens the line under a letter, and leaves it as the bar of an A", () => {
    const w = new Word(false);
    w.set("AO", { h: 100, now: true }, ROOM);
    const { open, bars } = w.gaps();
    expect(bars).toHaveLength(1);
    const [from, to] = bars[0]!;
    expect(to - from).toBeCloseTo((barOf("A")![1] - barOf("A")![0]) * 100);
    // open to the left of the bar, and from its right end through the O
    expect(open).toHaveLength(2);
    expect(open[0]![1]).toBeCloseTo(from);
    expect(open[1]![0]).toBeCloseTo(to);
  });

  it("keeps the letters that stay, so that a name can grow", () => {
    const w = new Word(false);
    /** How much of the line has given way to letters. */
    const open = () => w.gaps().open.reduce((sum, [from, to]) => sum + to - from, 0);
    w.set("Ann", { h: 90 }, ROOM);
    go(w, 2);
    const three = open();
    w.set("Anna", { h: 90 }, ROOM);
    w.move(PICTURE);
    // three stand as they stood, the fourth has only begun
    expect(open()).toBeGreaterThan(three * 0.95);
    expect(open()).toBeLessThan(three * 1.1);
    go(w, 2);
    expect(open()).toBeGreaterThan(three * 1.2);
  });

  it("shows only as many letters as were spelled", () => {
    const w = new Word(true);
    w.set("HAHA", { h: 90 }, ROOM);
    w.spell(2);
    expect(w.gaps().bars).toHaveLength(2);
    const part = w.box(360)!;
    w.spell(4);
    expect(w.gaps().bars).toHaveLength(4);
    expect(w.box(360)!.right).toBeGreaterThan(part.right);
    expect(w.box(360)!.left).toBeCloseTo(part.left);
  });

  it("waits in dashes until it is spelled, and goes back into them", () => {
    const w = new Word(false);
    w.set("Alex", { h: 90, faint: true }, ROOM);
    go(w, 0.05);
    expect(w.resting).toBe(false);
    go(w, 2.5);
    // it stands still, the line has made room for all of it, and no bar is written yet
    expect(w.resting).toBe(true);
    const wide = () => w.gaps().open.reduce((sum, [from, to]) => sum + to - from, 0);
    const [room, box] = [wide(), w.box(360)!];
    expect(room).toBeGreaterThan(90 * 2);
    expect(w.gaps().bars).toEqual([]);
    w.spell(1);
    go(w, 2);
    // the A stands on its bar, and the rest of the name has its room as before
    expect(w.gaps().bars).toHaveLength(1);
    expect(w.box(360)).toEqual(box);
    w.spell(0);
    go(w, 2);
    expect(wide()).toBeCloseTo(room, 1);
    expect([w.gaps().bars, w.resting]).toEqual([[], true]);
    w.set("", {}, ROOM);
    go(w, 0.1);
    expect(w.empty).toBe(false);
    go(w, 2);
    expect(w.empty).toBe(true);
  });

  it("is drawn in dashes only where it is not written", () => {
    const w = new Word(true);
    w.set("Lo", { h: 90, faint: true }, ROOM);
    const dashed = () => {
      const drawn: boolean[] = [];
      let dashes = false;
      const pen = new Proxy(
        { setLineDash: (d: number[]) => void (dashes = d.length > 0), stroke: () => void drawn.push(dashes) } as Record<string | symbol, unknown>,
        { get: (on, k) => on[k] ?? (() => {}), set: () => true },
      );
      w.draw(pen as unknown as CanvasRenderingContext2D, { letter: [0, 0, 0], glow: null, yours: [0, 0, 0], dpr: 1, line: () => 360 }, [], 360);
      return drawn;
    };
    expect(dashed()).toEqual([true, true]);
    w.spell(1);
    expect(dashed()).toEqual([true, false]);
    w.spell(2);
    expect(dashed()).toEqual([false, false]);
  });

  it("closes TH in the middle, and says when it has none", () => {
    const w = new Word(true);
    w.set("ATHENA", { h: 100, now: true }, ROOM);
    expect(w.close()).toBe(true);
    go(w, 1);
    const box = w.box(360)!;
    expect((box.left + box.right) / 2).toBeGreaterThan(ROOM / 2 - 100);
    expect(w.gaps().bars).toHaveLength(1);
    w.set("Anna", { now: true }, ROOM);
    expect(w.close()).toBe(false);
  });

  it("moves with the window it stands in", () => {
    const w = new Word(false);
    w.set("Anna", { h: 90, now: true }, ROOM);
    w.move(PICTURE);
    const before = w.box(360)!;
    expect(w.resting).toBe(true);
    w.resize(1920);
    // the line asks after it has moved its word: it has to be drawn once more
    w.move(PICTURE);
    expect(w.resting).toBe(false);
    w.move(PICTURE);
    expect(w.resting).toBe(true);
    const after = w.box(360)!;
    expect(after.left - before.left).toBeCloseTo(320);
    expect(after.right - before.right).toBeCloseTo(320);
  });

  it("has its caret where the next letter comes, on the left for a name from the right", () => {
    const at = (text: string) => {
      const w = new Word(true);
      w.set(text, { h: 90, caret: true }, ROOM);
      const xs: number[] = [];
      const pen = new Proxy({}, { get: (_, k) => (k === "moveTo" ? (x: number) => xs.push(x) : () => {}), set: () => true });
      w.draw(pen as CanvasRenderingContext2D, { letter: [0, 0, 0], glow: null, yours: [0, 0, 0], dpr: 1, line: () => 360 }, [], 360);
      return { caret: xs[xs.length - 1]!, box: w.box(360)! };
    };
    const anna = at("Anna");
    expect(anna.caret).toBeGreaterThan(anna.box.right - 90 * 0.3);
    const ali = at("علي");
    expect(ali.caret).toBeLessThan(ali.box.left + 90 * 0.2);
  });
});

describe("openings in the line", () => {
  it("that touch are one", () => {
    expect(joined([[30, 40], [10, 20], [20.3, 28], [5, 12]])).toEqual([
      [5, 28],
      [30, 40],
    ]);
  });
});
