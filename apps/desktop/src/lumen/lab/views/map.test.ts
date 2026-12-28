// The map's arithmetic (mapPlan.ts and what it is made of): nothing over anything else, nothing cut or too small, what
// has no room counted, and what stood staying where it was while a design grows. Letters are half an em wide here; the
// app's own are measured by the same code.

import { describe, expect, it } from "vitest";
import type { Lab, LabLink, LabPoint } from "../../../lib/contract";
import { marksOf } from "../model";
import labs from "../testing/labs.json";
import { SENTENCE, said } from "./hand";
import designs from "./map.designs.json";
import { COUNT, SAY } from "./map.words";
import { Ink, type Meant } from "./mapCrown";
import { fitting } from "./mapFind";
import { besides, dropOf, taken, unders } from "./mapHand";
import { heartOf, type Piece } from "./mapHeart";
import { heirs } from "./mapKeep";
import { onRing, strandsOf, threadsOf } from "./mapLines";
import { chosen, counted, readWith, waitsFor } from "./mapMeant";
import { anchorOf, heldAt, stepped } from "./mapNear";
import { clearing, lensFor, planOf, roomy, stoodOf, withPlaces, type Plan, type Stood } from "./mapPlan";
import { homesOf, seats, type Homes } from "./mapRing";
import { LOOSE, ghostsOf, hangs, insideOf, landsOf, leaning, lightsOf, newLimb, tiersOf, wholeOf, wouldLight, type Scene, type Seen } from "./mapScene";
import { shownOf } from "./mapShow";
import { tieBetween, waitingOf } from "./mapWaits";
import { reachOf } from "./reach";
import { wouldOf } from "./would";

const { whole, first, proposal, empty } = labs as unknown as Record<string, Lab>;
const ink = new Ink((text) => text.length / 2);
const NONE: ReadonlySet<string> = new Set();

/** A design made up for this: so many points in uneven areas, with names as long as real ones. */
function made(n: number, areas = 9): Lab {
  const words = ["Every booking", "The old list", "A quiet room", "The front desk", "One long evening", "Both small shops", "The last delivery"];
  const does = ["is written down at once", "waits until the morning", "stays with whoever took it", "is counted twice a day", "goes out"];
  const points: LabPoint[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, area: `a${i % 3 === 0 ? 0 : i % areas}`, name: `${words[i % 7]} ${does[i % 5]} ${i}`.slice(0, 44), text: "Made up.", state: i % 6 === 5 ? "draft" : "kept", origin: "person", at_rev: 1 }) as unknown as LabPoint);
  const links: LabLink[] = points.slice(1).flatMap((p, i) => (i % 7 === 6 ? [] : [{ point: p.id, on: points[(i * 5) % (i + 1)]!.id, why: "" }])) as unknown as LabLink[];
  return { ...whole!, areas: Array.from({ length: areas }, (_, i) => ({ id: `a${i}`, name: ["Desk", "The long way home", "Rooms", "Opening hours", "Money"][i % 5]! + ` ${i}`, about: "", hue: i * 37, state: "kept" }) as unknown as Lab["areas"][number]), points, links, ideas: [], clashes: [], asks: [], out: [], last: null } as unknown as Lab;
}

function seenOf(lab: Lab, more: Partial<Seen> = {}): Seen {
  const reach = reachOf(lab);
  return { reach, marks: marksOf(lab, { asking: lab.asks[0]?.touches ?? null, fresh: lab.last?.changed ?? null }), tiers: tiersOf(reach.weight), shut: NONE, mine: [], loose: "Ideas", first: lab.asks[0]?.ask ?? null, ...more };
}
const choices = (lab: Lab) => (lab.asks[0]?.options ?? []).map((o) => wouldOf(lab, reachOf(lab), o.changes));
const sceneOf = (lab: Lab, more?: Partial<Seen>): Scene => wholeOf(lab, seenOf(lab, more), choices(lab));
function laid(scene: Scene, width: number, height: number, floor = 12, had: { homes: Homes; was: Stood | null; anew?: boolean } = { homes: {}, was: null }, meant?: Meant): { plan: Plan; homes: Homes } {
  const { homes, was } = heirs(scene, had.homes, had.was, new Map(), had.anew);
  return { plan: planOf(scene, ink, { width, height, floor, homes, was, meant }), homes };
}

interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
}
function rects(plan: Plan): Rect[] {
  const out: Rect[] = [];
  const see = (id: string, p: Plan["limbs"][number]["name"] | null) => p && p.wide > 1 && out.push({ id, x: p.dir === 1 ? p.x : p.x - p.wide, y: p.y, w: p.wide, h: p.h, size: p.size });
  for (const l of plan.limbs) {
    see(l.id, l.name);
    see(`${l.id}:text`, l.text);
    l.twigs.forEach((t) => see(t.id, t));
    l.groups.forEach((g) => see(g.name, g));
    see(`${l.id}:more`, l.more);
  }
  return out;
}
const over = (a: Rect, b: Rect) => a.x + 1 < b.x + b.w && b.x + 1 < a.x + a.w && a.y + 1 < b.y + b.h && b.y + 1 < a.y + a.h;

const ROOMS = [[1000, 665], [1384, 665], [840, 485], [1224, 485], [1480, 845], [1864, 845]] as const;
const DESIGNS: [string, Lab][] = [["the design of the tests", whole!], ["the first hours", first!], ["ninety points", made(93)], ["a hundred and fifty points", made(150)], ["eleven areas", made(110, 11)], ["one area", made(12, 1)]];

