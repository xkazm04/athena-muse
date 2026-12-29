// The sky has a place for every constellation and keeps it, and no name lies over another one, over a star or over her.
import { afterEach, describe, expect, it } from "vitest";
import type { SpaceSummary } from "../../../lib/contract";
import { aProject } from "../../../testing/made";
import { at, NOW } from "../../home/testing/homes";
import type { Group } from "./model";
import { itemOf } from "./model";
import { type Box, byAge, cellsFor, groundOf, lightOf, lineOf, nearOf, type Place, placesFor, shapeOf, skyOf, spread, titleBox, topOf } from "./sky";
import { crosses, under } from "./shape";

const WINDOWS = [[1280, 720], [1440, 900], [1920, 1080]] as const;
const over = (a: Box, b: Box, by = 1) => a.x < b.x + b.w - by && b.x < a.x + a.w - by && a.y < b.y + b.h - by && b.y < a.y + a.h - by;
const project = (id: string, more: Partial<SpaceSummary> = {}) => itemOf(aProject({ id, name: `Project ${id}`, used: at(9), updated: at(9), created: at(9, 100), ...more }), NOW);
const waiting = (id: string) => project(id, { pending: { total: 1, cards: 1, drafts: 0, unknown: 0, overdue: 0, days: 0, routines: 0 } });
const group = (name: string, n: number, waits = 0): Group => ({ name, waits, items: Array.from({ length: n }, (_, i) => (i < waits ? waiting(`${name}${i}`) : project(`${name}${i}`))) });
const KINDS = ["Home", "Work", "Travel", "Garden", "Money", "Music", "Books", "Study", "Family", "Health", "Town", "Making"];
const LIFE = KINDS.map((name, i) => group(name, i ? 1 + (i % 6) : 14, i % 3));
const places = (kinds: readonly string[]) => placesFor([], kinds);

describe("the places", () => {
  it.each(WINDOWS)("are there for one to forty kinds at %i by %i, apart, above the line and beside her", (w, h) => {
    const hers: Box = { x: w / 2 - h * 0.13, y: lineOf(h) - h * 0.17, w: h * 0.2, h: h * 0.16 };
    for (const mirror of [false, true])
      for (const n of [1, 3, 8, 13, 20, 40]) {
        const cells = cellsFor(n, w, h, mirror).slice(0, n);
        expect(cells).toHaveLength(n);
        for (const [i, c] of cells.entries()) {
          expect(c.x).toBeGreaterThanOrEqual(0);
          expect(c.x + c.w).toBeLessThanOrEqual(w);
          expect(c.y).toBeGreaterThanOrEqual(topOf(h) - 1);
          expect(c.y + c.h).toBeLessThanOrEqual(lineOf(h) + 1);
          expect(cells.slice(i + 1).some((q) => over(c, q))).toBe(false);
          if (n > 3) expect(over(c, hers)).toBe(false);
        }
      }
  });

  it("are given by age, and whoever has one keeps it with its figure", () => {
    const young = { ...group("Young", 1), items: [project("y", { created: at(9, 2) })] };
    expect(byAge([young, group("", 1), group("Old", 2)])).toEqual(["Old", "Young", ""]);
    const was = places(["Home", "Work", "Music"]);
    const is = placesFor(was, ["Garden", "Music", "Home"]);
    expect(is[0]).toEqual(was[0]);
    expect(is[2]).toEqual(was[2]);
    expect(is[1]).toEqual({ name: "Garden", figure: "leaf" });
    expect(placesFor(is, ["Garden", "Music", "Home"])).toEqual(is);
  });

  it("give no figure twice while there are others, and none to what has no kind", () => {
    const all = places([...KINDS, "Zxy", "Qwe", "Home things", ""]);
    const drawn = all.map((p) => p.figure).filter(Boolean);
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(all.find((p) => !p.name)!.figure).toBeNull();
  });
});

