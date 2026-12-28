// The needs follow what happened to a need, and only while something on screen is drawn from them (ADR 0125).
import { beforeEach, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { SpaceSummary } from "../../lib/contract";
import { resetMain, useMain } from "../../main/store";
import { loadNeeds, resetNeeds, useNeeds } from "./store";

vi.mock("../../lib/api");

const one = (id: string, more: Partial<SpaceSummary> = {}): SpaceSummary => ({ id, name: id, brief: "", apps: [], hue: 1, created: "", updated: "", counts: { episodes: 0, facts: 0 }, ...more });

beforeEach(async () => {
  resetMain();
  resetNeeds();
  vi.clearAllMocks();
  vi.mocked(api.needs).mockImplementation(async () => ({ needs: [one("spc_n", { life: "once" })] }));
  useMain.setState({ spaces: [one("spc_a")], spacesLoad: "ready", route: { view: "home" } });
  await loadNeeds();
  vi.mocked(api.needs).mockClear();
});

it("reads them after a need changed, and not after a project did", async () => {
  vi.mocked(api.space).mockResolvedValue(one("spc_a", { name: "Taxes" }));
  await useMain.getState().followSpace("spc_a");
  expect(api.needs).not.toHaveBeenCalled();
  vi.mocked(api.space).mockResolvedValue(one("spc_n", { life: "once" }));
  const before = useNeeds.getState().needs;
  await useMain.getState().followSpace("spc_n");
  await vi.waitFor(() => expect(api.needs).toHaveBeenCalledTimes(1));
  expect(useNeeds.getState().needs).toBe(before); // they say the same
});

it("leaves them until they are shown again", async () => {
  vi.mocked(api.space).mockResolvedValue(one("spc_n", { life: "once" }));
  useMain.setState({ route: { view: "projects" } });
  await useMain.getState().followSpace("spc_n");
  await useMain.getState().followSpace("spc_n");
  expect(api.needs).not.toHaveBeenCalled();
  useMain.setState({ route: { view: "lumen", id: "spc_a", phase: "use" } }); // a project's own page
  expect(api.needs).not.toHaveBeenCalled();
  useMain.setState({ route: { view: "lumen", id: "spc_n", phase: null } });
  expect(api.needs).toHaveBeenCalledTimes(1);
});
