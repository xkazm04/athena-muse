// An open-ended project (LIFECYCLE.md, 6): the work view's every state, the person's order by keyboard
// and by drag, the one consent held, the way in from the projects page, and the onboarding's fixed lines
// in the reader's language.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AgentRun, AppEvent, AwakeState, BuildUp, NightReport, Roadmap, SpaceSummary, StandingView, UsageSetting } from "../../lib/contract";
import { DaemonError, subscribe } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { setLocale, t } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell, useSheet } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { inOrder, moved } from "./model";
import { counted } from "../journey/rules";
import { useStanding } from "../standing/state";
import { AdoptReady, adoptItem, unsandboxedOn } from "./onboard";
import { wordedBuildUp } from "./words";
import { panel } from "../../testing/hands";
import { tidy } from "../../testing/tidy";
import { openShell } from "../../testing/shell";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const project: SpaceSummary = {
  id: "spc_shop",
  name: "shop",
  brief: "A small shop",
  apps: [],
  hue: 210,
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-20T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
  life: "open",
};
const roadmap = (over: Partial<Roadmap> = {}): Roadmap => ({
  priorities: [
    { id: "pri_a", title: "Take an order" },
    { id: "pri_b", title: "Count the stock" },
    { id: "pri_c", title: "Print the slip" },
  ],
  goals: [
    { id: "goal_1", priority: "pri_a", title: "Keep the basket", done_when: "It survives a reload.", status: "queued" },
    { id: "goal_2", priority: "pri_b", title: "Count after an order", done_when: "The count drops by one.", status: "proposed" },
  ],
  autonomy: "approves",
  containment: "none",
  agents: ["claude_code", "codex"],
  checks: ["npm test"],
  setup: [],
  unsandboxed_agreed: false,
  folder: "C:/code/shop",
  simulated: true,
  ...over,
});
const SETTINGS: UsageSetting[] = [
  { key: "night_from_hour", label: "From", kind: "number", value: 22, min: 0, max: 23 },
  { key: "night_until_hour", label: "Until", kind: "number", default: 7, min: 0, max: 23 },
  { key: "night_max_runs", label: "Runs", kind: "number", value: 3, min: 1, max: 20 },
  { key: "awake_before_h", label: "Awake", kind: "number", default: 4, min: 0, max: 12 },
  { key: "limit_stop_pct", label: "Stop", kind: "number", value: 75 },
];

let held: Roadmap;
const notBuilt = () => Promise.reject(new DaemonError(501, "not_built", "Not built yet"));

async function open(plan: Partial<Roadmap> = {}, space: Partial<SpaceSummary> = {}) {
  held = roadmap(plan);
  await openShell("#p/spc_shop/use", { spaces: [{ ...project, ...space }], active: "spc_shop" });
}

const priorities = () => [...panel("Roadmap").querySelectorAll(".ow-priority__t")].map((e) => e.textContent);

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  useStanding.setState({ view: null });
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.isNotBuilt).mockImplementation((e): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
  vi.mocked(api.roadmap).mockImplementation(async () => held);
  vi.mocked(api.changeRoadmap).mockImplementation(async (_id, body) => (held = { ...held, ...body } as Roadmap));
  vi.mocked(api.agentRuns).mockImplementation(notBuilt);
  vi.mocked(api.versions).mockResolvedValue({ versions: [], left_out: [] });
  vi.mocked(api.usage).mockResolvedValue({ plans: [], keys: [], holding: [] });
  vi.mocked(api.usageSettings).mockResolvedValue(SETTINGS);
});

tidy();

