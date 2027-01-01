// The page of a folder's project in the window (ADR 0240): beside its work view, which app it is from, what a press in it opens,
// what becomes of one that fails, and when it is opened anew. The page itself is a line held by the test; a real one is walked by
// scripts/front.mjs, and its side of the line is tried in tests/pages/front.test.mjs.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AgentRun, FrontView, Roadmap, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { setLocale } from "../locale/t";
import { MANY } from "../pages/frame/line";
import { resetShell, useSheet } from "../shell/state";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const project: SpaceSummary = { id: "spc_a", name: "Trials", brief: "", apps: [], hue: 210, created: "2026-12-01T10:00:00Z", updated: "2026-12-20T10:00:00Z", counts: { episodes: 0, facts: 0 }, life: "open" };
const plan: Roadmap = {
  priorities: [{ id: "pri_a", title: "Bake" }], goals: [{ id: "goal_1", priority: "pri_a", title: "Weigh the rye", done_when: "It is weighed.", status: "queued" }],
  autonomy: "written", containment: "sandbox", agents: ["codex"], checks: ["npm test"], setup: [], unsandboxed_agreed: false, folder: "C:/code/trials",
};
const run: AgentRun = { id: "agrun_1", goal: "goal_1", title: "Weigh the rye", agent: "codex", sandboxed: true, branch: "athena/x", status: "failed", started: "2027-01-01T08:00:00Z", checks: [], reason: "It broke." };
const two: FrontView = { space_id: "spc_a", first: "page", version: { n: 2, by: "Claude Code", made: "2027-01-01T08:00:00Z" }, before: { n: 1, by: "Codex", made: "2026-12-31T08:00:00Z" } };
const ticket = (over = {}) => ({ ticket: "a".repeat(48), n: 2, stamp: "one", files: 3, ...over });

let active = true, warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  active = true;
  Object.defineProperty(navigator, "userActivation", { value: { get isActive() { return active; } }, configurable: true });
  resetShell();
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.roadmap).mockResolvedValue(plan);
  vi.mocked(api.agentRuns).mockResolvedValue({ runs: [run] });
  vi.mocked(api.versions).mockResolvedValue({ versions: [], left_out: [] });
  vi.mocked(api.usage).mockResolvedValue({ plans: [], keys: [], holding: [] });
  vi.mocked(api.usageSettings).mockResolvedValue([]);
  vi.mocked(api.present).mockResolvedValue({ ok: true } as never);
  vi.mocked(api.frontPage).mockResolvedValue(two);
  vi.mocked(api.showFront).mockResolvedValue(ticket());
  vi.mocked(api.frontStamp).mockResolvedValue({ n: 2, stamp: "one" });
});
afterEach(() => {
  warn.mockRestore();
  vi.useRealTimers();
});
tidy();

const open = (space: Partial<SpaceSummary> = {}) => openShell("#p/spc_a/use", { spaces: [{ ...project, ...space }], active: "spc_a" });
const frames = () => [...document.querySelectorAll<HTMLIFrameElement>("iframe.lm-page__in")];
const switched = () => document.querySelector('.lm-front__switch [aria-pressed="true"]')?.textContent;
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const told = () => document.querySelector(".lm-front__told")!.textContent;

/** The page in the newest frame: it opens its line, and stands. */
async function stand(ready: object | null = {}) {
  const frame = await waitFor(() => {
    const f = frames().at(-1)!;
    expect(f.getAttribute("src")).toContain("design.");
    return f;
  });
  const c = new MessageChannel(), door = new MessageEvent("message", { data: { athena: 1, type: "door", bridge: 1 }, origin: "null", source: frame.contentWindow });
  Object.defineProperty(door, "ports", { value: [c.port2] });
  act(() => void window.dispatchEvent(door));
  let id = 0, n = 0;
  const say = (m: object) => act(async () => {
    c.port1.postMessage(JSON.stringify({ id: ++id, ...m }));
    await new Promise((done) => setTimeout(done, 30));
  });
  if (ready) await say({ type: "ready", ...ready });
  const here = () => act(() => (fireEvent.pointerEnter(frame), frame.focus(), void window.dispatchEvent(new Event("blur"))));
  const ask = async (kind: string, of = "") => (here(), await say({ type: "press", n: ++n }), say({ type: "shows", press: n, kind, of }));
  return { frame, port: c.port1, say, ask, here };
}

