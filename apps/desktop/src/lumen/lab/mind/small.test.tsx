// The small map on a low window: gone while words of the map lie under it, back when none do (ADR 0175). The browser's own
// boxes are not there in a test, so each thing says here where it lies.
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CanvasApi } from "../../canvas/Canvas";
import type { Box } from "../../canvas/types";
import type { Placed } from "./arrange";
import { Small } from "./Bars";
import type { Tree } from "./tree";

const CORNER: Box = { x: 1000, y: 380, w: 168, h: 108 };
const [UNDER, ASIDE]: [Box, Box] = [{ x: 1040, y: 400, w: 120, h: 24 }, { x: 300, y: 400, w: 120, h: 24 }];
const none = { top: 0, right: 0, bottom: 0, left: 0 };
const lies = (e: Element, b: Box) => void (e.getBoundingClientRect = () => new DOMRect(b.x, b.y, b.w, b.h));

/** A map that is larger than its window, `high` px of it seen, with one name that can be moved. */
function setup(high: number) {
  const root = document.createElement("div");
  root.innerHTML = '<div data-twig="p"><div class="lm-mind-name">A lamp</div></div>';
  document.body.append(root);
  lies(root, { x: 0, y: 0, w: 1200, h: high });
  const [twig, name] = [root.firstElementChild as HTMLElement, root.querySelector(".lm-mind-name")!];
  const view = { size: { w: 1200, h: high }, insets: none, flip: false };
  const canvas = { current: { camera: () => ({ x: 600, y: high / 2, z: 1 }), view: () => view, fly: vi.fn() } as unknown as CanvasApi };
  let at = new Map<string, Placed>();
  let heard = () => undefined as void;
  const put = (b: Box) => {
    lies(name, b);
    at = new Map([["p", { ...b, tw: b.w, th: b.h }], ["far", { x: 4000, y: 0, w: 100, h: 20, tw: 100, th: 20 }]]);
    heard();
  };
  put(UNDER);
  const { container } = render(<Small root={{ current: root }} canvas={canvas} insets={none} tree={{ twigs: new Map() } as unknown as Tree} standing={() => at} watch={(h) => ((heard = h), () => undefined)} flip={false} />);
  const small = container.querySelector("canvas")!;
  lies(small, CORNER);
  heard();
  return { put, twig, again: () => heard(), gone: () => small.hasAttribute("data-idle") };
}
beforeEach(() => void vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null));
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("on a low window it is gone while words lie under it, and back when none do", () => {
  const { put, gone } = setup(520);
  expect(gone()).toBe(true);
  put(ASIDE);
  expect(gone()).toBe(false);
  put(UNDER);
  expect(gone()).toBe(true);
});

it("words that are folded away or too far off to be read are none", () => {
  const { twig, again, gone } = setup(520);
  twig.style.opacity = "0";
  again();
  expect(gone()).toBe(false);
  twig.style.opacity = "";
  twig.dataset.gone = "";
  again();
  expect(gone()).toBe(false);
});

it("on a window with room too, where the map finds no place at which its words are all free of it", () => {
  const { put, gone } = setup(800);
  expect(gone()).toBe(true);
  put(ASIDE);
  expect(gone()).toBe(false);
});
