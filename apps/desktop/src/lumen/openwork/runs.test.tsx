// The work view with the amounts a project has after some weeks: thirty finished pieces that wait, titles of a hundred and twenty
// letters, remarks of ten thousand, goals that are done.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AgentRun, Goal, Roadmap, SpaceSummary } from "../../lib/contract";
import { openShell } from "../../testing/shell";
import { panel } from "../../testing/hands";
import { tidy } from "../../testing/tidy";
import { setLocale } from "../locale/t";
import { resetShell } from "../shell/state";
import { standsOf } from "./model";
import { Long, RunsBody } from "./runs";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const LONG_TITLE = "The list of trials reads the day as it was written, whichever way round the day and the month stand in it".padEnd(120, ".");
const made = (n: number, over: Partial<AgentRun> = {}): AgentRun => ({
  id: `agrun_${n}`, goal: `goal_${n}`, title: `Piece ${n}`, agent: "claude_code", sandboxed: false, branch: `athena/${n}`, status: "review",
  started: new Date(Date.UTC(2027, 0, 1, 0, n)).toISOString(), checks: [{ command: "npm test", ok: true, tests: true }], ...over,
});
const order = { waits: "It builds on another.", waits_code: { code: "runs.merge_order", values: { goal: "Piece 1" } } };
/** Thirty that wait, two of them the person's, one that is worked on, two that came to nothing and seven that are in. */
const RUNS: AgentRun[] = [
  ...Array.from({ length: 30 }, (_, i) => made(i + 10, i < 2 ? { needs_you: true, card: `card_${i}`, waits: "It takes tests away: a.py", waits_code: { code: "runs.waits_tests_gone", values: { files: ["a.py"] } } } : order)),
  made(50, { status: "running" }), made(8, { status: "failed", reason: "It broke." }), made(9, { status: "stopped", reason: "You stopped it." }),
  ...Array.from({ length: 7 }, (_, i) => made(i + 1, { status: "done" })),
];
const project: SpaceSummary = { id: "spc_a", name: "Trials", brief: "", apps: [], hue: 210, created: "2026-12-01T10:00:00Z", updated: "2026-12-20T10:00:00Z", counts: { episodes: 0, facts: 0 }, life: "open" };
const goal = (id: string, status: Goal["status"], title = id): Goal => ({ id, priority: "pri_a", title, done_when: "It is there.", status });

const show = (runs: AgentRun[], more: Partial<Parameters<typeof RunsBody>[0]> = {}) => render(<RunsBody runs={runs} plan={null} onStop={vi.fn()} {...more} />);
const groups = () => screen.getAllByRole("region").map((g) => [within(g).getByRole("heading", { level: 4 }).textContent, within(g).getAllByRole("listitem").length]);
const group = (name: string) => screen.getByRole("region", { name });

afterEach(cleanup);

describe("many runs", () => {
  it("stand by how they stand, what needs the person first, the newest few of each and the rest behind a press", () => {
    show(RUNS);
    expect(groups()).toEqual([["Needs you, 2", 2], ["Being worked on, 1", 1], ["Finished, 28", 3], ["Came to nothing, 2", 2], ["In the project, 7", 3]]);
    const hers = group("Finished, 28");
    expect(within(hers).getAllByRole("listitem").map((r) => r.querySelector(".ow-goal__t")!.textContent)).toEqual(["Piece 39", "Piece 38", "Piece 37"]);
    fireEvent.click(within(hers).getByRole("button", { name: "Show 25 more" }));
    expect(within(hers).getAllByRole("listitem").length).toBe(28);
    fireEvent.click(within(hers).getByRole("button", { name: "Show fewer" }));
    expect(within(hers).getAllByRole("listitem").length).toBe(3);
  });

  it("say outright what the person has to know, and keep the rest for who opens it", () => {
    show(RUNS);
    const outright = (li: HTMLElement) => [...li.querySelectorAll("p")].filter((p) => !p.closest("details")).map((p) => p.textContent);
    const [theirs] = within(group("Needs you, 2")).getAllByRole("listitem"), [hers] = within(group("Finished, 28")).getAllByRole("listitem");
    expect(outright(theirs!).join(" ")).toContain("It takes tests away: a.py");
    expect(within(theirs!).getByRole("button", { name: "Open the finished piece" })).toBeTruthy();
    expect(outright(hers!)).toEqual([expect.stringMatching(/^Claude Code · Started/)]);
    expect(hers!.textContent).toContain("It builds on");
    expect(within(hers!).queryByRole("button")).toBeNull();
    expect(group("Finished, 28").textContent).toContain("Nothing for you to do here");
  });

  it("are as the service says: whether one needs the person is not read out of its words", () => {
    expect(standsOf(made(1, { needs_you: true }))).toBe("yours");
    expect(standsOf(made(1, { waits: "It is yours now." }))).toBe("hers");
    expect(standsOf(made(1, { needs_you: true, merging: true }))).toBe("running");
    expect(standsOf(made(1, { needs_you: true }), true)).toBe("hers");
    expect([standsOf(made(1, { status: "stopped" })), standsOf(made(1, { status: "done" }))]).toEqual(["failed", "done"]);
  });

  it("bring the one that was asked for into sight, opened", () => {
    show(RUNS, { led: "agrun_14" });
    const row = document.querySelector<HTMLElement>("[data-led]")!;
    expect(row.querySelector(".ow-goal__t")!.textContent).toBe("Piece 14");
    expect(row.querySelector("details")!.open).toBe(true);
  });

  it("have no groups while there are few", () => {
    show(RUNS.slice(0, 4));
    expect(screen.queryAllByRole("heading")).toEqual([]);
    expect(screen.getAllByRole("listitem").length).toBe(4);
  });
});