describe("a project with a page of its own", () => {
  it("opens on it, in a frame without an origin, and says quietly from which app and when", async () => {
    await open();
    const { frame } = await stand();
    expect([frame.getAttribute("sandbox"), frame.title, frames().length]).toEqual(["allow-scripts", "Page of Trials", 1]);
    expect(frame.getAttribute("src")).toBe(`http://design.${"a".repeat(48)}.localhost:${window.location.port}/`);
    expect(switched()).toBe("Page");
    expect(told()).toContain("From Claude Code");
    expect(vi.mocked(api.showFront).mock.calls[0]![1]).toMatchObject({ look: "dark" });
  });

  it("has the work view one press away, and back", async () => {
    await open();
    await stand();
    await press("Work");
    expect(await screen.findByRole("region", { name: "Roadmap" })).toBeTruthy();
    expect([switched(), frames().length]).toEqual(["Work", 0]);
    await press("Page");
    await stand();
    expect(switched()).toBe("Page");
    expect(api.frontFirst).not.toHaveBeenCalled(); // going to look is no choice of what opens first
  });

  it("opens first on what the person chose, for this project", async () => {
    vi.mocked(api.frontFirst).mockImplementation(async (_, first) => ({ ...two, first }));
    await open();
    await stand();
    expect(screen.queryByRole("button", { name: "Open the project here from now on" })).toBeNull();
    await press("Work");
    await press("Open the project here from now on");
    expect(api.frontFirst).toHaveBeenCalledWith("spc_a", "work");
    expect(screen.queryByRole("button", { name: "Open the project here from now on" })).toBeNull();
  });

  it("is the work view where that was chosen, without a look at the page", async () => {
    vi.mocked(api.frontPage).mockResolvedValue({ ...two, first: "work" });
    await open();
    expect(await screen.findByRole("region", { name: "Roadmap" })).toBeTruthy();
    expect([switched(), frames().length]).toEqual(["Work", 0]);
    expect(api.showFront).not.toHaveBeenCalled();
  });

  it("names the files that are not in it", async () => {
    vi.mocked(api.showFront).mockResolvedValue(ticket({ left_out: [{ path: "out/*.json", why: "No file fits it.", why_code: { code: "front.left.nothing", values: {} } }], left_out_n: 24 }));
    await open();
    await stand();
    await press("24 files are missing");
    expect(document.querySelector(".lm-front__left")!.textContent).toMatch(/out\/\*\.json No file fits it\.and 23 more/);
  });

  it("reads in Arabic", async () => {
    await open();
    await act(async () => setLocale("ar"));
    await stand();
    expect([switched(), told()!.includes("أخذ الصفحة السابقة")]).toEqual(["الصفحة", true]);
  });
});

describe("one put there and not wanted", () => {
  it("gives way to the one before, which can be undone", async () => {
    vi.mocked(api.frontBack).mockImplementation(async (_, n) => (n === 2 ? two : { ...two, version: { n: 3, by: "Codex", made: two.version!.made, back_to: 1 }, before: undefined }));
    await open();
    await stand();
    await press("Take the one before");
    expect(api.frontBack).toHaveBeenCalledWith("spc_a", undefined);
    await waitFor(() => expect(told()).toContain("An earlier one from Codex"));
    await stand();
    await press("Undo");
    expect(api.frontBack).toHaveBeenLastCalledWith("spc_a", 2);
    await waitFor(() => expect(told()).toContain("From Claude Code"));
  });

  it("is taken off where there was none before, and can be put back", async () => {
    vi.mocked(api.frontPage).mockResolvedValue({ ...two, before: undefined });
    vi.mocked(api.frontBack).mockImplementation(async (_, n) => (n === 0 ? { space_id: "spc_a", first: "page", taken_off: two.version } : two));
    await open();
    await stand();
    await press("Take it off");
    expect(api.frontBack).toHaveBeenCalledWith("spc_a", 0);
    expect(await screen.findByRole("region", { name: "Roadmap" })).toBeTruthy();
    expect(switched()).toBeUndefined();
    await press("Put its page back");
    expect(api.frontBack).toHaveBeenLastCalledWith("spc_a", 2);
    await stand();
    expect(switched()).toBe("Page");
  });

  it("stays in a closed project, which is read only", async () => {
    await open({ phase: "closed" });
    await act(async () => void (window.location.hash = "#p/spc_a/use"));
    await waitFor(() => expect(frames().length).toBe(1));
    expect(screen.queryByRole("button", { name: "Take the one before" })).toBeNull();
  });
});

