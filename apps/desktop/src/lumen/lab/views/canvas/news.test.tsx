// What she did is lit until it was seen, and is gone to once when nobody would see it.

import { act, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Lab } from "../../../../lib/contract";
import { DESIGNS, aPoint } from "../../map/testing/designs";
import { onAPage, rest } from "../../map/testing/map";
import type { MapApi } from "../../map/LabMap";
import { useAttention } from "./attention";
import { IDLE, SEEN, newsOf, useNews } from "./news";
import { viewOf, withFont } from "./testing/view";
import { renderHook } from "@testing-library/react";
import type { ViewProps } from "../types";

onAPage();
withFont();
afterEach(() => vi.useRealTimers());

const lab = DESIGNS.clinic!;
const more = (id: string, over: Partial<Lab> = {}): Lab => ({ ...lab, rev: lab.rev + 1, points: [...lab.points, aPoint(id, lab.areas[0]!.id, { name: "A new one" })], ...over });

it("what is new is what was not there, or not with these words", () => {
  const [first, ...others] = lab.points;
  const now = { ...lab, points: [{ ...first!, name: "Said anew" }, ...others.slice(1), aPoint("p_x", first!.area)] };
  expect(newsOf(lab, now)).toEqual({ added: ["p_x"], changed: [first!.id] });
  expect(newsOf(lab, { ...lab })).toEqual({ added: [], changed: [] });
});

describe("lit until it was seen", () => {
  const news = (sees: (id: string) => boolean) => {
    vi.useFakeTimers();
    const fly = vi.fn();
    const map = { current: { sees } as unknown as MapApi };
    const props = (lab: Lab, over: Partial<ViewProps> = {}) => ({ lab, picked: null, pointed: null, under: false, ...over }) as ViewProps;
    const hook = renderHook((p: ViewProps) => useNews(p, map, () => undefined, fly), { initialProps: props(lab) });
    return { lit: () => [...hook.result.current.unseen], show: (l: Lab, over?: Partial<ViewProps>) => hook.rerender(props(l, over)), wait: (ms: number) => act(() => void vi.advanceTimersByTime(ms)), fly };
  };
  it("goes out after two seconds in the window, not before", () => {
    const n = news(() => true);
    n.show(more("p_x"));
    expect(n.lit()).toEqual(["p_x"]);
    n.wait(SEEN - 300);
    expect(n.lit()).toEqual(["p_x"]);
    n.wait(400);
    expect(n.lit()).toEqual([]);
  });
  it("stays while it lies outside the window, and while a page is over it", () => {
    let inside = false;
    const n = news(() => inside);
    n.show(more("p_x"));
    n.wait(3 * SEEN);
    expect(n.lit()).toEqual(["p_x"]);
    inside = true;
    n.show(more("p_x"), { under: true });
    n.wait(3 * SEEN);
    expect(n.lit()).toEqual(["p_x"]);
  });
  it("goes out when the person does something with it", () => {
    const n = news(() => false);
    const now = more("p_x");
    n.show(now);
    n.show(now, { picked: "p_x" });
    expect(n.lit()).toEqual([]);
  });
  it("what the person made by hand is no news", () => {
    const n = news(() => false);
    n.show(more("p_x", { last: { n: 99, source: "hand", changed: [] } as unknown as Lab["last"] }));
    n.wait(100);
    expect(n.lit()).toEqual([]);
    expect(n.fly).not.toHaveBeenCalled();
  });
});

describe("the way there", () => {
  /** Stands near one corner of the design, so that a new thing in the first area lies outside. */
  const away = async () => {
    const view = await viewOf(lab, { ask: null });
    const far = view.all("[data-area]").find((e) => e.dataset.area === lab.areas[lab.areas.length - 1]!.id)!;
    for (let i = 0; i < 12; i++) fireEvent.wheel(view.q(".lm-cv")!, { deltaY: -300, ctrlKey: true, clientX: far.style.transform ? Number(/translate\((-?[\d.]+)px/.exec(far.style.transform)![1]) : 0, clientY: 20 });
    await rest();
    return view;
  };
  it("is taken once, with a way back, when no hand was on the ground for a while", async () => {
    const view = await away();
    const was = view.camera();
    const now = performance.now();
    const clock = vi.spyOn(performance, "now").mockReturnValue(now + IDLE + 1000);
    await view.show(more("p_x"), { ask: null });
    await rest();
    expect(view.camera()).not.toBe(was);
    expect(view.q('[data-thing="p_x"]')).not.toBeNull();
    clock.mockRestore();
    fireEvent.click(view.getByRole("button", { name: "Back" }));
    await rest();
    expect(view.camera()).toBe(was);
  });
  it("is not taken while the person is at it", async () => {
    const view = await away();
    const was = view.camera();
    await view.show(more("p_x"), { ask: null });
    await rest();
    expect(view.camera()).toBe(was);
    expect(useAttention.getState().from).toBeNull();
  });
});

describe("while she thinks", () => {
  it("a light lies on the area she is on, and nothing moves", async () => {
    const view = await viewOf(lab);
    const stood = view.stands();
    const area = lab.areas[1]!;
    await view.show({ ...lab, doing: [{ id: "d", what: "asks", since: "", about: area.name }] } as unknown as Lab);
    expect(view.q(".lm-say-thinks")!.dataset.on).toBe(area.id);
    expect(view.stands()).toEqual(stood);
    await view.show(lab);
    expect(view.q(".lm-say-thinks")).toBeNull();
  });
});
