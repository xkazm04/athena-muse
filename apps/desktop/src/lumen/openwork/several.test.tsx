// Several projects at once, all day (ADRs 0215, 0216): the consents a project asks for by themselves, goals she
// wrote, and what comes next where goals start by day too.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { PutsInView, Roadmap, SpaceSummary, UsageSetting } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { hold, panel } from "../../testing/hands";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { setLocale } from "../locale/t";
import { focusPanel, resetShell } from "../shell/state";
import { bare } from "./model";
import { numbers } from "./panels";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const project: SpaceSummary = { id: "spc_shop", name: "shop", brief: "", apps: [], hue: 210, created: "2026-12-01T10:00:00Z", updated: "2026-12-20T10:00:00Z", counts: { episodes: 0, facts: 0 }, life: "open" };
const plan: Roadmap = {
  priorities: [{ id: "pri_a", title: "Take an order" }],
  goals: [
    { id: "goal_1", priority: "pri_a", title: "Keep the basket", done_when: "It stays.", status: "queued" },
    { id: "goal_2", priority: "pri_a", title: "Show the tax", done_when: "It stands there.", status: "proposed", by_her: true },
  ],
  autonomy: "picks",
  containment: "sandbox",
  agents: ["codex", "claude_code"],
  checks: ["npm test"],
  setup: [],
  unsandboxed_agreed: false,
  folder: "C:/code/shop",
};
const SETTINGS: UsageSetting[] = [
  { key: "night_from_hour", label: "From", kind: "number", value: 22, min: 0, max: 23 },
  { key: "night_until_hour", label: "Until", kind: "number", value: 7, min: 0, max: 23 },
  { key: "night_max_runs", label: "Runs", kind: "number", value: 120, min: 1, max: 300 },
  { key: "refill_below", label: "Below", kind: "number", default: 3, min: 1, max: 20 },
];
const DAY: UsageSetting = { key: "runs_by_day", label: "By day", kind: "flag", value: true, default: false };
const offered: PutsInView = { branch: "main" };
const NO_SANDBOX: PutsInView = { ...offered, reason: "Agents work without a sandbox here.", reason_code: { code: "runs.word_no_sandbox", values: {} } };

let held: Roadmap;
let word: PutsInView;
async function open(over: Partial<Roadmap> = {}, settings = SETTINGS, space: Partial<SpaceSummary> = {}) {
  held = { ...plan, ...over };
  vi.mocked(api.usageSettings).mockResolvedValue(settings);
  await openShell("#p/spc_shop/use", { spaces: [{ ...project, ...space }], active: "spc_shop" });
  await waitFor(() => expect(panel("How she works").textContent).toContain("Containment"));
}
const how = () => act(async () => focusPanel("how"));
const consent = () => screen.queryByRole("group", { name: "Claude Code without a sandbox" });
const word_ = () => screen.getByRole("group", { name: "Finished work goes in by itself" });
const also = () => within(word_()).queryByRole<HTMLInputElement>("checkbox", { name: "also what is made without a sandbox" });
const refills = () => screen.getByRole<HTMLInputElement>("switch", { name: "She writes further goals herself" });
const moved = () => act(async () => useMain.setState((s) => ({ spaceRevs: { ...s.spaceRevs, spc_shop: (s.spaceRevs.spc_shop ?? 0) + 1 } })));
const letIn = () => within(word_()).getByRole<HTMLButtonElement>("button", { name: "Hold to let it go in" });
const ANYTHING = "can do anything on this computer that you can, approving its own work included";

beforeEach(() => {
  localStorage.clear();
  setLocale("en");
  resetShell();
  document.documentElement.setAttribute("data-motion", "calm");
  word = offered;
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.isNotBuilt).mockImplementation((e): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
  vi.mocked(api.roadmap).mockImplementation(async () => held);
  vi.mocked(api.changeRoadmap).mockReset().mockImplementation(async (_id, body) => (held = { ...held, ...body } as Roadmap));
  vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], tonight: { runs: ["goal_1"], proposes: [] } });
  vi.mocked(api.versions).mockResolvedValue({ versions: [], left_out: [] });
  vi.mocked(api.usage).mockResolvedValue({ plans: [], keys: [], holding: [] });
  vi.mocked(api.putsIn).mockImplementation(async () => word);
  vi.mocked(api.givePutsIn).mockReset().mockImplementation(async (_id, body) => (word = { ...offered, given: { since: "2026-12-30T10:00:00Z", branch: body.branch, push: body.push, today: 0, ...(body.open ? { open: true } : {}) } }));
});
tidy();

