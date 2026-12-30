// A swarm in the work view (docs/concepts/swarms): offered on a goal, its plan changed and signed, followed
// while it works, stopped, answered and handed over, from a fixture for each place it can stand.
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Helping, Roadmap, SpaceSummary, Swarm, UsageSetting } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { hold, panel } from "../../testing/hands";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { focusPanel, resetShell, useSheet } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { useStanding } from "../standing/state";
import { ASKING, CHAPTER_RUNS, DRAFTING, FAILED, FINISHING, HANDED, PAUSED, PLAN, STOPPED, WORKING } from "./swarm.fixtures";
import { accepted, pieceUse, rangeOf, shownOf, swarmOf, withoutPiece } from "./swarms";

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
const PLANNED: Roadmap = {
  priorities: [{ id: "pri_a", title: "Take an order" }],
  goals: [
    { id: "goal_1", priority: "pri_a", title: "People keep their basket", done_when: "It survives a reload.", status: "queued" },
    { id: "goal_2", priority: "pri_a", title: "Count the stock", done_when: "The count is right.", status: "queued" },
    { id: "goal_3", priority: "pri_a", title: "Print the slip", done_when: "A page comes out.", status: "proposed" },
  ],
  autonomy: "approves",
  containment: "none",
  agents: ["codex"],
  checks: ["npm test"],
  setup: [],
  unsandboxed_agreed: false,
  folder: "C:/code/shop",
};
const SETTINGS: UsageSetting[] = [
  { key: "swarm_workers", label: "Agents", kind: "number", default: 3, min: 1, max: 4 },
  { key: "swarm_tokens_max", label: "Tokens", kind: "number", default: 20, min: 1, max: 500 },
  { key: "swarm_minutes_max", label: "Minutes", kind: "number", default: 480, min: 15, max: 2880 },
  { key: "swarm_tries", label: "Tries", kind: "number", default: 3, min: 1, max: 8 },
];
const HELPING: Helping = {
  helpers: [
    { device: "dev_0000000000a2", name: "Laptop", agreed: true },
    { device: "dev_0000000000a4", name: "Studio PC", agreed: false },
  ],
  workers: 2,
};
const damaged = () => new DaemonError(500, "engine_unavailable", "The list is damaged.");
const notBuilt = () => new DaemonError(501, "not_built", "Not built yet");

let held: Swarm[];
/** The daemon keeps what a change answered, as it does. */
const keep = (change: Partial<Swarm>): { swarm: Swarm } => {
  held = [{ ...held[0]!, ...change }, ...held.slice(1)];
  return { swarm: held[0]! };
};

async function open(swarms: Swarm[] = [], space: Partial<SpaceSummary> = {}) {
  held = swarms;
  await openShell("#p/spc_shop/use", { spaces: [{ ...project, ...space }], active: "spc_shop" });
  await screen.findByText("Take an order");
}
const press = (button: HTMLElement) => act(async () => void fireEvent.click(button));
const goal = async (name: RegExp) => press(await within(panel("Roadmap")).findByRole("button", { name }));
/** Opens the swarm that goes, from its line above the runs. */
async function openSwarm(swarms: Swarm[], space?: Partial<SpaceSummary>) {
  await open(swarms, space);
  await press(await within(panel("Runs")).findByRole("button", { name: "Open the swarm" }));
  return within(panel("Swarm"));
}
/** Opens one that is over, from its goal. */
async function openOver(s: Swarm) {
  await open([s]);
  await goal(s.goal === "goal_1" ? /People keep/ : /Count the stock/);
  await press(within(panel("Roadmap")).getByRole("button", { name: "Open its swarm" }));
  return within(panel("Swarm"));
}
const changed = () => vi.mocked(api.changeSwarm).mock.calls.at(-1)![1];

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  useStanding.setState({ view: null });
  document.documentElement.setAttribute("data-motion", "calm");
  held = [];
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.isNotBuilt).mockImplementation((e): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
  vi.mocked(api.roadmap).mockResolvedValue(PLANNED);
  vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], tonight: { runs: [], proposes: [] } });
  vi.mocked(api.versions).mockResolvedValue({ versions: [], left_out: [] });
  vi.mocked(api.usage).mockResolvedValue({ plans: [], keys: [], holding: [] });
  vi.mocked(api.usageSettings).mockResolvedValue(SETTINGS);
  vi.mocked(api.helping).mockResolvedValue(HELPING);
  vi.mocked(api.swarms).mockImplementation(async () => ({ swarms: held, able: true }));
  vi.mocked(api.changeSwarm).mockImplementation(async (_id, { devices, ...rest }) =>
    keep({ ...rest, ...(devices ? { devices: held[0]!.devices.map((d) => ({ ...d, chosen: devices.includes(d.id) })) } : {}) }),
  );
  vi.mocked(api.signSwarm).mockImplementation(async () => keep({ status: "working" }));
  vi.mocked(api.stopSwarm).mockImplementation(async () => keep({ status: "stopped" }));
  vi.mocked(api.answerSwarm).mockImplementation(async () => keep({ status: "working", question: undefined }));
});

