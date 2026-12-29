// Settings: the limit on projects open at once, which the daemon keeps with its other limits, and which every page reads.
import { act, fireEvent, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { SettingsView, SpaceSummary } from "../../lib/contract";
import { useMain } from "../../main/store";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { useLabSettings } from "./lab";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real(), "request", "requestBlob"));

const view = (projects_max: number) => ({ projects_max, memory: {}, keys: {}, engines: [], manner: { checkins: "off" }, look: { theme: "dark", type_scale: "standard", motion: "system", palette: "lumen" } }) as unknown as SettingsView;
const space = (id: string, phase?: "closed"): SpaceSummary => ({ id, name: id, brief: "", apps: [], hue: 1, created: "", updated: "", counts: { episodes: 0, facts: 0 }, ...(phase ? { phase } : {}) });
const limit = (value: number) => [{ key: "projects_max", label: "", kind: "number" as const, value, default: 100, min: 10, max: 500 }];

beforeEach(() => {
  useLabSettings.getState().reset();
  vi.mocked(api.usageSettings).mockResolvedValue(limit(100));
  vi.mocked(api.setUsageSetting).mockResolvedValue(limit(20));
  vi.mocked(api.settings).mockResolvedValue(view(100));
});
tidy();

it("says how many projects are open, closed ones apart, takes a new limit within its range, and the window knows it", async () => {
  await openShell("#settings/data", { settings: view(100), spaces: [space("a"), space("b"), space("c", "closed")] });
  const row = () => document.querySelector<HTMLElement>('[data-id="projects_max"]')!;
  await waitFor(() => expect(row()).toBeTruthy(), { timeout: 15_000 });
  expect(row().textContent).toContain("2 are open now.");
  const box = within(row()).getByRole("textbox");
  const say = async (n: string) => {
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: n } });
    await act(async () => void fireEvent.blur(box));
  };
  await say("5");
  expect(within(row()).getByRole("alert").textContent).toContain("10 to 500");
  expect(api.setUsageSetting).not.toHaveBeenCalled();
  vi.mocked(api.settings).mockResolvedValue(view(20));
  await say("20");
  expect(api.setUsageSetting).toHaveBeenCalledWith("projects_max", 20);
  await waitFor(() => expect(useMain.getState().settings?.projects_max).toBe(20));
});

it("says how often she tidies her memory at most, and is switched off here", async () => {
  const tidies = (value: boolean) => [{ key: "memory_tidy", label: "", kind: "flag" as const, value }];
  vi.mocked(api.usageSettings).mockResolvedValue(tidies(true));
  vi.mocked(api.setUsageSetting).mockResolvedValue(tidies(false));
  await openShell("#settings/data", { settings: view(100), spaces: [] });
  const row = () => document.querySelector<HTMLElement>('[data-id="memory_tidy"]')!;
  await waitFor(() => expect(row()).toBeTruthy(), { timeout: 15_000 });
  expect(row().textContent).toMatch(/at most 6 times a day/);
  const on = () => within(row()).getByRole("switch");
  expect(on().getAttribute("aria-checked")).toBe("true");
  await act(async () => void fireEvent.click(on()));
  expect(api.setUsageSetting).toHaveBeenCalledWith("memory_tidy", false);
  await waitFor(() => expect(on().getAttribute("aria-checked")).toBe("false"));
});
