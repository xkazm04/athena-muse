// The sheet is computed: the same design gives the same sheet, nothing is drawn over anything else, every place the
// new thing touches is counted, and one more place moves the others little.

import { describe, expect, it } from "vitest";
import type { AboveDesign, AbovePlace, AboveState, Impact } from "../../design";
import { deal, indexOf, reach, restsOf, shares, sheet, strips, type Wants } from "./lay";

/** An invented design of about `n` places, the same each time. */
function made(n: number): AboveDesign {
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const states: AboveState[] = ["kept", "kept", "draft", "open", "empty"];
  const places: AbovePlace[] = [{ id: "p0", up: null, name: "Middle", text: "", state: "kept" }];
  const byUp = new Map<string, AbovePlace[]>([["p0", []]]);
  for (let a = 0; a < 8; a++) {
    const p = { id: `a${a}`, up: "p0", name: `Area ${a}`, text: "", state: "kept" as const };
    byUp.get("p0")!.push(p);
    byUp.set(p.id, []);
  }
  const ids = [...byUp.keys()].slice(1);
  for (let i = 0; i < n - 9; i++) {
    // areas are uneven, as real ones are
    const up = ids[Math.floor(Math.pow(next(), 1.6) * ids.length)]!;
    const p = { id: `n${i}`, up, name: `Place number ${i}`, text: i % 3 ? `What place ${i} is about, in a sentence.` : "", state: states[i % states.length]! };
    byUp.get(up)!.push(p);
    byUp.set(p.id, []);
    if (ids.length < n / 4) ids.push(p.id);
  }
  const put = (id: string) => {
    for (const p of byUp.get(id)!) {
      places.push(p);
      put(p.id);
    }
  };
  put("p0");
  const leaves = places.filter((p) => !byUp.get(p.id)!.length);
  const mid = leaves[Math.floor(leaves.length / 2)]!.id;
  return { id: "made", places, ties: [{ from: leaves[3]!.id, to: mid, why: "It needs it." }, { from: mid, to: leaves[leaves.length - 1]!.id }], hues: Object.fromEntries(byUp.get("p0")!.map((p, i) => [p.id, i * 40])) };
}
const impactOn = (d: AboveDesign): Impact => {
  const some = d.places.filter((_, i) => i > 9 && i % 17 === 0).slice(0, 30);
  return {
    id: "i1",
    said: "Something new.",
    says: "It reaches far.",
    ask: "Which way?",
    hits: some.map((p, i) => ({ id: p.id, how: (["clash", "changes", "again", "helps", "changes", "again", "changes"] as const)[i % 7]!, why: "Both cannot stand as they are, and one of them has to give way to the other." })),
    added: [{ id: "x1", up: some[0]!.id, name: "A new place", text: "", state: "draft" }, { id: "x2", up: "x1", name: "Under the new one", text: "", state: "draft" }],
  };
};
const plain: Wants = { must: new Set(), lit: new Map(), reasons: true, k: 1 };
const litOf = (i: Impact): Wants => ({ ...plain, lit: new Map<string, number>([...i.hits.map((h): [string, number] => [h.id, h.how === "clash" ? 0 : h.how === "changes" ? 1 : 2]), ...i.added.map((p): [string, number] => [p.id, 2])]) });
const SIZES = [[1392, 506], [1232, 330], [1872, 690]] as const;

