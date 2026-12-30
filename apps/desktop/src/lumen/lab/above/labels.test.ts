// Which places say their names: by families, never on each other, never cut, and few while one place is read.

import { describe, expect, it } from "vitest";
import type { Colors } from "./colors";
import type { AboveDesign, AbovePlace } from "./design";
import { labelsOf, rimLabels, type Label, type LabelAsk } from "./labels";
import type { Mark } from "./light";
import { heldBy } from "./paint";
import { gridOf, planOf } from "./plan";
import { ringOf, type Eye } from "./round";

const place = (id: string, up: string | null, name = id, state: AbovePlace["state"] = "kept"): AbovePlace => ({ id, up, name, text: "", state });
const COLORS: Colors = { bg: "bg", ink: "ink", dim: "dim", you: "you", cool: "cool", hot: "hot", bad: "bad", font: "x", line: () => "line", name: () => "name" };
const NO_ONE = { top: 0, bottom: 0, left: 0, right: 0 };
/** Four areas of three branches with six ends each; every third end is called the same. */
const places = [place("m", null)];
for (const a of ["a", "b", "c", "d"]) {
  places.push(place(a, "m"));
  for (let i = 0; i < 3; i++) {
    places.push(place(`${a}${i}`, a));
    for (let j = 0; j < 6; j++) places.push(place(`${a}${i}${j}`, `${a}${i}`, j % 3 ? `${a}${i}${j}` : "Notes", a === "a" && j === 0 ? "open" : "kept"));
  }
}
const DESIGN: AboveDesign = { id: "d", places, ties: [], hues: {} };
const plan = planOf(ringOf(DESIGN));
const [size, frame] = [{ w: 1000, h: 600 }, { cx: 500, cy: 300, r: 250 }];
const ask = (eye: Eye, over: Partial<LabelAsk> = {}): LabelAsk => ({ plan, grid: gridOf(plan), held: heldBy(frame, eye, size, 1), colors: COLORS, hues: {}, letters: 15, keep: [], insets: NO_ONE, beams: null, marks: null, focus: null, origin: null, lit: new Map(), ties: [], over: null, whole: (whose, name) => `${whose}: ${name}`, wide: (text) => text.length * 0.5, ...over });
const box = (o: LabelAsk, l: Label) => {
  const [x, y] = [o.held.x + l.x * o.held.k + l.dx, o.held.y + l.y * o.held.k + l.dy];
  return { l: l.left ? x - l.w : x, r: l.left ? x : x + l.w, t: y - l.px * 0.6, b: y + l.px * 0.6 };
};
const apart = (o: LabelAsk, all: readonly Label[]) => {
  const boxes = all.map((l) => box(o, l));
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b).toBe(false)));
  // in sight they are whole
  for (const b of boxes) if (b.r > 0 && b.l < size.w && b.b > 0 && b.t < size.h) expect([b.l >= 0, b.r <= size.w, b.t >= 0, b.b <= size.h]).toEqual([true, true, true, true]);
};

describe("names on the tree", () => {
  it("come by families and never lie on each other", () => {
    for (const eye of [{ x: 0, y: 0, z: 1.4 }, { x: -700, y: 0, z: 3 }, { x: 900, y: 500, z: 5 }]) {
      const o = ask(eye);
      const got = labelsOf(o);
      expect(got.length).toBeGreaterThan(0);
      apart(o, got);
      if (o.held.k > 1900) continue;
      const named = new Set(got.map((l) => l.id));
      for (const [up, kids] of plan.ring.kids) {
        if (plan.ring.seats.get(up)!.d < 2) continue;
        const near = kids.filter((k) => {
          const i = plan.nth.get(k)!;
          const [x, y] = [o.held.x + plan.x[i]! * o.held.k, o.held.y + plan.y[i]! * o.held.k];
          return plan.ring.places.get(k)!.state !== "open" && x > -140 && x < size.w + 140 && y > -140 && y < size.h + 140;
        });
        const n = near.filter((k) => named.has(k)).length;
        expect(n === 0 || n >= near.length * 0.7 - 1).toBe(true);
      }
    }
  });
  it("say whose an open one is where many are called the same", () => {
    const all = labelsOf(ask({ x: 0, y: 0, z: 1.4 }));
    const got = all.filter((l) => l.color === "you");
    expect(got.length).toBeGreaterThan(0);
    for (const l of got) {
      const up = plan.ring.places.get(l.id)!.up!;
      // beside the name of what it hangs on its own is enough
      if (l.text === "Notes") expect(all.some((o) => o.id === up)).toBe(true);
      else expect(l.text).toBe(`${up}: Notes`);
    }
  });
  it("are few while one place is read, and none stands under what is said of it", () => {
    const marks = new Map<string, Mark>([["a11", "clash"], ["b02", "changes"], ["c21", "again"]]);
    const keep = [{ x: 560, y: 200, w: 400, h: 200 }];
    const o = ask({ x: -600, y: 100, z: 3 }, { marks, focus: "a11", keep });
    const got = labelsOf(o);
    apart(o, got);
    const allowed = new Set(["a", "b", "c", "d", "a1", "b02", "c21"]);
    for (const l of got) expect(allowed.has(l.id)).toBe(true);
    for (const l of got) {
      const b = box(o, l);
      expect(b.l < 960 && b.r > 560 && b.t < 400 && b.b > 200).toBe(false);
    }
  });
});

describe("names outside of the tree", () => {
  it("are those of its larger branches, off the tree and off each other", () => {
    const o = ask({ x: 0, y: 0, z: 1 }, { keep: [{ x: 760, y: 280, w: 200, h: 40 }] });
    const got = rimLabels(o, (id) => plan.ring.kids.get(id)?.length ?? 1);
    expect(got.length).toBeGreaterThan(6);
    apart(o, got);
    for (const l of got) {
      expect(plan.ring.seats.get(l.id)!.d).toBe(2);
      const b = box(o, l);
      for (let i = 0; i < plan.ids.length; i++) {
        const [x, y] = [o.held.x + plan.x[i]! * o.held.k, o.held.y + plan.y[i]! * o.held.k];
        expect(x > b.l && x < b.r && y > b.t && y < b.b).toBe(false);
      }
      expect(b.l < 960 && b.r > 760 && b.t < 320 && b.b > 280).toBe(false);
    }
  });
});
