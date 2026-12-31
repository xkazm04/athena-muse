// The doors to a project, and the addresses: an empty one lands home, and a stage address is rewritten in place
// (ADR 0099), over a mocked daemon.
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { SpaceSummary } from "../../lib/contract";
import { isRedirected, parseHash } from "../../main/route";
import { resetMain, useMain } from "../../main/store";
import { useLocalPrefs } from "../prefs";
import { resetShell, useSheet } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { openProject } from "./parts";
import { aProject } from "../../testing/made";
import { tidy } from "../../testing/tidy";
import { openShell, type MainState } from "../../testing/shell";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const space = (over: Partial<SpaceSummary> = {}) => aProject({ name: "Taxes", brief: "File the year's return\nKeep the receipts", updated: "2026-12-10T10:00:00Z", counts: { episodes: 2, facts: 3 }, ...over });
const A = space();
const B = space({ id: "spc_b", name: "Garden", brief: "", hue: 120, updated: "2026-12-20T10:00:00Z", counts: { episodes: 0, facts: 1 } });

async function open(hash: string, over: MainState = {}) {
  await openShell(hash, { spaces: [A, B], ...over });
}

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  useSheet.setState({ open: false });
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.conversationPage).mockResolvedValue({ turns: [] });
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.forgotten).mockResolvedValue([]);
  vi.mocked(api.tidied).mockResolvedValue({ on: true });
  vi.mocked(api.memoryConflicts).mockResolvedValue({ conflicts: [], total: 0 });
  vi.mocked(api.ledger).mockResolvedValue({ rows: [], totals: { calls: 0, cost_usd: 0, cost_estimated: true } });
  vi.mocked(api.retention).mockResolvedValue({ space_id: "spc_a", kept: [], stopped: [], elsewhere: "", erase: "Erasing Taxes removes its memory and its conversation." });
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
  vi.mocked(api.spaceSites).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
  vi.mocked(api.listAgents).mockResolvedValue([]);
});

tidy();

describe("a project", () => {
  it("opens a project on its own phase: Use while open, Develop once delivered or closed", () => {
    resetMain();
    openProject(space({ phase: "delivered" }));
    expect(useMain.getState().route).toEqual({ view: "lumen", id: "spc_a", phase: "develop" });
    openProject(space({ phase: "closed" }));
    expect(useMain.getState().route).toEqual({ view: "lumen", id: "spc_a", phase: "develop" });
    openProject(space({ phase: "active" }));
    expect(useMain.getState().route).toEqual({ view: "lumen", id: "spc_a", phase: "use" });
  });
});

describe("the old addresses", () => {
  it("an empty address lands on home", () => {
    expect(parseHash("")).toEqual({ view: "home" });
    expect(parseHash("#")).toEqual({ view: "home" });
  });

  it.each(["#stage", "#stage/drf_00000000c1b0", "#/stage/new"])("%s is rewritten to #start in place, adding no step to the history", async (hash) => {
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");
    try {
      expect(isRedirected(hash)).toBe(true);
      window.location.hash = hash; // the test's own step to the old address
      const steps = window.history.length;
      await open(hash);
      expect(window.location.hash).toBe("#start");
      expect(replace).toHaveBeenCalledWith(null, "", "#start");
      expect(push).not.toHaveBeenCalled();
      expect(window.history.length).toBe(steps);
      expect(useMain.getState().route).toEqual({ view: "buildup", id: null });
    } finally {
      push.mockRestore();
      replace.mockRestore();
    }
  });
});