describe("words of ten thousand letters", () => {
  const remark = "The crumb is read too dark. ".repeat(360);

  it("are cut until somebody wants them whole, and stand in the page whole", () => {
    show([made(1, { objections: [remark], held_together: remark, summary: remark, needs_you: true })]);
    const [first] = screen.getAllByRole("button", { name: "Show all" });
    expect(screen.getAllByRole("button", { name: "Show all" }).length).toBe(3);
    const words = first!.closest(".lm-wr")!.querySelector("blockquote")!;
    expect([words.hasAttribute("data-cut"), words.textContent!.length > 10_000]).toEqual([true, true]);
    fireEvent.click(first!);
    expect(words.hasAttribute("data-cut")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Show less" }));
    expect(words.hasAttribute("data-cut")).toBe(true);
  });

  it("are laid out where an agent or a reader wrote them, and hers stand as they are", () => {
    show([made(1, { objections: ["Two faults:\n\n- **One** in `a.py`\n- Two"], waits: "It has *no* test.", needs_you: true })]);
    const held = screen.getByText("One").closest("blockquote")!;
    expect([...held.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["One in a.py", "Two"]);
    expect(screen.getByText(/It has \*no\* test/)).toBeTruthy();
  });

  it("offer nothing where all of it is there", () => {
    render(<Long className="x" words="Short." />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the work view", () => {
  let held: Roadmap;
  beforeEach(() => {
    resetShell();
    held = {
      priorities: [{ id: "pri_a", title: "Know why a loaf fails" }],
      goals: [goal("goal_q", "queued", LONG_TITLE), ...Array.from({ length: 25 }, (_, i) => goal(`goal_w${i}`, "review")), ...Array.from({ length: 6 }, (_, i) => goal(`goal_d${i}`, "done")), goal("goal_x", "dropped")],
      autonomy: "written", containment: "sandbox", agents: ["codex"], checks: ["npm test"], setup: [], unsandboxed_agreed: false, folder: "C:/code/trials",
    };
    vi.mocked(api.cards).mockResolvedValue([]);
    vi.mocked(api.conversation).mockResolvedValue([]);
    vi.mocked(api.roadmap).mockImplementation(async () => held);
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: RUNS });
    vi.mocked(api.versions).mockResolvedValue({ versions: [], left_out: [] });
    vi.mocked(api.usage).mockResolvedValue({ plans: [], keys: [], holding: [] });
    vi.mocked(api.usageSettings).mockResolvedValue([]);
  });
  tidy();
  const open = () => openShell("#p/spc_a/use", { spaces: [project], active: "spc_a" });
  const size = (name: string) => { const s = panel(name).style; return [s.getPropertyValue("--lm-span"), s.getPropertyValue("--lm-rows")]; };

  it("gives the runs and the roadmap the whole height once there are many, and the small panels what is left", async () => {
    await open();
    await waitFor(() => expect(panel("Runs").textContent).toContain("Needs you, 2"));
    expect([size("Runs"), size("Roadmap")]).toEqual([["5", "12"], ["4", "12"]]);
    expect(["Tonight", "How she works", "Versions"].map((n) => Number(size(n)[1])).reduce((a, b) => a + b)).toBe(12);
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: RUNS.slice(0, 3) });
  });

  it("stays as it was with a few", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: RUNS.slice(0, 3) });
    await open();
    await waitFor(() => expect(panel("Runs").querySelectorAll("li").length).toBe(3));
    expect([size("Roadmap"), size("Runs")]).toEqual([["6", "2"], ["3", "1"]]);
  });

  it("folds the goals that are done, and those whose work waits once they are many", async () => {
    await open();
    const roadmap = within(await screen.findByRole("region", { name: "Roadmap" }));
    await waitFor(() => expect(roadmap.getByText(LONG_TITLE)).toBeTruthy());
    expect(panel("Roadmap").querySelectorAll(".ow-goal").length).toBe(2); // the queued one and the one that was dropped
    await act(async () => void fireEvent.click(roadmap.getByRole("button", { name: "Done, 6" })));
    expect(roadmap.getByText("goal_d5")).toBeTruthy();
    await act(async () => void fireEvent.click(roadmap.getByRole("button", { name: "Finished, 25" })));
    expect(panel("Roadmap").querySelectorAll(".ow-goal").length).toBe(33);
  });

  it("reads in Arabic", async () => {
    await open();
    await waitFor(() => expect(panel("Runs").textContent).toContain("Needs you"));
    await act(async () => setLocale("ar"));
    await waitFor(() => expect(document.querySelector('[data-stands="yours"] h4')!.textContent).toContain("يحتاج إليك"));
    expect(document.querySelector(".ow-groups")!.textContent).not.toMatch(/Finished|Needs|Show/);
  });
});