tidy();

describe("the model", () => {
  it("takes the one that goes before a newer one that is over", () => {
    const older = { ...WORKING, id: "swm_old" };
    expect(shownOf([HANDED, older], null)!.id).toBe("swm_old");
    expect(swarmOf([HANDED, older], PLANNED.goals[0]!)!.id).toBe("swm_old");
    expect(shownOf([HANDED, older], HANDED.id)!.id).toBe(HANDED.id);
  });

  it("has what waited for a removed piece wait for what that one waited for, and drops a chapter it leaves empty", () => {
    const less = withoutPiece(PLAN, "pc_2");
    expect(less.pieces.map((p) => [p.id, p.after])).toEqual([
      ["pc_1", []],
      ["pc_3", ["pc_1"]],
      ["pc_4", []],
      ["pc_5", ["pc_1", "pc_4"]],
    ]);
    const two = withoutPiece({ ...PLAN, ...withoutPiece(PLAN, "pc_5") }, "pc_4");
    expect(two.chapters.map((c) => c.id)).toEqual(["ch_1"]);
  });

  it("counts what is accepted without the tests, and says when a try's use is not known", () => {
    expect(accepted(HANDED).map((p) => p.id)).toEqual(["pc_2", "pc_3"]);
    const lost = WORKING.pieces[3]!;
    expect(pieceUse(lost)).toBeNull();
    const [first] = WORKING.pieces[0]!.tries;
    expect(pieceUse({ ...lost, tries: [first!, lost.tries[0]!] })).toEqual({ tokens: 310_000, whole: false });
  });

  it("takes a limit's range from the settings, and none while they are not read", () => {
    expect(rangeOf("tries_max", PLAN, SETTINGS)).toEqual({ min: 6, max: 48 });
    expect(rangeOf("tokens_max", PLAN, SETTINGS)).toEqual({ min: 1, max: 500 });
    expect(rangeOf("workers", PLAN, undefined)).toBeUndefined();
  });
});