describe("the model", () => {
  it("moves an item, and leaves a list it would not change", () => {
    expect(moved(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    const same = ["a", "b"];
    expect(moved(same, 0, -1)).toBe(same);
  });

  it("orders goals by the priorities", () => {
    expect(inOrder(roadmap()).map((g) => g.id)).toEqual(["goal_1", "goal_2"]);
  });
});

describe("the work view", () => {
  it("shows the roadmap, tonight, what no version can do yet, and how she works", async () => {
    await open();
    await waitFor(() => expect(priorities()).toEqual(["Take an order", "Count the stock", "Print the slip"]));
    expect(within(panel("Tonight")).getByText("She proposes, you approve.")).toBeTruthy();
    expect(within(panel("Tonight")).getByText(/No run starts: unsandboxed runs are off/)).toBeTruthy();
    expect(within(panel("Runs")).getByText("Not available yet: this version cannot start agent runs.")).toBeTruthy();
    expect(within(panel("How she works")).getByText("Unsandboxed runs are off: no run starts.")).toBeTruthy();
    expect(screen.getByText("Simulated roadmap")).toBeTruthy();
  });

  it("approves what she proposes, with the button above the list so a short panel shows it", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], tonight: { runs: ["goal_1"], proposes: ["goal_2"] } });
    await open();
    const approve = await screen.findByRole("button", { name: "Approve it" });
    const proposed = within(panel("Tonight")).getByText("Count after an order");
    expect(approve.compareDocumentPosition(proposed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await act(async () => void fireEvent.click(approve));
    expect(vi.mocked(api.changeRoadmap).mock.calls[0]![1].goals!.map((g) => g.status)).toEqual(["queued", "queued"]);
  });

  it("reorders by the arrow keys on a priority's handle, and says where it went", async () => {
    await open();
    const grip = () => screen.getByRole("button", { name: /^Move Take an order/ });
    await waitFor(grip);
    await act(async () => void fireEvent.keyDown(grip(), { key: "ArrowDown" }));
    expect(priorities()).toEqual(["Count the stock", "Take an order", "Print the slip"]);
    expect(vi.mocked(api.changeRoadmap).mock.calls[0]![1].priorities!.map((p) => p.id)).toEqual(["pri_b", "pri_a", "pri_c"]);
    expect(screen.getByText("Take an order is now priority 2 of 3.")).toBeTruthy();
  });

  it("reorders by dragging the handle", async () => {
    await open();
    const grip = await screen.findByRole("button", { name: /^Move Take an order/ });
    // jsdom has no PointerEvent: a mouse event of the pointer's name, with its pointer's number
    const point = (target: EventTarget, type: string, clientY: number) =>
      act(async () => {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientY });
        Object.defineProperty(event, "pointerId", { value: 1 });
        target.dispatchEvent(event);
      });
    await point(grip, "pointerdown", 0);
    await point(window, "pointermove", 500);
    await point(window, "pointerup", 500);
    expect(vi.mocked(api.changeRoadmap).mock.calls[0]![1].priorities!.map((p) => p.id)).toEqual(["pri_b", "pri_c", "pri_a"]);
  });

  it("takes back a change the daemon refuses, and says why", async () => {
    vi.mocked(api.changeRoadmap).mockRejectedValue(new DaemonError(400, "bad_request", "The roadmap changed since you read it."));
    await open();
    const grip = await screen.findByRole("button", { name: /^Move Take an order/ });
    await act(async () => void fireEvent.keyDown(grip, { key: "ArrowDown" }));
    await waitFor(() => expect(priorities()[0]).toBe("Take an order"));
    expect(screen.getByRole("alert").textContent).toContain("The roadmap changed since you read it.");
  });

  it("opens a goal in place and adds one under a priority", async () => {
    await open();
    const goal = await screen.findByRole("button", { name: /Keep the basket/ });
    await act(async () => void fireEvent.click(goal));
    expect(within(panel("Roadmap")).getByText("It survives a reload.")).toBeTruthy();
    // no run can start yet, so none is offered
    expect(within(panel("Roadmap")).queryByRole("button", { name: "Run now" })).toBeNull();
    await act(async () => void fireEvent.click(within(panel("Roadmap")).getByRole("button", { name: "Not now" })));
    expect(held.goals[0]!.status).toBe("proposed");
    await act(async () => void fireEvent.click(within(panel("Roadmap")).getAllByRole("button", { name: "Add a goal" })[2]!));
    fireEvent.change(screen.getByRole("textbox", { name: "Goal" }), { target: { value: "Print it" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Done when" }), { target: { value: "A page comes out." } });
    await act(async () => void fireEvent.click(within(panel("Roadmap")).getByRole("button", { name: "Add" })));
    expect(held.goals[2]).toEqual({ id: "", priority: "pri_c", title: "Print it", done_when: "A page comes out.", status: "proposed" });
  });

  it("changes the setup where the checks are changed", async () => {
    await open();
    await act(async () => void fireEvent.click(await within(panel("How she works")).findByRole("button", { name: "Open How she works" })));
    const box = screen.getByRole("textbox", { name: "Add a setup command" });
    fireEvent.change(box, { target: { value: "uv sync" } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    expect(held.setup).toEqual(["uv sync"]);
    expect(held.checks).toEqual(["npm test"]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Remove uv sync" })));
    expect(held.setup).toEqual([]);
  });

  it("has no Develop step while it is worked on, and keeps it once delivered", async () => {
    await open();
    const steps = () => screen.getByRole("navigation", { name: t("stepper.label") }).textContent;
    expect(steps()).toContain(t("phase.use"));
    expect(steps()).not.toContain(t("phase.develop"));
    cleanup();
    await open({}, { phase: "delivered" });
    expect(steps()).toContain(t("phase.develop"));
  });

  it("says in Runs why no run starts, with the way to the consent", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [] });
    await open();
    const runs = panel("Runs");
    expect(runs.textContent).toContain(t("openwork.tonight.blocked"));
    expect(runs.textContent).not.toContain(t("openwork.runs.how"));
    await act(async () => void fireEvent.click(within(runs).getByRole("button", { name: t("openwork.off.turnOn") })));
    expect(screen.getByRole("button", { name: "Hold to turn on" })).toBeTruthy();
  });

  it("says how a goal gets to Run now while none is queued", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [] });
    const unqueued = roadmap().goals.map((g) => ({ ...g, status: "proposed" as const }));
    await open({ unsandboxed_agreed: true, goals: unqueued, folder: "C:/code/shop" });
    expect(panel("Runs").textContent).toContain(t("openwork.runs.how"));
    expect(panel("Runs").textContent).not.toContain(t("openwork.tonight.blocked"));
  });

  it("turns unsandboxed runs on only by a held button, with the consequence said beside it", async () => {
    await open();
    await act(async () => void fireEvent.click(await within(panel("How she works")).findByRole("button", { name: "Open How she works" })));
    expect(within(panel("How she works")).getByText(/run as you\. .*approve their own work/)).toBeTruthy();
    await act(async () => void fireEvent.keyDown(screen.getByRole("button", { name: "Hold to turn on" }), { key: "Enter" }));
    await waitFor(() => expect(api.changeRoadmap).toHaveBeenCalledWith("spc_shop", { unsandboxed_agreed: true }));
  });

  it("says that the project's own tests are its check, and turns them off and on", async () => {
    await open({ checks: [], own_tests: true });
    expect(panel("How she works").textContent).toContain("Its own tests, once it has some");
    await act(async () => void fireEvent.click(await within(panel("How she works")).findByRole("button", { name: "Open How she works" })));
    const checks = () => within(within(panel("How she works")).getByRole("group", { name: "Checks a run must pass" }));
    await act(async () => void fireEvent.click(checks().getByRole("button", { name: "Remove Its own tests, once it has some" })));
    expect(api.changeRoadmap).toHaveBeenLastCalledWith("spc_shop", { own_tests: false });
    expect(checks().getByText("None: you look at each piece.")).toBeTruthy();
    await act(async () => void fireEvent.click(checks().getByRole("button", { name: "Run the project's own tests" })));
    expect(api.changeRoadmap).toHaveBeenLastCalledWith("spc_shop", { own_tests: true });
    expect(checks().getByText("Its own tests, once it has some")).toBeTruthy();
  });

  it.each<[string, Partial<Roadmap>]>([
    ["names a check", { checks: ["npm test"] }],
    ["has no folder", { checks: [], folder: undefined }],
  ])("offers no own tests to a project that %s", async (_, plan) => {
    await open(plan);
    await act(async () => void fireEvent.click(await within(panel("How she works")).findByRole("button", { name: "Open How she works" })));
    const checks = within(within(panel("How she works")).getByRole("group", { name: "Checks a run must pass" }));
    expect(checks.getByRole("textbox", { name: "Add a command" })).toBeTruthy();
    expect(checks.queryByRole("button", { name: "Run the project's own tests" })).toBeNull();
  });

  it("lists runs, stops the one under way and runs a queued goal", async () => {
    const run: AgentRun = {
      id: "run_1",
      goal: "goal_1",
      agent: "claude_code",
      sandboxed: false,
      branch: "athena/keep-the-basket-1",
      started: "2026-12-20T22:05:00Z",
      status: "running",
      checks: [{ command: "npm test", ok: true }],
      changed: { files: 2, added: 14, removed: 3 },
    };
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [run] });
    vi.mocked(api.stopRun).mockResolvedValue({ run: { ...run, status: "stopped" } });
    vi.mocked(api.startRun).mockResolvedValue({ run });
    await open({ unsandboxed_agreed: true });
    const runs = await screen.findByRole("region", { name: "Runs" });
    await waitFor(() => expect(within(runs).getByText("Keep the basket")).toBeTruthy());
    expect(within(runs).getByText("No sandbox")).toBeTruthy();
    expect(within(runs).getByText("1 of 1 check passed")).toBeTruthy();
    await act(async () => void fireEvent.click(within(runs).getByRole("button", { name: "Stop" })));
    expect(api.stopRun).toHaveBeenCalledWith("run_1");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Keep the basket.*Queued/ })));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Run now" })));
    expect(api.startRun).toHaveBeenCalledWith("spc_shop", { goal: "goal_1" });
  });

  it("says why a run failed, above what the agent said about it", async () => {
    const run: AgentRun = {
      id: "run_2",
      goal: "goal_1",
      agent: "claude_code",
      sandboxed: false,
      branch: "athena/keep-the-basket-2",
      started: "2026-12-20T22:05:00Z",
      status: "failed",
      reason: "It changed nothing.",
      reason_code: { code: "runs.nothing_changed", values: {} },
      summary: "I added a line to the readme.",
      checks: [],
    };
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [run] });
    await open();
    const runs = await screen.findByRole("region", { name: "Runs" });
    await waitFor(() => expect(within(runs).getByText("It changed nothing.")).toBeTruthy());
  });

  it("names what was put back in the repository while a run worked", async () => {
    const run: AgentRun = { id: "run_r", goal: "goal_1", agent: "claude_code", sandboxed: false, branch: "athena/x", started: "2026-12-20T22:05:00Z", status: "review", checks: [], restored: ["core.hookspath", "hooks/pre-commit"] };
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [run] });
    await open();
    await waitFor(() => expect(panel("Runs").textContent).toContain("Athena put them back"));
    expect(panel("Runs").textContent).toContain("core.hookspath, hooks/pre-commit");
  });

  it("names the parts of a run that several agents did at once, and says nothing of it for one", async () => {
    const run: AgentRun = { id: "run_h", goal: "goal_1", agent: "codex", sandboxed: true, branch: "athena/x", started: "2026-12-20T22:05:00Z", status: "review", checks: [], hands: ["The readme", "The guide"] };
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [run, { ...run, id: "run_1", hands: undefined }] });
    await open();
    await waitFor(() => expect(panel("Runs").querySelectorAll("li").length).toBe(2));
    const [several, one] = [...panel("Runs").querySelectorAll("li")].map((li) => li.textContent);
    expect(several).toContain("then one went over the whole: The readme, The guide");
    expect(one).not.toContain("Several agents");
  });

  it("does not count a check that ran no test, and names the tests a run deleted", async () => {
    const run: AgentRun = {
      id: "run_t",
      goal: "goal_1",
      agent: "claude_code",
      sandboxed: true,
      branch: "athena/x",
      started: "2026-12-20T22:05:00Z",
      status: "review",
      checks: [
        { command: "npm test", ok: true, tests: false },
        { command: "npm run lint", ok: true },
      ],
      tests_gone: ["app.test.js", "tests/b.js"],
    };
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [run, { ...run, id: "run_u", checks: [run.checks[0]!], tests_gone: undefined }] });
    await open();
    await waitFor(() => expect(panel("Runs").querySelectorAll("li").length).toBe(2));
    const [mixed, bare] = [...panel("Runs").querySelectorAll("li")].map((li) => li.textContent);
    expect(mixed).toContain("1 of 1 check passed · No test ran in npm test");
    expect(mixed).toContain("Test files it deleted: app.test.js, tests/b.js");
    expect(bare).toContain("No test ran in npm test");
    expect(bare).not.toMatch(/passed|No checks ran|deleted/);
  });

  it("shows what a failed command printed, folded and as plain text, and when its check failed before", async () => {
    const run: AgentRun = {
      id: "run_4",
      goal: "goal_1",
      agent: "claude_code",
      sandboxed: false,
      branch: "athena/keep-the-basket-4",
      started: "2026-12-20T22:05:00Z",
      status: "failed",
      setup: [{ command: "npm ci", ok: true }],
      checks: [
        { command: "npm test", ok: false, tail: "<img src=x onerror=alert(1)>\n**not** markup", already: true },
        { command: "npm run lint", ok: false, tail: "1 problem", already: false },
        { command: "npm run types", ok: false },
      ],
    };
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [run] });
    await open();
    const runs = panel("Runs");
    await waitFor(() => expect(runs.querySelectorAll(".ow-failed details").length).toBe(2));
    const [first] = runs.querySelectorAll<HTMLDetailsElement>(".ow-failed details");
    expect(first!.open).toBe(false);
    expect(first!.querySelector("summary")!.textContent).toContain("npm test");
    expect(first!.textContent).toContain(t("openwork.runs.output"));
    const pre = first!.querySelector("pre")!;
    expect(pre.textContent).toBe("<img src=x onerror=alert(1)>\n**not** markup");
    expect(pre.querySelector("*")).toBeNull();
    expect(pre.tabIndex).toBe(0);
    Object.defineProperty(pre, "scrollHeight", { value: 700 });
    fireEvent(first!, new Event("toggle"));
    expect(pre.scrollTop).toBe(700); // its end is where a program says what went wrong
    expect(within(runs).getByText(/failed before the agent started/).textContent).toContain("npm test");
    expect(within(runs).queryAllByText(/failed before the agent started/)).toHaveLength(1);

    // the run's reason says it already: it is not said twice
    cleanup();
    const reason = "A check did not pass, and it did not pass before the agent started either: npm test";
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [{ ...run, reason, reason_code: { code: "runs.check_failed_before", values: { command: "npm test" } } }] });
    await open();
    await waitFor(() => expect(within(panel("Runs")).getAllByText(/before the agent started/)).toHaveLength(1));
  });

  it("keeps the commit Athena made, the branch and the lines under Details", async () => {
    const run: AgentRun = {
      id: "run_3",
      goal: "goal_1",
      agent: "claude_code",
      sandboxed: false,
      branch: "athena/keep-the-basket-3",
      started: "2026-12-20T22:05:00Z",
      status: "review",
      committed: "5f3405a",
      summary: "Nothing is committed.",
      checks: [{ command: "npm test", ok: true }],
    };
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [run] });
    await open();
    const runs = await screen.findByRole("region", { name: "Runs" });
    const theirs = await within(runs).findByText(/Nothing is committed/);
    expect(theirs.closest("blockquote")!.previousElementSibling!.textContent).toBe("Claude Code wrote this. Nobody has checked that it is so.");
    const row = theirs.closest("li")!;
    const details = row.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(details.textContent).toContain("5f3405a");
    expect(details.textContent).toContain("athena/keep-the-basket-3");
    details.remove();
    expect(row.textContent).not.toMatch(/athena\/|5f3405a/);
  });

  it("says what is left of a watched plan and the line she stops at", async () => {
    vi.mocked(api.usage).mockResolvedValue({
      plans: [{ source: "plan:codex", engine: "codex", label: "Codex plan", state: "ok", watched: true, active: true, windows: [{ id: "week", label: "Week", state: "ok", read_at: "2026-12-20T10:00:00Z", used_pct: 81, pace: "unknown" }] }],
      keys: [],
      holding: [],
    });
    await open();
    const plans = await screen.findByRole("region", { name: "Your plans" });
    await waitFor(() => expect(within(plans).getByText("81% used")).toBeTruthy());
    expect(within(plans).getByText("Past 75% used she starts no run.")).toBeTruthy();
    expect(plans.querySelector(".ow-meter[data-near]")).toBeTruthy();
  });

  it("waits, then refuses with a retry", async () => {
    vi.mocked(api.roadmap).mockRejectedValueOnce(new DaemonError(500, "engine_unavailable", "The database is busy"));
    await open();
    await waitFor(() => expect(within(panel("Roadmap")).getByRole("alert").textContent).toContain("The database is busy"));
    await act(async () => void fireEvent.click(within(panel("Roadmap")).getByRole("button", { name: "Try again" })));
    await waitFor(() => expect(priorities().length).toBe(3));
  });

  it("says an empty roadmap and still takes a first priority", async () => {
    await open({ priorities: [], goals: [] });
    await waitFor(() => expect(within(panel("Roadmap")).getByText(/No priorities yet/)).toBeTruthy());
    expect(within(panel("Roadmap")).getByRole("button", { name: "Add a priority" })).toBeTruthy();
  });

  it("counts no goal that was dropped, as the project's head does", async () => {
    const goal = (id: string, status: Roadmap["goals"][number]["status"]) => ({ id, priority: "pri_a", title: id, done_when: "It is there.", status });
    await open({ goals: [goal("goal_1", "done"), goal("goal_2", "queued"), goal("goal_3", "dropped")] });
    await waitFor(() => expect(panel("Roadmap").textContent).toContain("1 of 2 done"));
    expect(panel("Roadmap").textContent).toContain("2 goals");
    expect(within(panel("Roadmap")).getByText("goal_3")).toBeTruthy(); // it stays in sight, to take up again
  });

  it("is read only once the project is closed", async () => {
    await open({}, { phase: "closed" });
    await waitFor(() => expect(priorities().length).toBe(3));
    expect(screen.getByText("Closed: read only")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Move / })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add a priority" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve it" })).toBeNull();
  });
});

