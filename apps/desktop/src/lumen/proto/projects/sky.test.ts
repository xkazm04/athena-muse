// The sky has a place for every constellation and keeps it; every project that waits says its name, and no name lies over
// another one, over a star, over a kind's name or over her. From near and in a talk it is the same sky through a camera.
import { afterEach, describe, expect, it } from "vitest";
import type { SpaceSummary } from "../../../lib/contract";
import { aProject } from "../../../testing/made";
import { at, NOW } from "../../home/testing/homes";
import type { Group } from "./model";
import { itemOf } from "./model";
import { type Box, byAge, camAt, camTo, cellsFor, fitsOf, groundOf, keptFree, lightOf, lineOf, lookOf, mix, nearOf, type Place, placesFor, rollOf, saidBox, shapeOf, skyOf, spread, talkCam, through, titleBox, topOf, WHOLE, wordsIn, zoomOf } from "./sky";
import { crosses, grown } from "./shape";

const WINDOWS = [[1280, 720], [1440, 900], [1920, 1080]] as const;
const over = (a: Box, b: Box, by = 1) => a.x < b.x + b.w - by && b.x < a.x + a.w - by && a.y < b.y + b.h - by && b.y < a.y + a.h - by;
const project = (id: string, more: Partial<SpaceSummary> = {}) => itemOf(aProject({ id, name: `Project ${id}`, used: at(9), updated: at(9), created: at(9, 100), ...more }), NOW);
const waiting = (id: string) => project(id, { pending: { total: 1, cards: 1, drafts: 0, unknown: 0, overdue: 0, days: 0, routines: 0 } });
const group = (name: string, n: number, waits = 0): Group => ({ name, waits, items: Array.from({ length: n }, (_, i) => (i < waits ? waiting(`${name}${i}`) : project(`${name}${i}`))) });
const KINDS = ["Home", "Work", "Travel", "Garden", "Money", "Music", "Books", "Study", "Family", "Health", "Town", "Making"];
const LIFE = KINDS.map((name, i) => group(name, i ? 1 + (i % 6) : 14, i % 3));
const places = (kinds: readonly string[]) => placesFor([], kinds);

