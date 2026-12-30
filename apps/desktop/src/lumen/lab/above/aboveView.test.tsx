// From above in the lab: what is lit and said, going on to the next, and that whoever leads the map leads the ring here.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Lab } from "../../../lib/contract";
import { leadMap, useLead } from "../mind/lead";
import { stopsOf } from "../mind/walk";
import { LABS } from "../testing/variants";
import { NOT_READ } from "../views/again";
import { AboveView } from "./AboveView";
import { aboveOf } from "./design";
import { sayingOf, type Shown } from "./shown";

const open: Lab = { ...LABS.whole, points: LABS.whole.points.map((p, i) => (i === 3 || i === 9 ? { ...p, open: true } : p)) };
const n = stopsOf("open", open, NOT_READ)?.length ?? 0;
afterEach(cleanup);

describe("what is lit", () => {
  it("is one open decision with what waits for it, and after the last comes the first", () => {
    expect(n).toBeGreaterThan(1);
    const first = sayingOf({ of: "open", nth: 0 }, open, NOT_READ)!;
    expect(first.lit[0]).toEqual({ id: first.id });
    expect(first.lit.slice(1).every((l) => l.tone === "soft")).toBe(true);
    expect(sayingOf({ of: "open", nth: n }, open, NOT_READ)!.id).toBe(first.id);
    expect(sayingOf({ of: "open", nth: 1 }, open, NOT_READ)!.id).not.toBe(first.id);
  });
  it("is all of a list, and nothing for an empty one", () => {
    const drafts = open.points.filter((p) => p.state === "draft").length;
    const got = sayingOf({ of: "drafts" }, open, NOT_READ);
    if (drafts) expect(got!.lit).toHaveLength(drafts);
    else expect(got).toBeNull();
    expect(sayingOf({ of: "clash" }, { ...open, clashes: [] }, NOT_READ)).toBeNull();
  });
});

describe("the view from above", () => {
  const view = (shown: Shown | null, over: object = {}) => {
    const said = { onShown: vi.fn(), onAbout: vi.fn() };
    render(<AboveView lab={open} again={NOT_READ} shown={shown} free={500} dock={0} under={false} {...said} {...over} />);
    return said;
  };
  it("says the decision and goes on, or hands it to the question box", () => {
    const { onShown, onAbout } = view({ of: "open", nth: 0 });
    const { id, head } = sayingOf({ of: "open", nth: 0 }, open, NOT_READ)!;
    expect(screen.getByRole("heading", { name: head })).toBeTruthy();
    const [ask, , next] = screen.getAllByRole("button").filter((b) => b.closest(".lm-above-said"));
    fireEvent.click(ask!);
    expect(onAbout).toHaveBeenCalledWith(id);
    fireEvent.click(next!);
    expect(onShown).toHaveBeenCalledWith({ of: "open", nth: 1 });
  });
  it("is lit by whoever leads the map, and gives the map back when it closes", () => {
    const map = useLead.getState().lead;
    const { onShown } = view(null);
    const id = aboveOf(open).places[4]!.id;
    act(() => useLead.getState().lead!.show([id], "near"));
    expect(onShown).toHaveBeenLastCalledWith({ of: "led", ids: [id] });
    act(() => useLead.getState().lead!.begin("hers"));
    expect(onShown).toHaveBeenLastCalledWith(null);
    cleanup();
    expect(useLead.getState().lead).toBe(map);
  });
  it("goes to the place on the map, by the map's own hand", () => {
    const map = { begin: vi.fn(), show: vi.fn(), depth: vi.fn(), zoom: vi.fn(), read: vi.fn(), back: vi.fn(), held: () => false };
    leadMap(map);
    const { onShown } = view({ of: "open", nth: 0 });
    const { id } = sayingOf({ of: "open", nth: 0 }, open, NOT_READ)!;
    fireEvent.click(screen.getAllByRole("button").filter((b) => b.closest(".lm-above-said"))[1]!);
    expect(map.read).toHaveBeenCalledWith(id);
    expect(onShown).not.toHaveBeenCalled();
    // the map may come anew under it: it still is not the one that is led
    act(() => leadMap({ ...map }));
    expect(useLead.getState().lead!.begin).not.toBe(map.begin);
    cleanup();
    expect(useLead.getState().lead!.begin).toBe(map.begin);
    leadMap(null);
  });
  it("puts the light out with Escape, and leaves it to a page that lies over it", () => {
    const { onShown } = view({ of: "open", nth: 0 });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onShown).toHaveBeenCalledWith(null);
    cleanup();
    const other = view({ of: "open", nth: 0 }, { under: true });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(other.onShown).not.toHaveBeenCalled();
  });
});
