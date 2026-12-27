import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../lib/api";
import type { AppEvent, Card, EngineStatus, LedgerPage, SpaceSummary } from "../lib/contract";
import * as daemon from "../lib/daemon";
import { DaemonError } from "../lib/daemon";
import { App } from "./App";
import { SKIP_KEY } from "./firstRun";
import { isRedirected, parseHash, toHash } from "./route";
import { resetHer } from "../athena/store";
import { resetMain, useMain } from "./store";
import { DEFAULT_LOOK } from "../ui/look";

vi.mock("../lib/api");
vi.mock("../lib/windows");
vi.mock("../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(),
}));

const muse: EngineStatus = { engine: "muse", model: "muse-spark", key: "file", simulated: false };
const noKey: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };

const space = (id: string, name: string, over: Partial<SpaceSummary> = {}): SpaceSummary => ({
  id, name, brief: "", apps: [], hue: 120, created: "", updated: "", counts: { episodes: 0, facts: 0 }, ...over,
});

const card = (over: Partial<Card> = {}): Card => ({
  id: "card_1", space_id: "spc_a", action: "propose_brief", label: "Change the brief to: file by April",
  args: {}, state: "waiting", created: "2026-10-26T12:00:00Z", ...over,
});

const emptyLedger: LedgerPage = { rows: [], totals: { calls: 0, cost_usd: 0, cost_estimated: true } };

let emit: (e: AppEvent) => void = () => undefined;

function daemonAnswers(engine: EngineStatus, spaces: SpaceSummary[] = []) {
  vi.mocked(daemon.getConnection).mockResolvedValue({ url: "http://127.0.0.1:1", token: "t" });
  vi.mocked(api.engine).mockResolvedValue(engine);
  vi.mocked(api.spaces).mockResolvedValue(spaces);
  vi.mocked(api.activeSpace).mockResolvedValue({ space_id: "" });
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.ledger).mockResolvedValue(emptyLedger);
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.conversation).mockResolvedValue([]);
}

async function boot() {
  await act(async () => {
    render(<App />);
  });
}

