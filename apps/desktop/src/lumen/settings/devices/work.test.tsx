// For which projects a paired computer may have this one work: gathered from the projects, and never a no
// where a project did not answer.
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { Helping, SpaceSummary } from "../../../lib/contract";
import type { DevicesView } from "../../../lib/fleet";
import { DaemonError } from "../../../lib/daemon";
import { resetMain, useMain } from "../../../main/store";
import { tidy } from "../../../testing/tidy";
import { resetShell } from "../../shell/state";
import { VIEW, model } from "./fixtures";
import { DevicesDetail } from "./item";

vi.mock("../../../lib/api");

const LAPTOP = "dev_0000000000a2";
const space = (id: string, name: string, over: Partial<SpaceSummary> = {}): SpaceSummary => ({
  id,
  name,
  brief: "",
  apps: [],
  hue: 210,
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-20T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
  life: "open",
  ...over,
});
const helps = (agreed: boolean): Helping => ({ helpers: [{ device: LAPTOP, name: "Laptop", agreed }], workers: 1 });
const granted: DevicesView = { ...VIEW, peers: VIEW.peers.map((p) => (p.peer_id === LAPTOP ? { ...p, grants: [...p.grants, "work"] } : p)) };

async function open(view: DevicesView = granted) {
  await act(async () => void render(<DevicesDetail model={model({}, view)} opening={{ selected: LAPTOP }} />));
}
const fact = () => screen.queryByText("May send work for")?.nextElementSibling?.textContent;

beforeEach(() => {
  resetMain();
  resetShell();
  useMain.setState({ spaces: [space("spc_a", "Shop"), space("spc_b", "Thesis"), space("spc_c", "One question", { life: "once" })] });
  vi.mocked(api.deviceApps).mockResolvedValue([]);
  vi.mocked(api.isNotBuilt).mockImplementation((e): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
});

tidy();

describe("may send work for", () => {
  it("names the projects where the person agreed, and asks only those that can be worked on", async () => {
    vi.mocked(api.helping).mockImplementation(async (id) => helps(id === "spc_a"));
    await open();
    expect(fact()).toBe("Shop");
    expect(vi.mocked(api.helping).mock.calls.map((c) => c[0])).toEqual(["spc_a", "spc_b"]);
    expect(screen.getByText(/send this computer work, for the projects where you agree/)).toBeTruthy();
  });

  it("says that there is none, and where to agree", async () => {
    vi.mocked(api.helping).mockResolvedValue(helps(false));
    await open();
    expect(fact()).toBe("No project yet. You agree in the project, in How she works.");
  });

  it("names a project that did not answer, and does not count it as a no", async () => {
    vi.mocked(api.helping).mockImplementation(async (id) => (id === "spc_a" ? Promise.reject(new DaemonError(500, "engine_unavailable", "Damaged.")) : helps(false)));
    await open();
    expect(fact()).toBe("Could not be read: Shop");
  });

  it("is not asked for a computer without the grant, nor shown where the daemon has no such thing", async () => {
    await open(VIEW);
    expect(fact()).toBeUndefined();
    expect(api.helping).not.toHaveBeenCalled();
  });

  it("goes away where the daemon has no such route", async () => {
    vi.mocked(api.helping).mockRejectedValue(new DaemonError(501, "not_built", "Not built yet"));
    await open();
    expect(fact()).toBeUndefined();
  });
});
