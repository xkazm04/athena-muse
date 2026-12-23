// A built-up project's workspace in Use: the signed blueprint's panels in its archetype's arrangement,
// each drawn by the report's part of the same id or waiting for its first reading with where it reads,
// its column saying why it is in the plan, and what did not fit counted and opened from one panel.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { BlueprintPart, BuildUp, EngineStatus, RecordItem, ReportView, SpaceSummary, WorkspaceSpec } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { headDay } from "../shell/Head";
import { resetShell, useHead } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { arrange } from "./arrange";
import { fewNames, forgetWorkspaces, ghostFit, reasonsFor, tilesOf } from "./workspace";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
}));

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };
const P: SpaceSummary = {
  id: "spc_r",
  name: "Can we ship on the target date?",
  brief: "Can we ship 1.0 on 18 March?",
  apps: [],
  hue: 200,
  created: "2026-12-21T10:00:00Z",
  updated: "2026-12-21T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
  built_up: true,
  kinds: ["request", "commitment", "stat"],
};

const part = (id: string, role: BlueprintPart["role"], label: string, over: Partial<BlueprintPart> = {}): BlueprintPart => ({ id, role, label, state: "live", ...over });

const SPEC: WorkspaceSpec = {
  space_id: "spc_r",
  buildup_id: "bld_r",
  signed: "2026-12-21T10:00:00Z",
  title: "Can we ship on the target date?",
  intake: "interview",
  archetype: "flow",
  blueprint: {
    parts: [
      part("tracker", "source", "Tracker", { kind: "app" }),
      part("ci", "source", "CI", { kind: "app" }),
      part("path", "tile", "Critical path", { glyph: "graph" }),
      part("forecast", "tile", "Forecast", { glyph: "dist" }),
      part("levers", "tile", "Levers", { glyph: "steps" }),
      part("answer", "output", "An answer for Mara"),
      part("reply", "output", "Reply to Mara", { gate: true, state: "needs_signature" }),
    ],
    links: [
      { from: "tracker", to: "path" },
      { from: "ci", to: "forecast" },
      { from: "tracker", to: "forecast" },
      { from: "forecast", to: "reply" },
      { from: "path", to: "answer" },
    ],
  },
  grants: [
    { part: "tracker", label: "Tracker", kind: "app", access: "read" },
    { part: "ci", label: "CI", kind: "app", access: "read" },
  ],
  gates: ["Reply to Mara"],
  locks: [],
  develop: { path: "grow", why: "Ongoing" },
  carry: [],
  done: ["A date Mara can plan on"],
};

const DEFAULT_VIEW: ReportView = {
  spec: {
    v: 1,
    vocab: 1,
    title: "Can we ship on the target date?",
    question: "Where does this project stand?",
    blocks: [{ id: "d-request", kind: "stat", title: "Requests", span: 3, binding: { kind: "request", agg: "count" }, config: {} }],
  },
  default: true,
  rendered_at: "2026-12-21T10:00:00Z",
  dropped: 0,
  reasons: [],
  values: { "d-request": { count: 0 } },
  pinned: [],
};

const BUILDUP = {
  id: "bld_r",
  sentence: "Can we ship 1.0 on 18 March?",
  state: "signed",
  rev: 9,
  answers: [{ question: "goal", values: ["odds"], source: "you", at: "2026-12-21T09:59:00Z" }],
  plan: {
    parts: [{ id: "forecast", role: "tile", label: "Forecast" }],
    questions: [
      {
        id: "goal",
        module: "outcome",
        kind: "choice",
        ask: "What should the answer look like?",
        why: "",
        suggest: ["odds"],
        because: "",
        options: [
          { value: "odds", label: "The odds for 18 March", adds: ["forecast"] },
          { value: "date", label: "Just a date" },
        ],
      },
    ],
  },
} as unknown as BuildUp;

