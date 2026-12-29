// The names behind a number, in the window over a simulated daemon: every one of them is there, each can be
// answered where it stands, and the way back leads to where the list was opened.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { AppEvent, Lab, LabPoint, SpaceSummary } from "../../../lib/contract";
import * as daemon from "../../../lib/daemon";
import { openShell } from "../../../testing/shell";
import { useLocalPrefs } from "../../prefs";
import { resetShell } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";
import { onAPage } from "../mind/testing/page";
import { resetLab } from "../store";
import { askFor, FakeLab } from "../testing/fake";
import { LABS } from "../testing/variants";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

onAPage();
const draft = (p: LabPoint, i: number): LabPoint => (i < 5 ? { ...p, state: "draft", origin: "athena" } : { ...p, state: "kept" });
const design: Lab = { ...LABS.first, points: LABS.first.points.map(draft), asks: [askFor("one", "a_creatures")], doing: [], last: undefined };
const drafts = design.points.slice(0, 5).map((p) => p.name);
const space: SpaceSummary = { id: design.space_id, name: "Lighthouse keepers (simulated)", brief: design.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, lab: true };

let d: FakeLab;
const press = (name: string | RegExp, within_: HTMLElement = document.body) => act(async () => void fireEvent.click(within(within_).getByRole("button", { name })));
const page = () => document.querySelector<HTMLElement>(".lm-lab-page")!;
const listed = () => [...page().querySelectorAll<HTMLElement>("[data-rove]")].map((e) => e.dataset.ref);

beforeEach(async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  localStorage.clear();
  useLocalPrefs.getState().reread();
  for (const reset of [resetShell, resetVoice, resetTurn, resetLab]) reset();
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.labs).mockResolvedValue([]);
  vi.mocked(api.usageSettings).mockResolvedValue([]);
  d = new FakeLab(design);
  vi.mocked(daemon.subscribe).mockImplementation((fn: (e: AppEvent) => void) => d.subscribe(fn));
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  await act(async () => undefined);
  await press("Canvas");
  await waitFor(() => expect(document.querySelector("[data-twig]")).toBeTruthy(), { timeout: 15_000 });
  // on the map they are gone through one after the other; the list of them is one press further
  await press(/drafts wait for you/);
  await press("All of them");
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("the drafts behind the number", () => {
  it("are all named, and what is kept there leaves the list", async () => {
    expect([...listed()].sort()).toEqual([...drafts].sort());
    const first = listed()[0]!;
    await press(`Keep: ${first}`, page());
    expect(d.asked).toContain("keep");
    expect(listed()).toHaveLength(4);
    expect(listed()).not.toContain(first);
    expect(within(page()).getByRole("heading", { level: 2 }).textContent).toBe("4 drafts wait for you");
  });

  it("open one after the other, and Back leads to the list, then to the view", async () => {
    const third = page().querySelectorAll<HTMLElement>("[data-rove]")[2]!;
    const id = third.dataset.rove;
    await act(async () => void fireEvent.click(third));
    expect(page()).toBeNull();
    // the same card as on the map, and the one way back of the map
    expect(document.querySelector<HTMLElement>(".lm-mind-n[data-open]")!.dataset.twig).toBe(id);
    await press("Back");
    expect(listed()).toHaveLength(5);
    await press("Back", page());
    expect(page()).toBeNull();
    expect(screen.getByRole("button", { name: "Canvas" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("Escape closes the list also when it was asked for twice", async () => {
    await press(/drafts wait for you/);
    await act(async () => void (await new Promise((r) => setTimeout(r, 300))));
    expect(listed()).toHaveLength(5);
    // the key goes where the keyboard is: on the old map that was a card under the list, and the list stayed
    await act(async () => void fireEvent.keyDown(document.activeElement!, { key: "Escape" }));
    expect(page()).toBeNull();
  });

  it("another count pressed while a list is open shows its own", async () => {
    const [a, b] = d.lab.points.slice(6, 8).map((p) => p.id) as [string, string];
    await act(async () => d.move((lab) => void (lab.clashes = [{ id: "c1", a, b, why: "Not both." }])));
    await press(/Two points clash/);
    expect(within(page()).getByRole("heading", { level: 2 }).textContent).toBe("2 that do not go together");
    await press("Back", page());
    expect(page()).toBeNull();
  });

  it("a press that was meant for what lay there before keeps nothing, and what was kept is said with one Undo", async () => {
    const all = within(page()).getByRole("button", { name: "Keep all 5" });
    // it stands by the title, not among the buttons at the top, over which the map has its own
    expect(all.closest(".lm-lab-page__bar")).toBeNull();
    await act(async () => void fireEvent.click(all, { detail: 1 }));
    expect(d.asked).not.toContain("keep");
    await act(async () => void (await new Promise((r) => setTimeout(r, 750))));
    await act(async () => void fireEvent.click(all, { detail: 1 }));
    expect(d.asked.filter((r) => r === "keep")).toHaveLength(1);
    await press("Back", page());
    expect(document.querySelector(".lm-mind-said")!.textContent).toContain("You kept 5 drafts.");
    await press("Take it back", document.querySelector<HTMLElement>(".lm-mind-said")!);
    expect(d.lab.points.filter((p) => p.state === "draft")).toHaveLength(5);
  });

  it("say so when none is left", async () => {
    await press("Keep all 5", page());
    expect(listed()).toEqual([]);
    expect(within(page()).getByText("Nothing is left on this list.")).toBeTruthy();
  });
});
