import { describe, expect, it } from "vitest";
import type { AboveDesign, AbovePlace, Impact } from "../../design";
import { chain, contains, find, index, omit, path, shape, trace, within } from "./atlas";

function place(id: string, up: string | null, name = id): AbovePlace {
  return { id, up, name, text: "", state: "kept" };
}

const sample: AboveDesign = {
  id: "example",
  hues: {},
  places: [
    place("studio", null), place("work", "studio"), place("store", "studio"),
    place("pins", "work"), place("oven", "work"), place("box", "store"),
    place("pin", "pins"), place("spin", "pins"), place("lid", "box", "A pin for the lid"),
  ],
  ties: [
    { from: "box", to: "pin", why: "It holds the hinge." },
    { from: "lid", to: "box" },
    { from: "pin", to: "lid" },
    { from: "spin", to: "oven" },
  ],
};
const proposal: Impact = {
  id: "proposal", said: "", says: "",
  added: [place("paint", "pin"), place("brush", "paint"), place("red", "paint"), place("bristles", "brush")],
  hits: [{ id: "pin", how: "changes", why: "Finish with enamel." }],
};
const atlas = index(sample, proposal);
const point = (id: string) => atlas.byId.get(id)!;

describe("the view from above", () => {
  it("finds whole branches even if the input interleaves them", () => {
    expect(within(atlas, point("work")).map(p => p.id)).toEqual(["work","pins","pin","spin","oven"]);
    expect(contains(point("work"),point("lid"))).toBe(false);
    expect(path(point("lid")).map(p => p.name)).toEqual(["studio","store","box","A pin for the lid"]);
  });

  it("attaches new children without making space in the existing design", () => {
    expect(contains(point("work"),point("bristles"))).toBe(true);
    expect(point("pin").first).toBe(point("bristles").first);
    const before = index(sample, null);
    const coords = (map: typeof atlas) => shape(within(map, map.byId.get("work")!), 5)
      .map(({ x,y,up }) => [x,y,up]);
    expect(coords(atlas)).toEqual(coords(before));
    expect(atlas.order).toHaveLength(sample.places.length);
  });

  it("restores just the required new parents after a whole proposed branch was removed", () => {
    const skipped = omit(atlas, new Set(), point("paint"));
    expect([...skipped]).toEqual(["paint","brush","red","bristles"]);
    expect([...omit(atlas, skipped, point("bristles"))]).toEqual(["red"]);
    expect([...omit(atlas, new Set(), point("pin"))]).toEqual(["pin"]);
  });

  it("leads with a clash even if it arrived after other effects", () => {
    const shuffled = index(sample, { ...proposal, hits: [
      ...proposal.hits, { id: "oven", how: "clash", why: "Too hot." },
    ] });
    expect(shuffled.touched[0]?.id).toBe("oven");
    expect(shuffled.touched.at(-1)?.id).toBe("bristles");
  });

  it("traces both directions, stops at cycles and distinguishes a whole area from its root", () => {
    const forward = trace(atlas, point("work"), "supports", true);
    expect([...forward.keys()].map(p => p.id)).toEqual(["box","lid"]);
    expect(forward.get(point("box"))?.why).toBe("It holds the hinge.");
    expect(chain(forward,point("lid")).map(p => p.id)).toEqual(["pin","box","lid"]);
    expect(trace(atlas, point("pin"), "rests", false).get(point("box"))?.hops).toBe(2);
    expect(trace(atlas, point("work"), "supports", false).size).toBe(0);
  });

  it("prefers exact names and whole words, and searches the path and reason", () => {
    expect(find(atlas, "PIN").slice(0,2).map(p => p.id)).toEqual(["pin","lid"]);
    expect(find(atlas,"work enamel")[0]?.id).toBe("pin");
    expect(find(atlas,"box lid")[0]?.id).toBe("lid");
  });

  it("keeps a single place finite and a large branch in bounds", () => {
    expect(shape([point("pin")],1)[0]?.x).toBe(8);
    const tree = index({ ...sample, ties: [], places: [place("all",null),
      ...Array.from({ length: 2400 }, (_,i) => place(String(i), "all"))] }, null);
    const plot = shape(tree.order,tree.order.length);
    expect(plot.every(({x,y,up},i) => x >= 0 && x <= 1000 && y > 0 && y < 100 && (i === 0 || up < i))).toBe(true);
  });
});