describe("where everything stands", () => {
  it.each(DESIGNS)("lays no word over another, cuts none and sets none too small: %s", (_, lab) => {
    const scene = sceneOf(lab);
    for (const [width, height] of ROOMS)
      for (const floor of [12, 14]) {
        const { plan } = laid(scene, width, height, floor);
        const all = rects(plan);
        const where = `${width}x${height} at ${floor}`;
        for (const r of all) {
          expect(r.size, `${where}: ${r.id}`).toBeGreaterThanOrEqual(floor);
          expect(r.x >= -1 && r.y >= -1 && r.x + r.w <= width + 1 && r.y + r.h <= height + 1, `${where}: ${r.id} is cut`).toBe(true);
        }
        // asked once for all pairs: there are thousands of them
        expect(all.flatMap((a, i) => all.slice(i + 1).filter((b) => over(a, b)).map((b) => `${a.id} over ${b.id}`)), where).toEqual([]);
      }
  });

  it("counts what it folds, and leaves nothing out", () => {
    const scene = sceneOf(made(150));
    const { plan } = laid(scene, 840, 485);
    expect(plan.limbs.reduce((n, l) => n + l.hidden.length, 0)).toBeGreaterThan(40);
    for (const l of plan.limbs) {
      expect(l.twigs.length + l.hidden.length).toBe(scene.limbs.find((x) => x.id === l.id)!.twigs.length);
      expect(!!l.more).toBe(l.hidden.length > 0);
    }
  });

  it("shows what much stands on before anything else that nobody asks about", () => {
    const lab = made(150);
    const heavy = [...tiersOf(reachOf(lab).weight)].filter(([, tier]) => tier === 2).map(([id]) => id);
    const { plan } = laid(sceneOf(lab), 1000, 665);
    const folded = new Set(plan.limbs.flatMap((l) => l.hidden));
    expect(heavy.length).toBeGreaterThan(1);
    expect(heavy.filter((id) => folded.has(id))).toEqual([]);
  });

  it("keeps the ring in the middle clear", () => {
    for (const [width, height] of ROOMS) {
      const { plan } = laid(sceneOf(made(150)), width, height);
      const { x, y, rx, ry } = plan.lens;
      for (const r of rects(plan)) {
        const [dx, dy] = [Math.max(r.x - x, x - r.x - r.w, 0) / rx, Math.max(r.y - y, y - r.y - r.h, 0) / ry];
        expect(Math.hypot(dx, dy), `${width}x${height}: ${r.id}`).toBeGreaterThan(1);
      }
      const free = clearing(plan, { w: 380, h: 380 });
      expect(free.w).toBeGreaterThan(rx);
      expect(free.h).toBeGreaterThan(ry);
    }
  });
});

describe("a map that grows", () => {
  const far = (a: Plan, b: Plan) => b.limbs.flatMap((l) => { const o = a.limbs.find((x) => x.id === l.id); return o ? [Math.hypot(l.hub.x - o.hub.x, l.hub.y - o.hub.y)] : []; });

  it("stands still when only the marks change", () => {
    const lab = made(110);
    const one = laid(sceneOf(lab), 1000, 665);
    const lit = new Set(lab.points.filter((_, i) => i % 3 === 0).map((p) => p.id));
    const seen = seenOf(lab);
    const two = laid(wholeOf(lab, { ...seen, marks: { ...seen.marks, lit } }), 1000, 665, 12, { homes: one.homes, was: stoodOf(one.plan) });
    expect(two.plan.order).toEqual(one.plan.order);
    expect(Math.max(...far(one.plan, two.plan))).toBeLessThan(60);
  });

  it("keeps every branch on its place when one decision comes", () => {
    const lab = made(80);
    const one = laid(sceneOf(lab), 1000, 665);
    const more = { ...lab, points: [...lab.points, { ...lab.points[0]!, id: "new", area: "a4", name: "Something that came to mind" }] };
    const two = laid(sceneOf(more), 1000, 665, 12, { homes: one.homes, was: stoodOf(one.plan) });
    expect(two.plan.order).toEqual(one.plan.order);
    expect(two.plan.limbs.some((l) => l.twigs.some((t) => t.id === "new") || l.hidden.includes("new"))).toBe(true);
  });

  it("finds a new area a place among the others, which keep their order", () => {
    const lab = made(60, 6);
    const one = laid(sceneOf(lab), 1384, 665);
    const more = { ...lab, areas: [...lab.areas, { ...lab.areas[0]!, id: "z", name: "Something new" }] };
    const two = laid(sceneOf(more), 1384, 665, 12, { homes: one.homes, was: stoodOf(one.plan) });
    const ring = two.plan.order.filter((id) => id !== "z");
    const at = ring.indexOf(one.plan.order[0]!);
    expect([...ring.slice(at), ...ring.slice(0, at)]).toEqual(one.plan.order);
  });

  it("gives the area an answer opened the place that was kept for it", () => {
    const scene = { at: "", limbs: [{ id: "a" }, { id: "b" }].map((l) => ({ ...l, name: l.id, text: "", hue: 0, draft: false, tier: 0 as const, twigs: [], holds: 0, asked: false, shut: false })), threads: [] } satisfies Scene;
    const { homes } = heirs(scene, { a: 0.1, [newLimb(0)]: 0.6 }, null, new Map());
    expect(homes.a).toBeCloseTo(0.1);
    expect(homes.b).toBeCloseTo(0.6);
  });
});

