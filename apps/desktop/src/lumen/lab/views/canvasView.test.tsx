// The design as a map, in the real window over a simulated daemon: what opens, unfolding and reading, the hand and the keys,
// and that every one of them is a step that can be taken back.

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { AppEvent, Lab, SpaceSummary } from "../../../lib/contract";
import * as daemon from "../../../lib/daemon";
import { openShell } from "../../../testing/shell";
import { useLocalPrefs } from "../../prefs";
import { resetShell } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";
import { flush, useGround } from "../ground";
import { onAPage } from "../mind/testing/page";
import { HEART } from "../mind/tree";
import { atDepth } from "../mind/folds";
import { resetLab } from "../store";
import { askFor, FakeLab } from "../testing/fake";
import { LABS } from "../testing/variants";
import { show, useView } from "./Switch";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

onAPage();
const design: Lab = { ...LABS.first, asks: [askFor("one", "a_creatures")], doing: [], last: undefined };
const space: SpaceSummary = { id: design.space_id, name: "Lighthouse keepers (simulated)", brief: design.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, lab: true };
const one = design.points[0]!.id;

let d: FakeLab;
const begins = useView.getState().view;
const twig = (id: string) => document.querySelector<HTMLElement>(`[data-twig="${id}"]`)!;
const name = (id: string) => twig(id).querySelector<HTMLElement>('[role="treeitem"]')!;
const there = (id: string) => !!twig(id) && !twig(id).hasAttribute("data-gone");
const standing = () => [...document.querySelectorAll("[data-twig]:not([data-gone])")].length;
const spot = (id: string) => /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(twig(id).style.transform)!.slice(1).map(Number) as [number, number];
/** Where the ground stands and how near, in whole hundredths. */
const plane = () => document.querySelector<HTMLElement>(".lm-cv__world")!.style.transform.match(/-?[\d.]+(e-\d+)?/g)!.map((n) => Math.round(Number(n) * 100) / 100);
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const quiet = (ms = 30) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
/** As the wait for what is said and drawn, and for the 460 ms in which room is made. */
const settled = () => quiet(560);
const click = async (el: Element) => {
  await act(async () => void fireEvent.click(el));
  await settled();
};
const key = async (key: string, more: object = {}) => {
  await act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key, ...more }));
  await settled();
};
const drag = async (el: Element, dx: number, dy: number, more: object = {}) => {
  const cv = document.querySelector(".lm-cv")!;
  const hand = (type: "pointerDown" | "pointerMove" | "pointerUp", to: Element, x: number, y: number) => fireEvent[type](to, { clientX: x, clientY: y, pointerId: 1, button: 0, ...more });
  hand("pointerDown", el, 300, 300);
  hand("pointerMove", cv, 300 + dx, 300 + dy);
  hand("pointerUp", cv, 300 + dx, 300 + dy);
  await settled();
};
const opened = async () => {
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  // the view comes in a file of its own, which the first one waits for
  await waitFor(() => expect(twig(HEART)).toBeTruthy(), { timeout: 15_000 });
  await quiet();
};

beforeEach(async () => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  for (const reset of [resetShell, resetVoice, resetTurn, resetLab]) reset();
  show("canvas");
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.labs).mockResolvedValue([]);
  vi.mocked(api.usageSettings).mockResolvedValue([]);
  d = new FakeLab(design);
  vi.mocked(daemon.subscribe).mockImplementation((fn: (e: AppEvent) => void) => d.subscribe(fn));
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const area = design.points[0]!.area;
const other = design.areas.find((a) => a.id !== area)!.id;

