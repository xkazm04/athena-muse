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
    await act(async () => void fireEvent.click(page().querySelectorAll<HTMLElement>("[data-rove]")[2]!));
    expect(page().dataset.kind).toBe("point");
    await press("Back to the list");
    expect(listed()).toHaveLength(5);
    await press("Back", page());
    expect(page()).toBeNull();
    expect(screen.getByRole("button", { name: "Canvas" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("say so when none is left", async () => {
    await press("Keep all 5", page());
    expect(listed()).toEqual([]);
    expect(within(page()).getByText("Nothing is left on this list.")).toBeTruthy();
  });
});
