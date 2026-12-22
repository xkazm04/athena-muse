import { describe, expect, it } from "vitest";
import type { Archetype, PartGlyph } from "../../lib/contract";
import { arrange, COLUMNS, fitParts, MORE, rowsFor, type Arrangement, type Tile } from "./arrange";

const ARCHETYPES: Archetype[] = ["flow", "pipeline", "matrix", "canvas", "map", "ledger", "timeline"];
const GLYPHS: PartGlyph[] = ["list", "dist", "map", "matrix", "timeline", "image", "check", "spark", "doc", "lanes", "people", "gauge"];

/** Places the slots as CSS grid's sparse auto-placement does; answers each cell's owner. */
function grid(a: Arrangement): (string | null)[][] {
  const cells: (string | null)[][] = Array.from({ length: a.rows }, () => Array<string | null>(COLUMNS).fill(null));
  let r = 0;
  let c = 0;
  for (const s of a.slots) {
    for (;;) {
      if (r >= a.rows) throw new Error(`${s.id} does not fit`);
      if (c + s.span > COLUMNS) {
        r++;
        c = 0;
        continue;
      }
      const free = r + s.rows <= a.rows && cells.slice(r, r + s.rows).every((row) => row.slice(c, c + s.span).every((x) => x === null));
      if (free) break;
      c++;
    }
    for (let y = r; y < r + s.rows; y++) for (let x = c; x < c + s.span; x++) cells[y]![x] = s.id;
    c += s.span;
  }
  return cells;
}

const tiles = (n: number): Tile[] => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, glyph: GLYPHS[i % GLYPHS.length] }));

describe("the workspace's arrangement", () => {
  it("holds as many rows as the stage's height allows, between one and four", () => {
    expect(rowsFor(485, 14)).toBe(3); // 1280 x 720
    expect(rowsFor(535, 14)).toBe(3); // 1366 x 768
    expect(rowsFor(845, 14)).toBe(4); // 1920 x 1080
    expect(rowsFor(100, 14)).toBe(1);
    expect(rowsFor(0, 14)).toBe(3); // not measured yet
  });

  it("fills every cell of its rows exactly once, in every archetype, for one to twelve panels", () => {
    for (const arch of ARCHETYPES)
      for (const R of [1, 2, 3, 4])
        for (let n = 1; n <= 12; n++) {
          const a = arrange(arch, tiles(n), R);
          const where = `${arch} n=${n} R=${R}`;
          expect(a.rows, where).toBeLessThanOrEqual(R);
          const cells = grid(a);
          expect(cells.flat().every((x) => x !== null), where).toBe(true);
          for (const s of a.slots) expect(s.span, where).toBeGreaterThanOrEqual(3);
          // every panel is shown or counted, once
          const shown = a.slots.map((s) => s.id).filter((id) => id !== MORE);
          expect([...shown, ...a.spare].sort(), where).toEqual(tiles(n).map((x) => x.id).sort());
          expect(a.slots.some((s) => s.id === MORE), where).toBe(a.spare.length > 0);
        }
  });

  it("leads with the archetype's own drawing: a map stands tall, a timeline runs across the top", () => {
    const map = arrange("map", [{ id: "list", glyph: "list" }, { id: "where", glyph: "map" }, { id: "price", glyph: "range" }], 3);
    expect(map.slots[0]).toEqual({ id: "where", span: 6, rows: 3 });
    const line = arrange("timeline", [{ id: "a", glyph: "check" }, { id: "when", glyph: "timeline" }, { id: "b", glyph: "doc" }], 3);
    expect(line.slots[0]).toEqual({ id: "when", span: 12, rows: 1 });
    const matrix = arrange("matrix", [{ id: "a", glyph: "list" }, { id: "m", glyph: "matrix" }, { id: "b", glyph: "doc" }, { id: "c", glyph: "check" }], 3);
    expect(matrix.slots[0]).toEqual({ id: "m", span: 8, rows: 2 });
  });

  it("stands a pipeline's stages side by side, equal", () => {
    const a = arrange("pipeline", tiles(4), 3);
    expect(a.rows).toBe(1);
    expect(a.slots.map((s) => s.span)).toEqual([3, 3, 3, 3]);
  });

  it("counts what does not fit in the last place, keeping the blueprint's order", () => {
    const a = arrange("matrix", tiles(12), 3);
    expect(a.slots[a.slots.length - 1]!.id).toBe(MORE);
    expect(a.spare[0]).toBe(`t${12 - a.spare.length}`);
  });

  it("fits a composed report's parts in the rows the stage holds, the rest counted", () => {
    const parts = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, span: 3 }));
    const a = fitParts(parts, 2);
    expect(a.slots.map((s) => s.id)).toEqual(["p0", "p1", "p2", "p3", "p4", "p5", "p6", MORE]);
    expect(a.spare).toEqual(["p7", "p8", "p9", "p10", "p11"]);
    expect(fitParts(parts.slice(0, 4), 2).spare).toEqual([]);
  });
});
