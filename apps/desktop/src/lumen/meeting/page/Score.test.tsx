// A card shows what its words say in the language of the line: hers above, yours below. And the picture of a wish is the
// one that rises beside her, cut small.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DRAWINGS } from "../stage/reliefs";
import type { ScoreId } from "../view";
import { cutAhead, engraved, HIGH } from "./engraved";
import { Engraving } from "./marks";
import { Score } from "./Score";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LINE = 18;
/** Every height a path passes, as far as this alphabet goes: M, H, h, C and S. */
function heights(d: string): number[] {
  const out: number[] = [];
  for (const [, letter, rest] of d.matchAll(/([MHhCSL])([^MHhCSLZ]*)/g)) {
    if (letter === "H" || letter === "h") continue;
    const all = rest!.trim().split(/\s+/).map(Number);
    // the last point of a curve is on it, the ones before only pull at it
    out.push(all[all.length - 1]!);
  }
  return out;
}
function drawn(id: ScoreId, count?: number) {
  const { container } = render(<Score id={id} count={count} />);
  const of = (who: string) => [...container.querySelectorAll(`[data-who="${who}"]`)];
  const reach = (who: string) => of(who).flatMap((p) => heights(p.getAttribute("d")!));
  return { container, of, hers: reach("hers"), yours: reach("yours") };
}

describe("the line in small", () => {
  const BOTH: ScoreId[] = ["talk", "half", "text", "copy", "asks", "awaits", "asked"];
  it.each(BOTH)("keeps her above it and you below it: %s", (id) => {
    const { hers, yours } = drawn(id);
    expect(hers.length).toBeGreaterThan(0);
    expect(yours.length).toBeGreaterThan(0);
    expect(Math.max(...hers)).toBeLessThanOrEqual(LINE);
    expect(Math.min(...yours)).toBeGreaterThanOrEqual(LINE);
  });

  it("shows a voice as a wave and what is written as words, on either side", () => {
    const kind = (id: ScoreId, who: string) => drawn(id).of(who).map((p) => p.getAttribute("data-as"));
    expect([kind("speak", "yours"), kind("write", "yours")]).toEqual([["wave"], ["words"]]);
    expect([kind("talk", "hers"), kind("talk", "yours")]).toEqual([["wave"], ["wave"]]);
    expect([kind("half", "hers"), kind("half", "yours")]).toEqual([["wave"], ["words"]]);
    expect([kind("text", "hers"), kind("text", "yours")]).toEqual([["words"], ["words"]]);
  });

  it("asks as often as there are questions, or takes them all in one go", () => {
    const starts = (id: ScoreId, who: string, n: number) => drawn(id, n).of(who).map((p) => p.getAttribute("d")!.match(/M/g)!.length);
    expect([starts("asks", "hers", 3), starts("asks", "yours", 3)]).toEqual([[3], [3]]);
    expect(starts("takes", "hers", 3)).toEqual([1, 3]);
    expect(starts("asks", "hers", 40)).toEqual([6]);
  });

  it("stops her at your mark, the later the more she may spend", () => {
    const at = (n: number) => {
      const { of } = drawn("stops", n);
      const steps = of("hers")[0]!.getAttribute("d")!;
      const mark = Number(/^M([\d.]+)/.exec(of("yours")[0]!.getAttribute("d")!)![1]);
      const last = Math.max(...[...steps.matchAll(/([\d.]+) 18(?=M|$)/g)].map((m) => Number(m[1])));
      expect(last).toBeLessThan(mark);
      return { steps: steps.match(/M/g)!.length, mark };
    };
    const [a, b, whole, more] = [at(1), at(2), at(10), at(40)];
    expect([a.steps, b.steps, whole.steps, more.steps]).toEqual([1, 2, 10, 10]);
    expect(a.mark).toBeLessThan(b.mark);
    expect(whole.mark).toBeLessThanOrEqual(96);
  });

  it("lets her press on your line three times, once, or not at all", () => {
    const low = (id: ScoreId) => drawn(id).yours.filter((y) => y > LINE).length;
    expect([low("push"), low("once"), low("along")]).toEqual([3, 1, 0]);
  });

  it("is decoration: the words beside it say the same", () => {
    const svg = drawn("talk").container.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("the picture of a wish", () => {
  it.each(DRAWINGS)("stands on the card, with the person's own part in it: %s", (of) => {
    const cut = engraved(of);
    for (const on of [cut.night, cut.paper]) {
      expect(on.lines).toMatch(/^M/);
      expect(on.yours).toMatch(/^M/);
    }
    expect(cut.night.lines).not.toBe(cut.paper.lines);
    // a page is not made of numbers nobody sees
    expect(cut.night.lines.length + cut.night.yours.length).toBeLessThan(26_000);
  });

  it.each(DRAWINGS)("fills the place it says it needs: %s", (of) => {
    const cut = engraved(of);
    const xs = [...`${cut.night.lines}${cut.night.yours}`.matchAll(/[ML]([\d.-]+) /g)].map((m) => Number(m[1]));
    expect(Math.min(...xs)).toBeCloseTo(cut.from, 0);
    expect(Math.max(...xs)).toBeCloseTo(cut.from + cut.wide, 0);
    const { container } = render(<Engraving of={of} />);
    expect(container.querySelector("svg")!.getAttribute("viewBox")).toBe(`${cut.from.toFixed(1)} 0 ${cut.wide.toFixed(1)} ${HIGH}`);
  });

  it("is cut one at a time while nothing else goes on, and no more when the page is left", () => {
    const due: (() => void)[] = [];
    const cancelled: number[] = [];
    vi.stubGlobal("requestIdleCallback", (f: () => void) => due.push(f));
    vi.stubGlobal("cancelIdleCallback", (id: number) => cancelled.push(id));
    const leave = cutAhead();
    expect(due).toHaveLength(1);
    due[0]!();
    expect(due).toHaveLength(2);
    leave();
    expect(cancelled).toEqual([2]);
  });
});
