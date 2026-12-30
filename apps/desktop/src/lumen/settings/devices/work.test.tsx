// For which projects a paired computer may have this one work: gathered from the projects, and never a no
// where a project did not answer.
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { Helping, SpaceSummary } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { resetMain, useMain } from "../../../main/store";
import { tidy } from "../../../testing/tidy";
import { resetShell } from "../../shell/state";
import { VIEW } from "./fixtures";
import { WorksFor } from "./work";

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

const open = () => act(async () => void render(<WorksFor peer={VIEW.peers.find((p) => p.peer_id === LAPTOP)!} />));
const fact = () => screen.queryByText("May send work for")?.nextElementSibling?.textContent;

beforeEach(() => {
  resetMain();
  resetShell();
  useMain.setState({ spaces: [space("spc_a", "Shop"), space("spc_b", "Thesis"), space("spc_c", "One question", { life: "once" })] });
  vi.mocked(api.isNotBuilt).mockImplementation((e): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
});

tidy();

describe("may send work for", () => {
  it("names the projects where the person agreed, and asks only those that can be worked on", async () => {
    vi.mocked(api.helping).mockImplementation(async (id) => helps(id === "spc_a"));
    await open();
    expect(fact()).toBe("Shop");
    expect(vi.mocked(api.helping).mock.calls.map((c) => c[0])).toEqual(["spc_a", "spc_b"]);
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

  it("goes away where the daemon has no such route", async () => {
    vi.mocked(api.helping).mockRejectedValue(new DaemonError(501, "not_built", "Not built yet"));
    await open();
    expect(fact()).toBeUndefined();
  });
});
