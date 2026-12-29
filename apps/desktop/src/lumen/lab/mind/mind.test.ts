// The map as pure parts: the tree of a design, what of it is unfolded, and where it stands. Held against the four invented
// designs and designs made by chance.

import { describe, expect, it } from "vitest";
import type { Lab, LabAsk } from "../../../lib/contract";
import type { Box } from "../../canvas/types";
import { DESIGNS, aLab, aPoint, anyLab, between, chance } from "./testing/designs";
import { piecesOf } from "../text";
import { arrange, besideThem, type Sizes } from "./arrange";
import { CARRY, atDepth, canFold, hidden, openTo, press, shown, there, worn, type Depth, type Folds, sameFolds, withOpen } from "./folds";
import { MORE, SMALL, evenly, sizesOf } from "./size";
import { reachOf } from "../views/reach";
import { HEART, MOST, askTwig, sidesIn, treeOf, wayIn, type Tree } from "./tree";

const SAY = { draft: "draft", idea: "idea", more: (n: number) => `${n} more`, carries: (n: number) => `carries ${n}` };
const half = (text: string) => text.length / 2;
const ALL = Object.entries(DESIGNS);
const link = (point: string, on: string) => ({ point, on, why: "" });
const hung = (tree: Tree) => Object.fromEntries([...tree.twigs.values()].filter((t) => t.kind !== "heart").map((t) => [t.id, t.up]));

describe("the tree of a design", () => {
  it("hangs a decision on what most rests on directly, of all it rests on in its own area", () => {
    const lab = aLab({ points: ["x", "y", "z", "p", "q"].map((id) => aPoint(id, id === "z" ? "b" : "a")), links: [link("p", "x"), link("p", "y"), link("q", "y"), link("p", "z")] });
    const tree = treeOf(lab);
    expect(hung(tree)).toEqual({ a: HEART, b: HEART, x: "a", y: "a", z: "b", p: "y", q: "y" });
    expect(tree.ties.map((t) => [t.from, t.to])).toEqual([["p", "x"], ["p", "z"]]);
    expect([tree.twigs.get("a")!.kids, tree.twigs.get("a")!.below, tree.twigs.get("y")!.below]).toEqual([["y", "x"], 4, 2]);
  });
  it("cuts a ring, and counts a tie that was written twice once", () => {
    const lab = aLab({ points: ["x", "y", "z"].map((id) => aPoint(id, "a")), links: [link("x", "y"), link("y", "z"), link("z", "x"), link("x", "y"), link("x", "x"), link("x", "gone")] });
    const tree = treeOf(lab);
    expect(there(tree, atDepth(3)).sort()).toEqual(["a", "b", HEART, "x", "y", "z"]);
    expect(tree.ties).toHaveLength(1);
  });
  it.each(ALL)("has everything of %s once, on its area's side", (_, lab) => {
    const tree = treeOf(lab, lab.asks[0]);
    const all = there(tree, atDepth(3));
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBe(tree.twigs.size);
    for (const t of tree.twigs.values()) if (t.area) expect(t.side).toBe(tree.twigs.get(t.area)!.side);
  });
  it("tells the areas as the sentence does, and leaves none out", () => {
    const lab = { ...aLab(), order: { sentence: [{ words: "of people", areas: ["b"] }], under: [] } } as Lab;
    expect(treeOf(lab).areas).toEqual(["b", "a"]);
  });
  it("puts her question first in the area of what it touches, and one that touches nothing on the middle", () => {
    const lab = DESIGNS.clinic!;
    const ask = lab.asks.find((a) => a.touches.length)!;
    const tree = treeOf(lab, ask);
    const at = tree.twigs.get(askTwig(ask))!;
    expect(at.up).toBe(lab.points.find((p) => p.id === ask.touches[0])!.area);
    expect(tree.twigs.get(at.up!)!.kids[0]).toBe(at.id);
    expect(tree.twigs.get(at.up!)!.below).toBe(treeOf(lab).twigs.get(at.up!)!.below);
    const alone = treeOf(lab, { ...ask, touches: [] } as LabAsk);
    expect(alone.twigs.get(askTwig(ask))!.up).toBe(HEART);
    expect(alone.twigs.size).toBe(treeOf(lab).twigs.size + 1);
  });
  it("keeps an area on its side when others grow", () => {
    const r = chance(3);
    for (let i = 0; i < 30; i++) {
      const lab = anyLab(r, 12);
      const was = sidesIn(treeOf(lab));
      const more = { ...lab, areas: [...lab.areas, { id: "new", name: "New", about: "", state: "kept" as const, hue: 1 }], points: [...lab.points, ...Array.from({ length: 9 }, (_, k) => aPoint(`n${k}`, lab.areas[0]!.id))] };
      const now = sidesIn(treeOf(more, null, was));
      for (const [id, side] of was) expect(now.get(id)).toBe(side);
      expect(now.has("new")).toBe(true);
    }
  });
});