// ---------- the four designs of the studies, in the rooms the app gives beside the open question ----------
const FOUR = ["clinic", "bakery", "train", "school"] as const;
const real = designs as unknown as Record<(typeof FOUR)[number], Lab>;
const ROWS = FOUR.flatMap((name) => [[name, 1000, 665], [name, 840, 485]] as const);
const designOf = (name: (typeof FOUR)[number]): Lab => ({ ...real[name], points: real[name].points.map((p) => ({ ...p, text: p.name })), out: [], doing: [] }) as unknown as Lab;
const calmOf = (lab: Lab, again: ReadonlyMap<string, string[]> = new Map()): Meant => waitsFor(lab, { marks: marksOf(lab, { asking: null, fresh: null }), again: new Map(again), hold: [], hand: [], tiers: tiersOf(reachOf(lab).weight) });
const foldedOf = (plan: Plan) => new Set(plan.limbs.flatMap((l) => l.hidden));

/** The largest names say how many rest on them where the window is high enough, as the view has it. */
const tall = (height: number): Partial<Seen> => ({ notes: height >= 560 });

describe("what is in question stands there by its name", () => {
  it.each(ROWS)("in the design of the %s at %ix%i: an answer, its places, what clashes and what needs another look", (name, width, height) => {
    const lab = designOf(name);
    const scene = sceneOf(lab, tall(height));
    const base = calmOf(lab);
    const one = laid(scene, width, height, 12, undefined, base);
    for (const would of choices(lab)) {
      const ghosts = ghostsOf(lab, scene, would);
      const { plan } = { plan: planOf(scene, ink, { width, height, floor: 12, homes: one.homes, was: stoodOf(one.plan), meant: chosen(base, would, ghosts), only: true }) };
      const folded = foldedOf(plan);
      const asked = [...would.outs, ...would.changes.keys(), ...would.moves.keys(), ...would.clashes.flatMap((c) => [c.a, c.b]), ...ghosts.at.keys(), ...would.again];
      expect(asked.filter((id) => folded.has(id))).toEqual([]);
    }
  });

  it.each(ROWS)("in the design of the %s at %ix%i: what waits, whatever is asked", (name, width, height) => {
    const lab = designOf(name);
    const some = lab.points.filter((_, i) => i % 7 === 3).map((p) => p.id);
    const { plan } = laid(sceneOf(lab, tall(height)), width, height, 12, undefined, calmOf(lab, new Map(some.map((id) => [id, ["x"]]))));
    const folded = foldedOf(plan);
    const waits = [...some, ...lab.clashes.flatMap((c) => [c.a, c.b])];
    // in the smallest window not every name of a hundred has room: a few that wait may stand behind their branch's number
    expect(waits.filter((id) => folded.has(id)).length).toBeLessThanOrEqual(height < 500 ? 3 : 0);
  });
});

describe("a number, or one that is read", () => {
  it.each(FOUR)("shows all it stands for by name in the design of the %s, and what rests on it directly", (name) => {
    const lab = designOf(name);
    const scene = sceneOf(lab, tall(665));
    const reach = reachOf(lab);
    const base = calmOf(lab);
    const one = laid(scene, 1000, 665, 12, undefined, base);
    const told = (meant: Meant) => foldedOf(planOf(scene, ink, { width: 1000, height: 665, floor: 12, homes: one.homes, was: stoodOf(one.plan), meant, only: true }));
    const waits = waitingOf(lab, reach, new Map());
    for (const ids of [waits.draft, waits.idea, waits.alone, waits.clash]) {
      const folded = told(counted(base, ids));
      // seven names of two lines each stand over one another in the lowest strip: one of them may stay with the number
      expect(ids.filter((id) => folded.has(id)).length).toBeLessThanOrEqual(1);
    }
    for (const [id] of [...reach.weight].sort((a, b) => b[1] - a[1]).slice(0, 5)) {
      const folded = told(readWith(base, id, lightsOf(lab, reach, scene, id)!));
      expect(folded.has(id)).toBe(false);
      // the letters here are wider than the real ones, which show all eight: a strip under the middle holds eight lines
      expect([...(reach.on.get(id) ?? []), ...(reach.by.get(id) ?? [])].filter((x) => folded.has(x)).length, id).toBeLessThanOrEqual(3);
    }
  });
});

