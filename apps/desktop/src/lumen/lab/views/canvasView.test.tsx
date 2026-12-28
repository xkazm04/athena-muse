// The design on the canvas, in the real window over a simulated daemon: what opens, what a panel, another look and
// another view leave as it was, and what the hand does becomes a step.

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
import { onAPage } from "../map/testing/map";
import { resetLab } from "../store";
import { askFor, FakeLab } from "../testing/fake";
import { LABS } from "../testing/variants";
import { LOOK } from "../map/looks";
import { wear } from "./look";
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
const thing = (id: string) => document.querySelector<HTMLElement>(`[data-thing="${id}"]`)!;
const spot = (id: string) => /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(thing(id).style.transform)!.slice(1).map(Number) as [number, number];
/** Where the ground stands and how near, in whole hundredths. */
const plane = () => document.querySelector<HTMLElement>(".lm-cv__world")!.style.transform.match(/-?[\d.]+(e-\d+)?/g)!.map((n) => Math.round(Number(n) * 100) / 100);
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const quiet = (ms = 30) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const hand = (type: "pointerDown" | "pointerMove" | "pointerUp", el: Element, x: number, y: number) => fireEvent[type](el, { clientX: x, clientY: y, pointerId: 1, button: 0, ctrlKey: true });
const drag = async (el: Element, dx: number, dy: number) => {
  const cv = document.querySelector(".lm-cv")!;
  hand("pointerDown", el, 300, 300);
  hand("pointerMove", cv, 300 + dx, 300 + dy);
  hand("pointerUp", cv, 300 + dx, 300 + dy);
  await quiet();
};
const opened = async () => {
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  // the view comes in a file of its own, which the first one waits for
  await waitFor(() => expect(thing(one)).toBeTruthy(), { timeout: 15_000 });
  await quiet();
};

beforeEach(async () => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  for (const reset of [resetShell, resetVoice, resetTurn, resetLab]) reset();
  show("canvas");
  wear(LOOK);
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

describe("the canvas in the lab", () => {
  it("is what opens, with every decision on it, and the list is a press away", { timeout: 20_000 }, async () => {
    expect(begins).toBe("canvas");
    await opened();
    for (const p of design.points) expect(thing(p.id), p.name).toBeTruthy();
    await press("List");
    expect(document.querySelector(".lm-cv")).toBeNull();
    expect(document.querySelectorAll(".lm-lab-card").length).toBeGreaterThan(0);
    await press("Canvas");
    await quiet();
    expect(thing(one)).toBeTruthy();
  });

  it("does not move when her panel closes and opens", async () => {
    await opened();
    const was = plane();
    const panel = document.querySelector<HTMLElement>(".lm-lab-dock")!;
    await act(async () => void fireEvent.click(panel.querySelector("button")!));
    expect(document.querySelector(".lm-lab-dock")).toBeNull();
    expect(plane()).toEqual(was);
  });

  it("keeps the ground, the zoom and what was moved in another look", async () => {
    await opened();
    await drag(thing(one), 80, 40);
    const [was, at] = [plane(), spot(one)];
    act(() => wear("pages"));
    await quiet();
    expect(document.querySelector(".lm-lm")!.getAttribute("data-look")).toBe("pages");
    expect([plane(), spot(one)]).toEqual([was, at]);
  });

  it("a card that was moved stands there, is kept beside the design, and Ctrl+Z and Ctrl+Shift+Z take it back and put it there", async () => {
    await opened();
    const was = spot(one);
    await drag(thing(one), 80, 40);
    const now = spot(one);
    expect(now).not.toEqual(was);
    await act(async () => flush());
    await quiet();
    expect(d.places.spots.map((s) => s.id)).toContain(one);
    expect(d.places).toMatchObject({ look: LOOK });
    expect(d.places.settled!.length).toBeGreaterThan(design.points.length);
    await act(async () => void fireEvent.keyDown(document.body, { key: "z", ctrlKey: true }));
    expect(spot(one)).toEqual(was);
    await act(async () => void fireEvent.keyDown(document.body, { key: "Z", ctrlKey: true, shiftKey: true }));
    expect(spot(one)).toEqual(now);
    // no step of the design was asked for
    expect(d.asked).not.toContain("undo");
  });

  it("tidies up, and Undo has it as it was", async () => {
    await opened();
    await drag(thing(one), 200, 90);
    const now = spot(one);
    await press("Tidy up");
    await quiet();
    expect(useGround.getState().spots.size).toBe(0);
    expect(spot(one)).not.toEqual(now);
    await press("Take the last step back");
    expect(spot(one)).toEqual(now);
  });
});
