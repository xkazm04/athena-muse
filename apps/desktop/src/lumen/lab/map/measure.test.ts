import { describe, expect, it } from "vitest";
import { linesOf, piecesOf } from "../text";
import { reachOf } from "../views/reach";
import { plain } from "./looks/plain";
import { ALONE_LINE, READABLE, measureCard, saysAt } from "./measure";
import { sceneOf, type Thing } from "./scene";
import { DESIGNS, between, chance } from "./testing/designs";

const measure = (text: string, weight: number) => text.length * (weight > 500 ? 0.56 : 0.5);
const style = plain.card;
const a: Thing = { id: "x", kind: "point", area: "a", hue: 1, name: "x", text: "", state: "kept", origin: "person", weight: 0, tier: 2, under: null, depth: 0 };
const r = chance(3);
const word = () => "abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz".slice(0, 1 + Math.floor(r() * (r() < 0.05 ? 50 : 11)));
const some = (most: number) => Array.from({ length: 1 + Math.floor(r() * most) }, word).join(" ");
const things: Thing[] = [
  ...Object.values(DESIGNS).flatMap((lab) => [...sceneOf(lab, reachOf(lab)).things.values()]),
  ...Array.from({ length: 400 }, () => ({ ...a, name: some(18), text: r() < 0.3 ? "" : some(40), tier: Math.floor(between(r, 0, 3)) as Thing["tier"] })),
];

describe("a card", () => {
  it("is always high enough for its name alone, in the size it is given", () => {
    for (const t of things) {
      const m = measureCard(t, style, measure);
      const own = style.alone[t.tier];
      expect(own).toContain(m.alone.size);
      const lines = linesOf(piecesOf(t.name, style.name[t.tier].weight, measure), (m.w - 2 * style.pad.x) / m.alone.size);
      expect(m.alone.lines).toBe(lines);
      expect(lines * m.alone.size * ALONE_LINE + 1.4 * style.pad.y).toBeLessThanOrEqual(m.h + 1e-6);
    }
  });

  it("is high enough for all it says, and says a text that is its name only once", () => {
    for (const t of things) {
      const m = measureCard(t, style, measure);
      expect(2 * style.pad.y + m.lines * style.name[t.tier].line + (m.textLines ? style.gap + m.textLines * style.text.line : 0)).toBeLessThanOrEqual(m.h);
    }
    expect(measureCard({ ...a, name: "The same", text: "The same" }, style, measure).textLines).toBe(0);
  });

  it("says only what can be read", () => {
    for (const t of things) {
      const m = measureCard(t, style, measure);
      for (const z of [0.06, 0.2, 0.3, 0.43, 0.6, 0.8, 1, 2]) {
        const says = saysAt(m, style, z);
        if (says === "name") expect(m.alone.size * z).toBeGreaterThan(READABLE - 0.1);
        if (says === "all") expect(style.text.size * z).toBeGreaterThan(READABLE - 0.1);
        if (says === "nothing") expect(m.alone.size * z).toBeLessThan(READABLE);
      }
    }
  });
});