describe("tonight and last night", () => {
  const run = (over: Partial<AgentRun>): AgentRun => ({
    id: "run_n",
    goal: "goal_1",
    agent: "claude_code",
    sandboxed: false,
    branch: "athena/keep-the-basket-n",
    started: "2026-12-20T22:05:00Z",
    status: "review",
    checks: [],
    night: "2026-12-20",
    ...over,
  });

  it("draws only what the daemon says of tonight, whatever the roadmap holds", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], tonight: { runs: ["goal_2", "gone"], proposes: [] } });
    await open({ autonomy: "picks" });
    const night = panel("Tonight");
    await waitFor(() => expect(within(night).getByText("Count after an order")).toBeTruthy());
    expect(within(night).queryByText("Keep the basket")).toBeNull();
    expect(night.textContent).toContain("at most 3 runs a night for all your projects together");
  });

  it("asks again after the person changes the roadmap", async () => {
    vi.mocked(api.agentRuns).mockResolvedValueOnce({ runs: [], tonight: { runs: ["goal_1"], proposes: ["goal_2"] } });
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], tonight: { runs: ["goal_1", "goal_2"], proposes: [] } });
    await open();
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: "Approve it" })));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Approve it" })).toBeNull());
    expect(within(panel("Tonight")).getByText("Count after an order")).toBeTruthy();
  });

  it("changes the night's hours and number where they are shown, within the settings' ranges", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], tonight: { runs: [], proposes: [] } });
    vi.mocked(api.setUsageSetting).mockResolvedValue(SETTINGS);
    await open();
    await act(async () => void fireEvent.click(await within(panel("Tonight")).findByRole("button", { name: "Change" })));
    const runs = screen.getByRole<HTMLSelectElement>("combobox", { name: "Runs a night, all projects together" });
    expect([runs.options.length, runs.options[0]!.value, runs.value]).toEqual([20, "1", "3"]);
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Night work ends" }).value).toBe("7");
    const reads = vi.mocked(api.usageSettings).mock.calls.length;
    await act(async () => void fireEvent.change(runs, { target: { value: "5" } }));
    expect(api.setUsageSetting).toHaveBeenCalledWith("night_max_runs", 5);
    await waitFor(() => expect(vi.mocked(api.usageSettings).mock.calls.length).toBeGreaterThan(reads));
  });

  it("says no hours it has not read", async () => {
    vi.mocked(api.usageSettings).mockReturnValue(new Promise(() => undefined));
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], tonight: { runs: ["goal_1"], proposes: [] } });
    await open();
    await waitFor(() => expect(within(panel("Tonight")).getByText("Keep the basket")).toBeTruthy());
    expect(panel("Tonight").textContent).not.toContain("a night for all");
  });

  it("says above the runs what came of last night, and which runs started by themselves", async () => {
    const runs = [run({}), run({ id: "run_f", goal: "goal_2", status: "failed" }), run({ id: "run_day", night: undefined, status: "done" })];
    vi.mocked(api.agentRuns).mockResolvedValue({ runs, last_night: { night: "2026-12-20", runs: ["run_n", "run_f"] } });
    await open();
    const box = panel("Runs");
    await waitFor(() => expect(within(box).getByText("2 runs · 1 waits for your signature · 1 failed")).toBeTruthy());
    const night = box.querySelector(".ow-night")!;
    expect(night.compareDocumentPosition(box.querySelector(".ow-runs")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.textContent!.match(/Started by itself/g)).toHaveLength(2);
  });

  it("tells a swarm's chapters apart by their own names, since they share one goal", async () => {
    const one = run({ id: "run_1", swarm: "swm_1", title: "Search the shelf", night: undefined });
    const two = run({ id: "run_2", swarm: "swm_1", title: "Report on it", night: undefined, builds_on: ["run_1"] });
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [two, one] });
    await open();
    await waitFor(() => expect([...panel("Runs").querySelectorAll(".ow-goal__t")].map((e) => e.textContent)).toEqual(["Report on it", "Search the shelf"]));
    expect(panel("Runs").textContent).not.toContain("Keep the basket");
  });

  it("says before bed what would stop tonight, and says the missing consent once", async () => {
    const tonight = { runs: ["goal_1"], proposes: [], problem: "No coding agent is chosen for this project.", problem_code: { code: "runs.no_agent", values: {} } };
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], tonight });
    await open({ unsandboxed_agreed: true });
    await waitFor(() => expect(panel("Tonight").textContent).toContain("None of this will start as things stand: No coding agent is chosen"));
    cleanup();
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], tonight: { ...tonight, problem: "An agent would run without a sandbox, and you have not agreed to that.", problem_code: { code: "runs.not_agreed", values: {} } } });
    await open();
    await waitFor(() => expect(within(panel("Tonight")).getByText("Keep the basket")).toBeTruthy());
    expect(panel("Tonight").textContent).not.toContain("as things stand");
  });

  it("says why an agent takes no more runs tonight, beside the run that broke", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({
      runs: [run({ status: "failed" })],
      last_night: { night: "2026-12-20", runs: ["run_n"], problem: "Claude Code stopped with an error: Not logged in", problem_code: { code: "runs.agent_failed", values: { agent: "Claude Code", why: "Not logged in" } } },
    });
    await open();
    await waitFor(() => expect(panel("Runs").textContent).toContain("No more runs with that agent tonight: "));
    expect(panel("Runs").textContent).not.toContain("did not start");
  });

  it("says why nothing started, in the reader's words", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({
      runs: [],
      last_night: { night: "2026-12-20", runs: [], problem: "An agent would run without a sandbox, and you have not agreed to that.", problem_code: { code: "runs.not_agreed", values: {} } },
    });
    await open({ unsandboxed_agreed: true });
    await waitFor(() => expect(panel("Runs").textContent).toContain("Nothing started: "));
    expect(panel("Runs").textContent).toContain("you have not agreed to that");
  });
});