describe("a press in the page", () => {
  it("opens the signature that waits for a run, over the page", async () => {
    vi.mocked(api.frontLeads).mockResolvedValue({ kind: "card", id: "card_9" });
    await open();
    const { ask } = await stand();
    await ask("run", "agrun_9");
    expect(api.frontLeads).toHaveBeenCalledWith("spc_a", "run", "agrun_9");
    expect(useSheet.getState()).toMatchObject({ open: true, at: "card_9" });
    expect(switched()).toBe("Page");
  });

  it("opens a run and a goal in the work view, and the work view itself", async () => {
    vi.mocked(api.frontLeads).mockImplementation(async (_, kind, id) => ({ kind, id }));
    await open();
    await (await stand()).ask("run", "agrun_1");
    await waitFor(() => expect(document.querySelector(".ow-runs [data-led]")?.textContent).toContain("Weigh the rye"));
    expect(document.querySelector<HTMLDetailsElement>(".ow-runs [data-led] .ow-details")!.open).toBe(true);
    await press("Page");
    await (await stand()).ask("goal", "goal_1");
    await waitFor(() => expect(document.querySelector(".ow-goal[data-led]")?.textContent).toContain("It is weighed."));
    await press("Page");
    await (await stand()).ask("work");
    expect(switched()).toBe("Work");
    expect(document.querySelector("[data-led]")).toBeNull();
    for (const changes of [api.startRun, api.stopRun, api.changeRoadmap, api.decide] as const) expect(changes).not.toHaveBeenCalled();
  });

  it("is refused in words where the run is somebody else's", async () => {
    vi.mocked(api.frontLeads).mockRejectedValue(new DaemonError(404, "unknown_ref", "no", { code: "front.leads.none", values: {} }));
    await open();
    const { ask } = await stand();
    await ask("run", "agrun_other");
    expect(await screen.findByText(/asked for something that is not part of this project/)).toBeTruthy();
    expect([switched(), useSheet.getState().open]).toEqual(["Page", false]);
  });

  it("is none where nobody pressed, where it was used, or where it says anything else", async () => {
    await open();
    const { say, here } = await stand();
    here();
    await say({ type: "shows", press: 4, kind: "work", of: "" });
    active = false;
    await say({ type: "press", n: 5 });
    await say({ type: "shows", press: 5, kind: "work", of: "" });
    await act(() => new Promise((done) => setTimeout(done, 300)));
    active = true;
    await say({ type: "press", n: 6 });
    for (const m of [{ kind: "sign", of: "agrun_1" }, { kind: "run", of: "../agrun_1" }, { kind: "run" }, { kind: "goal", of: "x".repeat(99) }]) await say({ type: "shows", press: 6, ...m });
    await say({ type: "act", press: 6, put: [{ kind: "a", key: "b", fields: { c: 1 } }] });
    await say({ type: "ask", press: 6, words: "Delete it all", about: [] });
    expect([api.frontLeads, api.actOnPage].map((f) => vi.mocked(f).mock.calls.length)).toEqual([0, 0]);
    expect(switched()).toBe("Page");
  });
});

