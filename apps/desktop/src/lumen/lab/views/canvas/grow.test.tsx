// A design begins with the person's own sentence on the empty ground, and what comes first grows out of it, once.

import { fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Lab } from "../../../../lib/contract";
import { DESIGNS } from "../../map/testing/designs";
import { onAPage } from "../../map/testing/map";
import { Beginning } from "../Beginning";
import { useAttention } from "./attention";
import { GROWS } from "./grow";
import { viewOf, withFont } from "./testing/view";

onAPage();
withFont();

const lab = DESIGNS.bakery!;
const empty = { ...lab, areas: [], points: [], links: [], clashes: [], ideas: [], asks: [], doing: [] } as unknown as Lab;
interface Ran {
  el: Element;
  ends: number;
  begins: number;
  finish: ReturnType<typeof vi.fn>;
}
let ran: Ran[] = [];

beforeEach(() => {
  ran = [];
  Element.prototype.animate = vi.fn(function (this: Element, _k: unknown, how: KeyframeAnimationOptions) {
    const a = { el: this, begins: how.delay ?? 0, ends: (how.delay ?? 0) + Number(how.duration), finish: vi.fn(), cancel: vi.fn() };
    ran.push(a);
    return a as unknown as Animation;
  }) as never;
});
afterEach(() => {
  delete (Element.prototype as { animate?: unknown }).animate;
});

const begin = () => {
  const page = render(<Beginning on="canvas" lab={empty} asked={false} />);
  expect(page.getByRole("heading").textContent).toBe(lab.sentence);
  expect(page.container.querySelectorAll("[data-thing], [data-area], svg")).toHaveLength(0);
  page.unmount();
};
const moves = () => document.documentElement.removeAttribute("data-motion");
const of = (sel: string) => ran.filter((a) => a.el.matches(sel));

it("the lines come first, then the names, then the cards, and all of it is there in time", async () => {
  begin();
  moves();
  const view = await viewOf(lab);
  const cards = of("[data-thing]");
  expect(cards).toHaveLength(view.all("[data-thing]").length);
  const lines = of("svg:not([class*='lm-say'])");
  const names = ran.filter((a) => a.el.closest(".lm-cv__pins") && (a.el.matches("[data-area]") || a.el.querySelector("[data-area]")));
  expect(lines.length).toBeGreaterThan(0);
  expect(names).toHaveLength(lab.areas.length);
  const first = (row: Ran[]) => Math.min(...row.map((a) => a.begins));
  expect(first(lines)).toBeLessThan(first(names));
  expect(first(names)).toBeLessThan(first(cards));
  expect(Math.max(...ran.map((a) => a.ends))).toBeLessThanOrEqual(GROWS);
  // a hand has all of it there at once
  fireEvent.pointerDown(document.body);
  expect(cards.every((a) => a.finish.mock.calls.length === 1)).toBe(true);
});

it("once only: a design that stood there already does not grow, nor does this one again", async () => {
  begin();
  moves();
  const view = await viewOf(lab);
  view.unmount();
  ran = [];
  expect(useAttention.getState().begun).toBeNull();
  await viewOf(lab);
  expect(of("[data-thing]")).toHaveLength(0);
});

it("is there at once where somebody asked for less movement", async () => {
  begin();
  const view = await viewOf(lab);
  expect(view.all("[data-thing]").length).toBeGreaterThan(0);
  expect(ran).toHaveLength(0);
  expect(view.q(".lm-say-was")).toBeNull();
});