describe("Claude Code without a sandbox", () => {
  it("is allowed by a hold on what it means, and taken back with one press", async () => {
    await open();
    await how();
    expect(consent()!.textContent).toContain("They can do anything you can on this computer: read or change any of your files, and approve their own work.");
    expect(consent()!.textContent).toContain("Not allowed: Claude Code does not run here.");
    const button = within(consent()!).getByRole("button", { name: "Hold to allow it" });
    fireEvent.click(button);
    expect(api.changeRoadmap).not.toHaveBeenCalled(); // a press is no hold
    await hold(button);
    expect(api.changeRoadmap).toHaveBeenCalledExactlyOnceWith("spc_shop", { open_agents: true });
    expect(consent()!.textContent).toContain("Claude Code works without a sandbox here.");
    expect(panel("How she works").textContent).toContain("Sandbox, Claude Code without one");
    await act(async () => void fireEvent.click(within(consent()!).getByRole("button", { name: "Take it back" })));
    expect(api.changeRoadmap).toHaveBeenLastCalledWith("spc_shop", { open_agents: false });
    expect(within(consent()!).getByRole("button", { name: "Hold to allow it" })).toBeTruthy();
  });

  it("is not asked where Claude Code is no agent, where nothing is sandboxed, or in a closed project", async () => {
    await open({ agents: ["codex"] });
    await how();
    expect(consent()).toBeNull();
    held = { ...plan, containment: "none" };
    await moved();
    expect(consent()).toBeNull();
    expect(screen.getByRole("button", { name: "Hold to turn on" })).toBeTruthy(); // that project has its own one consent
  });

  it("offers nothing in a closed project", async () => {
    await open({}, SETTINGS, { phase: "closed" });
    await how();
    expect(consent()).toBeNull();
  });

  it("can still be taken back when Claude Code is no agent any more", async () => {
    await open({ agents: ["codex"], open_agents: true });
    await how();
    expect(within(consent()!).getByRole("button", { name: "Take it back" })).toBeTruthy();
    held = { ...plan, containment: "none", unsandboxed_agreed: false, open_agents: true };
    await moved();
    expect(consent()!.textContent).toContain("It counts again once the project works in a sandbox");
    expect(within(consent()!).getByRole("button", { name: "Take it back" })).toBeTruthy();
  });

  it("knows where an agent may work without one", () => {
    expect(bare(plan)).toBe(false);
    expect(bare({ ...plan, open_agents: true })).toBe(true);
    expect(bare({ ...plan, open_agents: true, agents: ["codex"] })).toBe(false);
    expect(bare({ ...plan, containment: "none", open_agents: true })).toBe(false);
    expect(bare({ ...plan, containment: "none", unsandboxed_agreed: true })).toBe(true);
  });
});