describe("it stays where it was", () => {
  const spots = (plan: Plan) => new Map(plan.limbs.flatMap((l) => [[l.id, l.name] as const, ...l.twigs.map((t) => [t.id, t] as const)]));
  const moved = (a: Plan, b: Plan, by = 24) => {
    const to = spots(b);
    return [...spots(a)].filter(([id, p]) => to.has(id) && Math.hypot(to.get(id)!.x - p.x, to.get(id)!.y - p.y) > by).map(([id]) => id);
  };

  it.each(ROWS)("while five drafts come to the design of the %s at %ix%i", (name, width, height) => {
    const lab = designOf(name);
    const five = lab.points.filter((_, i) => i % Math.floor(lab.points.length / 5) === 2).slice(0, 5).map((p) => p.id);
    const before = { ...lab, points: lab.points.filter((p) => !five.includes(p.id)), links: lab.links.filter((l) => !five.includes(l.point) && !five.includes(l.on)) };
    const one = laid(sceneOf(before, tall(height)), width, height, 12, undefined, calmOf(before));
    const two = laid(sceneOf(lab, tall(height)), width, height, 12, { homes: one.homes, was: stoodOf(one.plan) }, calmOf(lab));
    expect(two.plan.order).toEqual(one.plan.order);
    for (const l of one.plan.limbs) expect(two.plan.limbs.find((x) => x.id === l.id)!.dir, l.id).toBe(l.dir);
    expect(moved(one.plan, two.plan).length).toBeLessThanOrEqual(Math.ceil(lab.points.length * 0.08));
  });

  it.each(FOUR)("while a thought is put into any area of the design of the %s, and what carries more there is the last to go", (name) => {
    const lab = designOf(name);
    const one = laid(sceneOf(lab, tall(665)), 1000, 665, 12, undefined, calmOf(lab));
    const folded = foldedOf(one.plan);
    for (const { id: area } of lab.areas) {
      const next = { ...lab, points: [...lab.points, { ...lab.points[0]!, id: "mine", name: "A big button calls for help", text: "", area, origin: "person", state: "kept" }] } as Lab;
      const meant = waitsFor(next, { marks: marksOf(next, { asking: null, fresh: null }), again: new Map(), hold: [], hand: ["mine"], tiers: tiersOf(reachOf(next).weight) });
      const scene = sceneOf(next, tall(665));
      const two = laid(scene, 1000, 665, 12, { homes: one.homes, was: stoodOf(one.plan) }, meant);
      const now = foldedOf(two.plan);
      expect(now.has("mine"), area).toBe(false);
      const there = scene.limbs.find((l) => l.id === area)!.twigs.filter((t) => !t.bud && t.id !== "mine" && !folded.has(t.id) && !meant.of.has(t.id));
      const [gone, stays] = [there.filter((t) => now.has(t.id)), there.filter((t) => !now.has(t.id))];
      for (const t of gone) expect(stays.filter((x) => x.want < t.want).map((x) => x.name), `${t.name} went before them`).toEqual([]);
    }
  });

  it.each(ROWS)("while an answer is pointed at in the design of the %s at %ix%i, and after it", (name, width, height) => {
    const lab = designOf(name);
    const scene = sceneOf(lab, tall(height));
    const base = calmOf(lab);
    const one = laid(scene, width, height, 12, undefined, base);
    const again = laid(scene, width, height, 12, { homes: one.homes, was: stoodOf(one.plan) }, base);
    expect(moved(one.plan, again.plan, 1)).toEqual([]);
    for (const would of choices(lab)) {
      const ghosts = ghostsOf(lab, scene, would);
      const told = planOf(scene, ink, { width, height, floor: 12, homes: one.homes, was: stoodOf(one.plan), meant: chosen(base, would, ghosts), only: true });
      expect(moved(one.plan, told).length).toBeLessThanOrEqual(Math.ceil(lab.points.length * 0.12));
      if (!would.adds.length && !would.areas.length) continue;
      // the answer is given: what it brings comes where it was shown
      const next = { ...lab, asks: [], areas: [...lab.areas, ...would.areas.map((a) => ({ ...a, hue: 10, state: "kept", about: "" }))], points: [...lab.points, ...would.adds.map((a) => ({ ...a, state: "kept", origin: "athena", at_rev: lab.rev + 1 }))], links: [...lab.links, ...would.links.map((l) => ({ ...l, why: "" }))] } as unknown as Lab;
      const after = laid(sceneOf(next, tall(height)), width, height, 12, { homes: one.homes, was: withPlaces(stoodOf(one.plan), stoodOf(told)), anew: true }, calmOf(next));
      const [shown, came] = [spots(told), spots(after.plan)];
      for (const [place, land] of ghosts.at) {
        if (!came.has(land.id)) continue;
        const [a, b] = [shown.get(place)!, came.get(land.id)!];
        expect(Math.hypot(a.x - b.x, a.y - b.y), `${land.name} came elsewhere`).toBeLessThan(40);
      }
      would.areas.forEach((a, n) => {
        const [x, y] = [told.limbs.find((l) => l.id === newLimb(n))!, after.plan.limbs.find((l) => l.id === a.id)!];
        expect(Math.hypot(x.hub.x - y.hub.x, x.hub.y - y.hub.y), `${a.name} came elsewhere`).toBeLessThan(40);
      });
    }
  });
});