describe("the map in the lab", () => {
  it("is what opens, and the list is a press away", { timeout: 20_000 }, async () => {
    expect(begins).toBe("canvas");
    await opened();
    for (const a of design.areas) expect(there(a.id), a.name).toBe(true);
    await press("List");
    expect(document.querySelector(".lm-cv")).toBeNull();
    expect(document.querySelectorAll(".lm-lab-card").length).toBeGreaterThan(0);
    await press("Canvas");
    await quiet();
    expect(there(HEART)).toBe(true);
  });

  it("opens at a size that can be read, and does not move when her panel closes", async () => {
    await opened();
    const was = plane();
    expect(was[2]).toBeGreaterThanOrEqual(0.8);
    await click(document.querySelector(".lm-lab-dock button")!);
    expect(document.querySelector(".lm-lab-dock")).toBeNull();
    // nobody had done anything: it takes the room there is now, at a size that can be read all the same
    expect(plane()[2]).toBeGreaterThanOrEqual(0.8);
  });

  it("unfolds everything and folds it again, and what is folded cannot be reached", async () => {
    await opened();
    await press("Everything");
    await settled();
    expect(standing()).toBe(1 + design.areas.length + design.points.length);
    await press("What carries it");
    await settled();
    expect(document.querySelectorAll("[data-twig][data-gone]:not([inert])")).toHaveLength(0);
    act(() => useGround.setState({ folds: { depth: 1, own: new Map([[area, 0]]) } }));
    await settled();
    expect(design.points.filter((p) => p.area === area && there(p.id))).toHaveLength(0);
    expect(name(area).getAttribute("aria-expanded")).toBe("false");
    await click(name(area));
    expect(design.points.some((p) => p.area === area && there(p.id))).toBe(true);
    expect(name(area).getAttribute("aria-expanded")).toBe("true");
    // how it was left goes to the daemon, and is no step
    await act(async () => flush());
    expect(d.places.own.length).toBeGreaterThan(0);
    expect(useGround.getState().back).toBeNull();
  });

  const all = async () => {
    await opened();
    act(() => useGround.setState({ folds: atDepth(3) }));
    await settled();
  };

  it("reads one where it stands, and Escape leaves it with the keyboard on its name", async () => {
    await all();
    await click(name(one));
    const note = twig(one).querySelector(".lm-mind-note")!;
    expect(note.textContent).toContain(design.points[0]!.text);
    expect(document.querySelectorAll(".lm-mind-note")).toHaveLength(1);
    act(() => name(one).focus());
    await key("Escape");
    expect(document.querySelector(".lm-mind-note")).toBeNull();
    expect(document.activeElement).toBe(name(one));
  });

  it("writes other words into it, and Undo has the old ones", async () => {
    await all();
    await click(name(one));
    await click(screen.getByText("Change its words"));
    const field = document.querySelector<HTMLTextAreaElement>('.lm-mind-note textarea[data-part="name"]')!;
    expect(field.value).toBe(design.points[0]!.name);
    fireEvent.change(field, { target: { value: "Something else (simulated)" } });
    // nothing typed is thrown away unasked
    fireEvent.keyDown(field, { key: "Escape" });
    expect(document.querySelector('.lm-mind-note [role="alert"]')).toBeTruthy();
    await click(document.querySelectorAll('.lm-mind-note [role="alert"] button')[1]!);
    fireEvent.keyDown(field, { key: "Enter" });
    await settled();
    expect(name(one).textContent).toContain("Something else (simulated)");
    await press("Take the last step back");
    await settled();
    expect(name(one).textContent).toContain(design.points[0]!.name);
  });

  it("adds a thought to a branch, which stands there and is read", async () => {
    await all();
    act(() => name(area).focus());
    await key("Insert");
    const field = twig(area).querySelector("textarea")!;
    fireEvent.change(field, { target: { value: "A new thought (simulated)" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await settled();
    await settled();
    const made = d.lab.points.find((p) => p.name === "A new thought (simulated)")!;
    expect(made.area).toBe(area);
    expect(there(made.id)).toBe(true);
    expect(twig(made.id).hasAttribute("data-open")).toBe(true);
  });

  it("a branch that was dragged takes with it what hangs on it, is kept beside the design, and Ctrl+Z and Ctrl+Shift+Z take it back and put it there", async () => {
    await all();
    const kid = design.points.find((p) => p.area === area)!.id;
    const was = [spot(area), spot(kid), spot(other)];
    await drag(name(area), 80, 40);
    const now = [spot(area), spot(kid), spot(other)];
    const by = 1 / plane()[2]!;
    expect(now[0]![0] - was[0]![0]).toBeCloseTo(80 * by, 0);
    expect(now[1]![0] - was[1]![0]).toBeCloseTo(80 * by, 0);
    expect(now[2]).toEqual(was[2]);
    await act(async () => flush());
    expect(d.places.offs.map((o) => o.id)).toEqual([area]);
    await key("z", { ctrlKey: true });
    expect([spot(area), spot(kid), spot(other)]).toEqual(was);
    await key("Z", { ctrlKey: true, shiftKey: true });
    expect([spot(area), spot(kid), spot(other)]).toEqual(now);
    // no step of the design was asked for
    expect(d.asked).not.toContain("undo");
    await press("Tidy up");
    await settled();
    expect(spot(area)).toEqual(was[0]);
    await press("Take the last step back");
    await settled();
    expect(spot(area)).toEqual(now[0]);
  });

  /** From the hand's place on one name onto the name of another. */
  const onto = async (id: string, to: string, more: object = {}) => {
    const z = plane()[2]!;
    const [tx, ty] = plane() as [number, number];
    const [x, y] = spot(to);
    await drag(name(id), (x + 8) * z + tx - 300, (y + 8) * z + ty - 300, more);
  };

  it("let go on the name of another area it belongs there, and one Undo takes it back", async () => {
    await all();
    await onto(one, other);
    expect(d.lab.points.find((p) => p.id === one)!.area).toBe(other);
    await key("z", { ctrlKey: true });
    expect(d.lab.points.find((p) => p.id === one)!.area).toBe(area);
  });

  it("refused, it is back where it was, and why is said", async () => {
    await all();
    const was = spot(one);
    d.refuse.hand = { status: 409, error: "space_busy", reason: "Something else changes the design now." };
    await onto(one, other);
    expect(spot(one)).toEqual(was);
    expect(screen.getAllByText("Something else changes the design now.").length).toBeGreaterThan(0);
  });

  it("with Alt let go on another decision it rests on that one", async () => {
    await all();
    const to = design.points.find((p) => p.area === other && !design.links.some((l) => l.point === one && l.on === p.id))!.id;
    await onto(one, to, { altKey: true });
    expect(d.lab.links.some((l) => l.point === one && l.on === to)).toBe(true);
    expect(d.lab.points.find((p) => p.id === one)!.area).toBe(area);
  });

  it("the keys go along the branches, unfold, move one and go back to the middle; one name at a time is in the row of Tab", async () => {
    await opened();
    act(() => useGround.setState({ folds: { depth: 1, own: new Map(design.areas.map((a) => [a.id, 0])) } }));
    await settled();
    act(() => name(HEART).focus());
    await key("ArrowRight");
    const first = document.activeElement!.closest<HTMLElement>("[data-twig]")!.dataset.twig!;
    expect(design.areas.map((a) => a.id)).toContain(first);
    expect(document.querySelectorAll('[role="treeitem"][tabindex="0"]')).toHaveLength(1);
    await key("ArrowRight");
    const kid = document.activeElement!.closest<HTMLElement>("[data-twig]")!.dataset.twig!;
    expect(design.points.find((p) => p.id === kid)?.area).toBe(first);
    expect(name(kid).getAttribute("aria-level")).toBe("3");
    await key("ArrowLeft");
    expect(document.activeElement).toBe(name(first));
    const was = spot(first);
    await key("ArrowDown", { shiftKey: true });
    await act(async () => void fireEvent.keyUp(document.activeElement!, { key: "Shift" }));
    await settled();
    expect(spot(first)[1] - was[1]).toBeCloseTo(16, 0);
    expect(useGround.getState().offs.has(first)).toBe(true);
    await key("Home");
    expect(document.activeElement).toBe(name(HEART));
  });
});