describe("a night the computer may sleep through", () => {
  const standing = (awake: Partial<AwakeState> = {}): StandingView => ({
    active: 0,
    night: 1,
    backstop: { available: true, registered: false },
    awake: { available: true, plugged: true, held: false, ...awake },
  });
  const OFFER = "Keeping the computer awake";
  const change = async () => act(async () => void fireEvent.click(await within(panel("Tonight")).findByRole("button", { name: "Change" })));
  const KEPT = "Kept awake before the night, for";

  beforeEach(() => vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], tonight: { runs: ["goal_1"], proposes: [] } }));

  it("asks once whether she may keep it awake, before it asks about the Task Scheduler", async () => {
    vi.mocked(api.standing).mockResolvedValue(standing());
    vi.mocked(api.answerAwake).mockResolvedValue(standing({ answer: "yes" }));
    await open({ unsandboxed_agreed: true });
    const offer = await screen.findByRole("region", { name: OFFER });
    expect(offer.textContent).toContain("leave it plugged in with the lid open");
    expect(screen.queryByRole("region", { name: "Running after you quit" })).toBeNull();
    await act(async () => void fireEvent.click(within(offer).getByRole("button", { name: "Keep it awake while she works" })));
    expect(api.answerAwake).toHaveBeenCalledWith(true);
    expect(screen.queryByRole("region", { name: OFFER })).toBeNull();
    expect(screen.getByRole("region", { name: "Running after you quit" })).toBeTruthy();
  });

  it("asks nothing where she cannot, or with no night work to ask it for", async () => {
    vi.mocked(api.standing).mockResolvedValue({ ...standing(), night: 0 });
    await open();
    await waitFor(() => expect(useStanding.getState().view).toBeTruthy());
    expect(screen.queryByRole("region", { name: OFFER })).toBeNull();
    act(() => useStanding.setState({ view: standing({ available: false }) }));
    expect(screen.queryByRole("region", { name: OFFER })).toBeNull();
  });

  it("says where it stands beside the night's hours, with a way back", async () => {
    vi.mocked(api.standing).mockResolvedValue(standing({ answer: "yes", held: true }));
    vi.mocked(api.answerAwake).mockResolvedValue(standing({ answer: "no" }));
    await open();
    await change();
    expect(panel("Tonight").textContent).toContain("as long as it is plugged in. It is kept awake now.");
    const before = screen.getByRole<HTMLSelectElement>("combobox", { name: KEPT });
    expect([before.value, before.selectedOptions[0]!.textContent, before.options.length]).toEqual(["4", "4 hours", 13]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Let it sleep" })));
    expect(api.answerAwake).toHaveBeenCalledWith(false);
    expect(panel("Tonight").textContent).toContain("her work stops with it");
    expect(screen.queryByRole("combobox", { name: KEPT })).toBeNull();
  });

  it("reads again when she hears that it changed: held or let go, or answered in a chat", async () => {
    const heard: ((e: AppEvent) => void)[] = [];
    vi.mocked(subscribe).mockImplementation((on) => {
      heard.push(on as (e: AppEvent) => void);
      return () => undefined;
    });
    vi.mocked(api.standing).mockResolvedValue(standing());
    await open({ unsandboxed_agreed: true });
    expect(await screen.findByRole("region", { name: OFFER })).toBeTruthy();
    vi.mocked(api.standing).mockResolvedValue(standing({ answer: "yes", held: true }));
    await act(async () => heard.forEach((on) => on({ type: "standing_changed" })));
    expect(screen.queryByRole("region", { name: OFFER })).toBeNull();
    await change();
    expect(panel("Tonight").textContent).toContain("It is kept awake now.");
    vi.mocked(api.standing).mockResolvedValue(standing({ answer: "yes" }));
    await act(async () => heard.forEach((on) => on({ type: "standing_changed" })));
    expect(panel("Tonight").textContent).not.toContain("It is kept awake now.");
  });

  it("warns before bed while it runs on battery, until it is plugged in", async () => {
    vi.mocked(api.standing).mockResolvedValue(standing({ answer: "yes", plugged: false }));
    await open({ unsandboxed_agreed: true });
    await waitFor(() => expect(panel("Tonight").textContent).toContain("Plug it in for the night."));
    vi.mocked(api.standing).mockResolvedValue(standing({ answer: "yes" }));
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(panel("Tonight").textContent).not.toContain("Plug it in");
    act(() => useStanding.setState({ view: standing({ answer: "no", plugged: false }) }));
    expect(panel("Tonight").textContent).not.toContain("Plug it in"); // it sleeps as the person wants it to
  });

  const at = (hour: number, minute: number, day = 21) => new Date(2026, 11, day, hour, minute).toISOString();
  const morning = async (report: Omit<NightReport, "night">, runs: AgentRun[] = []) => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs, last_night: { night: "2026-12-20", ...report } });
    await open();
    await waitFor(() => expect(panel("Runs").querySelector(".ow-night")).toBeTruthy());
    return [...panel("Runs").querySelectorAll(".ow-night p")].map((p) => p.textContent);
  };

  it("says in the morning how much of the night there was", async () => {
    const ran: AgentRun = { id: "run_n", goal: "goal_1", agent: "claude_code", sandboxed: false, branch: "b", started: at(22, 5, 20), status: "review", checks: [] };
    const gaps: NightReport["gaps"] = [
      { since: at(23, 0, 20), until: at(23, 30, 20), why: "slept" },
      { since: at(4, 58), until: at(7, 33), why: "slept" },
    ];
    expect(await morning({ runs: ["run_n"], gaps, lost_min: 152, night_min: 540 }, [ran])).toEqual([
      "1 run · 1 waits for your signature",
      "The computer slept 2 times, the longest from 04:58 AM to 07:33 AM. That left 6 hr 28 min of the night's 9 hr.",
    ]);
  });

  it.each([
    ["put", "The computer slept from 11:10 PM to 06:40 AM because somebody put it to sleep."],
    ["screen", "The computer slept from 11:10 PM to 06:40 AM although she was keeping it awake, because a program such as a screen saver switched the screen off."],
    ["kept", "The computer slept from 11:10 PM to 06:40 AM although she was keeping it awake. She could not tell why."],
  ] as const)("says what put the computer to sleep, as far as she knows (%s)", async (why, words) => {
    const gaps: NightReport["gaps"] = [{ since: at(23, 10, 20), until: at(6, 40), why }];
    expect(await morning({ runs: [], gaps, lost_min: 450, night_min: 540 })).toEqual([`Nothing started: ${words}`, "That left 1 hr 30 min of the night's 9 hr."]);
  });

  it("names the sleep as the reason when nothing started for it", async () => {
    const gaps: NightReport["gaps"] = [{ since: at(20, 0, 18), until: at(8, 0), why: "stopped" }];
    expect(await morning({ runs: [], gaps, lost_min: 540, night_min: 540 })).toEqual([
      "Nothing started: Athena was not running from Dec 18, 2026, 8:00 PM to Dec 21, 2026, 8:00 AM.",
    ]);
  });
});