describe("what is being written", () => {
  /** Sentences as people say them, of 113 to 130 letters: three lines and more on this map. */
  const SAID = [
    "A child under six is never put on a list, and whoever rings for one is asked to come at once with both parents if that can be done",
    "The same nurse calls back whoever could not come that day, before the desk closes and without being asked for it by anybody",
    "Nobody pays twice for the same thing, whichever house they come to and whoever of us happens to stand at the desk",
  ];
  const ROOMY = [...FOUR.map((name) => [name, 840, 485] as const), ["clinic", 1000, 665] as const];

  it.each(ROOMY)("has its place in the design of the %s at %ix%i, in every area, without one and in a new one, three in a row", (name, width, height) => {
    const start = designOf(name);
    const first = laid(sceneOf(start, tall(height)), width, height, 12, undefined, calmOf(start));
    const opened = { ...start, areas: [...start.areas, { ...start.areas[0]!, id: "another", name: "What we tell the parents" }] } as Lab;
    for (const area of [...start.areas.map((a) => a.id), LOOSE, "another"]) {
      let lab = area === "another" ? opened : start;
      let had: { homes: Homes; was: Stood | null } = { homes: first.homes, was: stoodOf(first.plan) };
      const hand: string[] = [];
      SAID.forEach((all, n) => {
        const id = `mine:${n + 1}`;
        const meant = waitsFor(lab, { marks: marksOf(lab, { asking: null, fresh: null }), again: new Map(), hold: [], hand, tiers: tiersOf(reachOf(lab).weight) });
        const writes = (name: string) => sceneOf(lab, { ...tall(height), mine: [{ id, name, area, up: null, group: null, state: "typed" }] });
        // the calm map is laid out for the name it will have, and while somebody is at it for all of its lines
        const calm = laid(writes(said(all).name), width, height, 12, had, meant);
        had = { homes: calm.homes, was: stoodOf(calm.plan) };
        for (const letters of [41, 78, all.length]) {
          const plan = planOf(writes(all.slice(0, letters)), ink, { width, height, floor: 12, homes: had.homes, was: had.was, meant, only: true });
          const where = `${area}, thought ${n + 1}, ${letters} letters`;
          const own = rects(plan).find((r) => r.id === id);
          expect(own, `${where}: it is gone`).toBeDefined();
          expect(own!.x >= -2 && own!.y >= -2 && own!.x + own!.w <= width + 2 && own!.y + own!.h <= height + 2, `${where}: it is cut`).toBe(true);
          expect(rects(plan).filter((r) => r.id !== id && over(own!, r)).map((r) => r.id), where).toEqual([]);
        }
        lab = { ...lab, rev: lab.rev + 1, points: [...lab.points, { ...lab.points[0]!, id, name: said(all).name, text: all, area, group: undefined, state: "kept" }], areas: area === LOOSE && n === 0 ? [...lab.areas, { ...lab.areas[0]!, id: LOOSE, name: SAY.loose }] : lab.areas } as unknown as Lab;
        hand.push(id);
      });
    }
  });

  it("keeps the kind of its branch, and its name where it was", () => {
    const lab = designOf("clinic");
    const one = laid(sceneOf(lab, tall(665)), 1000, 665, 12, undefined, calmOf(lab));
    for (const { id: area } of lab.areas) {
      const mine = [{ id: "mine:1", name: SAID[0]!, area, up: null, group: null, state: "typed" as const }];
      const two = planOf(sceneOf(lab, { ...tall(665), mine }), ink, { width: 1000, height: 665, floor: 12, homes: one.homes, was: stoodOf(one.plan), meant: calmOf(lab), only: true });
      const [a, b] = [one.plan, two].map((p) => p.limbs.find((l) => l.id === area)!);
      expect(b!.kind, area).toBe(a!.kind);
      expect(Math.abs(b!.hub.x - a!.hub.x), area).toBeLessThan(24);
    }
  });
});

