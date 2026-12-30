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
import { impactOf, onlyHits, partsOf } from "./impact";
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

/** She offers a new place in the first area, one under it, and two hits: one of them by the place under it. */
const [first, second] = open.points;
const offered: Lab = {
  ...open,
  offer: {
    id: "f_1", at: "2026-12-30T10:00:00Z", why: "words", said: "We buy a van.", says: "It needs a driver.", ask: "Who drives?", basis_rev: 1,
    parts: [
      { id: "t_van", changed: [], changes: [{ do: "point_add", id: "p_van", area: open.areas[0]!.id, name: "A van", text: "White." }] },
      { id: "t_box", changed: [], needs: ["t_van"], changes: [{ do: "point_add", id: "p_box", area: open.areas[0]!.id, under: "p_van", name: "Boxes", text: "Warm.", open: true }] },
      { id: "t_one", changed: [], needs: ["t_van"], changes: [{ do: "clash", a: "p_van", b: first!.id, why: "Nobody has time." }], hits: [{ id: first!.id, how: "clash", why: "Nobody has time." }] },
      { id: "t_two", changed: [], needs: ["t_box"], changes: [{ do: "link", point: second!.id, on: "p_box", why: "It stays warm." }], hits: [{ id: second!.id, how: "helps", why: "It stays warm." }] },
    ],
  },
};

describe("what something new touches", () => {
  it("is read from her offer, and from none she has not gone through", () => {
    const got = impactOf(offered)!;
    expect(got.hits.map((h) => h.how)).toEqual(["clash", "helps"]);
    expect(got.added.map((a) => [a.id, a.up, a.state])).toEqual([["p_van", open.areas[0]!.id, "draft"], ["p_box", "p_van", "open"]]);
    expect(offered.offer!.parts.map(onlyHits)).toEqual([false, false, true, true]);
    expect(impactOf(open)).toBeNull();
    expect(impactOf({ ...offered, offer: { ...offered.offer!, says: undefined } })).toBeNull();
  });
  it("is taken without what is left out, and without all that needs it", () => {
    expect(partsOf(offered, []).leave).toEqual([]);
    expect(partsOf(offered, [first!.id])).toEqual({ take: ["t_van", "t_box", "t_two"], leave: ["t_one"] });
    expect(partsOf(offered, ["p_box"])).toEqual({ take: ["t_van", "t_one"], leave: ["t_box", "t_two"] });
    expect(partsOf(offered, ["p_van"]).take).toEqual([]);
  });
});

describe("the view from above", () => {
  const view = (shown: Shown | null, over: object = {}) => {
    const said = { onShown: vi.fn(), onAbout: vi.fn(), onParts: vi.fn() };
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
  it("says what something new comes to, and takes or leaves it whole", () => {
    const { onParts } = view(null, { lab: offered });
    expect(screen.getByRole("heading", { name: "We buy a van." })).toBeTruthy();
    expect(screen.getByText("Who drives?")).toBeTruthy();
    const button = (name: string) => screen.getByRole("button", { name });
    fireEvent.click(button("Take it"));
    expect(onParts).toHaveBeenLastCalledWith(["t_van", "t_box", "t_one", "t_two"], []);
    fireEvent.click(button("Leave"));
    expect(onParts).toHaveBeenLastCalledWith([], ["t_van", "t_box", "t_one", "t_two"]);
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
  it("goes through what the new thing touches without a hand on it, and takes it without what is left out", () => {
    const { onParts } = view(null, { lab: offered });
    const through = () => useLead.getState().lead!.through!()!;
    const note = () => document.querySelector(".lm-above-note")?.textContent ?? "";
    let at: string | null = null;
    act(() => void (at = through().first()));
    expect(at).toBe(first!.id);
    expect(note()).toContain("Nobody has time.");
    act(() => void (at = through().leaveOut(true)));
    expect(at).toBe(first!.id);
    expect(note()).toContain("Left out");
    act(() => void (at = through().next(1)));
    expect(at).toBeNull();
    expect(note()).toBe("");
    act(() => void (at = through().first("helps")));
    expect(note()).toContain("It stays warm.");
    act(() => through().take());
    expect(onParts).toHaveBeenLastCalledWith(["t_van", "t_box", "t_two"], ["t_one"]);
    act(() => useLead.getState().lead!.back());
    act(() => through().leave());
    expect(onParts).toHaveBeenLastCalledWith([], ["t_van", "t_box", "t_one", "t_two"]);
  });
  it("has nothing to go through while nothing new is on the table, and knows a hand on it from hers", () => {
    view(null);
    const lead = useLead.getState().lead!;
    expect(lead.through!()).toBeNull();
    act(() => lead.begin("hers"));
    expect(lead.held()).toBe(false);
    fireEvent.keyDown(document.querySelector(".lm-above-ring")!, { key: "0" });
    expect(lead.held()).toBe(true);
    act(() => lead.begin("hers"));
    expect(lead.held()).toBe(false);
  });
  it("comes back with Escape from the one that is read first", () => {
    view(null, { lab: offered });
    act(() => void useLead.getState().lead!.through!()!.first());
    expect(document.querySelector(".lm-above-note")).not.toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.querySelector(".lm-above-note")).toBeNull();
    expect(screen.getByRole("heading", { name: "We buy a van." })).toBeTruthy();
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
