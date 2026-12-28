// What Athena does on her own in every project, on the list of projects: what runs and where, when next, what
// a run may spend, a project's routines that could not be read, and none anywhere.
import { act, cleanup, fireEvent, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Routine, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import routinesFixture from "./project/routines.fixture.json";
import { aProject } from "../../testing/made";
import { panel } from "../../testing/hands";
import { tidy } from "../../testing/tidy";
import { openShell, type MainState } from "../../testing/shell";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const space = (over: Partial<SpaceSummary> = {}) => aProject({ name: "Taxes", brief: "", updated: "2026-12-10T10:00:00Z", ...over });

async function open(hash: string, over: MainState) {
  await openShell(hash, over);
}

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetTurn();
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
  vi.mocked(api.retention).mockResolvedValue({ space_id: "spc_b", kept: [], stopped: [], elsewhere: "", erase: "" });
  vi.mocked(api.spaceSites).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
  vi.mocked(api.listAgents).mockResolvedValue([]);
});

tidy();

describe("what Athena does on her own, in every project", () => {
  const ROUTINES = (routinesFixture as unknown as { routines: { routines: Routine[] } }).routines.routines;
  const music = space({ id: ROUTINES[0]!.space_id, name: "Music channel (simulated)" });
  const garden = space({ id: "spc_b", name: "Garden" });

  it("reads every project's routines and lists each with where it runs, and how many are on", async () => {
    vi.mocked(api.spaceRoutines).mockImplementation(async (id) => (id === music.id ? structuredClone(ROUTINES) : []));
    await open("#projects", { spaces: [music, garden] });
    expect(api.spaceRoutines).toHaveBeenCalledWith(music.id);
    expect(api.spaceRoutines).toHaveBeenCalledWith("spc_b");
    const everywhere = panel("What Athena does on her own, in every project");
    expect(within(everywhere).getByText("3 of 4 on")).toBeTruthy();
    const names = [...everywhere.querySelectorAll(".lm-pl-routine b")].map((b) => b.textContent);
    expect(names).toEqual(ROUTINES.map((r) => r.name));
    for (const small of everywhere.querySelectorAll(".lm-pl-routine__what small")) expect(small.textContent).toMatch(/^Music channel \(simulated\) · (Next|Paused).* · up to \$0\.25 a run, est\.$/);
  });

  it("a row's project opens that project's page", async () => {
    vi.mocked(api.spaceRoutines).mockImplementation(async (id) => (id === music.id ? structuredClone(ROUTINES) : []));
    await open("#projects", { spaces: [music, garden] });
    const [first] = within(panel("What Athena does on her own, in every project")).getAllByRole("button", { name: "Music channel (simulated)" });
    await act(async () => void fireEvent.click(first!));
    expect(useMain.getState().route).toEqual({ view: "project", id: music.id });
  });

  it("names a project whose routines could not be read, beside the ones that could, and reads it again", async () => {
    vi.mocked(api.spaceRoutines).mockImplementation(async (id) => {
      if (id === "spc_b") throw new DaemonError(0, "bad_request", "Athena's background service is not reachable");
      return structuredClone(ROUTINES);
    });
    await open("#projects", { spaces: [music, garden] });
    const everywhere = panel("What Athena does on her own, in every project");
    expect(within(everywhere).getByText("Not read in Garden.")).toBeTruthy();
    expect(everywhere.querySelectorAll(".lm-pl-routine").length).toBe(4);
    vi.mocked(api.spaceRoutines).mockResolvedValue([]);
    await act(async () => void fireEvent.click(within(everywhere).getByRole("button", { name: "Try again" })));
    expect(within(panel("What Athena does on her own, in every project")).queryByText("Not read in Garden.")).toBeNull();
  });

  it("says so when no project has a routine, and when none could be read", async () => {
    await open("#projects", { spaces: [garden] });
    expect(within(panel("What Athena does on her own, in every project")).getByText("Athena does nothing on her own in any project yet.")).toBeTruthy();
    cleanup();
    vi.mocked(api.spaceRoutines).mockRejectedValue(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await open("#projects", { spaces: [garden] });
    expect(within(panel("What Athena does on her own, in every project")).getByRole("alert").textContent).toContain("What she does on her own could not be read.");
  });
});