beforeEach(() => {
  window.location.hash = "#projects";
  resetMain();
  resetHer();
  localStorage.clear();
  vi.mocked(daemon.subscribe).mockImplementation((fn) => {
    emit = fn;
    return () => undefined;
  });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("boot", () => {
  it("wakes with the seal, then shows the reason verbatim and retries when the daemon is down", async () => {
    vi.mocked(daemon.getConnection).mockRejectedValueOnce(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await boot();
    expect(screen.getByText("Athena's background service is not reachable")).toBeTruthy();
    daemonAnswers(muse);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(document.querySelector("[data-lumen]")).toBeTruthy();
  });

  it("opens the setup at its engine step when there is no key and the person has not skipped it", async () => {
    daemonAnswers(noKey);
    await boot();
    expect(window.location.hash).toBe("#setup/engine");
  });

  it("opens a showcase window on the shell, labelled simulated, without the first run", async () => {
    vi.stubEnv("VITE_ATHENA_SHOWCASE", "1");
    try {
      daemonAnswers(noKey);
      await boot();
      expect(screen.getByText("Simulated")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Connect Muse" })).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("paints the stored look at boot, and a look chosen in her window here too", async () => {
    localStorage.setItem(SKIP_KEY, "1");
    daemonAnswers(muse);
    vi.mocked(api.settings).mockResolvedValue({ look: { theme: "light", type_scale: "large", motion: "calm", palette: "lumen" } } as never);
    await boot();
    const root = document.documentElement;
    expect([root.getAttribute("data-theme"), root.getAttribute("data-type-scale"), root.getAttribute("data-motion")]).toEqual(["light", "large", "calm"]);
    await act(async () => emit({ type: "settings", look: { ...DEFAULT_LOOK, theme: "dark" } }));
    expect([root.getAttribute("data-theme"), root.getAttribute("data-type-scale")]).toEqual(["dark", "standard"]);
  });

  it("goes straight to the shell after a skip, and labels the simulated engine", async () => {
    localStorage.setItem(SKIP_KEY, "1");
    daemonAnswers(noKey);
    await boot();
    expect(screen.getByText("Simulated")).toBeTruthy();
    expect(window.location.hash).not.toContain("setup");
  });
});

describe("live events", () => {
  it("space_changed reloads the projects without a page reload", async () => {
    daemonAnswers(muse, [space("spc_a", "Taxes")]);
    await boot();
    const rail = () => screen.getByRole("navigation", { name: "Your projects" });
    expect(within(rail()).getByRole("button", { name: /Taxes/ })).toBeTruthy();
    vi.mocked(api.spaces).mockResolvedValue([space("spc_a", "Taxes"), space("spc_b", "Garden")]);
    await act(async () => emit({ type: "space_changed", space_id: "spc_b" }));
    expect(within(rail()).getByRole("button", { name: /Garden/ })).toBeTruthy();
  });

  it("an erased project's page gives way to all projects", async () => {
    daemonAnswers(muse, [space("spc_a", "Taxes")]);
    vi.mocked(api.retention).mockResolvedValue({ space_id: "spc_a", kept: [], stopped: [], elsewhere: "", erase: "Erasing it removes it for good." });
    vi.mocked(api.spaceRoutines).mockResolvedValue([]);
    vi.mocked(api.spaceSites).mockResolvedValue([]);
    vi.mocked(api.spaceApps).mockResolvedValue([]);
    vi.mocked(api.listAgents).mockResolvedValue([]);
    window.location.hash = "#projects/spc_a";
    resetMain();
    await boot();
    expect((screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement).value).toBe("Taxes");
    vi.mocked(api.spaces).mockResolvedValue([]);
    await act(async () => emit({ type: "space_changed", space_id: "spc_a", erased: true }));
    expect(useMain.getState().route).toEqual({ view: "projects" });
  });

  it("active_space moves her project; card_filed files a card to sign; engine relabels the bar", async () => {
    daemonAnswers(muse, [space("spc_a", "Taxes")]);
    await boot();
    expect(screen.queryByText("Simulated")).toBeNull();
    await act(async () => emit({ type: "active_space", space_id: "spc_a" }));
    expect(useMain.getState().active).toBe("spc_a");

    vi.mocked(api.cards).mockImplementation(async (state) => (state === "waiting" ? [card()] : []));
    await act(async () => emit({ type: "card_filed", card: card() }));
    expect(useMain.getState().waiting.map((c) => c.id)).toEqual(["card_1"]);

    await act(async () => emit({ type: "engine", status: noKey }));
    expect(screen.getByText("Simulated")).toBeTruthy();
  });

  it("turn_done reads again what her book's costs say", async () => {
    daemonAnswers(muse);
    window.location.hash = "#athena";
    resetMain();
    await boot();
    const costs = () => screen.getByRole("region", { name: "What it cost" });
    expect(within(costs()).getByText("No calls here yet.")).toBeTruthy();
    vi.mocked(api.ledger).mockResolvedValue({
      rows: [
        { id: 1, ts: "2026-10-26T12:00:00Z", surface: "turn", space_id: "", engine: "muse", model: "muse-spark",
          input_tokens: 1200, output_tokens: 80, cost_usd: 0.00123, cost_estimated: true, latency_ms: 940, ok: true },
      ],
      totals: { calls: 1, cost_usd: 0, cost_estimated: false, plan_calls: 1, plan_usd: 0.00123 },
    });
    await act(async () => emit({ type: "turn_done", space_id: "", turn_id: "turn_1" }));
    expect(within(costs()).getByText("Nothing billed")).toBeTruthy();
    expect(within(costs()).getByText(/worth \$0\.0012 at list prices/)).toBeTruthy();
  });
});

describe("the open project's report follows the daemon", () => {
  // The Use phase draws the report from the store; what reads it again is the store's, tested here.
  const view = { space_id: "spc_a", parts: [] } as never;
  async function onUse(kinds: string[]) {
    vi.mocked(api.spaces).mockResolvedValue([space("spc_a", "Taxes", { kinds: kinds as never }), space("spc_b", "Garden")]);
    vi.mocked(api.spaceReport).mockResolvedValue(view);
    vi.mocked(api.cards).mockResolvedValue([]);
    vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
    useMain.setState({ route: { view: "lumen", id: "spc_a", phase: "use" } });
    await act(async () => useMain.getState().loadSpaces());
    await act(async () => useMain.getState().loadReport("spc_a"));
    vi.mocked(api.spaceReport).mockClear();
  }
  const reads = () => vi.mocked(api.spaceReport).mock.calls.length;
  const send = (e: AppEvent) => act(async () => void useMain.getState().handleEvent(e));

  it("a report or records_changed for the open project reads it again; another project's does not", async () => {
    await onUse(["track"]);
    await send({ type: "records_changed", space_id: "spc_b" } as AppEvent);
    await send({ type: "report", space_id: "spc_b" } as AppEvent);
    expect(reads()).toBe(0);
    await send({ type: "records_changed", space_id: "spc_a" } as AppEvent);
    expect(reads()).toBe(1);
    await send({ type: "report", space_id: "spc_a" } as AppEvent);
    expect(reads()).toBe(2);
    expect(useMain.getState().reports.spc_a?.view).toBe(view);
  });

  it("a card filed or resolved reads it again, for its cards part", async () => {
    await onUse(["track"]);
    await send({ type: "card_filed", card: card() });
    await send({ type: "card_resolved", card: card({ state: "approved" }) } as AppEvent);
    expect(reads()).toBe(2);
  });

  it("a change of the kinds it keeps reads it again; a change that leaves the kinds as they were does not", async () => {
    await onUse(["track"]);
    await send({ type: "space_changed", space_id: "spc_a" });
    expect(reads()).toBe(0);
    vi.mocked(api.spaces).mockResolvedValue([space("spc_a", "Taxes", { kinds: ["track", "offer"] as never })]);
    await send({ type: "space_changed", space_id: "spc_a" });
    expect(reads()).toBe(1);
  });

  it("a refresh that fails keeps the report on screen and says why", async () => {
    await onUse(["track"]);
    vi.mocked(api.spaceReport).mockRejectedValueOnce(new DaemonError(503, "engine_unavailable", "The records could not be read."));
    await send({ type: "records_changed", space_id: "spc_a" } as AppEvent);
    const r = useMain.getState().reports.spc_a!;
    expect([r.view, r.load, r.problem]).toEqual([view, "problem", "The records could not be read."]);
  });

  it("arranging it again shows composing, then the new view; a refusal keeps the report and says why", async () => {
    await onUse(["track"]);
    const next = { space_id: "spc_a", parts: [], pinned: [] } as never;
    let answer: (v: never) => void = () => undefined;
    vi.mocked(api.composeReport).mockImplementationOnce(() => new Promise((r) => (answer = r)));
    let done: Promise<void> = Promise.resolve();
    act(() => void (done = useMain.getState().composeReport("spc_a")));
    expect(useMain.getState().reports.spc_a?.composing).toBe(true);
    await act(async () => {
      answer(next);
      await done;
    });
    expect([useMain.getState().reports.spc_a?.view, useMain.getState().reports.spc_a?.composing]).toEqual([next, false]);
    vi.mocked(api.composeReport).mockRejectedValueOnce(new DaemonError(409, "space_busy", "Athena is arranging it already."));
    await act(async () => useMain.getState().composeReport("spc_a"));
    const r = useMain.getState().reports.spc_a!;
    expect([r.view, r.composing, r.composeProblem]).toEqual([next, false, "Athena is arranging it already."]);
  });

  it("a verdict goes to the daemon for that record, and a pin sends the whole pinned list", async () => {
    await onUse(["track"]);
    vi.mocked(api.trackVerdict).mockResolvedValue(undefined as never);
    await act(async () => void (await useMain.getState().verdict("rec_1", { verdict: "keep" } as never)));
    expect(api.trackVerdict).toHaveBeenCalledWith("rec_1", { verdict: "keep" });
    useMain.setState({ reports: { spc_a: { ...useMain.getState().reports.spc_a!, view: { space_id: "spc_a", parts: [], pinned: ["b1"] } as never } } });
    vi.mocked(api.setReportPins).mockResolvedValue({ space_id: "spc_a", parts: [], pinned: ["b1", "b2"] } as never);
    await act(async () => useMain.getState().pinBlock("spc_a", "b2", true));
    expect(api.setReportPins).toHaveBeenLastCalledWith("spc_a", ["b1", "b2"]);
    vi.mocked(api.setReportPins).mockResolvedValue({ space_id: "spc_a", parts: [], pinned: ["b2"] } as never);
    await act(async () => useMain.getState().pinBlock("spc_a", "b1", false));
    expect(api.setReportPins).toHaveBeenLastCalledWith("spc_a", ["b2"]);
  });

  it("nothing is read while no project's report is open", async () => {
    await onUse(["track"]);
    useMain.setState({ route: { view: "projects" } });
    await send({ type: "records_changed", space_id: "spc_a" } as AppEvent);
    await send({ type: "card_filed", card: card() });
    expect(reads()).toBe(0);
  });
});

describe("routes", () => {
  it.each([
    "#home",
    "#projects",
    "#projects/spc_a",
    "#projects/core",
    "#projects/spc_a/memory",
    "#projects/core/memory",
    "#athena",
    "#athena/p3",
    "#chores",
    "#lab",
    "#start",
    "#twins",
    "#twin/new",
    "#twin/tw_1",
    "#twin/tw_1/voice",
    "#twin/tw_1/entry",
    "#twin/tw_1/mission/ms_1",
    "#twin/tw_1/draft/dr_1",
  ])("%s round-trips", (hash) => expect(toHash(parseHash(hash))).toBe(hash));

  it("reads a twin's nested pages and a new twin; a nested page with nothing after it is the twin itself", () => {
    expect(parseHash("#twin/new")).toEqual({ view: "twin", id: null });
    expect(parseHash("#/twin/tw_1/mission/ms_3")).toEqual({ view: "twin_mission", id: "tw_1", mission: "ms_3" });
    expect(parseHash("#twin/tw_1/draft/dr_2")).toEqual({ view: "twin_draft", id: "tw_1", draft: "dr_2" });
    expect(parseHash("#twin")).toEqual({ view: "twins" });
    expect(parseHash("#twin/tw_1/mission")).toEqual({ view: "twin", id: "tw_1" });
  });

  it("sends the stage's old addresses to the build-up, which superseded it (ADR 0099)", () => {
    for (const hash of ["#stage", "#stage/new", "#/stage/drf_1"]) {
      expect(parseHash(hash)).toEqual({ view: "buildup", id: null });
      expect(isRedirected(hash)).toBe(true);
    }
    expect(isRedirected("#start")).toBe(false);
    expect(isRedirected("#stages")).toBe(false);
  });

  it("rewrites a stage address in place, so Back does not return to it", async () => {
    localStorage.setItem(SKIP_KEY, "1");
    daemonAnswers(muse);
    window.location.hash = "#stage/new";
    resetMain();
    await boot();
    expect(window.location.hash).toBe("#start");
    expect(useMain.getState().route).toEqual({ view: "buildup", id: null });
  });
});