describe("what she unfolded", () => {
  const lab = aLab({ points: ["x", "y"].map((id) => aPoint(id, "a")), links: [link("y", "x")] });
  const tree = treeOf(lab);
  it("lies over what is kept, and adds nothing where all is there", () => {
    const kept = atDepth(1);
    const over = withOpen(tree, kept, ["x", "gone"]);
    expect([there(tree, kept).includes("y"), there(tree, over).includes("y")]).toEqual([false, true]);
    expect(kept.own.size).toBe(0);
    expect(withOpen(tree, atDepth(3), ["x"])).toEqual(atDepth(3));
    expect(sameFolds(over, { depth: 1, own: new Map([["x", 2]]) })).toBe(true);
    expect(sameFolds(over, kept)).toBe(false);
  });
});

describe("what is unfolded", () => {
  const tree = treeOf(DESIGNS.clinic!, DESIGNS.clinic!.asks[0]);
  it("opens with what carries each area, and says how many more there are", () => {
    const folds = atDepth(1);
    const ofAll = [...tree.twigs.values()].filter((t) => ["one", "sub", "idea"].includes(t.kind)).length;
    const seen = there(tree, folds);
    for (const a of tree.areas) expect(shown(tree, folds, a).filter((k) => tree.twigs.get(k)!.kind !== "ask").length).toBeLessThanOrEqual(CARRY);
    expect(seen.reduce((n, id) => n + (id === HEART ? 0 : hidden(tree, folds, id)), 0) + seen.filter((id) => ["one", "sub", "idea"].includes(tree.twigs.get(id)!.kind)).length).toBe(ofAll);
    expect(there(tree, atDepth(3))).toHaveLength(tree.twigs.size);
  });
  it("shows her question however far it is folded", () => {
    const home = tree.areas.find((a) => tree.twigs.get(tree.twigs.get(a)!.kids[0]!)?.kind === "ask")!;
    expect(shown(tree, { depth: 1, own: new Map([[home, 0]]) }, home)).toHaveLength(1);
  });
  it("brings all that hangs on a branch at one press, and takes it back with all further out at the next", () => {
    const area = tree.areas.find((a) => hidden(tree, atDepth(1), a) > 0)!;
    const open = press(tree, atDepth(1), area);
    expect(shown(tree, open, area)).toEqual(tree.twigs.get(area)!.kids);
    const one = shown(tree, open, area).find((k) => canFold(tree, k))!;
    const shut = press(tree, press(tree, open, one), area);
    expect(there(tree, shut).sort()).toEqual(there(tree, atDepth(1)).sort());
    expect([worn(atDepth(3)), worn(press(tree, atDepth(3), area))]).toEqual([3, 2]);
  });
  it("opens the way to one thing and nothing else, and says what it took", () => {
    const deep = [...tree.twigs.values()].find((t) => wayIn(tree, t.id).length > 4)!;
    const { folds, opened } = openTo(tree, atDepth(1), [deep.id, "gone"]);
    expect(there(tree, folds)).toContain(deep.id);
    expect(wayIn(tree, deep.id)).toEqual(expect.arrayContaining(opened));
    expect(openTo(tree, folds, [deep.id])).toEqual({ folds, opened: [] });
  });
});

