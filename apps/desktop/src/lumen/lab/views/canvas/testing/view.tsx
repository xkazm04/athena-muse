// The canvas as the lab's stage draws it, for a test: the design, her question and what is pointed at are given to it, and
// what the person does there is told.

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import type { Lab, LabChange } from "../../../../../lib/contract";
import { useGround } from "../../../ground";
import { marksOf } from "../../../model";
import { rest } from "../../../map/testing/map";
import { reachOf } from "../../reach";
import type { ViewProps } from "../../types";
import { wouldOf } from "../../would";
import { CanvasView } from "../../CanvasView";

/** A page in a test knows no letters: the view waits for its font before it draws. */
export function withFont(): void {
  afterEach(cleanup);
  const own = window.getComputedStyle.bind(window);
  beforeEach(() => {
    // without flights: where the ground goes to is there at once
    document.documentElement.setAttribute("data-motion", "calm");
    vi.stubGlobal("getComputedStyle", (el: Element) => new Proxy(own(el), { get: (style, key) => (key === "fontFamily" ? "x" : typeof style[key as "font"] === "function" ? (style[key as "getPropertyValue"] as () => string).bind(style) : style[key as "font"]) }));
  });
}

export type Shown = Partial<Omit<ViewProps, "would">> & { does?: readonly LabChange[] };
export async function viewOf(lab: Lab, over: Shown = {}) {
  const told = { onChange: vi.fn(async () => null), onHolds: vi.fn(), onKeep: vi.fn(), onUndo: vi.fn(), onList: vi.fn(), onAbout: vi.fn(), onOpen: vi.fn(), onIdea: vi.fn(), onPoint: vi.fn(), onPick: vi.fn() };
  const props = (lab: Lab, { does, ...more }: Shown): ViewProps => {
    const reach = reachOf(lab);
    return {
      lab,
      reach,
      marks: marksOf(lab, { asking: null, fresh: more.fresh ?? null }),
      ask: lab.asks[0] ?? null,
      would: does ? wouldOf(lab, reach, does) : null,
      fresh: null,
      again: new Map(),
      room: { width: 1000, height: 800 },
      floor: 12,
      turn: "0",
      docked: false,
      under: false,
      waits: false,
      drafts: false,
      back: { current: null },
      pointed: null,
      picked: null,
      ...told,
      ...more,
    } as ViewProps;
  };
  // the daemon said that nothing was moved
  useGround.setState({ ...useGround.getInitialState(), ready: true }, true);
  const page = render(<CanvasView {...props(lab, over)} />);
  await rest();
  const q = (sel: string) => page.container.querySelector<HTMLElement>(sel);
  const all = (sel: string) => [...page.container.querySelectorAll<HTMLElement>(sel)];
  return {
    ...page,
    ...told,
    q,
    all,
    /** Where every card stands on the page. */
    stands: () => Object.fromEntries(all("[data-thing]").map((e) => [e.dataset.thing!, e.style.transform])),
    camera: () => q(".lm-cv__world")!.style.transform,
    show: async (lab: Lab, over: Shown = {}) => {
      page.rerender(<CanvasView {...props(lab, over)} />);
      await act(async () => undefined);
    },
  };
}