describe("one area in the middle", () => {
  const SAYS = "What it means in the daily work, written down so that anybody at the desk can act on it without asking first. ";
  /** The designs, each decision with a text of one to six lines, as they have them. */
  const saying = (name: (typeof FOUR)[number]): Lab => { const lab = designOf(name); return { ...lab, points: lab.points.map((p, i) => ({ ...p, text: SAYS.repeat(3).slice(0, 90 + ((i * 37) % 200)) })) }; };
  const inside = (lab: Lab, area: string, more: Partial<Seen> = {}) => insideOf(lab, area, seenOf(lab, more), choices(lab));
  type Had = { homes: Homes; was: Stood | null };
  const layIn = (scene: Scene, width: number, height: number, meant: Meant, had: Had = { homes: {}, was: null }): { plan: Plan; homes: Homes; was: Stood } => {
    const { homes, was } = heirs(scene, had.homes, had.was, new Map());
    const plan = planOf(scene, ink, { width, height, floor: 12, homes, was, show: "texts", meant });
    return { plan, homes, was: stoodOf(plan) };
  };
  const clean = (plan: Plan, where: string) => {
    const all = rects(plan);
    for (const r of all) expect(r.x >= -2 && r.y >= -2 && r.x + r.w <= plan.width + 2 && r.y + r.h <= plan.height + 2, `${where}: ${r.id} is cut`).toBe(true);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(over(all[i]!, all[j]!), `${where}: ${all[i]!.id} over ${all[j]!.id}`).toBe(false);
  };

  it.each(FOUR)("puts a text away where it has no room, and says how many names are folded: %s", (name) => {
    const lab = saying(name);
    let [read, texts] = [0, 0];
    for (const a of lab.areas) {
      const scene = inside(lab, a.id);
      const { plan } = layIn(scene, 848, 500, calmOf(lab));
      clean(plan, a.name);
      for (const l of plan.limbs) expect(!l.more && l.hidden.length > 0 ? l.id : "", `${a.name}: names are folded under ${l.id}, and nothing says so`).toBe("");
      read += plan.limbs.filter((l) => l.text).length;
      texts += scene.limbs.filter((l) => l.text).length;
    }
    expect(read / texts).toBeGreaterThan(0.6);
  });

  it("keeps its shape while an answer is pointed at, unless something that is asked about would fold", () => {
    for (const name of ["clinic", "school"] as const) {
      const lab = saying(name);
      const area = [...lab.areas].sort((x, y) => lab.points.filter((p) => p.area === y.id).length - lab.points.filter((p) => p.area === x.id).length)[0]!;
      const scene = inside(lab, area.id);
      const calm = calmOf(lab);
      const rest = layIn(scene, 848, 500, calm);
      for (const would of choices(lab)) {
        const meant = chosen(calm, would, ghostsOf(lab, scene, would));
        const plan = planOf(scene, ink, { width: 848, height: 500, floor: 12, homes: rest.homes, was: rest.was, show: "texts", meant, only: true, like: rest.plan });
        clean(plan, `${area.name}, ${would.outs.size} go`);
        const folded = foldedOf(plan);
        expect(scene.limbs.flatMap((l) => l.twigs).filter((t) => folded.has(t.id) && Math.max(meant.of.get(t.id) ?? 0, meant.of.get(t.of) ?? 0) >= 2.5).map((t) => t.name)).toEqual([]);
      }
    }
  });

  it("has room enough to write only where no other name is pushed over the edge", () => {
    const lab = saying("school");
    const [width, height] = [800, 460];
    const area = [...lab.areas].sort((x, y) => lab.points.filter((p) => p.area === y.id).length - lab.points.filter((p) => p.area === x.id).length)[0]!;
    const rest = layIn(inside(lab, area.id), width, height, calmOf(lab));
    const [cut, name]: [string[], string] = [[], SAYS.slice(0, 75)];
    let ringed = 0;
    for (const p of lab.points.filter((x) => x.area === area.id))
      for (const id of [p.id, "mine:0"]) {
        const scene = inside(lab, area.id, id === p.id ? { words: { id, name } } : { mine: [{ id, name, area: area.id, up: p.id, group: null, state: "typed" }] });
        const meant = waitsFor(lab, { marks: marksOf(lab, { asking: null, fresh: null }), again: new Map(), hold: [p.id], hand: [], tiers: seenOf(lab).tiers });
        const plan = planOf(scene, ink, { width, height, floor: 12, homes: rest.homes, was: rest.was, show: "texts", meant, only: true, like: rest.plan });
        if (!roomy(plan, id)) ringed += 1;
        else for (const l of plan.limbs) if ([l.name, ...l.twigs].some((n) => n.y <= -4 || n.y + n.h >= height + 4)) cut.push(`${l.id}, while ${id} for ${p.name} is written`);
      }
    expect(cut).toEqual([]);
    expect(ringed).toBeGreaterThan(0);
    expect(ringed).toBeLessThan(33);
  });

  it.each(FOUR)("keeps most branches where they are while three thoughts come, and has the room for them: %s", (name) => {
    const lab = saying(name);
    let [moved, all] = [0, 0];
    for (const a of lab.areas) {
      let now = layIn(inside(lab, a.id), 848, 500, calmOf(lab));
      const mine: Seen["mine"][number][] = [];
      for (const text of ["A child under six is never put on a list", "The same nurse calls back whoever could not come", "Every evening one of us writes down what went wrong"]) {
        const id = `mine:${mine.length}`;
        const next = layIn(inside(lab, a.id, { mine: [...mine, { id, name: said(text).name, area: a.id, up: null, group: null, state: "typed" }] }), 848, 500, calmOf(lab), now);
        clean(next.plan, `${a.name}, ${id}`);
        expect(next.plan.limbs.some((l) => l.id === id)).toBe(true);
        for (const l of now.plan.limbs) {
          const at = next.plan.limbs.find((x) => x.id === l.id)!;
          all += 1;
          if (Math.hypot(at.hub.x - l.hub.x, at.hub.y - l.hub.y) > 20) moved += 1;
        }
        mine.push({ id, name: said(text).name, area: a.id, up: null, group: null, state: "sent" });
        now = next;
      }
    }
    expect(moved / all).toBeLessThan(0.33);
  });
});

describe("one branch more than have room", () => {
  it("lets all of them stand closer, and folds none of the others away for it", () => {
    const seen = (areas: number) => {
      const lab = made(110, areas);
      return lab.points.length - foldedOf(laid(sceneOf(lab), 840, 485).plan).size;
    };
    expect(seen(13)).toBeGreaterThan(seen(12) * 0.75);
    expect(seen(15)).toBeGreaterThan(seen(12) * 0.5);
  });
});

describe("her question on the map", () => {
  it("keeps a place for everything an answer would bring, and shows it there", () => {
    for (const lab of [proposal!, first!, whole!]) {
      const scene = sceneOf(lab);
      for (const would of choices(lab)) {
        const ghosts = ghostsOf(lab, scene, would);
        expect(ghosts.at.size).toBe(landsOf(lab, would).lands.length);
        expect(ghosts.more.size).toBe(0);
      }
    }
  });

  it("stands in the middle's reach before there is anything else", () => {
    const { plan } = laid(sceneOf(empty!), 1000, 665);
    expect(plan.lens.rx).toBeGreaterThan(lensFor(1000, 665).rx);
  });
});