describe("a goal whose run waits for the signature", () => {
  const waiting: AgentRun = {
    id: "run_w",
    goal: "goal_1",
    agent: "claude_code",
    sandboxed: false,
    branch: "athena/keep-the-basket-w",
    started: "2026-12-20T22:05:00Z",
    status: "review",
    card: "card_w",
    checks: [{ command: "npm test", ok: true }],
  };
  const goals = (status: Roadmap["goals"][number]["status"]) => roadmap().goals.map((g) => (g.id === "goal_1" ? { ...g, status } : g));
  const openGoal = async () => {
    await act(async () => void fireEvent.click(await within(panel("Roadmap")).findByRole("button", { name: /Keep the basket/ })));
    return panel("Roadmap").querySelector<HTMLElement>(".ow-goal[data-open]")!;
  };
  /** What an open goal offers, its own head aside. */
  const buttons = (row: HTMLElement) => [...row.querySelectorAll(".ow-goal__body button")].map((b) => b.textContent);

  // "queued" is what an installation from before the daemon refused it may hold
  it.each(["review", "queued"] as const)("offers the merge and none of the acts the daemon refuses (%s)", async (status) => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [waiting] });
    await open({ goals: goals(status), unsandboxed_agreed: true });
    const row = await openGoal();
    await waitFor(() => expect(buttons(row)).toEqual(["Open the finished piece"]));
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Open the finished piece" })));
    expect(useSheet.getState()).toMatchObject({ open: true, at: "card_w" });
    expect(api.changeRoadmap).not.toHaveBeenCalled();
  });

  it("looks again until the card is there that a finished run is signed with, and then no more", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(api.agentRuns).mockResolvedValue({ runs: [{ ...waiting, card: undefined }] });
      await open({ goals: goals("review"), unsandboxed_agreed: true });
      const row = await openGoal();
      await waitFor(() => expect(panel("Runs").textContent).toContain("To review"));
      expect(buttons(row)).toEqual([]);
      vi.mocked(api.agentRuns).mockResolvedValue({ runs: [waiting] });
      await act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
      expect(buttons(row)).toEqual(["Open the finished piece"]);
      vi.mocked(api.agentRuns).mockClear();
      await act(async () => void (await vi.advanceTimersByTimeAsync(20000)));
      expect(api.agentRuns).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers to go on from kept work or to start over, and sends which", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [{ ...waiting, status: "failed", card: undefined, kept: true }] });
    await open({ goals: goals("failed") });
    const row = await openGoal();
    await waitFor(() => expect(buttons(row)).toEqual(["Continue", "Start over", "Mark done", "Drop"]));
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Continue" })));
    expect(vi.mocked(api.changeRoadmap).mock.calls[0]![1].goals![0]).toMatchObject({ id: "goal_1", status: "queued", continues: "run_w" });
    expect(row.textContent).toContain("goes on from the earlier work");
  });

  it("starts over without the earlier run, and a run says it went on from one", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [{ ...waiting, status: "failed", card: undefined, kept: true, continues: "run_0" }] });
    await open({ goals: goals("failed") });
    await waitFor(() => expect(panel("Runs").textContent).toContain("Went on from an earlier run"));
    const row = await openGoal();
    await act(async () => void fireEvent.click(await within(row).findByRole("button", { name: "Start over" })));
    expect(vi.mocked(api.changeRoadmap).mock.calls[0]![1].goals![0]).not.toHaveProperty("continues");
  });

  it("says a signed merge is being checked, with what, and a Stop", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [{ ...waiting, merging: true }] });
    vi.mocked(api.stopRun).mockResolvedValue({ run: waiting });
    await open({ goals: goals("review") });
    const box = panel("Runs");
    await waitFor(() => expect(box.textContent).toContain("so the two are tried together first: "));
    expect(box.textContent).toContain("npm test");
    expect(within(box).queryByRole("button", { name: "Open the finished piece" })).toBeNull();
    await act(async () => void fireEvent.click(within(box).getByRole("button", { name: "Stop" })));
    expect(api.stopRun).toHaveBeenCalledWith("run_w");
  });

  it("shows what failed on the merged result, its last lines as the command's own", async () => {
    const merged_checks = [{ command: "npm test", ok: false, already: false, tail: "2 tests failed" }];
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [{ ...waiting, merged_checks }] });
    await open({ goals: goals("review") });
    const box = panel("Runs");
    await waitFor(() => expect(box.textContent).toContain("did not pass on your version with this piece in it"));
    expect(box.querySelector("pre")!.textContent).toBe("2 tests failed");
    expect(within(box).getByRole("button", { name: "Open the finished piece" })).toBeTruthy();
  });

  it("opens the merge from the run's own line", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [waiting] });
    await open({ goals: goals("review") });
    await act(async () => void fireEvent.click(await within(panel("Runs")).findByRole("button", { name: "Open the finished piece" })));
    expect(useSheet.getState()).toMatchObject({ open: true, at: "card_w" });
  });

  it("says what a run started from and without, and which merge comes before its own", async () => {
    const first: AgentRun = { ...waiting, id: "run_f", goal: "goal_2", card: "card_f", branch: "athena/first-f" };
    const other: AgentRun = { ...waiting, id: "run_o", goal: "goal_gone", card: "card_o", branch: "athena/other-o" };
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [{ ...waiting, builds_on: ["run_f"], left_out: ["run_o"] }, first, other] });
    await open({ goals: goals("review") });
    const title = roadmap().goals.find((g) => g.id === "goal_2")!.title;
    const row = await waitFor(() => panel("Runs").querySelector<HTMLElement>(".ow-runs li")!);
    expect(row.textContent).toContain(`Started from the finished work of: ${title}`);
    expect(row.textContent).toContain("Started without work that waits for your signature: A goal that is not in the roadmap any more");
    expect(row.textContent).toContain(`It comes after one that waits for you too: ${title}`);
  });

  it("reads the runs and the goals again at every change of the project, its time the same", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [waiting] });
    await open({ goals: goals("review") });
    vi.mocked(api.spaces).mockResolvedValue(useMain.getState().spaces); // two changes in one second
    const [runs, roads] = [vi.mocked(api.agentRuns).mock.calls.length, vi.mocked(api.roadmap).mock.calls.length];
    await act(async () => useMain.getState().handleEvent({ type: "space_changed", space_id: "spc_other" }));
    expect(api.agentRuns).toHaveBeenCalledTimes(runs);
    await act(async () => useMain.getState().handleEvent({ type: "space_changed", space_id: "spc_shop" }));
    expect(api.agentRuns).toHaveBeenCalledTimes(runs + 1);
    expect(api.roadmap).toHaveBeenCalledTimes(roads + 1);
    await act(async () => useMain.getState().handleEvent({ type: "resync" }));
    expect(api.agentRuns).toHaveBeenCalledTimes(runs + 2);
  });

  it("says that a run was taken off declined work, and nothing of the line once it is decided", async () => {
    const gone: AgentRun = { ...waiting, id: "run_g", goal: "goal_2", status: "stopped", card: undefined };
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [{ ...waiting, taken_off: ["run_g"] }, { ...waiting, id: "run_d", status: "done", builds_on: ["run_g"] }, gone] });
    await open({ goals: goals("review") });
    await waitFor(() => expect(panel("Runs").textContent).toContain("Taken off work that was left out or taken back: "));
    expect(panel("Runs").textContent).toContain("It waits for your signature.");
    expect(panel("Runs").textContent).not.toContain("Started from the finished work");
  });

  it("still moves a goal in review whose run is gone", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [] });
    await open({ goals: goals("review") });
    const row = await openGoal();
    await waitFor(() => expect(buttons(row)).toEqual(["Mark done", "Queue again", "Drop"]));
  });

  it("offers nothing on a goal in review until the runs are read", async () => {
    vi.mocked(api.agentRuns).mockReturnValue(new Promise(() => undefined));
    await open({ goals: goals("review") });
    expect(buttons(await openGoal())).toEqual([]);
  });

  it("marks a failed goal done by hand", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: [] });
    await open({ goals: goals("failed") });
    const row = await openGoal();
    await act(async () => void fireEvent.click(within(row).getByRole("button", { name: "Mark done" })));
    expect(held.goals[0]!.status).toBe("done");
  });
});

