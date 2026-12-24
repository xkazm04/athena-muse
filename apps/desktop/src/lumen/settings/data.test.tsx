// Settings · Your data: the limit on projects open at once, read and changed there.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { SettingsView, SpaceSummary } from "../../lib/contract";
import { resetMain, useMain } from "../../main/store";
import { useDataItem } from "./data";

vi.mock("../../lib/api");

const view = (projects_max: number) => ({ projects_max, memory: {}, look: { theme: "dark", type_scale: "standard", motion: "system", palette: "lumen" } }) as unknown as SettingsView;
const space = (id: string, phase?: "closed"): SpaceSummary => ({ id, name: id, brief: "", apps: [], hue: 1, created: "", updated: "", counts: { episodes: 0, facts: 0 }, ...(phase ? { phase } : {}) });

function Detail() {
  return <>{useDataItem().detail?.()}</>;
}

beforeEach(() => {
  vi.mocked(api.usageSettings).mockResolvedValue([{ key: "projects_max", label: "", kind: "number", value: 100, min: 10, max: 500 }]);
  vi.mocked(api.setUsageSetting).mockResolvedValue([]);
  vi.mocked(api.settings).mockResolvedValue(view(20));
});

afterEach(() => {
  cleanup();
  resetMain();
  vi.resetAllMocks();
});

describe("projects open at once", () => {
  it("says how many are open, closed ones apart, and takes a new limit within the daemon's range", async () => {
    useMain.setState({ settings: view(100), spaces: [space("a"), space("b"), space("c", "closed")] });
    await act(async () => void render(<Detail />));
    expect(screen.getByText("2 open now, 100 at most.")).toBeTruthy();
    const box = screen.getByRole("spinbutton", { name: "Your limit (10 to 500)" });
    const set = screen.getAllByRole("button", { name: "Set" }).at(-1) as HTMLButtonElement;
    fireEvent.change(box, { target: { value: "5" } });
    expect(set.disabled).toBe(true);
    fireEvent.change(box, { target: { value: "20" } });
    await act(async () => void fireEvent.click(set));
    expect(api.setUsageSetting).toHaveBeenCalledWith("projects_max", 20);
    expect(screen.getByText("2 open now, 20 at most.")).toBeTruthy();
  });
});
