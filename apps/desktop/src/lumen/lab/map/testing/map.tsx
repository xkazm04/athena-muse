// The map on a page of 1000 by 800 px, as a test drives it: a hand that presses, pulls and lets go. A page in a test has
// no size of its own, so it is given one; pictures are looked at with scripts/canvas_look.mjs.

import { act, fireEvent, render } from "@testing-library/react";
import { afterAll, beforeEach, vi } from "vitest";
import type { Lab } from "../../../../lib/contract";
import { toScreen } from "../../../canvas/camera";
import type { Spot } from "../../../canvas/types";
import { marksOf } from "../../model";
import { reachOf } from "../../views/reach";
import { LabMap, type LabMapProps, type MapApi } from "../LabMap";
import { plain } from "../looks/plain";
import { mapWords } from "../said";

export const WIDE = 1000;
export const HIGH = 800;

export const WORDS = mapWords();

/** A test's page has no pointer of its own: a mouse with an id. */
class Pointer extends MouseEvent {
  readonly pointerId: number;
  readonly movementX: number;
  readonly pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.movementX = init.movementX ?? 0;
    this.pointerType = init.pointerType ?? "";
  }
}

/** Gives the page its size for one test file. */
export function onAPage(): void {
  const was = ["clientWidth", "clientHeight"].map((k) => Object.getOwnPropertyDescriptor(Element.prototype, k)!);
  beforeEach(() => {
    vi.stubGlobal("PointerEvent", Pointer);
    // words are measured by their letters here (text.ts)
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get: () => WIDE });
    Object.defineProperty(Element.prototype, "clientHeight", { configurable: true, get: () => HIGH });
  });
  afterAll(() => ["clientWidth", "clientHeight"].forEach((k, i) => Object.defineProperty(Element.prototype, k, was[i]!)));
}

export const frame = () => act(async () => void (await new Promise((r) => requestAnimationFrame(() => r(null)))));
/** Until the camera rests and React has drawn it. */
export const rest = () => act(async () => void (await new Promise((r) => setTimeout(r, 170))));

export function mapOf(lab: Lab, over: Partial<LabMapProps> = {}) {
  let api: MapApi | null = null;
  const props = (lab: Lab, more: Partial<LabMapProps> = {}): LabMapProps => ({
    lab,
    reach: reachOf(lab),
    marks: marksOf(lab, { asking: null, fresh: null }),
    look: plain,
    face: "x",
    turn: "0",
    label: lab.name,
    words: WORDS,
    onPlace: vi.fn(),
    calm: true,
    api: (a) => (api = a),
    ...over,
    ...more,
  });
  const first = props(lab);
  const page = render(<LabMap {...first} />);
  const cv = page.container.querySelector<HTMLElement>(".lm-cv")!;
  const thing = (id: string) => page.container.querySelector<HTMLElement>(`[data-thing="${id}"]`)!;
  const area = (id: string) => page.container.querySelector<HTMLElement>(`[data-area="${id}"]`)!;
  const at = (id: string): Spot => {
    const [, x, y] = /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(thing(id).style.transform)!;
    return { x: Number(x), y: Number(y) };
  };
  const event = (p: Spot, more: object = {}) => ({ clientX: p.x, clientY: p.y, pointerId: 1, button: 0, ...more });
  return {
    ...page,
    props: first,
    /** What keeps its size on the screen and stands with its middle at its place. */
    box: (sel: string, w: number, h: number) => {
      const [, x, y] = /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(page.container.querySelector<HTMLElement>(sel)!.style.transform)!;
      return { x: Number(x) - w / 2, y: Number(y) - h / 2, w, h };
    },
    cv,
    thing,
    area,
    at,
    api: () => api!,
    again: (lab: Lab, more: Partial<LabMapProps> = {}) => page.rerender(<LabMap {...props(lab, more)} />),
    /** Where a place of the world is on the page. */
    on: (p: Spot): Spot => toScreen(api!.camera(), api!.view(), p),
    press: (el: Element, p: Spot, more: object = {}) => fireEvent.pointerDown(el, event(p, more)),
    pull: (p: Spot, more: object = {}) => fireEvent.pointerMove(cv, event(p, more)),
    /** Lets go, with the click a browser sends after it. */
    let: (p: Spot, more: object = {}, el: Element = cv) => {
      fireEvent.pointerUp(cv, event(p, more));
      fireEvent.click(el, event(p, more));
    },
    key: (key: string, more: object = {}) => fireEvent.keyDown(document.activeElement && cv.contains(document.activeElement) ? document.activeElement : cv, { key, ...more }),
  };
}