describe("on a goal", () => {
  it("gives a queued goal to a swarm, and shows the drafting", async () => {
    vi.mocked(api.draftSwarm).mockImplementation(async () => {
      held = [DRAFTING];
      return { swarm: DRAFTING };
    });
    await open();
    await goal(/People keep/);
    await press(within(panel("Roadmap")).getByRole("button", { name: "Give it to a swarm" }));
    expect(api.draftSwarm).toHaveBeenCalledWith("spc_shop", { goal: "goal_1" });
    expect(within(panel("Swarm")).getByRole("status").textContent).toBe("She is drafting the plan.");
  });

  it("offers it on no goal that is not queued, and on none that has a swarm going", async () => {
    await open([WORKING]);
    await goal(/Print the slip/);
    await goal(/People keep/);
    expect(within(panel("Roadmap")).getByRole("button", { name: "Open its swarm" })).toBeTruthy();
    expect(within(panel("Roadmap")).queryByRole("button", { name: "Give it to a swarm" })).toBeNull();
  });

  it("says why no swarm can take it, and has no button", async () => {
    vi.mocked(api.swarms).mockResolvedValue({ swarms: [], able: false, reason: "Codex is not installed.", reason_code: { code: "a.code.nobody.knows", values: {} } });
    await open();
    await goal(/People keep/);
    expect(within(panel("Roadmap")).getByText("No swarm can take it now: Codex is not installed.")).toBeTruthy();
    expect(within(panel("Roadmap")).queryByRole("button", { name: "Give it to a swarm" })).toBeNull();
  });

  it("says that it is not known when the swarms could not be read, and reads them again", async () => {
    vi.mocked(api.swarms).mockRejectedValue(damaged());
    await open();
    await goal(/People keep/);
    expect(within(panel("Roadmap")).getByText("Whether a swarm could take it is not known: The list is damaged.")).toBeTruthy();
    const runs = within(panel("Runs"));
    expect(runs.getByText(/The swarms could not be read\./)).toBeTruthy();
    vi.mocked(api.swarms).mockResolvedValue({ swarms: [WORKING], able: true });
    await press(runs.getByRole("button", { name: "Try again" }));
    expect(await within(panel("Runs")).findByText("2 pieces are being worked on. 2 of 5 are in.")).toBeTruthy();
  });

  it("offers nothing where the daemon has no swarms", async () => {
    vi.mocked(api.swarms).mockRejectedValue(notBuilt());
    await open();
    await goal(/People keep/);
    expect(within(panel("Roadmap")).queryByText(/swarm/i)).toBeNull();
    expect(within(panel("Runs")).queryByText(/swarm/i)).toBeNull();
  });

  it("says on the goal why a draft was refused", async () => {
    vi.mocked(api.draftSwarm).mockRejectedValue(new DaemonError(409, "space_busy", "Another swarm works on this project."));
    await open();
    await goal(/People keep/);
    await press(within(panel("Roadmap")).getByRole("button", { name: "Give it to a swarm" }));
    expect(within(panel("Roadmap")).getByRole("alert").textContent).toBe("Another swarm works on this project.");
  });

  it("reads the swarms again when the project changes", async () => {
    await open([PLAN]);
    expect(await within(panel("Runs")).findByText("The plan is ready. Nothing starts until you sign it.")).toBeTruthy();
    held = [ASKING];
    await act(async () => useMain.setState((s) => ({ spaceRevs: { ...s.spaceRevs, spc_shop: (s.spaceRevs.spc_shop ?? 0) + 1 } })));
    expect(await within(panel("Runs")).findByText("She has a question for you. 2 of 5 pieces are in.")).toBeTruthy();
  });

  it("goes on looking at a swarm at work after a look that failed", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open([WORKING]);
    vi.mocked(api.swarms).mockRejectedValueOnce(damaged());
    await act(() => vi.advanceTimersByTimeAsync(5_100));
    held = [PAUSED];
    await act(() => vi.advanceTimersByTimeAsync(10_200));
    expect(within(panel("Runs")).getByText("Paused, nothing new starts. 2 of 5 pieces are in.")).toBeTruthy();
  });
});