describe("a project kept from a need", () => {
  const KEPT = { kept_turn: "turn_k" } as const;
  const own = (over: Partial<Roadmap> = {}) => ({ folder: undefined, simulated: undefined, agents: [], checks: [], ...over });

  beforeEach(() => {
    vi.mocked(api.conversation).mockResolvedValue([
      { id: "turn_k", space_id: "spc_shop", role: "athena", text: "Aim for A2 by June.", created: "2026-12-20T10:00:00Z" },
    ]);
  });

  it("is the person's roadmap and plan beside the answer it was kept with, with no run and no agent", async () => {
    await open(own(), KEPT);
    await waitFor(() => expect(priorities()).toEqual(["Take an order", "Count the stock", "Print the slip"]));
    expect(within(panel("Your plan")).getByText("Keep the basket")).toBeTruthy();
    expect(within(panel("The answer you kept")).getByText("Aim for A2 by June.")).toBeTruthy();
    for (const gone of ["Tonight", "Runs", "Your plans", "How she works"]) expect(screen.queryByRole("region", { name: gone })).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Count after an order/ })));
    const acts = within(panel("Roadmap")).getAllByRole("button").map((b) => b.textContent);
    expect(acts).toEqual(expect.arrayContaining(["Plan it", "Mark done", "Drop"]));
    expect(acts).not.toContain("Queue");
    expect(acts).not.toContain("Run now");
    expect(within(panel("Roadmap")).getAllByText("Planned").length).toBe(1);
  });

  it("plans a goal for today, and works it with her in a chat, not with an agent", async () => {
    const { streamRun } = await import("../../lib/daemon");
    await open(own(), KEPT);
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: /Count after an order/ })));
    await act(async () => void fireEvent.click(within(panel("Roadmap")).getByRole("button", { name: "Plan it" })));
    expect(held.goals[1]!.status).toBe("queued");
    await waitFor(() => expect(within(panel("Your plan")).getByText("Count after an order")).toBeTruthy());
    const work = within(panel("Your plan")).getAllByRole("button", { name: "Work on it with Athena" })[1]!;
    await act(async () => void fireEvent.click(work));
    expect(vi.mocked(streamRun).mock.calls[0]![0]).toEqual({
      text: "Let's work on this goal: Count after an order. It is done when: The count drops by one.",
      space_id: "spc_shop",
    });
    expect(api.startRun).not.toHaveBeenCalled();
    await act(async () => void fireEvent.click(within(panel("Your plan")).getAllByRole("button", { name: "Mark done" })[0]!));
    expect(held.goals[0]!.status).toBe("done");
  });

  it("says while she drafts it, and why a draft did not come, with the way to draft again", async () => {
    vi.mocked(api.draftRoadmap).mockImplementation(async () => (held = { ...held, draft_problem: undefined, drafting: true }));
    await open(own({ priorities: [], goals: [], drafting: true }), KEPT);
    expect(within(panel("Roadmap")).getByText("She is drafting a roadmap from what you said…")).toBeTruthy();
    expect(within(panel("Your plan")).getByText("Nothing to plan until the roadmap has a goal.")).toBeTruthy();
    cleanup();
    await open(own({ priorities: [], goals: [], draft_problem: "She could not draft a roadmap: the engine stopped" }), KEPT);
    const roadmap = panel("Roadmap");
    expect(roadmap.textContent).toContain("the engine stopped");
    await act(async () => void fireEvent.click(within(roadmap).getByRole("button", { name: /retry|try again/i })));
    expect(api.draftRoadmap).toHaveBeenCalledWith("spc_shop");
  });

  it("offers a draft on an empty roadmap, and the person's own priority", async () => {
    vi.mocked(api.draftRoadmap).mockImplementation(async () => held);
    await open(own({ priorities: [], goals: [] }), KEPT);
    await act(async () => void fireEvent.click(await within(panel("Roadmap")).findByRole("button", { name: "Draft it from what we said" })));
    expect(api.draftRoadmap).toHaveBeenCalledWith("spc_shop");
    expect(within(panel("Roadmap")).getByRole("button", { name: "Add a priority" })).toBeTruthy();
  });
});

