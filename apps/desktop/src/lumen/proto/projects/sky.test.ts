// The sky has a place for every group, and no name lies over another one or over her.
import { describe, expect, it } from "vitest";
import type { SpaceSummary } from "../../../lib/contract";
import { aProject } from "../../../testing/made";
import { at, NOW } from "../../home/testing/homes";
import { type Group, itemOf } from "./model";
import { type Box, edgeOf, farPart, lightOf, lineOf, nearBox, nearPart, partsFor, pathOf, standFor, topOf } from "./sky";

const WINDOWS = [[1280, 720], [1440, 900], [1920, 1080]] as const;
const over = (a: Box, b: Box) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
const project = (id: string, more: Partial<SpaceSummary> = {}) => itemOf(aProject({ id, name: id, used: at(9), updated: at(9), ...more }), NOW);
const waiting = (id: string) => project(id, { pending: { total: 1, cards: 1, drafts: 0, unknown: 0, overdue: 0, routines: 0 } });
const group = (...items: Group["items"]): Group => ({ name: "Home", items, waits: 0 });

describe("the sky from afar", () => {
  it.each(WINDOWS)("has a part for each of one to twenty groups at %i by %i, all of them on the page and apart", (w, h) => {
    for (const mirror of [false, true])
      for (let n = 1; n <= 20; n++) {
        const parts = partsFor(n, w, h, mirror);
        expect(parts).toHaveLength(n);
        for (const [i, p] of parts.entries()) {
          expect(p.x).toBeGreaterThanOrEqual(edgeOf(w) - 1);
          expect(p.x + p.w).toBeLessThanOrEqual(w - edgeOf(w) + 1);
          expect(p.y).toBeGreaterThanOrEqual(topOf(h) - 1);
          expect(p.y + p.h).toBeLessThanOrEqual(lineOf(h));
          expect(parts.slice(i + 1).some((q) => over(p, q))).toBe(false);
        }
      }
  });

  it("gives her side of the lowest row to nobody: her hair is there, whichever way the page is read", () => {
    const [w, h] = [1440, 900];
    const hers: Box = { x: w / 2 - 250, y: lineOf(h) - 190, w: 350, h: 180 };
    expect(partsFor(11, w, h).some((p) => over(p, hers))).toBe(false);
    expect(partsFor(11, w, h, true).some((p) => over({ ...p, x: w - p.x - p.w }, hers))).toBe(false);
  });

  it("says the names of what waits and what moves, and leaves the others as light", () => {
    const [box] = partsFor(1, 1440, 900);
    const part = farPart(group(waiting("a"), project("b"), project("c", { used: at(9, 90) }), project("d", { phase: "closed" })), box!);
    expect(part.stars.map((s) => [s.id, s.says])).toEqual([["a", "name"], ["b", "name"], ["c", ""], ["d", ""]]);
    const [a, b] = part.stars;
    expect(b!.y - a!.y).toBeGreaterThanOrEqual(36);
    expect(farPart(group(project("c", { used: at(9, 90) })), box!, true).stars[0]!.says).toBe("name");
  });
});

describe("a group from near", () => {
  it("says all of it, what needs the person apart from what sleeps", () => {
    const part = nearPart(group(waiting("a"), project("b"), project("c", { phase: "closed" })), nearBox(1440, 900));
    expect(part.stars.every((s) => s.says === "all")).toBe(true);
    const [a, b, c] = part.stars;
    expect(b!.y - a!.y).toBeGreaterThanOrEqual(100);
    expect(c!.x).toBeGreaterThan(b!.x + b!.w - 1);
  });

  it("grows past the line when there are too many, and never presses them together", () => {
    const box = nearBox(1280, 720);
    const part = nearPart(group(...Array.from({ length: 9 }, (_, i) => waiting(`p${i}`))), box);
    expect(part.box.h).toBeGreaterThan(box.h);
    for (const [i, s] of part.stars.entries()) if (i) expect(s.y - part.stars[i - 1]!.y).toBeGreaterThanOrEqual(100);
  });

  it("stands on the free side of her, which is always at the left", () => {
    expect(nearBox(1440, 900).x).toBeGreaterThan(1440 * 0.3);
    const mirrored = nearBox(1440, 900, true);
    expect(1440 - mirrored.x - mirrored.w).toBeGreaterThan(1440 * 0.3);
    for (const near of ["group", "talk"] as const) expect(standFor(near, 1440, 900).her.eyeX).toBeLessThan(0.25);
  });
});

it("draws one line through all the stars", () => {
  const part = nearPart(group(waiting("a"), waiting("b"), project("c", { phase: "closed" })), nearBox(1440, 900));
  const d = pathOf(part, (x) => x);
  expect(d.match(/[MLQ]/g)).toEqual(["M", "L", "Q"]);
});

it("lets no star go out: the oldest is still seen", () => {
  expect(lightOf({ used: NOW }, NOW)).toBe(1);
  expect(lightOf({ used: NOW - 3 * 365 * 86_400_000 }, NOW)).toBeGreaterThan(0.3);
});