describe("the plan", () => {
  it("shows the chapters with their pieces: what is done, what it may change, what it waits for", async () => {
    const swarm = await openSwarm([PLAN]);
    expect(swarm.getByRole("heading", { name: "Chapter 1: The basket is kept" })).toBeTruthy();
    const row = within(swarm.getByText("Keep the basket on disk", { selector: ".ow-goal__t" }).closest("li")!);
    expect(row.getByText("The basket is there after a reload, with every line and its amount.")).toBeTruthy();
    expect(row.getByText("src/shop/store.py")).toBeTruthy();
    expect(row.getByText(/Tests for a basket that survives/)).toBeTruthy();
    expect(row.getByText(/2 agents try it side by side/)).toBeTruthy();
    expect(swarm.getByText(/^Every agent works in a sandbox/)).toBeTruthy();
  });

  it("says when one agent would do, and says nothing of it otherwise", async () => {
    const swarm = await openSwarm([{ ...PLAN, alone: "It is one small module." }]);
    expect(swarm.getByText(/^One agent would do here/).textContent).toContain("It is one small module.");
    cleanup();
    expect((await openSwarm([PLAN])).queryByText(/One agent would do here/)).toBeNull();
  });

  it("names the checks that failed before it began", async () => {
    const swarm = await openSwarm([{ ...PLAN, status: "working", signed: "2026-12-28T20:00:00Z", red_before: ["npm run lint"] }]);
    expect(swarm.getByText(/^This check failed before the swarm began/)).toBeTruthy();
    expect(swarm.getByText("npm run lint")).toBeTruthy();
  });

  it("rewords a piece and takes one out", async () => {
    const swarm = await openSwarm([PLAN]);
    await press(swarm.getByRole("button", { name: "Change the piece Keep the basket on disk" }));
    fireEvent.change(swarm.getByRole("textbox", { name: "Done when" }), { target: { value: "It is there after a crash." } });
    await press(swarm.getByRole("button", { name: "Save" }));
    expect(changed().pieces!.map((p) => p.done_when)).toContain("It is there after a crash.");
    expect(changed().pieces).toHaveLength(5);
    await press(swarm.getByRole("button", { name: "Remove the piece Keep the basket on disk" }));
    expect(changed().pieces!.map((p) => p.id)).toEqual(["pc_1", "pc_3", "pc_4", "pc_5"]);
  });

  it("changes a limit inside its range, and does not send one outside it", async () => {
    const swarm = await openSwarm([PLAN]);
    const tokens = swarm.getByRole("spinbutton", { name: "Tokens, in millions" });
    fireEvent.change(tokens, { target: { value: "501" } });
    await act(async () => void fireEvent.blur(tokens));
    expect(api.changeSwarm).not.toHaveBeenCalled();
    expect(swarm.getByRole("alert").textContent).toBe("Not saved. It goes from 1 to 500.");
    fireEvent.change(tokens, { target: { value: "2.5" } });
    await act(async () => void fireEvent.keyDown(tokens, { key: "Enter" }));
    expect(changed()).toEqual({ limits: { ...PLAN.limits, tokens_max: 2_500_000 } });
  });

  it("shows the limits without a field while their ranges are not read", async () => {
    vi.mocked(api.usageSettings).mockRejectedValue(damaged());
    const swarm = await openSwarm([PLAN]);
    expect(swarm.getByText("Agents at once on this computer:")).toBeTruthy();
    expect(swarm.queryByRole("spinbutton")).toBeNull();
  });

  it("takes in a computer that is ready, and says why another cannot help", async () => {
    const swarm = await openSwarm([PLAN]);
    const studio = swarm.getByRole<HTMLInputElement>("checkbox", { name: "Studio PC" });
    expect(studio.disabled).toBe(true);
    expect(swarm.getByText("Cannot help now: It is asleep.")).toBeTruthy();
    await press(swarm.getByRole("checkbox", { name: "Laptop" }));
    expect(changed()).toEqual({ devices: [] });
  });

  it("says why a change was refused", async () => {
    vi.mocked(api.changeSwarm).mockRejectedValue(new DaemonError(400, "bad_request", "Two pieces wait for each other."));
    const swarm = await openSwarm([PLAN]);
    await press(swarm.getByRole("button", { name: "Remove the piece Keep the basket on disk" }));
    expect(swarm.getByRole("alert").textContent).toBe("Two pieces wait for each other.");
  });

  it("drops a plan nobody signed", async () => {
    const swarm = await openSwarm([PLAN]);
    await press(swarm.getByRole("button", { name: "Drop this plan" }));
    expect(api.stopSwarm).toHaveBeenCalledWith("swm_1", { hand_over: false });
  });
});

describe("the signature", () => {
  it("shows the plan whole on the trusted frame, and starts it by a hold", async () => {
    const swarm = await openSwarm([PLAN]);
    await press(swarm.getByRole("button", { name: "Review and sign" }));
    const sheet = screen.getByRole("dialog");
    for (const p of PLAN.pieces) {
      expect(sheet.textContent).toContain(p.title);
      expect(sheet.textContent).toContain(p.done_when);
      for (const path of p.area) expect(sheet.textContent).toContain(path);
    }
    expect(sheet.textContent).toContain("uv run pytest -q {files}");
    expect(sheet.textContent).toContain("At most 20,000,000");
    expect(sheet.textContent).toContain("2 on Laptop");
    expect(sheet.textContent).not.toContain("Studio PC");
    await hold(within(sheet).getByRole("button", { name: "Hold to sign" }));
    await waitFor(() => expect(api.signSwarm).toHaveBeenCalledWith("swm_1", { rev: 1 }));
  });

  it("does not sign a plan that changed since it was read", async () => {
    const swarm = await openSwarm([PLAN]);
    await press(swarm.getByRole("button", { name: "Review and sign" }));
    held = [{ ...PLAN, test_with: ["another command {files}"], rev: 2 }];
    vi.mocked(api.signSwarm).mockRejectedValueOnce(new DaemonError(400, "bad_request", "The plan changed since you read it.", { code: "swarms.changed", values: {} }));
    await hold(within(screen.getByRole("dialog")).getByRole("button", { name: "Hold to sign" }));
    expect(await screen.findByText("The plan changed since you saw this. Look again, then sign.")).toBeTruthy();
    expect(api.signSwarm).toHaveBeenCalledWith("swm_1", { rev: 1 });
  });

  it("waits on the frame only while there is a plan to sign", async () => {
    await open([PLAN]);
    await waitFor(() => expect(useSheet.getState().local.map((i) => i.id)).toEqual(["swarm:swm_1"]));
    held = [WORKING];
    await act(async () => useMain.setState((s) => ({ spaceRevs: { ...s.spaceRevs, spc_shop: (s.spaceRevs.spc_shop ?? 0) + 1 } })));
    await waitFor(() => expect(useSheet.getState().local).toEqual([]));
  });
});