async function open(project: SpaceSummary = P) {
  window.location.hash = "#p/spc_r/use";
  resetMain();
  useMain.setState({ spaces: [project], spacesLoad: "ready", engine, active: "spc_r", waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
}

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  forgetWorkspaces();
  setLocale("en");
  vi.mocked(api.spaceReport).mockResolvedValue(DEFAULT_VIEW);
  vi.mocked(api.spaceWorkspace).mockResolvedValue(SPEC);
  vi.mocked(api.buildUp).mockResolvedValue(BUILDUP);
  vi.mocked(api.spaceRecords).mockResolvedValue([]);
  vi.mocked(api.reportEvidence).mockResolvedValue({ items: [], total: 0, region_rev: 1 });
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("a built-up project's workspace", () => {
  it("stands as its signed blueprint: one panel per tile, the plan's question, the sources it was signed to read", async () => {
    await open();
    const parts = await screen.findByRole("region", { name: "The report's parts" });
    const names = [...parts.querySelectorAll("[data-lm-panel]")].map((p) => p.getAttribute("aria-label"));
    // the flow leads with its figure (the forecast), then the blueprint's order
    expect(names).toEqual(["Forecast", "Critical path", "Levers"]);
    expect(within(parts).queryByRole("region", { name: "Requests" })).toBeNull(); // the default counts stay off
    expect(parts.hasAttribute("data-rows")).toBe(true);
    const head = useHead.getState().spec!;
    expect(head.title).toBe("Can we ship on the target date?");
    expect(head.sources!.map((s) => [s.label, s.state])).toEqual([
      ["Tracker", "idle"],
      ["CI", "idle"],
    ]);
  });

  it("accents the plan's key words in the head and reads its line of facts: role, day, counts", async () => {
    vi.mocked(api.spaceWorkspace).mockResolvedValue({ ...SPEC, title_key: "the target date", domain: "Software" });
    await open();
    await screen.findByRole("region", { name: "The report's parts" });
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("Can we ship on the target date?");
    const key = h1.querySelector("bdi.lm-title__key")!;
    expect(key.textContent).toBe("the target date");
    expect(h1.getAttribute("title")).toBe("Can we ship on the target date?");
    expect(useHead.getState().spec!.kicker).toEqual(["Can we ship on the target date?", "Software", headDay(DEFAULT_VIEW.rendered_at), "3 panels"]);
    expect(headDay(DEFAULT_VIEW.rendered_at)).toMatch(/Mon.*21|21.*Mon/);
  });

  it("accents a composed question's key words, isolated under Arabic, and none that are not in it", async () => {
    const asked = (question_key: string): ReportView => ({
      ...DEFAULT_VIEW,
      default: false,
      version: 2,
      spec: { ...DEFAULT_VIEW.spec, question: "Will Relay ship on time?", question_key },
    });
    vi.mocked(api.spaceReport).mockResolvedValue(asked("on time"));
    setLocale("ar");
    await open();
    await screen.findByRole("region", { name: "The report's parts" });
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.getAttribute("dir")).toBe("auto");
    expect([...h1.childNodes].map((n) => [n.nodeName, n.textContent])).toEqual([
      ["#text", "Will Relay ship "],
      ["BDI", "on time"],
      ["#text", "?"],
    ]);
    // the facts in Arabic, with Western digits
    expect(useHead.getState().spec!.kicker!.slice(-1)[0]).toMatch(/2/);
    cleanup();
    setLocale("en");
    vi.mocked(api.spaceReport).mockResolvedValue(asked("on schedule"));
    await open();
    await screen.findByRole("region", { name: "The report's parts" });
    expect(screen.getByRole("heading", { level: 1 }).querySelector(".lm-title__key")).toBeNull();
  });

  it("says each waiting panel's sources and what it feeds, and draws no figure it did not read", async () => {
    await open();
    const forecast = await screen.findByRole("region", { name: "Forecast" });
    expect(within(forecast).getByText("Not read yet · from CI, Tracker")).toBeTruthy();
    expect(forecast.querySelector("[data-lm-figure]")).toBeNull();
    expect(forecast.querySelector(".lm-w-ghost")).toBeTruthy();
    expect(within(forecast).getByText("Feeds Reply to Mara")).toBeTruthy();
  });

  it("opens a waiting panel's column with what it reads and feeds, and the answer that put it there", async () => {
    await open();
    const forecast = await screen.findByRole("region", { name: "Forecast" });
    await act(async () => void fireEvent.click(within(forecast).getByRole("button", { name: /Open Forecast/ })));
    const column = await screen.findByRole("complementary", { name: /Forecast/ });
    expect(within(column).getByText(/will show how the outcomes spread once Athena has read CI, Tracker/)).toBeTruthy();
    expect(within(column).getByText("Reply to Mara")).toBeTruthy();
    expect(within(column).getByText("waits for your signature")).toBeTruthy();
    expect(await within(column).findByText("The odds for 18 March")).toBeTruthy();
    expect(api.buildUp).toHaveBeenCalledWith("bld_r");
  });

  it("offers to arrange a waiting page once something is kept, and no longer once a report stands", async () => {
    await open();
    await screen.findByRole("region", { name: "The report's parts" });
    expect(screen.queryByRole("button", { name: "Ask Athena to arrange it" })).toBeNull(); // nothing kept: nothing to arrange
    expect(api.spaceRecords).toHaveBeenCalledWith("spc_r");
    cleanup();
    const record = { id: "rec_1", space_id: "spc_r", kind: "request", key: "k", rev: 1, by: "person", body: {}, created: "2026-12-23T10:00:00Z" } as unknown as RecordItem;
    vi.mocked(api.spaceRecords).mockResolvedValue([record]);
    const composed: ReportView = { ...DEFAULT_VIEW, default: false, version: 1 };
    vi.mocked(api.composeReport).mockResolvedValue(composed);
    await open();
    const ask = await screen.findByRole("button", { name: "Ask Athena to arrange it" });
    await act(async () => void fireEvent.click(ask));
    expect(api.composeReport).toHaveBeenCalledWith("spc_r");
    expect(screen.queryByRole("button", { name: "Ask Athena to arrange it" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ask Athena to arrange the report again from your records" })).toBeNull();
    expect(screen.queryByText("Arrange again")).toBeNull();
  });

  it("draws a panel from the report's part of the same id once the report has one", async () => {
    vi.mocked(api.spaceReport).mockResolvedValue({
      ...DEFAULT_VIEW,
      default: false,
      spec: { ...DEFAULT_VIEW.spec, blocks: [{ id: "forecast", kind: "stat", title: "Chance of the date", span: 4, binding: { kind: "stat", agg: "count" }, config: {} }] },
      values: { forecast: { count: 26 } },
    });
    await open();
    const forecast = await screen.findByRole("region", { name: "Forecast" });
    expect(forecast.querySelector("[data-lm-figure]")!.textContent).toContain("26");
    expect(forecast.querySelector(".lm-w-ghost")).toBeNull();
  });

  it("keeps the report's own arrangement for a project that was not built up, and asks for no workspace", async () => {
    await open({ ...P, built_up: undefined });
    const parts = await screen.findByRole("region", { name: "The report's parts" });
    expect(await within(parts).findByRole("region", { name: "Requests" })).toBeTruthy();
    expect(api.spaceWorkspace).not.toHaveBeenCalled();
  });

  it("keeps the report's own arrangement when the daemon has no spec to give", async () => {
    vi.mocked(api.spaceWorkspace).mockRejectedValue(new DaemonError(404, "unknown_ref", "not built up"));
    await open();
    const parts = await screen.findByRole("region", { name: "The report's parts" });
    expect(await within(parts).findByRole("region", { name: "Requests" })).toBeTruthy();
  });

  it("counts the panels the stage has no room for, and opens each from that count", async () => {
    const many = Array.from({ length: 11 }, (_, i) => part(`t${i}`, "tile", `Panel ${i}`, { glyph: "list" }));
    vi.mocked(api.spaceWorkspace).mockResolvedValue({ ...SPEC, archetype: "matrix", blueprint: { parts: [...many], links: [] } });
    await open();
    const parts = await screen.findByRole("region", { name: "The report's parts" });
    const fit = arrange("matrix", many.map((p) => ({ id: p.id, glyph: p.glyph })), 3);
    const more = within(parts).getByRole("region", { name: `${fit.spare.length} more panels` });
    const last = `Panel ${10}`;
    expect(parts.querySelector(`[data-lm-panel="t10"]`)!.hasAttribute("data-spare")).toBe(true);
    await act(async () => void fireEvent.click(within(more).getByRole("button", { name: `Open ${last}` })));
    expect(parts.querySelector(`[data-lm-panel="t10"]`)!.hasAttribute("data-focus")).toBe(true);
  });
});

describe("the workspace's words", () => {
  it("names two sources and counts the rest", () => {
    expect(fewNames(["A"])).toBe("A");
    expect(fewNames(["A", "B", "C", "D"])).toBe("A, B +2");
  });

  it("reads each panel's sources and outputs from the blueprint's links", () => {
    const tiles = tilesOf(SPEC);
    const forecast = tiles.find((x) => x.part.id === "forecast")!;
    expect(forecast.sources.map((s) => s.id)).toEqual(["ci", "tracker"]);
    expect(forecast.outputs.map((s) => s.id)).toEqual(["reply"]);
  });

  it("fills a wide panel with more of a drawing that repeats, stretches one of lines, and keeps the rest whole", () => {
    expect(ghostFit("timeline", 1200, 100)).toEqual({ repeat: 4, stretch: false });
    expect(ghostFit("timeline", 240, 128)).toEqual({ repeat: 1, stretch: false });
    expect(ghostFit("matrix", 600, 160)).toEqual({ repeat: 2, stretch: false });
    expect(ghostFit("spark", 900, 120)).toEqual({ repeat: 1, stretch: true });
    expect(ghostFit("spark", 240, 128)).toEqual({ repeat: 1, stretch: false });
    expect(ghostFit("map", 1200, 100)).toEqual({ repeat: 1, stretch: false });
  });

  it("finds the answer that put a panel in the plan, and none for one every plan has", () => {
    expect(reasonsFor(BUILDUP, "forecast")).toEqual([{ ask: "What should the answer look like?", answer: "The odds for 18 March", how: "you" }]);
    expect(reasonsFor(BUILDUP, "levers")).toEqual([]);
  });
});