describe("what most of a design rests on", () => {
  /** By the ties of the design itself, however the map hangs them: near and far together. */
  const heaviest = (lab: Lab) => {
    const { weight } = reachOf(lab);
    return [...weight].sort((a, b) => b[1] - a[1]).slice(0, MOST);
  };
  it.each(ALL)("the three that carry most of %s stand on the map at What carries it, and each says how much", (_, lab) => {
    const tree = treeOf(lab, lab.asks[0]);
    const seen = there(tree, atDepth(1));
    const sizes = sizesOf(tree, half, SAY);
    const bare = sizesOf(tree, half, { draft: SAY.draft, idea: SAY.idea });
    const says = [...tree.twigs.values()].filter((t) => t.most);
    expect(says.map((t) => [t.id, t.carries]).sort()).toEqual(heaviest(lab).sort());
    for (const t of says) {
      expect(seen).toContain(t.id);
      // the words have room of their own
      expect(sizes.get(t.id)!.h).toBeGreaterThan(bare.get(t.id)!.h + SMALL);
    }
    expect(new Set(says.map((t) => t.area)).size).toBe(says.length);
  });
  it.each(ALL)("nothing of an area of %s that is folded away carries more than what stands there", (_, lab) => {
    const tree = treeOf(lab);
    for (const a of tree.areas) {
      const row = shown(tree, atDepth(1), a);
      const least = Math.min(...row.map((id) => tree.twigs.get(id)!.carries));
      for (const id of tree.twigs.get(a)!.kids) if (!row.includes(id)) expect(tree.twigs.get(id)!.carries).toBeLessThanOrEqual(least);
    }
  });
  it("counts what rests on it in other areas, and says nothing where nothing much does", () => {
    const lab = aLab({ points: [aPoint("x", "a"), aPoint("y", "a"), aPoint("z", "a"), ...["p", "q", "r"].map((id) => aPoint(id, "b"))], links: [link("p", "z"), link("q", "p"), link("r", "q"), link("y", "x"), link("x", "z")] });
    const tree = treeOf(lab);
    const z = tree.twigs.get("z")!;
    expect([z.carries, z.near, z.below, z.most]).toEqual([5, 2, 2, true]);
    expect([...tree.twigs.values()].filter((t) => t.most).map((t) => t.id)).toEqual(["z"]);
  });
});

describe("the size of words", () => {
  it("breaks a name into lines of about one length, and never into more", () => {
    const text = piecesOf("Offline only two desks book Hallam", 500, half);
    expect(evenly(text, 12)).toEqual({ lines: 2, widest: 8.5 });
    expect(evenly(text, 100)).toEqual({ lines: 1, widest: 17 });
  });
  it("keeps room for the word that says it is a draft, and grows with the person's letters", () => {
    const lab = aLab({ points: [aPoint("p", "a"), aPoint("q", "a", { state: "draft" })] });
    const sizes = sizesOf(treeOf(lab), half, SAY);
    expect(sizes.get("q")!.tw).toBeGreaterThan(sizes.get("p")!.tw + 40);
    expect(sizesOf(treeOf(lab), half, SAY, 1.3).get("p")!.th).toBeGreaterThan(sizes.get("p")!.th * 1.25);
  });
});

/** Px beside a name where it says how many more there are, as it is drawn: or the word that folds them, which stands there under a hand. */
const badge = (b: Box & { th: number }, side: number, n: number): Box => {
  const w = n ? Math.ceil(half(SAY.more(n)) * SMALL) + 2 * MORE.pad : 26;
  return { x: side > 0 ? b.x + b.w + MORE.from : b.x - MORE.from - w, y: b.y + b.th - 22, w, h: 24 };
};
function overlaps(tree: Tree, folds: Folds, sizes: Sizes): string[] {
  const { at } = arrange(tree, folds, sizes);
  const boxes = [...at].flatMap(([id, b]) => [{ id, own: id, ...b }, ...(canFold(tree, id) ? [{ id: `+ of ${id}`, own: id, ...badge(b, tree.twigs.get(id)!.side, hidden(tree, folds, id)) }] : [])]);
  const out: string[] = [];
  boxes.forEach((a, i) => {
    for (const b of boxes.slice(i + 1)) if (a.own !== b.own && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) out.push(`${a.id} | ${b.id}`);
  });
  return out;
}
/** Folds by chance, with one thing that is read: its words hang under its name and are as wide as they are. */
function anyhow(r: () => number, tree: Tree, sizes: Sizes): [Folds, Sizes] {
  const ids = [...tree.twigs.keys()].filter((id) => id !== HEART);
  const own = new Map(ids.filter(() => r() < 0.4).map((id) => [id, Math.floor(r() * 3) as 0 | 1 | 2]));
  const read = ids[Math.floor(r() * ids.length)];
  const to = new Map(sizes);
  if (read) to.set(read, { ...sizes.get(read)!, w: Math.max(350, sizes.get(read)!.w), h: sizes.get(read)!.h + between(r, 60, 700) });
  return [{ depth: (1 + Math.floor(r() * 3)) as Depth, own }, to];
}

