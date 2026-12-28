// The map on a page of 1000 by 800 px, as a test drives it: a hand that presses, pulls and lets go. A page in a test has
// no size of its own, so it is given one; pictures are looked at with scripts/canvas_look.mjs.

import { act, fireEvent, render } from "@testing-library/react";
import { afterAll, beforeEach, vi } from "vitest";
import type { Lab } from "../../../../lib/contract";
import type { CanvasApi } from "../../../canvas/Canvas";
import { toScreen } from "../../../canvas/camera";
import type { Spot } from "../../../canvas/types";
import { marksOf } from "../../model";
import { reachOf } from "../../views/reach";
import { LabMap, type LabMapProps } from "../LabMap";
import { plain } from "../looks/plain";
import type { MapWords } from "../words";

export const WIDE = 1000;
export const HIGH = 800;

export const WORDS: MapWords = {
  canvas: (name, n) => `${name}. ${n.areas} areas, ${n.decisions} decisions, ${n.ideas} ideas, ${n.ties} ties`,
  thing: (t) =>
    [
      t.name,
      t.kind === "idea" ? "An idea" : t.state === "draft" ? "Draft" : "Kept",
      t.again && "To look at again",
      t.clash.length > 0 && `Does not fit with ${t.clash.join(", ")}`,
      t.text !== t.name && t.text,
      t.on.length > 0 && `Rests on ${t.on.join(", ")}`,
      t.by.length > 0 && `On it rest ${t.by.join(", ")}`,
    ]
      .filter(Boolean)
      .map((s) => String(s).replace(/[.]$/, ""))
      .join(". "),
  area: (name, count, waits) => `Area ${name}, ${count} in it${waits ? `, ${waits} wait for you` : ""}`,
  moved: (n) => (n === 1 ? "Moved" : `${n} moved`),
  list: (name) => `${name} as a list`,
  open: "Open",
  rewrite: "Change its words",
  addTo: (area) => `Write a new thought in ${area}`,
  picked: (n) => `${n} picked`,
  move: "Move",
  ask: "Ask Athena about these",
  out: "Take out",
  write: "A new thought",
  reword: (name) => `The words of ${name}`,
  name: "Its name",
  text: "What it says",
  into: (area) => `Goes to ${area}`,
  keep: "Keep",
  lose: "Throw away what you wrote?",
  drop: "Throw away",
  stay: "Write on",
  find: "Find in this design",
  hits: (nth, count) => (!count ? "Nothing fits" : nth ? `${nth} of ${count}` : `${count} found`),
  before: "The one before",
  next: "The next one",
  close: "Close",
  zoom: "How near",
  farther: "Further away",
  percent: (n) => `${n} %`,
  full: "To 100 %",
  closer: "Nearer",
  all: "All of it",
  tidy: "Tidy up",
  undo: "Take the last step back",
  redo: "Do it again",
  back: "Back to the design",
  more: (n) => `and ${n} more`,
};

/** A test's page has no pointer of its own: a mouse with an id. */
class Pointer extends MouseEvent {
  readonly pointerId: number;
  readonly movementX: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.movementX = init.movementX ?? 0;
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
  let api: CanvasApi | null = null;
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