describe("while it works", () => {
  it("tells what was used from what only counts, since a try never said what it used", async () => {
    const swarm = await openSwarm([{ ...WORKING, used: { ...WORKING.used, tokens: 4_300_000, assumed: 4_000_000 } }]);
    expect(swarm.getByText(/^300K used, /)).toBeTruthy();
    expect(swarm.getByText("4M more count towards the limit, for tries that ended before they said what they used.")).toBeTruthy();
  });

  it("says where it stands, what it used and what is held, and what she decided, in order", async () => {
    const swarm = await openSwarm([WORKING]);
    expect(swarm.getByRole("status").textContent).toBe("2 pieces are being worked on. 2 of 5 are in.");
    expect(swarm.getByText("4.3M used, 1.7M held for the tries that work now, 20M allowed")).toBeTruthy();
    expect(swarm.getByText("7 of 18")).toBeTruthy();
    const did = swarm.getByRole("heading", { name: "What she decided" }).parentElement!;
    expect([...did.querySelectorAll("li > span:first-child")].map((e) => e.textContent)).toEqual([
      "Corrected its tests: Tests for a basket that survives",
      "Had it tried again: Tests for an old basket",
      "Had it tried again: Show the kept basket when the page opens",
    ]);
  });

  it("folds each try with its computer and its checks, and marks the reviewer's words as theirs", async () => {
    const swarm = await openSwarm([WORKING]);
    const row = swarm.getByText("Show the kept basket when the page opens", { selector: ".ow-goal__t" }).closest("li")!;
    expect(row.querySelector("details")!.open).toBe(false);
    const said = within(row).getByText(/^The page says that something is sold out/);
    expect(said.parentElement!.tagName).toBe("BLOCKQUOTE");
    expect(within(said.closest("figure")!).getByText("The reviewer's words, from another reading of the change:")).toBeTruthy();
    expect(within(row).getByText("The reviewer sends it back")).toBeTruthy();
    const kept = within(swarm.getByText("Keep the basket on disk", { selector: ".ow-goal__t" }).closest("li")!);
    expect(kept.getByText(/on Laptop/)).toBeTruthy();
    expect(kept.getByText("0 of 1 check passed")).toBeTruthy();
    expect(kept.getByText("This one went in.")).toBeTruthy();
  });

  it("asks once whether what is in is handed over, and stops only then", async () => {
    const swarm = await openSwarm([WORKING]);
    await press(swarm.getByRole("button", { name: "Stop the swarm" }));
    expect(swarm.getByText("2 pieces are in. Hand them over in chapters, or drop them?")).toBeTruthy();
    expect(api.stopSwarm).not.toHaveBeenCalled();
    await press(swarm.getByRole("button", { name: "Let it work" }));
    await press(swarm.getByRole("button", { name: "Stop the swarm" }));
    await press(swarm.getByRole("button", { name: "Stop and hand over" }));
    expect(api.stopSwarm).toHaveBeenCalledWith("swm_1", { hand_over: true });
  });

  it("has nothing to hand over when nothing is in", async () => {
    const swarm = await openSwarm([{ ...WORKING, pieces: PLAN.pieces }]);
    await press(swarm.getByRole("button", { name: "Stop the swarm" }));
    expect(swarm.queryByRole("button", { name: "Stop and hand over" })).toBeNull();
    await press(swarm.getByRole("button", { name: "Stop it" }));
    expect(api.stopSwarm).toHaveBeenCalledWith("swm_1", { hand_over: false });
  });

  it("words her reason and shows the lines of a test she corrected", async () => {
    const why = { at: WORKING.created, what: "yardstick", piece: "pc_1", why: "English", why_code: { code: "swarms.why.unsaid", values: {} }, before: "assert a == 1", after: "assert a == 2" } as const;
    const swarm = await openSwarm([{ ...WORKING, decisions: [why] }]);
    expect(swarm.queryByText("English")).toBeNull();
    expect(swarm.getByText("assert a == 1")).toBeTruthy();
    expect(swarm.getByText("assert a == 2")).toBeTruthy();
  });

  it("answers her question by the option pressed", async () => {
    const swarm = await openSwarm([ASKING]);
    expect(swarm.getByText("About the piece: Tests for an old basket")).toBeTruthy();
    await press(swarm.getByRole("button", { name: "Leave it out, with what needs it" }));
    expect(api.answerSwarm).toHaveBeenCalledWith("swm_1", { question: "q_1", option: 1 });
    expect(swarm.queryByRole("button", { name: "Leave it out, with what needs it" })).toBeNull();
  });

  it("says why it is paused, and that it finishes", async () => {
    const swarm = await openSwarm([PAUSED]);
    expect(swarm.getByRole("status").textContent).toBe("Paused, nothing new starts. 2 of 5 pieces are in. Your Codex plan is past 80%. She goes on when it resets.");
    held = [FINISHING];
    await act(async () => useMain.setState((s) => ({ spaceRevs: { ...s.spaceRevs, spc_shop: (s.spaceRevs.spc_shop ?? 0) + 1 } })));
    await waitFor(() => expect(swarm.getByRole("status").textContent).toBe("She checks the whole and lays it out in chapters."));
  });

  it("can be read and not changed in a closed project", async () => {
    const swarm = await openSwarm([ASKING], { phase: "closed" });
    expect(swarm.queryByRole("button", { name: "Leave it out, with what needs it" })).toBeNull();
    expect(swarm.queryByRole("button", { name: "Stop the swarm" })).toBeNull();
  });
});