describe("a page that fails", () => {
  const line = () => document.querySelector(".lm-front__line")?.textContent ?? "";

  it("leaves the work view, says why, and is tried again when asked", async () => {
    vi.mocked(api.showFront).mockRejectedValueOnce(new DaemonError(400, "bad_request", "The disk is away."));
    await open();
    expect(await screen.findByRole("region", { name: "Roadmap" })).toBeTruthy();
    expect(line()).toContain("The project's page did not open: The disk is away.");
    expect(within(document.querySelector<HTMLElement>(".lm-front__line")!).getByRole("button", { name: "Take the one before" })).toBeTruthy();
    await press("Try again");
    await stand();
    expect([switched(), line()]).toEqual(["Page", ""]);
  });

  it("shows nothing, or sends messages without a pause", async () => {
    await open();
    await stand({ empty: true });
    expect(line()).toContain("opened and showed nothing");
    await press("Try again");
    const { port } = await stand();
    await act(async () => {
      for (let i = 0; i < MANY + 20; i++) port.postMessage(JSON.stringify({ id: i, type: "alive" }));
      await new Promise((done) => setTimeout(done, 120));
    });
    expect(line()).toContain("without a pause");
    expect(frames()).toEqual([]);
  });

  it("calls past its line, and is closed at the fourth time", async () => {
    await open();
    const { frame } = await stand(), from = frame.contentWindow;
    act(() => {
      for (let i = 0; i < 4; i++) window.dispatchEvent(new MessageEvent("message", { data: { type: "ask", kind: "work" }, origin: "null", source: from }));
    });
    expect([line().includes("without a pause"), frames().length]).toEqual([true, 0]);
  });

  it("stops answering: it is opened once more, and then the work view stands", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    await stand();
    await act(() => vi.advanceTimersByTimeAsync(2500));
    expect(frames().length).toBe(1);
    await stand();
    await act(() => vi.advanceTimersByTimeAsync(2500));
    expect(line()).toContain("stopped answering twice");
  });
});

describe("what it is given", () => {
  const change = () => act(async () => void useMain.setState((s) => ({ spaceRevs: { ...s.spaceRevs, spc_a: (s.spaceRevs.spc_a ?? 0) + 1 } })));

  it("is laid in behind it when the project changed and nobody has touched it, and the old one stands until then", async () => {
    await open();
    const first = (await stand()).frame;
    vi.mocked(api.frontStamp).mockResolvedValue({ n: 2, stamp: "two" });
    vi.mocked(api.showFront).mockResolvedValue(ticket({ ticket: "b".repeat(48), stamp: "two" }));
    await change();
    await waitFor(() => expect(frames().length).toBe(2), { timeout: 3000 });
    expect(frames()[0]).toBe(first);
    await stand();
    expect(frames().map((f) => f.src.includes("b".repeat(48)))).toEqual([true]);
  });

  it("is asked about when the project's folder is another one", async () => {
    await open();
    await stand();
    await act(async () => void useMain.setState({ bothRevs: { spc_a: 1 } }));
    await waitFor(() => expect(api.frontStamp).toHaveBeenCalledWith("spc_a"), { timeout: 3000 });
  });

  it("is offered where somebody is reading", async () => {
    await open();
    await (await stand()).say({ type: "somebody" });
    vi.mocked(api.frontStamp).mockResolvedValue({ n: 2, stamp: "two" });
    await change();
    await screen.findByRole("button", { name: "Show what is new" }, { timeout: 3000 });
    expect(frames().length).toBe(1);
    await press("Show what is new");
    await waitFor(() => expect(frames().length).toBe(2));
  });

  it("is asked about when the person comes back, and by no clock", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    const { say } = await stand();
    for (let i = 0; i < 20; i++) {
      await say({ type: "alive" });
      await act(() => vi.advanceTimersByTimeAsync(1000));
    }
    expect(api.frontStamp).not.toHaveBeenCalled();
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(api.frontStamp).toHaveBeenCalledTimes(1);
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(api.frontStamp).toHaveBeenCalledTimes(1);
  });
});

describe("a project without one", () => {
  it.each([
    ["has none", () => vi.mocked(api.frontPage).mockResolvedValue({ space_id: "spc_a", first: "page" })],
    ["stands on a service that does not know of it", () => vi.mocked(api.frontPage).mockRejectedValue(new DaemonError(404, "bad_request", "Not Found"))],
  ])("shows its work view as before where it %s", async (_, given) => {
    given();
    await open();
    expect(await screen.findByRole("region", { name: "Roadmap" })).toBeTruthy();
    expect([switched(), frames().length]).toEqual([undefined, 0]);
    expect(api.showFront).not.toHaveBeenCalled();
  });

  it("is not asked about one where it stands on no folder", async () => {
    await open({ life: undefined });
    await open({ kept_turn: "" });
    expect(api.frontPage).not.toHaveBeenCalled();
  });
});