describe("the word for what is made without a sandbox", () => {
  it("is no choice where everything is made in one", async () => {
    await open();
    await how();
    expect(also()).toBeNull();
    await hold(letIn());
    expect(api.givePutsIn).toHaveBeenCalledExactlyOnceWith("spc_shop", { branch: "main", push: false });
  });

  it("comes unticked with what it means, and is given only when ticked", async () => {
    await open({ open_agents: true });
    await how();
    expect(also()!.checked).toBe(false);
    expect(word_().textContent).toContain(ANYTHING);
    await hold(letIn());
    expect(api.givePutsIn).toHaveBeenLastCalledWith("spc_shop", { branch: "main", push: false });
    expect(word_().textContent).toContain("What is made without a sandbox waits for you.");
    word = offered;
    await moved();
    fireEvent.click(also()!);
    await hold(letIn());
    expect(api.givePutsIn).toHaveBeenLastCalledWith("spc_shop", { branch: "main", push: false, open: true });
    expect(word_().textContent).toContain("What is made without a sandbox goes in too.");
    expect(word_().textContent).toContain(ANYTHING); // as long as the word stands
  });

  it("begins the hold again when it is ticked under it", async () => {
    await open({ open_agents: true });
    await how();
    document.documentElement.setAttribute("data-motion", "full");
    act(() => void fireEvent.pointerDown(letIn()));
    fireEvent.click(also()!);
    await act(async () => void (await new Promise((r) => setTimeout(r, 1300))));
    expect(api.givePutsIn).not.toHaveBeenCalled();
  });

  it("loses its tick when nothing may work without one any more", async () => {
    await open({ open_agents: true });
    await how();
    fireEvent.click(also()!);
    held = { ...plan };
    await moved();
    expect(also()).toBeNull();
    held = { ...plan, open_agents: true };
    await moved();
    expect(also()!.checked).toBe(false);
  });

  it("is the only way to give the word where nothing is sandboxed", async () => {
    word = NO_SANDBOX;
    await open({ containment: "none", unsandboxed_agreed: true });
    await how();
    expect(word_().textContent).toContain("Agents work without a sandbox here");
    expect(letIn().disabled).toBe(true);
    fireEvent.click(also()!);
    expect(word_().textContent).not.toContain("Agents work without a sandbox here");
    await hold(letIn());
    expect(api.givePutsIn).toHaveBeenCalledExactlyOnceWith("spc_shop", { branch: "main", push: false, open: true });
  });

  it("cannot be given while another reason stands", async () => {
    word = { ...offered, reason: "No test is named.", reason_code: { code: "runs.word_no_tests", values: {} } };
    await open({ open_agents: true });
    await how();
    expect(also()).toBeNull();
    expect(within(word_()).queryByRole("button")).toBeNull();
  });
});

describe("what the second reader holds", () => {
  const mends = () => screen.queryByRole<HTMLInputElement>("switch", { name: "She has it mended herself" });

  it("is mended on a yes of its own, asked only where finished work goes in by itself", async () => {
    await open();
    await how();
    expect(mends()).toBeNull();
    word = { ...offered, given: { since: "2027-01-01T08:00:00Z", branch: "main", push: false, today: 0 } };
    await moved();
    await act(async () => void fireEvent.click(mends()!));
    expect(api.changeRoadmap).toHaveBeenLastCalledWith("spc_shop", { mends: true });
  });

  it("can be taken back also without that", async () => {
    await open({ mends: true });
    await how();
    await act(async () => void fireEvent.click(mends()!));
    expect(api.changeRoadmap).toHaveBeenLastCalledWith("spc_shop", { mends: false });
  });
});

describe("further goals", () => {
  it("are one switch, with the number they begin at", async () => {
    await open();
    await how();
    expect(refills().checked).toBe(false);
    expect(panel("How she works").textContent).toContain("When fewer than 3 are left, she writes the next ones for your first priority.");
    await act(async () => void fireEvent.click(refills()));
    expect(api.changeRoadmap).toHaveBeenLastCalledWith("spc_shop", { refills: true });
    await act(async () => void fireEvent.click(refills()));
    expect(api.changeRoadmap).toHaveBeenLastCalledWith("spc_shop", { refills: false });
  });

  it("need that she picks, say so, and can be turned off without it", async () => {
    await open({ autonomy: "approves" });
    await how();
    expect(refills().disabled).toBe(true);
    expect(panel("How she works").textContent).toContain("It works only with “At night: Picks and runs”.");
    held = { ...plan, autonomy: "approves", refills: true };
    await moved();
    expect(refills().disabled).toBe(false);
  });

  it("say why none came", async () => {
    await open({ refills: true, draft_problem: "She finds nothing left to do for Take an order." });
    expect(within(panel("Roadmap")).getByText("She finds nothing left to do for Take an order.")).toBeTruthy();
  });

  it("say quietly which ones are hers, which are changed as any other", async () => {
    await open();
    const road = panel("Roadmap");
    expect(within(road).getAllByText("hers")).toHaveLength(1);
    await act(async () => void fireEvent.click(within(road).getByRole("button", { name: /Show the tax/ })));
    expect(road.textContent).toContain("She wrote this goal herself. You can change or drop it like any other.");
    await act(async () => void fireEvent.click(within(road).getByRole("button", { name: "Drop" })));
    expect(vi.mocked(api.changeRoadmap).mock.calls[0]![1].goals![1]).toMatchObject({ id: "goal_2", status: "dropped" });
  });
});