describe("when it is over", () => {
  it("leads each chapter to its own card, says what was dropped and why, and what one piece cost", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: CHAPTER_RUNS, tonight: { runs: [], proposes: [] } });
    const swarm = await openOver(HANDED);
    expect(swarm.getByRole("status").textContent).toBe("Handed over in 2 chapters.");
    const waits = swarm.getAllByText("This chapter waits for your signature.");
    expect(waits).toHaveLength(2);
    await press(within(waits[1]!.closest("section")!).getByRole("button", { name: "Open the finished piece" }));
    expect(useSheet.getState()).toMatchObject({ open: true, at: "card_c2" });
    const dropped = within(swarm.getByRole("heading", { name: "What was dropped" }).closest("section")!);
    expect(dropped.getByText("Empty a basket nobody came back to")).toBeTruthy();
    expect(dropped.getByText("A job in another folder does it already.")).toBeTruthy();
    expect(swarm.getByText("2.7M tokens: 2 pieces were accepted, and everything is counted")).toBeTruthy();
    expect(swarm.queryByRole("button", { name: "Draft a new plan" })).toBeNull();
  });

  it("tells a chapter the person signed from one that went in on their word", async () => {
    vi.mocked(api.agentRuns).mockResolvedValue({ runs: CHAPTER_RUNS.map((r, i) => ({ ...r, status: "done" as const, ...(i ? { by_word: true } : {}) })) });
    const swarm = await openOver(HANDED);
    expect(swarm.getAllByText("You signed this chapter. It is in your version.")).toHaveLength(1);
    expect(swarm.getAllByText("Athena put this chapter in, on your word. It is in your version.")).toHaveLength(1);
  });

  it("does not call a chapter gone while the runs are not read", async () => {
    vi.mocked(api.agentRuns).mockRejectedValue(damaged());
    const swarm = await openOver(HANDED);
    expect(swarm.getAllByText("Whether this chapter waits for you is not known: the runs are not read.")).toHaveLength(2);
  });

  it("says that what is in was not handed over when it was stopped so, and drafts anew", async () => {
    vi.mocked(api.draftSwarm).mockResolvedValue({ swarm: { ...DRAFTING, id: "swm_2", goal: "goal_2" } });
    const swarm = await openOver(STOPPED);
    expect(swarm.getByRole("status").textContent).toBe("Stopped. You stopped it.");
    expect(swarm.getByText("Its pieces were not handed over.")).toBeTruthy();
    expect(swarm.getByText("Nothing of this chapter went in.")).toBeTruthy();
    expect(swarm.getAllByText("Not done")).toHaveLength(3);
    expect(swarm.queryByText("Being checked", { selector: ".ow-swarm > section > ul > li > div > .ow-status" })).toBeNull();
    await press(swarm.getByRole("button", { name: "Draft a new plan" }));
    expect(api.draftSwarm).toHaveBeenCalledWith("spc_shop", { goal: "goal_2" });
  });

  it("says why a draft came to nothing", async () => {
    const swarm = await openOver(FAILED);
    expect(swarm.getByRole("status").textContent).toBe("It did not work. She could not write a plan that holds together.");
  });
});