describe("the whole sky", () => {
  const all = (w: number, h: number, mirror = false, says = LIFE.length * 14) => skyOf(LIFE, places(KINDS), w, h, mirror, (i) => (i.life === "waits" && says ? 0 : null));

  it.each(WINDOWS)("has every star of every kind at %i by %i, each in its own part, and its names on nothing else", (w, h) => {
    for (const mirror of [false, true]) {
      const parts = all(w, h, mirror);
      expect(parts.map((p) => p.stars.length)).toEqual(LIFE.map((g) => g.items.length));
      const stars = parts.flatMap((p) => p.stars);
      for (const p of parts) for (const s of p.stars) expect(over({ x: s.x, y: s.y, w: 1, h: 1 }, { x: p.cell.x - 8, y: p.cell.y - 14, w: p.cell.w + 16, h: p.cell.h + 14 }, 0)).toBe(true);
      const said = stars.filter((s) => s.words);
      expect(said.length).toBeGreaterThan(2);
      for (const [i, s] of said.entries()) {
        expect(said.slice(i + 1).some((t) => over(s.words!, t.words!, 3))).toBe(false);
        expect(stars.some((t) => t !== s && over({ x: t.x, y: t.y, w: 0, h: 0 }, s.words!, -1))).toBe(false);
      }
    }
  });

  it.each(WINDOWS)("says a name only where it lies on no figure, on no line and on no kind's name at %i by %i", (w, h) => {
    for (const mirror of [false, true]) {
      const parts = all(w, h, mirror);
      for (const own of parts)
        for (const { words } of own.stars) {
          if (!words) continue;
          for (const p of parts) {
            const { rings, lines } = shapeOf(p);
            expect(lines.some((l) => crosses(l, words)), `${own.name} on the lines of ${p.name}`).toBe(false);
            expect(over(words, titleBox(p)), `${own.name} on the name of ${p.name}`).toBe(false);
            if (p !== own) expect(under(rings, words), `${own.name} on ${p.name}`).toBe(false);
          }
        }
    }
  });

  it("has a star with no free side say nothing, until it is looked for", () => {
    const said = (asked: boolean) => skyOf(LIFE, places(KINDS), 1280, 720, false, (i) => (i.life === "waits" ? 0 : null), asked).flatMap((p) => p.stars).filter((s) => s.words).length;
    const waits = LIFE.flatMap((g) => g.items).filter((i) => i.life === "waits").length;
    expect(said(false)).toBeLessThan(waits);
    expect(said(true)).toBeGreaterThan(said(false));
  });

  it("leaves a star where it is when another project is begun", () => {
    const grown = LIFE.map((g, i) => (i === 2 ? { ...g, items: [project("new", { created: at(9, 1) }), ...g.items] } : g));
    const figure = (parts: ReturnType<typeof all>) => {
      const { box, stars } = parts[2]!;
      return stars.map((s) => [(s.x - box.x - box.w / 2) / box.w, (s.y - box.y - box.h / 2) / box.w].map((v) => v.toFixed(3)).join());
    };
    const [was, is] = [figure(all(1440, 900)), figure(skyOf(grown, places(KINDS), 1440, 900, false, () => null))];
    expect(is.slice(0, was.length)).toEqual(was);
  });
});

