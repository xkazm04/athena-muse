// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { DrawPoint, Sheet } from "../types";
import { type Relief, Reliefs, ROWS, sheetOf } from "./reliefs";

/** A picture that says of every point where it is. */
const draw: DrawPoint = (x, y, out) => {
  out[0] = x;
  out[1] = y;
};
const sheet = (key: string, over: Partial<Sheet> = {}): Sheet => ({ key, draw: () => draw, columns: 40, rows: 10, ...over });
const all = (r: Reliefs): Relief | null => {
  for (let i = 0; i < 1000; i++) {
    const done = r.move(5);
    if (done) return done;
    if (!r.busy) return null;
  }
  return null;
};
const work = (r: Reliefs) => vi.spyOn(performance, "now").mockImplementation(((n) => () => (n += 1))(0)) && r;

describe("the picture the lines rise into", () => {
  it("has as many points as it asks for, and is as wide as those say", () => {
    const r = new Reliefs();
    r.ask(sheet("a"));
    const { width, height, points, before } = all(r)!;
    expect([width, height, before]).toEqual([40, 10, false]);
    const at = (column: number, row: number) => [...points.slice((row * 40 + column) * 4, (row * 40 + column) * 4 + 2)];
    // from the lowest row up, and four times as wide as high
    expect(at(0, 0)).toEqual([expect.closeTo(-3.9), expect.closeTo(-0.9)]);
    expect(at(39, 9)).toEqual([expect.closeTo(3.9), expect.closeTo(0.9)]);
  });

  it("is worked out a little at a time, once, and the last one asked for wins", () => {
    const r = work(new Reliefs());
    r.ask(sheet("a", { rows: 200 }));
    expect(r.move(3)).toBeNull();
    expect(r.busy).toBe(true);
    r.ask(sheet("b", { before: true }));
    expect(all(r)).toMatchObject({ height: 10, before: true });
    expect(r.busy).toBe(false);
    r.ask(sheet("b"));
    expect(r.busy).toBe(false); // it stands there already
    vi.restoreAllMocks();
  });

  it("is drawn again when what it waited for is there, unless another is wanted by then", () => {
    const r = new Reliefs();
    let there!: () => void;
    r.ask(sheet("a", { when: (again) => (there = again) }));
    all(r);
    there();
    expect(r.busy).toBe(true);
    all(r);
    r.ask(sheet("b"));
    all(r);
    there();
    expect(r.busy).toBe(false);
  });

  it("is drawn again for a card that lost it", () => {
    const r = new Reliefs();
    r.ask(sheet("a"));
    all(r);
    r.again();
    r.ask(sheet("a"));
    expect(all(r)).toBeTruthy();
  });

  it("is, for a wish, the picture made for it", () => {
    const { key, columns, rows } = sheetOf("japan", "trip");
    expect([key, columns, rows]).toEqual(["japan", undefined, undefined]);
    expect(sheetOf("own", "bread").key).not.toBe(sheetOf("own", "trip").key);
    const r = new Reliefs();
    r.ask(sheetOf("flat", ""));
    expect(all(r)!.height).toBe(ROWS);
  });
});