describe("where everything stands", () => {
  it.each(ALL)("no words lie on others in %s, however it is folded and whatever is read", (_, lab) => {
    const r = chance(11);
    for (const letters of [1, 1.3])
      for (const ask of [null, ...lab.asks]) {
        const tree = treeOf(lab, ask);
        const sizes = sizesOf(tree, half, SAY, letters);
        for (const depth of [1, 2, 3] as const) expect(overlaps(tree, atDepth(depth), sizes)).toEqual([]);
        for (let i = 0; i < 25; i++) expect(overlaps(tree, ...anyhow(r, tree, sizes))).toEqual([]);
      }
  });
  it("nor in designs made by chance", () => {
    const r = chance(5);
    for (let i = 0; i < 150; i++) {
      const tree = treeOf(anyLab(r, Math.floor(r() * 60)));
      expect(overlaps(tree, ...anyhow(r, tree, sizesOf(tree, half, SAY)))).toEqual([]);
    }
  });
  it("what the person dragged takes along all that hangs on it, and nothing else", () => {
    const tree = treeOf(DESIGNS.bakery!);
    const sizes = sizesOf(tree, half, SAY);
    const area = tree.areas[1]!;
    const [was, now] = [arrange(tree, atDepth(3), sizes).at, arrange(tree, atDepth(3), sizes, new Map([[area, { x: 40, y: -25 }]])).at];
    for (const [id, p] of now) expect([p.x - was.get(id)!.x, p.y - was.get(id)!.y].map(Math.round)).toEqual(tree.twigs.get(id)!.area === area ? [40, -25] : [0, 0]);
  });
  it.each(ALL)("the branches of %s leave the middle side by side", (_, lab) => {
    const tree = treeOf(lab);
    const { at, roots } = arrange(tree, atDepth(1), sizesOf(tree, half, SAY));
    expect([...roots.keys()].sort()).toEqual([...tree.areas].sort());
    for (const rise of [1, -1]) {
      const row = [...roots.values()].filter((x) => x.rise === rise).sort((a, b) => a.x - b.x);
      row.slice(1).forEach((b, i) => expect(b.x - b.wide / 2).toBeGreaterThan(row[i]!.x + row[i]!.wide / 2));
      for (const x of row) expect(Math.abs(x.x) + x.wide / 2).toBeLessThanOrEqual(at.get(HEART)!.w / 2 + 34);
    }
  });
  it("what a hand lets go on a name stands beside it", () => {
    const [mine, other] = [{ x: 0, y: 0, w: 120, h: 40 }, { x: 300, y: 0, w: 120, h: 40 }];
    expect(besideThem([mine], [other], { x: 100, y: 0 })).toEqual({ x: 100, y: 0 });
    const to = besideThem([mine], [other], { x: 290, y: 8 });
    expect(mine.x + to.x + 120 <= 300 || 420 <= mine.x + to.x || mine.y + to.y + 40 <= 0 || 40 <= mine.y + to.y).toBe(true);
    expect(Math.hypot(to.x - 290, to.y - 8)).toBeLessThan(80);
  });
  it("a design with nothing in it is its middle", () => {
    const tree = treeOf(aLab({ areas: [] }));
    expect([...arrange(tree, atDepth(1), sizesOf(tree, half, SAY)).at.keys()]).toEqual([HEART]);
  });
});
