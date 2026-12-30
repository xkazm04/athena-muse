// A project on two computers in its work view (ADR 0206): its folder here, named later; the other computer's runs by day, to
// read alone; and a goal one of them holds.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AgentRuns, Roadmap } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { panel } from "../../testing/hands";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { space } from "../places/testing/spaces";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { heldElsewhere } from "../openwork/model";
import { LAPTOP, onBoth, RUN, STUDIO } from "./fixtures";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/notify");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

let plan: Roadmap;
const there = (over: Partial<typeof RUN> = {}) => ({ device: LAPTOP.device, device_name: "Laptop", run: { ...RUN, ...over } });
async function open(runs: Partial<AgentRuns> = {}, over: Partial<Roadmap> = {}) {
  plan = {
    priorities: [{ id: "pri_a", title: "Take an order" }],
    goals: [{ id: "goal_1", priority: "pri_a", title: "Keep the basket", done_when: "It survives.", status: "queued" }],
    autonomy: "approves",
    containment: "sandbox",
    agents: ["claude_code"],
    checks: [],
    setup: [],
    unsandboxed_agreed: false,
    folder: "C:/code/relay",
    simulated: false,
    ...over,
  };
  vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], ...runs });
  await openShell("#p/spc_a/use", { spaces: [space({ life: "open" })], active: "spc_a" });
  await waitFor(() => screen.getByRole("button", { name: /^Keep the basket/ }));
}

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.roadmap).mockImplementation(async () => plan);
  vi.mocked(api.versions).mockResolvedValue({ versions: [], left_out: [] });
  vi.mocked(api.usage).mockResolvedValue({ plans: [], keys: [], holding: [] });
  vi.mocked(api.usageSettings).mockResolvedValue([]);
  vi.mocked(api.both).mockResolvedValue(onBoth());
  vi.mocked(api.bothOffers).mockResolvedValue({ offers: [] });
});
tidy();

describe("its folder on this computer", () => {
  it("is told of another computer where several have the project", async () => {
    vi.mocked(api.both).mockResolvedValue(onBoth({ folder_missing: true, devices: [{ ...LAPTOP, state: "in_step" }, { ...STUDIO, state: "away" }] }));
    await open({}, { folder: undefined });
    expect(panel("Versions").textContent).toContain("a folder on another computer of yours");
  });

  it("is named where its versions would stand; a refusal stands there and what was typed stays", async () => {
    vi.mocked(api.both).mockResolvedValue(onBoth({ folder_missing: true }));
    await open({}, { folder: undefined });
    const box = panel("Versions");
    expect(box.textContent).toContain("This project has a folder on Laptop and none on this computer yet.");
    const path = within(box).getByRole<HTMLInputElement>("textbox", { name: "Full path of the folder" });
    const use = within(box).getByRole<HTMLButtonElement>("button", { name: "Use this folder" });
    expect(use.disabled).toBe(true);
    fireEvent.change(path, { target: { value: "D:/wrong" } });
    vi.mocked(api.nameBothFolder).mockRejectedValueOnce(new DaemonError(400, "bad_request", "No.", { code: "both.other_repo", values: {} }));
    await act(async () => void fireEvent.click(use));
    expect(within(box).getByRole("alert").textContent).toContain("That folder holds another project");
    expect(path.value).toBe("D:/wrong");
    fireEvent.change(path, { target: { value: "D:/relay" } });
    vi.mocked(api.nameBothFolder).mockImplementation(async () => {
      plan = { ...plan, folder: "D:/relay" };
      vi.mocked(api.both).mockResolvedValue(onBoth());
      return onBoth();
    });
    await act(async () => void fireEvent.click(use));
    expect(api.nameBothFolder).toHaveBeenLastCalledWith("spc_a", "D:/relay");
    expect(within(panel("Versions")).queryByRole("textbox")).toBeNull();
  });

  it.each([
    ["is only here", () => vi.mocked(api.both).mockResolvedValue(onBoth({ on: false, devices: [] }))],
    ["has a folder nowhere", () => vi.mocked(api.both).mockResolvedValue(onBoth())],
    ["stands on a daemon that does not know this", () => vi.mocked(api.both).mockRejectedValue(new DaemonError(404, "bad_request", "Not Found"))],
  ])("is not asked for where the project %s", async (_, given) => {
    given();
    await open({}, { folder: undefined });
    expect(within(panel("Versions")).queryByRole("textbox")).toBeNull();
  });
});

describe("the other computer's runs", () => {
  it("stand among this one's by day, with its name, and are there to read alone", async () => {
    const mine = { ...RUN, id: "run_here", goal: "goal_x", title: "Mine", status: "done" as const, started: "2026-12-30T10:00:00Z" };
    await open({
      runs: [mine],
      elsewhere: [there({ title: "Theirs", card: "card_9", status: "review" }), there({ id: "run_2", title: "Under way", started: "2026-12-28T10:00:00Z", merging: true })],
    });
    const runs = panel("Runs");
    expect(within(runs).getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual(["Dec 30", "Dec 29", "Dec 28"]);
    const rows = within(runs).getAllByRole("listitem");
    expect(rows.map((r) => r.querySelector(".ow-goal__t")!.textContent)).toEqual(["Mine", "Theirs", "Under way"]);
    expect(rows.map((r) => r.textContent!.includes("On Laptop"))).toEqual([false, true, true]);
    expect(rows[1]!.textContent).toContain("It waits for your signature on Laptop.");
    for (const row of rows.slice(1)) expect(within(row).queryByRole("button")).toBeNull();
  });

  it("leave the list as it was where there are none", async () => {
    await open({ runs: [{ ...RUN, status: "done" }] });
    expect(within(panel("Runs")).queryByRole("heading", { level: 4 })).toBeNull();
  });
});

describe("a goal a run there holds", () => {
  it.each([
    ["running", "Athena works on this on Laptop."],
    ["review", "Its result waits for your signature on Laptop."],
  ] as const)("says so while it is %s, and nothing is done with it here", async (status, words) => {
    await open({ elsewhere: [there({ status })] });
    const road = panel("Roadmap");
    expect(road.textContent).toContain(words);
    await act(async () => void fireEvent.click(within(road).getByRole("button", { name: /^Keep the basket/ })));
    expect(within(road).queryByRole("button", { name: "Run now" })).toBeNull();
    // that computer keeps its copy for itself now: it holds nothing
    vi.mocked(api.both).mockResolvedValue(onBoth({ devices: [{ ...LAPTOP, state: "ended" }] }));
    await act(async () => useMain.getState().handleEvent({ type: "both_changed", space_id: "spc_a" }));
    expect(road.textContent).not.toContain(words);
    expect(within(road).getByRole("button", { name: "Run now" })).toBeTruthy();
  });

  it("goes by the newest run of that computer", () => {
    expect(heldElsewhere([there({ status: "done" }), there({ status: "running" })]).size).toBe(0);
    expect(heldElsewhere([there()]).get("goal_1")).toEqual({ name: "Laptop", status: "running" });
  });
});