describe("working for another computer", () => {
  const how = async () => {
    await open();
    await press(await within(panel("How she works")).findByRole("button", { name: "Open How she works" }));
    return within(panel("How she works"));
  };

  it("agrees to a computer, and sets how many agents work for them", async () => {
    vi.mocked(api.changeHelping).mockImplementation(async (_id, body) => ({ helpers: HELPING.helpers.map((h) => ({ ...h, agreed: body.devices.includes(h.device) })), workers: body.workers }));
    const panel = await how();
    await press(await panel.findByRole("checkbox", { name: "Studio PC" }));
    expect(api.changeHelping).toHaveBeenCalledWith("spc_shop", { devices: ["dev_0000000000a2", "dev_0000000000a4"], workers: 2 });
    const workers = panel.getByRole("combobox", { name: "Agents at once for them" });
    expect(workers.querySelectorAll("option")).toHaveLength(4);
    await act(async () => void fireEvent.change(workers, { target: { value: "3" } }));
    expect(vi.mocked(api.changeHelping).mock.calls.at(-1)![1].workers).toBe(3);
  });

  it("says that nobody may send work, which is not the same as not having read it", async () => {
    vi.mocked(api.helping).mockResolvedValue({ helpers: [], workers: 1 });
    expect(await (await how()).findByText(/^No paired computer may send work here/)).toBeTruthy();
  });

  it("says that it could not be read, and tries again", async () => {
    vi.mocked(api.helping).mockRejectedValue(damaged());
    const panel = await how();
    expect((await panel.findByRole("alert")).textContent).toContain("Which computers may send work could not be read. The list is damaged.");
    expect(panel.queryByText(/^No paired computer/)).toBeNull();
    vi.mocked(api.helping).mockResolvedValue(HELPING);
    await press(panel.getByRole("button", { name: "Try again" }));
    expect(await panel.findByRole("checkbox", { name: "Laptop" })).toBeTruthy();
  });

  it("is not there where the daemon has no such thing", async () => {
    vi.mocked(api.helping).mockRejectedValue(notBuilt());
    expect((await how()).queryByText("Work for your other computers")).toBeNull();
  });
});

describe("in Arabic", () => {
  it.each([PLAN, WORKING, ASKING, HANDED])("says where it stands, and every number in the digits of the app ($status)", async (s) => {
    await open([s]);
    act(() => setLocale("ar"));
    await act(async () => focusPanel("swarm"));
    const box = await waitFor(() => document.querySelector('[data-lm-panel="swarm"]')!);
    expect(box.querySelector('[role="status"]')!.textContent).toMatch(/^[\u0600-\u06ff]/);
    expect(box.textContent).not.toMatch(/[\u0660-\u0669]|swarm\./);
  });

  it("begins a chapter on the frame with nothing that would turn its lines around", async () => {
    await open([PLAN]);
    act(() => setLocale("ar"));
    await waitFor(() => expect(useSheet.getState().local).toHaveLength(1));
    const first = useSheet.getState().local[0]!.fields!.find(([, v]) => String(v).includes("The basket is kept"))![1] as string;
    // the frame's `dir="auto"` goes by the first letter or mark, inside an isolate too
    expect(/[\p{L}\u200e\u200f]/u.exec(first)![0]).toBe("\u200f");
  });
});