describe("the way in", () => {
  it("opens the onboarding for a folder, and keeps a refusal by the form", async () => {
    vi.mocked(api.adoptFolder).mockRejectedValueOnce(new DaemonError(400, "bad_request", "That folder has no history of versions yet."));
    vi.mocked(api.adoptFolder).mockResolvedValue({ space_id: "spc_new", buildup_id: "bld_new" });
    await openShell("#start", { spaces: [project] });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Begin another way" })));
    const way = screen.getByRole("region", { name: "Work on a folder" });
    fireEvent.change(within(way).getByRole("textbox"), { target: { value: "  C:/code/shop  " } });
    await act(async () => void fireEvent.click(within(way).getByRole("button", { name: "Read it" })));
    expect(within(way).getByRole("alert").textContent).toContain("no history of versions");
    await act(async () => void fireEvent.click(within(way).getByRole("button", { name: "Read it" })));
    expect(api.adoptFolder).toHaveBeenLastCalledWith({ path: "C:/code/shop" });
    expect(useMain.getState().route).toEqual({ view: "buildup", id: "bld_new" });
  });
});

// --- the onboarding's wire view (invented) ---

const buildup = (answers: [string, string[], string][]): BuildUp =>
  ({
    id: "bld_1",
    sentence: "Work on shop, the folder I pointed you at",
    state: "ready",
    rev: 9,
    adopts: "spc_shop",
    simulated: true,
    engine: "scripted",
    carry: [],
    answers: answers.map(([question, values, source]) => ({ question, values, source, at: "" })),
    blueprint: { parts: [{ id: "tonight", role: "tile", label: "Tonight's goals", state: "set" }], links: [] },
    plan: {
      title: "Work on shop",
      parts: [{ id: "tonight", role: "tile", label: "Tonight's goals" }],
      gates: ["Nothing is ever published."],
      done: [],
      questions: [
        { id: "containment", module: "autonomy", kind: "choice", ask: "How are runs contained?", why: "w", suggest: ["none"], because: "b", options: [{ value: "none", label: "No sandbox" }] },
        { id: "consent", module: "autonomy", kind: "choice", ask: "c", why: "w", suggest: ["not_yet"], because: "She never turns this on for you.", options: [{ value: "agree", label: "Yes, run without a sandbox" }] },
        { id: "checks", module: "quality", kind: "multi", ask: "k", why: "w", suggest: ["c1"], because: "b", options: [{ value: "c1", label: "npm test" }] },
      ],
    },
    signature: { grants: [], checks: [], assumptions: [], gates: [], rev: 9 },
  }) as unknown as BuildUp;