describe("the figures", () => {
  const bare = (life: readonly Group[], w: number, h: number, mirror = false) => skyOf(life, places(KINDS), w, h, mirror, () => null);
  const letters = (px: number | null) => (px ? document.documentElement.style.setProperty("--fs-md", `${px}px`) : document.documentElement.style.removeProperty("--fs-md"));
  afterEach(() => letters(null));

  it.each([null, 19])("lie on no other one, not on her and in the window, each with its name (letters %s)", (px) => {
    letters(px);
    for (const [w, h] of WINDOWS)
      for (const mirror of [false, true]) {
        const parts = bare(LIFE, w, h, mirror);
        for (const [i, p] of parts.entries()) {
          expect(parts.slice(i + 1).filter((q) => over(p.cell, q.cell)).map((q) => `${p.name} ${q.name}`)).toEqual([]);
          expect(p.cell.x).toBeGreaterThanOrEqual(0);
          expect(p.cell.x + p.cell.w).toBeLessThanOrEqual(w);
          expect(p.cell.y).toBeGreaterThanOrEqual(topOf(h));
          expect(p.cell.y + p.cell.h).toBeLessThanOrEqual(lineOf(h));
          const { rings } = shapeOf(p);
          for (const [x, y] of rings.flat()) expect(over({ x, y, w: 0, h: 0 }, p.cell, -1)).toBe(true);
        }
      }
  });

  it("are larger with more projects, and stand in no rows", () => {
    const parts = bare(LIFE, 1440, 900);
    const wide = (name: string) => parts.find((p) => p.name === name)!.box.w;
    expect(wide("Home")).toBeGreaterThan(wide("Music") * 1.1);
    expect(wide("Music")).toBeGreaterThan(wide("Study") * 1.1);
    expect(new Set(parts.map((p) => Math.round((p.cell.y + p.cell.h / 2) / 12))).size).toBeGreaterThan(6);
  });

  it("stay where one learnt them: with a few more projects none moves, with many more none leaves its place", () => {
    const middles = (life: readonly Group[]) => bare(life, 1440, 900).map((p) => [p.cell.x + p.cell.w / 2, p.cell.y + p.cell.h / 2] as const);
    const was = middles(LIFE);
    expect(middles(LIFE.map((g) => (g.name === "Home" ? { ...g, items: [...g.items, project("new")] } : g)))).toEqual(was);
    const [cell] = cellsFor(KINDS.length, 1440, 900);
    middles(LIFE.map((g) => (g.name === "Making" ? group("Making", 14) : g))).forEach(([x, y], i) => {
      expect(Math.abs(x - was[i]![0])).toBeLessThan(cell!.w / 2);
      expect(Math.abs(y - was[i]![1])).toBeLessThan(cell!.h / 2);
    });
  });
});

describe("a constellation from near", () => {
  const near = (n: number, w: number, h: number) => {
    const home = group("Home", n, 4);
    const [part] = skyOf([home], places(["Home"]), w, h, false, () => null);
    return nearOf(home, part!, w, h);
  };
  it.each(WINDOWS)("says something of each of sixteen at %i by %i, none on another", (w, h) => {
    const part = near(16, w, h);
    const said = part.stars.map((s) => s.words!);
    expect(said.every((s) => s.y >= topOf(h) - 1 && s.y + s.h <= lineOf(h))).toBe(true);
    for (const [i, a] of said.entries()) expect(said.slice(i + 1).some((b) => over(a, b))).toBe(false);
  });

  it("says less of each when there are many", () => {
    expect([near(5, 1440, 900).loud, near(5, 1440, 900).quiet]).toEqual(["all", "all"]);
    expect(near(30, 1440, 900).quiet).toBe("name");
  });
});

describe("with the largest letters", () => {
  afterEach(() => document.documentElement.style.removeProperty("--fs-md"));
  it("begins lower and still has a place for every kind", () => {
    const small = topOf(720);
    document.documentElement.style.setProperty("--fs-md", "19px");
    expect(topOf(720)).toBeGreaterThan(small);
    expect(skyOf(LIFE, places(KINDS), 1280, 720, false, () => null)).toHaveLength(LIFE.length);
  });
});

it("spreads rows no further from where they want to be than they must", () => {
  expect(spread([50, 200], [20, 20], 0, 300)).toEqual([50, 200]);
  expect(spread([50, 50], [20, 20], 0, 300)).toEqual([40, 60]);
  expect(spread([0, 0, 0], [20, 20, 20], 0, 300)).toEqual([10, 30, 50]);
});

it("lets no star go out: the oldest is still seen", () => {
  expect(lightOf({ used: NOW }, NOW)).toBe(1);
  expect(lightOf({ used: NOW - 3 * 365 * 86_400_000 }, NOW)).toBeGreaterThan(0.3);
});

it("has the same ground every night", () => {
  expect(groundOf(1440, 900)).toEqual(groundOf(1440, 900));
  const kept: Place[] = places(KINDS);
  expect(placesFor(kept, KINDS)).toEqual(kept);
});