describe("the places", () => {
  it.each(WINDOWS)("are there for one to forty kinds at %i by %i, apart, above the horizon and not over what she says", (w, h) => {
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
          // a column that stands over her words ends above them
          if (n > 3 && c.x + c.w / 2 < saidBox(w, h).x + saidBox(w, h).w) expect(c.y + c.h).toBeLessThanOrEqual(saidBox(w, h).y);
        }
      }
  });

  it("are the same whichever way the page is read, in the other order: she stands at the left either way", () => {
    const [ltr, rtl] = [cellsFor(13, 1440, 900), cellsFor(13, 1440, 900, true)];
    const boxes = (cells: Box[]) => cells.map((c) => [c.x, c.y, c.w, c.h].map(Math.round).join()).sort();
    expect(boxes(rtl)).toEqual(boxes(ltr));
    expect(rtl[1]!.x).toBeGreaterThan(ltr[1]!.x);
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
  const all = (w: number, h: number, mirror = false) => skyOf(LIFE, places(KINDS), w, h, mirror, (i) => (i.life === "waits" ? 0 : null));
  const WAITS = LIFE.flatMap((g) => g.items).filter((i) => i.life === "waits").length;

  it.each(WINDOWS)("has every star of every kind at %i by %i, each in its own part, and a name for every one that waits", (w, h) => {
    for (const mirror of [false, true]) {
      const parts = all(w, h, mirror);
      expect(parts.map((p) => p.stars.length)).toEqual(LIFE.map((g) => g.items.length));
      for (const p of parts) for (const s of p.stars) expect(over({ x: s.x, y: s.y, w: 1, h: 1 }, { x: p.cell.x - 8, y: p.cell.y - 14, w: p.cell.w + 16, h: p.cell.h + 14 }, 0)).toBe(true);
      expect(parts.flatMap((p) => p.stars).filter((s) => s.words)).toHaveLength(WAITS);
    }
  });

  it.each(WINDOWS)("says a name on no other name, on no star, on no kind's name and not on her at %i by %i", (w, h) => {
    for (const mirror of [false, true]) {
      const parts = all(w, h, mirror);
      const stars = parts.flatMap((p) => p.stars);
      const said = stars.filter((s) => s.words);
      for (const [i, s] of said.entries()) {
        const words = s.words!;
        expect(said.slice(i + 1).some((t) => over(words, t.words!, 0))).toBe(false);
        expect(stars.filter((t) => t !== s && over({ x: t.x, y: t.y, w: 0, h: 0 }, grown(words, 6), 0)).map((t) => t.id)).toEqual([]);
        for (const p of parts) expect(over(words, titleBox(p), 0), `${s.id} on the name of ${p.name}`).toBe(false);
        for (const free of keptFree(w, h, mirror)) expect(over(words, free, 0)).toBe(false);
        expect(words.y + words.h).toBeLessThanOrEqual(lineOf(h));
      }
    }
  });

  it("leads a thin line to a name that stands apart, through no other name", () => {
    const parts = all(1280, 720);
    const said = parts.flatMap((p) => p.stars.flatMap((s) => (s.words ? [{ s, p }] : [])));
    const apart = said.filter(({ s }) => s.words!.lead);
    for (const { s, p } of apart) {
      const line = [[s.x, s.y], s.words!.lead!] as const;
      expect(said.filter((t) => t.s !== s && crosses(line, t.s.words!)).map((t) => t.s.id)).toEqual([]);
      // only behind the name of its own kind may it go: no line is drawn there
      expect(parts.filter((q) => q !== p && crosses(line, titleBox(q))).map((q) => q.name)).toEqual([]);
    }
  });

  it("has a place for the name of any star that is pointed at, in the window, among the names that stand", () => {
    const parts = all(1280, 720);
    const said = wordsIn(parts, 1280, 720, false);
    const stood = parts.flatMap((p) => p.stars.flatMap((s) => s.words ?? []));
    for (const p of parts)
      for (const s of p.stars) {
        if (s.words) continue;
        const item = { name: `Project ${s.id}`, mark: "(simulated)" };
        const free = said.beside(p, s, item, { rows: false, leads: false });
        // beside its star where nothing stands, and on none of the names that are there
        if (free) expect(stood.some((b) => over(free, b, 0))).toBe(false);
        const words = free ?? said.anyway(p, s, item);
        expect(words.lead).toBeNull();
        expect(words.x).toBeGreaterThanOrEqual(0);
        expect(words.x + words.w).toBeLessThanOrEqual(1280);
        expect(Math.hypot(Math.max(words.x - s.x, 0, s.x - words.x - words.w), Math.max(words.y - s.y, 0, s.y - words.y - words.h))).toBeLessThan(30);
      }
  });

  it("gives a name two rows where one is too wide for its place: what stands in brackets goes under it", () => {
    const fits = fitsOf({ name: "Invoices that write themselves", mark: "(simulated)" });
    expect(fits.map((f) => f.rows)).toEqual([1, 2]);
    expect(fits[1]!.w).toBeLessThan(fits[0]!.w);
    expect(fits[1]!.h).toBeGreaterThan(fits[0]!.h);
    expect(fitsOf({ name: "Tax", mark: "" })).toHaveLength(1);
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
  const free = (w: number, h: number, mirror: boolean) => keptFree(w, h, mirror);
  const letters = (px: number | null) => (px ? document.documentElement.style.setProperty("--fs-md", `${px}px`) : document.documentElement.style.removeProperty("--fs-md"));
  afterEach(() => letters(null));

  it.each([null, 19])("lie on no other one, not on her or her words and in the window, each with its name (letters %s)", (px) => {
    letters(px);
    for (const [w, h] of WINDOWS)
      for (const mirror of [false, true]) {
        const parts = bare(LIFE, w, h, mirror);
        for (const [i, p] of parts.entries()) {
          expect(parts.slice(i + 1).filter((q) => over(p.cell, q.cell)).map((q) => `${p.name} ${q.name}`)).toEqual([]);
          expect(free(w, h, mirror).some((b) => over(p.cell, b))).toBe(false);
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
    return { far: part!, near: nearOf(home, part!, w, h) };
  };
  it.each(WINDOWS)("says something of each of sixteen at %i by %i, none on another, and on her side above her", (w, h) => {
    const part = near(16, w, h).near;
    const said = part.stars.map((s) => s.words!);
    expect(said.every((s) => s.y >= topOf(h) - 1 && s.y + s.h <= lineOf(h))).toBe(true);
    for (const [i, a] of said.entries()) expect(said.slice(i + 1).some((b) => over(a, b))).toBe(false);
    for (const free of keptFree(w, h, false)) expect(said.some((b) => over(b, free))).toBe(false);
  });

  it("says less of each when there are many", () => {
    expect([near(5, 1440, 900).near.loud, near(5, 1440, 900).near.quiet]).toEqual(["all", "all"]);
    expect(near(30, 1440, 900).near.quiet).toBe("name");
  });

  it("is the same sky through a camera: every star where the camera sees it, the figure upright and larger", () => {
    const { far, near: is } = near(9, 1440, 900);
    for (const [i, s] of far.stars.entries()) {
      const [x, y] = through(is.cam, s.x, s.y);
      expect(is.stars[i]!.x).toBeCloseTo(x, 6);
      expect(is.stars[i]!.y).toBeCloseTo(y, 6);
    }
    expect(zoomOf(is.cam)).toBeGreaterThan(1.5);
    expect(rollOf(is.cam)).toBeCloseTo((-far.tilt * Math.PI) / 180, 9);
    expect(is.ring).toBeGreaterThan(far.ring);
    // the roads round its stars do not lie on each other
    for (const [i, a] of is.stars.entries()) for (const b of is.stars.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(is.ring * 2);
  });
});

describe("the camera", () => {
  it("brings a box of the sky upright into a box of the window", () => {
    const cam = camTo({ x: 100, y: 200, w: 120, h: 100 }, 10, { x: 500, y: 300, w: 360, h: 300 });
    expect(through(cam, 160, 250).map(Math.round)).toEqual([680, 450]);
    expect(zoomOf(cam)).toBeCloseTo(3);
    expect(rollOf(cam)).toBeCloseTo((-10 * Math.PI) / 180);
    expect(through(WHOLE, 7, 9)).toEqual([7, 9]);
  });

  it("goes from one view to another with every place in a straight line", () => {
    const [a, b] = [WHOLE, camAt(300, 300, 720, 400, 3, 0.1)];
    const [from, to, half] = [through(a, 350, 280), through(b, 350, 280), through(mix(a, b, 0.5), 350, 280)];
    expect(half[0]).toBeCloseTo((from[0] + to[0]) / 2);
    expect(half[1]).toBeCloseTo((from[1] + to[1]) / 2);
    expect(mix(a, b, 0)).toEqual([...a]);
    expect(mix(a, b, 1)).toEqual([...b]);
  });

  it("puts the star of a talk where its road has the place that is now, nearer than from near", () => {
    const near = camAt(400, 300, 720, 430, 2.5, -0.1);
    const cam = talkCam(near, { x: 420, y: 310 }, [668, 342]);
    expect(through(cam, 420, 310).map(Math.round)).toEqual([668, 342]);
    expect(zoomOf(cam)).toBeGreaterThan(zoomOf(near));
    expect(rollOf(cam)).toBeCloseTo(rollOf(near));
  });
});

describe("with the largest letters", () => {
  afterEach(() => document.documentElement.style.removeProperty("--fs-md"));
  it("draws the figures smaller, and every one that waits still says its name", () => {
    const wide = (parts: ReturnType<typeof skyOf>) => parts.reduce((all, p) => all + p.box.w, 0);
    const says = (i: { life: string }) => (i.life === "waits" ? 0 : null);
    const was = wide(skyOf(LIFE, places(KINDS), 1280, 720, false, says));
    document.documentElement.style.setProperty("--fs-md", "19px");
    const parts = skyOf(LIFE, places(KINDS), 1280, 720, false, says);
    expect(parts).toHaveLength(LIFE.length);
    expect(wide(parts)).toBeLessThan(was);
    expect(parts.flatMap((p) => p.stars).filter((s) => s.words)).toHaveLength(LIFE.flatMap((g) => g.items).filter((i) => i.life === "waits").length);
  });
});

describe("a star", () => {
  const road = [{ text: "a", state: "done" as const }, { text: "b", state: "now" as const }, { text: "c", state: "ahead" as const }];
  const star = (more: Partial<SpaceSummary>, reading = true) => lookOf(itemOf(aProject({ id: "s", name: "S", used: at(9), updated: at(9), created: at(9, 100), ...(reading ? { reading: { category: "Home", stand: "", steps: road, at: at(9), by: "scripted", stale: false } as unknown as SpaceSummary["reading"] } : {}), ...more }), NOW), NOW);

  it("is amber with eight rays when it waits for the person, whatever else is true of it", () => {
    expect(star({ pending: { total: 2, cards: 2, drafts: 0, unknown: 0, overdue: 0, days: 0, routines: 0 }, used: at(9, 200), updated: at(9, 200) })).toMatchObject({ tone: "you", rays: 8, light: 1 });
  });

  it("has rays when it moved this week, is faint when it sleeps, and small with a closed road when it is over", () => {
    const [fresh, month, asleep, done] = [star({}), star({ used: at(9, 20), updated: at(9, 20) }), star({ used: at(9, 90), updated: at(9, 90) }), star({ phase: "closed", used: at(9, 3), updated: at(9, 3) })];
    expect(fresh).toMatchObject({ tone: "hers", rays: 4 });
    expect(month).toMatchObject({ tone: "hers", rays: 0 });
    expect(month.light).toBeLessThan(fresh.light);
    expect(asleep.light).toBeLessThan(month.light);
    expect(asleep.core).toBeLessThan(month.core);
    expect(done).toMatchObject({ tone: "over", rays: 0 });
  });

  it("has its road round it as far as it is walked, and none where she has read none", () => {
    expect(star({})).toMatchObject({ steps: 3, done: 1, now: 1 });
    // nothing is known of it: that is not a road of which nothing is walked
    expect(star({}, false)).toMatchObject({ steps: 0, done: 0, now: -1 });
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
