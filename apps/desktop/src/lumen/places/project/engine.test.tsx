// A project's own engine and model, chosen on its page (ADR 0032 as amended, ADR NEXT-u).
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { EngineOption, SettingsView, SpaceSummary } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { resetMain, useMain } from "../../../main/store";
import { useEnginePanel } from "./Engine";

vi.mock("../../../lib/api");

const option = (id: EngineOption["id"], over: Partial<EngineOption> = {}) => ({ id, readiness: "ready", provider: "", version: 1, destination: "cloud", billing: "own_key", auth: "api_key", capabilities: [], hosts: [], ...over }) as EngineOption;
const settings = { engine: "claude_code", model: "claude-sonnet", source: "setting", engines: [option("claude_code"), option("claude_api"), option("openai_api", { readiness: "no_key", reason: "No OpenAI key is kept" })] } as unknown as SettingsView;
const space = (over: Partial<SpaceSummary> = {}) => ({ id: "spc_a", name: "Songs", brief: "", apps: [], hue: 1, created: "", updated: "", counts: { episodes: 0, facts: 0 }, ...over }) as SpaceSummary;

function Panel({ project }: { project: SpaceSummary }) {
  return <>{useEnginePanel(project).body}</>;
}
const show = (project = space()) => act(async () => void render(<Panel project={project} />));
const runsOn = () => screen.getByLabelText("This project runs on") as HTMLSelectElement;
const choose = (id: string) => act(async () => void fireEvent.change(runsOn(), { target: { value: id } }));
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

beforeEach(() => {
  resetMain();
  useMain.setState({ settings, loadSpaces: vi.fn(async () => undefined) });
  vi.mocked(api.engineModels).mockResolvedValue({ engine: "claude_api", source: "provider", models: [{ id: "claude-sonnet", label: "Sonnet", default: true }, { id: "claude-opus", label: "Opus" }] });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("a project's engine", () => {
  it("says what it runs on, and offers nothing to save until something changes", async () => {
    await show();
    expect(document.body.textContent).toContain("Runs on Claude Code, claude-sonnet, as Settings has it.");
    expect(screen.queryByRole("button")).toBeNull();
    expect([...runsOn().options].find((o) => o.value === "openai_api")!.disabled).toBe(true);
  });

  it("keeps an engine and a model of its own", async () => {
    await show();
    await choose("claude_api");
    await act(async () => void fireEvent.change(screen.getByLabelText("Model"), { target: { value: "claude-opus" } }));
    await press("Use it here");
    expect(api.setSpaceEngine).toHaveBeenCalledWith("spc_a", { engine: "claude_api", model: "claude-opus" });
    expect(useMain.getState().loadSpaces).toHaveBeenCalled();
  });

  it("goes back to what Settings has", async () => {
    await show(space({ engine: "claude_api", model: "claude-opus" }));
    expect(document.body.textContent).toContain("Runs on Claude API, claude-opus, chosen for this project.");
    expect(screen.queryByRole("button")).toBeNull();
    await choose("");
    await press("Use it here");
    expect(api.clearSpaceEngine).toHaveBeenCalledWith("spc_a", undefined);
  });

  it("switches over a replay hold only when asked to", async () => {
    vi.mocked(api.setSpaceEngine).mockRejectedValueOnce(new DaemonError(409, "switch_held", "It replays first."));
    await show();
    await choose("claude_api");
    await press("Use it here");
    expect(screen.getByRole("alert").textContent).toBe("It replays first.");
    await press("Switch anyway");
    expect(api.setSpaceEngine).toHaveBeenLastCalledWith("spc_a", { engine: "claude_api", override: true });
  });
});