describe("a goal that is over", () => {
  const at = async (status: "done" | "dropped" | "queued", over: Partial<Roadmap> = {}) => {
    await open({ goals: plan.goals.map((g) => (g.id === "goal_1" ? { ...g, status } : g)), ...over });
    const roadmap = within(panel("Roadmap"));
    if (status === "done") await act(async () => void fireEvent.click(roadmap.getByRole("button", { name: "Done, 1" })));
    await act(async () => void fireEvent.click(roadmap.getByRole("button", { name: /Keep the basket/ })));
  };
  const off = () => within(panel("Roadmap")).queryByRole("button", { name: "Take off the list" });

  it.each(["done", "dropped"] as const)("is taken off the list when %s, and the others stay", async (status) => {
    await at(status);
    await act(async () => void fireEvent.click(off()!));
    expect(vi.mocked(api.changeRoadmap).mock.calls[0]![1].goals!.map((g) => g.id)).toEqual(["goal_2"]);
    expect(within(panel("Roadmap")).queryByText("Keep the basket")).toBeNull();
  });

  it("stays while a piece of it waits, or it is not over", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [{ id: "agrun_1", goal: "goal_1", agent: "codex", sandboxed: true, branch: "athena/x", status: "review", started: "2026-12-29T10:00:00Z", checks: [], card: "card_1" }] });
    await at("done");
    expect(off()).toBeNull();
  });

  it("is not offered for one that is queued", async () => {
    await at("queued");
    expect(off()).toBeNull();
  });

  it("says what a dropped one is good for where she writes further goals", async () => {
    await at("dropped", { refills: true });
    expect(panel("Roadmap").textContent).toContain("she does not write a goal like it again");
  });
});

describe("what comes next", () => {
  it("is Tonight as it comes", async () => {
    await open();
    expect(panel("Tonight").textContent).toContain("From 10:00 PM to 7:00 AM, at most 120 runs a night");
  });

  it("is Next where goals start by day too, and nothing in it speaks of a night", async () => {
    await open({}, [...SETTINGS, DAY]);
    await waitFor(() => expect(panel("Next").textContent).toContain("at most 120 runs a day for all your projects together. A day is counted from 10:00 PM."));
    expect(panel("Next").textContent).not.toMatch(/night/i);
    expect(panel("How she works").textContent).toContain("By herselfPicks and runs");
    await act(async () => focusPanel("tonight"));
    expect(screen.getByLabelText("Runs a day, all projects together")).toBeTruthy();
    expect(screen.queryByLabelText("Night work ends")).toBeNull();
  });

  it("tells of the last 24 hours, not of a night", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], tonight: { runs: [], proposes: [] }, last_night: { night: "2026-12-30", runs: [], problem: "All plans are full." } as never });
    await open({}, [...SETTINGS, DAY]);
    await waitFor(() => expect(panel("Runs").textContent).toContain("In these 24 hoursNothing started: All plans are full."));
    expect(panel("Runs").textContent).not.toContain("Last night");
  });

  it("offers a wide range in few steps, and always the number that is set", () => {
    const all = numbers(1, 300, 137);
    expect(all.slice(0, 24)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    expect(all).toEqual(expect.arrayContaining([60, 100, 137, 300]));
    expect(all.length).toBeLessThan(50);
    expect(numbers(1, 20, 3)).toHaveLength(20);
  });
});

it("reads in Arabic", async () => {
  await open({ open_agents: true }, [...SETTINGS, DAY]);
  await act(async () => setLocale("ar"));
  await how();
  expect(screen.getByRole("group", { name: "Claude Code دون بيئة معزولة" }).textContent).not.toMatch(/anything|Take/);
  expect(screen.getByRole("switch", { name: "تكتب أهدافًا أخرى بنفسها" })).toBeTruthy();
});