describe("the sheet from above", () => {
  it("counts a design: sizes, states, areas, and what would be new apart", () => {
    const d = made(600);
    const ix = indexOf(d, impactOn(d));
    const root = ix.spots.get(ix.root)!;
    expect(root.size).toBe(600);
    expect(root.tally.kept + root.tally.draft + root.tally.open + root.tally.empty).toBe(600);
    expect(ix.spots.get("x2")).toMatchObject({ added: true, size: 0 });
    expect(ix.spots.get(ix.spots.get("x2")!.area)!.up).toBe("p0");
  });

  it("gives a large area more, a small one enough, and deals whole columns", () => {
    const w = shares([11, 125, 78, 177], [7, 4, 3, 7]);
    expect(w[3]!).toBeGreaterThan(w[1]!);
    expect(w[3]! / w[0]!).toBeLessThan(4);
    for (const columns of [1, 3, 6, 9]) {
      const cut = strips(w, columns);
      expect(cut.reduce((a, [, n]) => a + n, 0)).toBe(columns);
      expect(cut[0]![0]).toBe(0);
    }
    const lands = deal(["a", "b", "c", "d"], [11, 125, 78, 177], [7, 4, 3, 7], 1392, 506);
    expect(new Set(lands.map((l) => l.colw)).size).toBe(1);
    for (const l of lands) expect(l.x + l.w).toBeLessThanOrEqual(1392);
  });

  for (const n of [60, 600, 2400])
    for (const [W, H] of SIZES)
      it(`${n} places in ${W}x${H}: names, every row inside its area, none on another`, () => {
        const d = made(n);
        const i = impactOn(d);
        for (const [ix, wants] of [[indexOf(d, null), plain], [indexOf(d, i), litOf(i)]] as const) {
          const sh = sheet(ix, ix.root, W, H, wants);
          expect(sh.rows.filter((r) => r.kind === "place").length).toBeGreaterThan(Math.min(n - 10, 25));
          for (const r of sh.rows) {
            const l = sh.lands[r.land]!;
            expect(r.x).toBeGreaterThanOrEqual(l.x);
            expect(r.x + r.w).toBeLessThanOrEqual(l.x + l.w + 1);
            expect(r.y + r.h).toBeLessThanOrEqual(l.y + Math.max(l.h, 50) + 3);
          }
          const byCol = new Map<string, typeof sh.rows>();
          for (const r of sh.rows.filter((x) => x.kind !== "head")) byCol.set(`${r.land}:${r.x}`, [...(byCol.get(`${r.land}:${r.x}`) ?? []), r]);
          for (const rows of byCol.values()) rows.forEach((r, j) => j && expect(r.y).toBeGreaterThanOrEqual(rows[j - 1]!.y + rows[j - 1]!.h));
          for (const [a, l] of sh.lands.entries()) for (const m of sh.lands.slice(a + 1)) expect(l.x + l.w <= m.x || m.x + m.w <= l.x || l.y + l.h <= m.y || m.y + m.h <= l.y).toBe(true);
        }
      });

  it("is the same sheet for the same design, and one more place moves the others little", () => {
    const d = made(600);
    const a = sheet(indexOf(d, null), "p0", 1392, 506, plain);
    expect(sheet(indexOf(d, null), "p0", 1392, 506, plain).rows).toEqual(a.rows);
    const last = d.places.filter((p) => p.up === "a3").pop()!;
    const more = { ...d, places: [...d.places.slice(0, d.places.indexOf(last) + 1), { id: "one-more", up: "a3", name: "One more", text: "", state: "draft" as const }, ...d.places.slice(d.places.indexOf(last) + 1)] };
    const b = sheet(indexOf(more, null), "p0", 1392, 506, plain);
    // the areas stay in their columns, and a line of an area moves by a few lines at most
    a.lands.forEach((l, i) => {
      expect(b.lands[i]!.x).toBe(l.x);
      expect(Math.abs(b.lands[i]!.y - l.y)).toBeLessThan(12);
    });
    const moved = a.rows.filter((r) => r.kind === "place" && b.named.has(r.id)).map((r) => Math.hypot(b.where(r.id)!.x - r.x, b.where(r.id)!.y - r.y));
    expect(moved.filter((m) => m > 60).length).toBeLessThan(moved.length * 0.05);
  });

  it("shows every clash with its reason where there is room for it, and counts what it reaches", () => {
    const d = made(600);
    const i = impactOn(d);
    const ix = indexOf(d, i);
    const sh = sheet(ix, ix.root, 1872, 690, litOf(i));
    const clashes = i.hits.filter((h) => h.how === "clash");
    for (const h of clashes) expect(sh.rows.find((r) => r.id === h.id && r.kind === "place")?.why).toBeGreaterThan(0);
    const got = reach(ix, i);
    expect(got.hits).toBe(i.hits.length);
    expect(got.by.clash).toBe(clashes.length);
    expect(got.added).toBe(2);
    expect(got.of).toBe(8);
  });

  it("finds what a place rests on, near and one step further", () => {
    const d = made(600);
    const ix = indexOf(d, null);
    const [first, second] = d.ties;
    const rests = restsOf(ix, d, first!.from);
    expect(rests.find((r) => r.to === first!.to)?.far).toBe(1);
    expect(rests.find((r) => r.to === second!.to)?.far).toBe(2);
    expect(sheet(ix, "p0", 1392, 506, plain).where(first!.from)).toBeDefined();
  });

  it("lays 2,400 places out quickly", () => {
    const d = made(2400);
    const t = performance.now();
    sheet(indexOf(d, null), "p0", 1392, 506, plain);
    expect(performance.now() - t).toBeLessThan(250);
  });
});