describe("what hangs on what", () => {
  it("hangs each on the first it rests on, and never in a circle", () => {
    const on = new Map([["a", ["b"]], ["b", ["c"]], ["c", ["a"]], ["d", ["x", "a"]]]);
    const up = hangs(["a", "b", "c", "d"], on);
    expect(Object.fromEntries(up)).toEqual({ a: "b", b: "c", d: "a" });
  });

  it("sets few decisions large", () => {
    const tiers = [...tiersOf(reachOf(made(150)).weight).values()];
    expect(tiers.filter((x) => x === 2).length).toBeLessThanOrEqual(11);
    expect(tiers.filter((x) => x === 0).length).toBeGreaterThan(90);
  });

  it("puts an area in the middle with what it is tied to elsewhere at the rim", () => {
    const lab = whole!;
    const area = lab.areas.find((a) => lab.links.some((l) => (lab.points.find((p) => p.id === l.point)?.area === a.id) !== (lab.points.find((p) => p.id === l.on)?.area === a.id)))!.id;
    const scene = insideOf(lab, area, seenOf(lab));
    const rim = scene.limbs.flatMap((l) => l.twigs).filter((t) => t.tie);
    expect(rim.length).toBeGreaterThan(0);
    for (const t of rim) expect(lab.points.find((p) => p.id === t.of)!.area).not.toBe(area);
  });

  it("lights everything that would need another look, each a step later than what it rests on", () => {
    const lab = whole!;
    const reach = reachOf(lab);
    const top = [...reach.weight].sort((a, b) => b[1] - a[1])[0]![0];
    const would = wouldOf(lab, reach, [{ do: "point_out", id: top, why: "" }]);
    const lights = wouldLight(sceneOf(lab), would, reach);
    const falls = new Set([...would.again, ...would.further]);
    expect(new Set(lights.ties.keys())).toEqual(falls);
    for (const id of would.again) expect(lights.ties.get(id)!.step).toBe(1);
    expect(lightsOf(lab, reach, sceneOf(lab), top)!.from.has(top)).toBe(true);
  });
});

describe("what the words say", () => {
  const nowOf = (lab: Lab, would: ReturnType<typeof wouldOf> | null, scene: Scene) => ({ lab, marks: marksOf(lab, { asking: null, fresh: null }), offered: false, may: null, again: new Map(), would, ghosts: ghostsOf(lab, scene, would), lit: would ? wouldLight(scene, would, reachOf(lab)) : null, picked: null, area: null, leaning: leaning(lab), over: null, floor: 12 });

  it("says beside an area how many of its decisions would fall, and keeps its name where it was", () => {
    const lab = made(110);
    const scene = sceneOf(lab);
    const { plan } = laid(scene, 1000, 665);
    const would = wouldOf(lab, reachOf(lab), [{ do: "point_out", id: "p0", why: "" }]);
    const falls = new Set([...would.again, ...would.further]);
    const [calm, lit] = [shownOf(scene, plan, nowOf(lab, null, scene)), shownOf(scene, plan, nowOf(lab, would, scene))];
    for (const a of lab.areas) {
      const own = lab.points.filter((p) => p.area === a.id);
      const k = own.filter((p) => falls.has(p.id)).length;
      const say = lit.find((s) => s.id === a.id)!;
      expect(say.count).toBe(k ? COUNT.of(k, own.length) : String(own.length || ""));
      expect(say.name).toBe(calm.find((s) => s.id === a.id)!.name);
    }
    // nothing that falls is only folded away: its branch says how many
    for (const l of plan.limbs) {
      const k = l.hidden.filter((id) => falls.has(id)).length;
      if (k && k < l.hidden.length) expect(lit.find((s) => s.id === `more:${l.id}`)!.name).toBe(COUNT.moreOf(l.hidden.length, k));
    }
  });

  it("keeps what stands in the ring inside it", () => {
    const pieces: Piece[] = [{ id: "clash", words: "3 clashes", sign: true }, { id: "again", words: "14 to look at again", short: "14 to look at", sign: true }, { id: "draft", words: "22 drafts" }, { id: "idea", words: "3 ideas", sign: true }, { id: "alone", words: "3 tied to nothing", short: "3 untied" }];
    for (const [width, height] of ROOMS)
      for (const floor of [12, 14]) {
        const lens = lensFor(width, height);
        const h = heartOf({ name: "Night Train Logbook", pieces, count: "104 points", side: { id: "add", words: "Add a thought", short: "Add" }, over: false }, lens, { ink, head: ink, weight: 500, floor });
        expect(h.rows.length, `${width}x${height}`).toBeGreaterThan(0);
        expect(h.width).toBeLessThan(lens.rx * 2);
      }
  });

  it("breaks no word of a name in the ring to even out its lines", () => {
    const said = (n: number) => Array.from({ length: n }, (_, i): Piece => ({ id: `${i}`, words: "2 to look at again", short: "2 to look at", sign: true }));
    const lens = lensFor(840, 485);
    const names = ["Emergency slots", "Reading the sentence", "What we may claim", "Doctors' times", "Machine broken down"];
    // letters of three widths: the window's own are neither all alike nor known here
    for (const wide of [0.5, 0.62, 0.75])
      for (const name of names)
        for (const n of [0, 1, 3]) {
          const own = new Ink((text) => text.length * wide);
          const h = heartOf({ name, pieces: said(n), count: "3 points", side: { id: "add", words: "Add a thought", short: "Add" }, over: true }, lens, { ink: own, head: own, weight: 500, floor: 12 });
          const longest = Math.max(...name.split(" ").map((word) => own.wide(word, 500, h.size)));
          expect(h.width, `${name}, ${n} beside it, letters of ${wide}`).toBeGreaterThanOrEqual(longest);
        }
  });
});

