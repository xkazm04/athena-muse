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
      totals: { calls: 1, cost_usd: 0.00123, cost_estimated: true },
    });
    await act(async () => emit({ type: "turn_done", space_id: "", turn_id: "turn_1" }));
    expect(within(costs()).getByText("$0.0012")).toBeTruthy();
    expect(within(costs()).getByText("1 call, estimated by the daemon")).toBeTruthy();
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