describe("the onboarding", () => {
  it("counts only the person's own yes as consent, and says so in the signature", () => {
    const hers = buildup([["containment", ["none"], "you"], ["consent", ["agree"], "athena"], ["checks", ["c1"], "you"]]);
    const mine = buildup([["containment", ["none"], "you"], ["consent", ["agree"], "you"]]);
    expect(unsandboxedOn(hers)).toBe(false);
    expect(unsandboxedOn(mine)).toBe(true);
    const none = adoptItem(hers, "C:/code/shop", vi.fn(), vi.fn())!;
    expect(none.fields).toContainEqual(["Folder", "C:/code/shop"]);
    expect(none.fields).toContainEqual(["Runs", "npm test"]);
    expect(none.checks!.map((c) => c.text)).toContain(t("openwork.sign.notAgreed"));
    expect(adoptItem(mine, "", vi.fn(), vi.fn())!.checks!.map((c) => c.text)).toContain(t("openwork.sign.fullRights"));
  });

  it("shows each priority with its goals and what counts as done, before the signature", () => {
    const b = buildup([["checks", ["c1"], "you"]]);
    const work = [{ title: "Orders", why: "Money", goals: [{ title: "Fetch the price list", done_when: "It is stored." }] }];
    b.signature = { ...b.signature!, work };
    expect(adoptItem(b, "", vi.fn(), vi.fn())!.fields).toContainEqual([
      "Priority 1",
      "Orders\nWhy: Money\nGoal: Fetch the price list\nDone when: It is stored.",
    ]);
  });

  it("waits for the goals drafted from the answers, and says on the signature where its goals came from", () => {
    const b = { ...buildup([["checks", ["c1"], "you"]]), state: "ready" as const, signature: undefined, drafting: true };
    render(<AdoptReady b={b} wide={false} />);
    const wait = screen.getByRole("button", { name: t("openwork.ready.drafting") });
    expect((wait as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    const drafted = { ...buildup([["checks", ["c1"], "you"]]), goals: "drafted" as const, simulated: false };
    expect(adoptItem(drafted, "", vi.fn(), vi.fn())!.checks!.map((c) => c.text)).toContain(t("openwork.sign.goalsDrafted"));
    const byRule = { ...drafted, goals: "by_rule" as const };
    const line = adoptItem(byRule, "", vi.fn(), vi.fn())!.checks!.find((c) => c.text === t("openwork.sign.goalsByRule"));
    expect(line?.warn).toBe(true);
  });

  it("offers a change of answers until the signature, and none after it", () => {
    const b = { ...buildup([["checks", ["c1"], "you"]]), state: "ready" as const };
    render(<AdoptReady b={b} wide={false} />);
    expect(screen.queryByText(t("openwork.ready.change"))).not.toBeNull();
    cleanup();
    render(<AdoptReady b={{ ...b, state: "signed" }} wide={false} />);
    expect(screen.queryByText(t("openwork.ready.change"))).toBeNull();
  });

  it("puts every command on the signature whole, one to a line", () => {
    const b = buildup([["checks", ["c1"], "you"]]);
    const long = "uv run ruff check src tests && uv run ruff format --check src tests && uv run mypy";
    b.signature = { ...b.signature!, commands: ["npm test", long] };
    expect(adoptItem(b, "", vi.fn(), vi.fn())!.fields).toContainEqual(["Runs", `npm test\n${long}`]);
  });

  it("puts the setup before the checks on the signature, and says when a fresh copy has none", () => {
    const b = buildup([["checks", ["c1"], "you"]]);
    const said = (item: ReturnType<typeof adoptItem>) => item!.checks!.map((c) => c.text);
    const bare = adoptItem(b, "", vi.fn(), vi.fn());
    expect(said(bare)).toContain(t("openwork.sign.noSetup"));
    b.signature = { ...b.signature!, setup: ["pnpm install --frozen-lockfile", "uv sync"] };
    const set = adoptItem(b, "", vi.fn(), vi.fn())!;
    const names = set.fields!.map((f) => f[0]);
    expect(names.indexOf("Setup")).toBe(names.indexOf("Runs") - 1);
    expect(set.fields).toContainEqual(["Setup", "pnpm install --frozen-lockfile\nuv sync"]);
    expect(said(set)).toContain(t("openwork.sign.freshCopy"));
    expect(said(set)).not.toContain(t("openwork.sign.noSetup"));
  });

  it("counts the consent from the start, so the total does not grow once no sandbox is picked", () => {
    const plan = buildup([]).plan!;
    plan.questions[1]!.when = [{ question: "containment", op: "is", value: "none" }];
    expect(counted(plan, {}, true)).toHaveLength(3);
    expect(counted(plan, { containment: ["none"] }, true)).toHaveLength(3);
    expect(counted(plan, { containment: ["sandbox"] }, true)).toHaveLength(2);
    expect(counted(plan, {}, false)).toHaveLength(2); // another build-up counts what applies now
  });

  it("says the fixed lines in the reader's language and leaves what was read", () => {
    setLocale("ar");
    const worded = wordedBuildUp(buildup([]));
    expect(worded.plan!.questions[0]!.ask).toBe("كيف تُعزل التشغيلات؟");
    expect(worded.blueprint.parts[0]!.label).toBe("أهداف الليلة");
    expect(worded.plan!.questions[2]!.options[0]!.label).toBe("npm test");
    expect(worded.plan!.gates).toEqual(["لا يُنشر شيء أبدًا."]);
    const other = { ...buildup([]), adopts: undefined };
    expect(wordedBuildUp(other)).toBe(other);
  });
});