describe("the ring", () => {
  it("lets each branch keep its way, and puts a new one into a wide gap", () => {
    const homes = homesOf(["a", "b", "c"], () => 0, { a: 0.1, b: 0.4 });
    expect(homes.a).toBeCloseTo(0.1);
    expect(homes.b).toBeCloseTo(0.4);
    expect(homes.c).toBeGreaterThan(0.6);
  });

  it("seats the roots of no two branches over each other", () => {
    const size = [0.2, 0.25, 0.1, 0.3];
    const at = seats([0.1, 0.12, 0.13, 0.5], size).map((x, i) => [x, size[i]!] as const).sort((a, b) => a[0] - b[0]);
    at.forEach(([x, w], i) => {
      const [y, v] = at[(i + 1) % at.length]!;
      expect(((y - x + 1) % 1) + 1e-3).toBeGreaterThanOrEqual((w + v) / 2);
    });
  });

  it("begins every strand on the ring, and one for each decision", () => {
    const scene = sceneOf(made(150));
    const { plan } = laid(scene, 1000, 665);
    const strands = strandsOf(plan);
    expect(new Set(strands.map((s) => s.id)).size).toBe(scene.limbs.reduce((n, l) => n + Math.max(1, l.twigs.length), 0));
    for (const s of strands) {
      const p = onRing(plan.lens, s.at);
      expect(Math.hypot(p.x - s.way[0]!, p.y - s.way[1]!)).toBeLessThan(0.01);
      expect(s.way.every(Number.isFinite)).toBe(true);
    }
    expect(threadsOf(scene, strands, plan.lens).length).toBe(scene.threads.length);
  });
});

describe("nearer and farther", () => {
  it("keeps what is under the pointer under it", () => {
    const scene = sceneOf(made(93));
    const { plan, homes } = laid(scene, 1000, 665);
    const at = { x: 300, y: 200 };
    const near = { z: 1, x: 0, y: 0 };
    const anchor = anchorOf(plan, near, at)!;
    const next = planOf(scene, ink, { width: 1600, height: 1064, floor: 12, homes, like: plan });
    const to = heldAt(next, 1.6, anchor, at, { width: 1000, height: 665 });
    const spot = next.limbs.flatMap((l) => [{ id: l.id, ...l.name }, ...l.twigs]).find((x) => x.id === anchor.id)!;
    expect(spot.x - to.x + anchor.dx).toBeCloseTo(at.x, 5);
    expect(spot.y - to.y + anchor.dy).toBeCloseTo(at.y, 5);
  });

  it("stops at the whole map on its way in and out", () => {
    expect(stepped(1.05, 100)).toBe(1);
    expect(stepped(1, 100)).toBe(0);
    expect(stepped(0, -100)).toBe(1);
  });
});

describe("by hand", () => {
  const lab = whole!;
  const [a, b] = [lab.points[0]!, lab.points.find((p) => p.area !== lab.points[0]!.area)!];

  it("makes a name and a text of what is too long for a name", () => {
    const long = "The bakery opens at five because the first bus leaves at a quarter past";
    expect(said("  Two   words ")).toEqual({ name: "Two words" });
    expect(said(long).name.length).toBeLessThanOrEqual(44);
    expect(said(long).name.endsWith("…")).toBe(true);
    expect(said(long).text).toBe(long);
    expect(SENTENCE).toBeGreaterThan(long.length);
    expect(taken(lab.points, a.name.toUpperCase())).toBe(true);
    expect(taken(lab.points, a.name, a.id)).toBe(false);
  });

  it("says what letting go would do before it does it", () => {
    expect(dropOf(lab, a.id, { area: b.area }).changes).toMatchObject([{ do: "point_move", id: a.id, area: b.area }]);
    expect(dropOf(lab, a.id, { id: a.id }).changes).toEqual([]);
    const link = lab.links[0]!;
    expect(dropOf(lab, link.on, { id: link.point })).toMatchObject({ changes: [], words: SAY.tied });
  });

  it("puts a thought beside another, or under it", () => {
    // no tie that nobody asked for
    expect(besides(lab, a.id)).toEqual({ area: a.area, up: null, group: a.group ?? null });
    expect(unders(lab, a.id)).toEqual({ area: a.area, up: a.id, group: null });
    expect(unders(lab, lab.areas[0]!.id)).toEqual({ area: lab.areas[0]!.id, up: null, group: null });
  });

  it("finds a name by a few letters of any of its words, wherever it is", () => {
    const all = lab.points.map((p) => ({ id: p.id, name: p.name, of: lab.areas.find((x) => x.id === p.area)!.name, hue: null }));
    for (const p of lab.points) {
      const words = p.name.split(/\s+/).filter((w) => w.length > 2);
      const typed = `${words[words.length - 1]!.slice(0, 4)} ${words[0]!.slice(0, 4)}`.toUpperCase();
      expect(fitting(all, typed).slice(0, 7).map((f) => f.id), typed).toContain(p.id);
    }
    expect(fitting(all, "")).toHaveLength(all.length);
    expect(fitting(all, "zzzz")).toEqual([]);
  });

  it("counts what waits as its list does, and knows why two are tied", () => {
    const marks = marksOf(lab, { asking: null, fresh: null });
    const waits = waitingOf(lab, reachOf(lab), new Map([[b.id, []]]));
    expect(waits.again).toEqual([b.id]);
    expect(new Set(waits.draft)).toEqual(new Set(marks.drafts));
    const l = lab.links[0]!;
    expect(tieBetween(lab, l.point, l.on)).toEqual({ id: l.on, how: "on", why: l.why });
    expect(tieBetween(lab, a.id, a.id)).toBeNull();
  });
});
