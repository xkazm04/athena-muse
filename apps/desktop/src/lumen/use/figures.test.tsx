// The figures in panels: a graph of work, a gauge, an evidence matrix, a map and a gallery, and a trend's
// rows, each at L0 on the daemon's values and at L1 with all of its data; an empty one says so; and a
// built-up project's tile drawn by the part that names it, or by a part of her reply while it stands.
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Block, BlockKind, BlockValue, GraphValue, ReportView, SpaceSummary, WorkspaceSpec } from "../../lib/contract";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell, useLayers } from "../shell/state";
import { resetTurn, useTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import type { PartScope } from "./context";
import { layersOf, scaleOf, Web, wordsTo } from "./figures";
import { Scoped } from "./panel";
import { RENDERERS, stateOf } from "./parts";
import { forgetWorkspaces } from "./workspace";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
}));

const block = (kind: BlockKind, over: Partial<Block> = {}): Block => ({ id: `b-${kind}`, kind, title: `The ${kind}`, span: 6, config: {}, ...over });

const VIEW: ReportView = {
  spec: { v: 1, vocab: 3, title: "Relay", blocks: [] },
  default: false,
  rendered_at: "2026-12-21T10:00:00Z",
  dropped: 0,
  reasons: [],
  values: {},
  pinned: [],
};

const scope = (panelId: string): PartScope => ({ spaceId: "spc_r", on: "report", view: VIEW, panelId, reload: vi.fn() });
const body = (b: Block, v: BlockValue | undefined): ReactNode => <Scoped scope={scope(b.id)}>{RENDERERS[b.kind].body(b, v)}</Scoped>;
const more = (b: Block, v: BlockValue | undefined): ReactNode => <Scoped scope={scope(b.id)}>{RENDERERS[b.kind].more!(b, v)}</Scoped>;

const GRAPH: GraphValue = {
  nodes: [
    { key: "identity", label: "Identity", state: "done", critical: false, record_id: "rec_1" },
    { key: "sync", label: "Sync engine", state: "open", critical: true, record_id: "rec_2", due: "2026-03-08" },
    { key: "desktop", label: "Desktop", state: "late", critical: false, record_id: "rec_3", due: "2026-03-01" },
    { key: "mobile", label: "Mobile", state: "open", critical: true, record_id: "rec_4", due: "2026-03-12" },
    { key: "rollout", label: "Rollout", state: "open", critical: true, record_id: "rec_5", due: "2026-03-18" },
  ],
  edges: [
    { from: "identity", to: "sync", critical: false },
    { from: "sync", to: "desktop", critical: false },
    { from: "sync", to: "mobile", critical: true },
    { from: "desktop", to: "rollout", critical: false },
    { from: "mobile", to: "rollout", critical: true },
  ],
  more: 0,
};

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  setLocale("en");
  resetShell();
  vi.mocked(api.reportEvidence).mockResolvedValue({ items: [], total: 0, region_rev: 1 });
  vi.mocked(api.recordHistory).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("each figure at L0 and L1", () => {
  it("draws the work in layers, marks the chain that sets the date and names where it starts", () => {
    const b = block("graph", { binding: { kind: "commitment" } });
    render(<>{body(b, { graph: GRAPH })}</>);
    expect(screen.getByText("Sync engine sets the date")).toBeTruthy();
    expect(document.querySelector("[data-lm-figure]")!.textContent).toMatch(/^≈ /);
    const svg = document.querySelector(".lm-f-web")!;
    expect(svg.getAttribute("direction")).toBe("ltr");
    expect([...svg.querySelectorAll(".lm-f-node[data-crit]")].map((n) => n.getAttribute("data-ref")!.split(":")[0])).toEqual(["Sync engine", "Mobile", "Rollout"]);
    expect(svg.querySelectorAll(".lm-f-edges path[data-crit]").length).toBe(2);
    expect(svg.querySelector('.lm-f-node[data-state="done"] .lm-f-tick')).toBeTruthy();
    expect(layersOf(GRAPH).get("rollout")).toBe(3);
    // a short panel leaves the discs unnamed rather than stack one's name on the next (each keeps its title)
    expect(svg.querySelector(".lm-f-name")).toBeNull();
    expect(svg.querySelectorAll(".lm-f-node title").length).toBe(5);
    cleanup();
    render(
      <Scoped scope={scope(b.id)}>
        <Web graph={GRAPH} size={{ w: 640, h: 400 }} name="The graph" />
      </Scoped>,
    );
    expect([...document.querySelectorAll(".lm-f-name")].map((x) => x.textContent)).toEqual(["Identity", "Sync engine", "Desktop", "Mobile", "Rollout"]);
    cleanup();
    render(<>{more(b, { graph: GRAPH })}</>);
    const chain = screen.getByRole("heading", { name: "The chain that sets the date" }).parentElement!;
    expect(within(chain).getAllByRole("button").map((x) => x.querySelector("b")!.textContent)).toEqual(["Sync engine", "Mobile", "Rollout"]);
    expect(screen.getByText("Past due")).toBeTruthy();
  });

  it("sets a gauge on its own range, the first reading marked, and no target anywhere", () => {
    const b = block("gauge", { binding: { kind: "stat", filter: { metric: "on_time_chance" }, agg: "last", field: "value" } });
    const v: BlockValue = { gauge: { value: 26, low: 0, high: 100, n: 2, first: 19 }, unit: "percent" };
    render(<>{body(b, v)}</>);
    expect(document.querySelector("[data-lm-figure]")!.textContent).toBe("26%");
    expect(screen.getByText(/between 0% and 100% · first 19%/)).toBeTruthy();
    expect(document.querySelector(".lm-f-first")).toBeTruthy();
    expect(document.querySelector(".lm-f-in [data-lm-figure]")).toBeTruthy(); // a ring with room holds its figure
    expect(document.body.textContent).not.toMatch(/target/i);
    cleanup();
    render(<>{more(b, v)}</>);
    expect(screen.getByText("First reading")).toBeTruthy();
    expect(screen.getByText(/No target is set/)).toBeTruthy();
  });

  it("sets sources against claims, each cell's words opening its record, nothing scored", () => {
    const b = block("matrix", { binding: { kind: "finding" } });
    const v: BlockValue = {
      matrix: {
        sources: ["Lena", "Omar"],
        claims: ["Systems", "Testing"],
        cells: [
          { source: "Lena", claim: "Systems", holds: "shown", record_id: "rec_a", quote: "Rebuilt the grid" },
          { source: "Omar", claim: "Testing", holds: "missing", record_id: "rec_b" },
        ],
        more: 0,
      },
    };
    render(<>{body(b, v)}</>);
    const grid = screen.getByRole("table");
    expect(within(grid).getAllByRole("columnheader").map((x) => x.textContent)).toEqual(["", "Systems1 shown", "Testing0 shown"]); // each claim with how many show it in work
    expect(within(grid).getAllByRole("rowheader").map((x) => x.textContent)).toEqual(["Lena", "Omar"]);
    expect(grid.querySelectorAll('[data-holds="shown"]').length).toBe(1);
    expect(grid.querySelectorAll('[data-holds="none"]').length).toBe(2);
    expect(screen.getByText("Not covered yet")).toBeTruthy();
    cleanup();
    render(<>{more(b, v)}</>);
    expect(screen.getByText(/Shown in work · “Rebuilt the grid”/)).toBeTruthy();
    expect(screen.getByText(/Nothing is scored or ranked/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull(); // the grid stands on the left at L1, not again in the column
  });

  it("draws places on a plain projection with a scale from the readings, and fetches nothing", () => {
    const b = block("map", { binding: { kind: "stat", filter: { metric: "asking_price_per_m2" }, field: "value" } });
    const v: BlockValue = {
      map: {
        places: [
          { lat: 50.075, lon: 14.44, value: 148000, record_id: "rec_1", label: "Slezská" },
          { lat: 50.078, lon: 14.45, value: 139000, record_id: "rec_2", label: "Mánesova" },
          { lat: 50.071, lon: 14.437, value: 152000, record_id: "rec_3", label: "Korunní" },
        ],
        unplaced: 1,
        more: 0,
      },
      unit: "CZK",
    };
    render(<>{body(b, v)}</>);
    expect(document.querySelector("[data-lm-figure]")!.textContent).toBe("3");
    const svg = document.querySelector(".lm-f-map")!;
    expect(svg.getAttribute("direction")).toBe("ltr");
    expect(svg.querySelectorAll(".lm-f-place").length).toBe(3);
    expect(svg.querySelector("image")).toBeNull();
    expect(svg.querySelector(".lm-f-scale text")!.textContent).toMatch(/m$/);
    expect(scaleOf(1.2).text).toBe("250 m");
    expect(scaleOf(12).text).toBe("2 km");
    cleanup();
    render(<>{more(b, v)}</>);
    expect(screen.getByText("Read with no place")).toBeTruthy();
    expect([...document.querySelectorAll(".lm-rows b")].map((x) => x.textContent)).toEqual(["Mánesova", "Slezská", "Korunní"]); // cheapest first
  });

  it("shows the project's pictures read from its own files, each with its caption", async () => {
    vi.mocked(api.spaceFile).mockResolvedValue(new Blob(["x"], { type: "image/webp" }));
    const own = URL.createObjectURL; // jsdom has none: the test lends one and takes it back
    URL.createObjectURL = () => "blob:frame";
    const b = block("gallery", { binding: { kind: "file" } });
    const v: BlockValue = {
      gallery: {
        frames: [
          { file_id: "fil_1", name: "grovekeeper.webp", mime: "image/webp", record_id: "rec_1", caption: "Grovekeeper" },
          { file_id: "fil_2", name: "tideborn.webp", mime: "image/webp", record_id: "rec_2" },
        ],
        other: 0,
        more: 0,
      },
    };
    render(<>{body(b, v)}</>);
    await waitFor(() => expect(document.querySelectorAll("img").length).toBe(2));
    expect(api.spaceFile).toHaveBeenCalledWith("spc_r", "fil_1");
    expect(screen.getByAltText("Grovekeeper")).toBeTruthy();
    expect(screen.getByAltText("tideborn.webp")).toBeTruthy(); // no caption: its name
    // L2: the picture's record is drawn in its own layer, outside the part, large and with its history
    act(() => useLayers.setState({ focused: b.id }));
    act(() => screen.getByAltText("Grovekeeper").closest("button")!.click());
    const record = useLayers.getState().record;
    expect(record?.title).toBe("Grovekeeper");
    cleanup();
    render(<>{record!.body}</>);
    await waitFor(() => expect(document.querySelector("img.lm-f-big")?.getAttribute("alt")).toBe("Grovekeeper"));
    expect(api.recordHistory).toHaveBeenCalledWith("rec_1");
    // L1's column lists the pictures by caption rather than drawing them twice
    cleanup();
    render(<>{more(b, v)}</>);
    expect([...document.querySelectorAll(".lm-rows b")].map((x) => x.textContent)).toEqual(["Grovekeeper", "tideborn.webp"]);
    expect(document.querySelectorAll("img").length).toBe(0);
    URL.createObjectURL = own;
  });

  it("draws a trend's rows side by side, each with its latest reading", () => {
    const rows = [
      { label: "Flaky tests", binding: { kind: "stat" as const, filter: { metric: "flaky" }, agg: "series" as const, field: "value" } },
      { label: "Open blocking bugs", binding: { kind: "stat" as const, filter: { metric: "bugs" }, agg: "series" as const, field: "value" } },
    ];
    const b = block("trend", { config: { rows } });
    const v: BlockValue = {
      rows: [
        { label: "Flaky tests", series: [{ t: "2026-03-01T00:00:00Z", v: 1.2 }, { t: "2026-03-02T00:00:00Z", v: 3.1 }], unit: "percent" },
        { label: "Open blocking bugs", series: [{ t: "2026-03-01T00:00:00Z", v: 12 }, { t: "2026-03-02T00:00:00Z", v: 7 }], unit: "count" },
      ],
    };
    render(<>{body(b, v)}</>);
    expect(screen.getByText("Flaky tests")).toBeTruthy();
    expect(screen.getByText("3.1%")).toBeTruthy();
    expect(document.querySelectorAll(".lm-f-sig svg").length).toBe(2);
    expect(RENDERERS.trend.sub!(b, v)).toBe("2 signals");
  });

  it("says a figure with nothing to draw is empty in its own words, and one with no value is partly shown", () => {
    expect(stateOf(block("graph"), { graph: { nodes: [], edges: [], more: 0 } }, undefined)).toEqual({ state: "empty", empty: "No work to draw yet." });
    expect(stateOf(block("gauge"), {}, undefined)).toEqual({ state: "empty", empty: "No reading to set on its range yet." });
    expect(stateOf(block("map"), { map: { places: [], unplaced: 2, more: 0 } }, undefined).state).toBe("empty");
    expect(stateOf(block("gallery"), undefined, undefined).state).toBe("partial");
    expect(stateOf(block("trend", { config: { rows: [] } }), { rows: [{ label: "A", series: [] }] }, undefined).state).toBe("empty");
    expect(stateOf(block("graph"), { graph: GRAPH }, undefined).state).toBe("ready");
  });

  it("cuts a long name at a word's end, never inside one", () => {
    expect(wordsTo("Conflict recovery after reconnect", 20)).toBe("Conflict recovery…");
    expect(wordsTo("Short", 20)).toBe("Short");
    expect(wordsTo("Supercalifragilistic", 8)).toBe("");
  });
});

// ---------- a tile drawn by the part that names it ----------

const P: SpaceSummary = {
  id: "spc_r",
  name: "Relay",
  brief: "Will the release ship on time?",
  apps: [],
  hue: 200,
  created: "2026-12-21T10:00:00Z",
  updated: "2026-12-21T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
  built_up: true,
  kinds: ["commitment", "stat"],
};

const SPEC: WorkspaceSpec = {
  space_id: "spc_r",
  buildup_id: "bld_r",
  signed: "2026-12-21T10:00:00Z",
  title: "Will the release ship on time?",
  intake: "interview",
  archetype: "flow",
  blueprint: {
    parts: [
      { id: "tracker", role: "source", label: "Tracker", kind: "app", state: "live" },
      { id: "web", role: "tile", label: "Critical path", glyph: "graph", state: "live" },
      { id: "forecast", role: "tile", label: "Forecast", glyph: "dist", state: "live" },
      { id: "levers", role: "tile", label: "Levers", glyph: "steps", state: "live" },
    ],
    links: [{ from: "tracker", to: "web" }],
  },
  grants: [{ part: "tracker", label: "Tracker", kind: "app", access: "read" }],
  gates: [],
  locks: [],
  develop: { path: "grow", why: "Ongoing" },
  carry: [],
  done: [],
};

const FILLED: ReportView = {
  ...VIEW,
  spec: {
    ...VIEW.spec,
    question: "Will Relay ship on time?",
    blocks: [
      { id: "chance", kind: "gauge", title: "Chance to ship on time", span: 4, binding: { kind: "stat", agg: "last", field: "value" }, config: {} },
      { id: "path", kind: "graph", title: "What sets the date", span: 6, binding: { kind: "commitment" }, config: {}, tile: "web" },
    ],
  },
  values: { chance: { gauge: { value: 26, low: 0, high: 100, n: 1 }, unit: "percent" }, path: { graph: GRAPH } },
};

async function open() {
  window.location.hash = "#p/spc_r/use";
  resetMain();
  useMain.setState({ spaces: [P], spacesLoad: "ready", engine: { engine: "scripted", model: "scripted", key: "absent", simulated: true }, active: "spc_r", waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
}

describe("a part fills its tile", () => {
  beforeEach(() => {
    resetVoice();
    resetTurn();
    forgetWorkspaces();
    vi.mocked(api.spaceReport).mockResolvedValue(FILLED);
    vi.mocked(api.spaceWorkspace).mockResolvedValue(SPEC);
    vi.mocked(api.spaceRecords).mockResolvedValue([]);
    vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
    vi.mocked(api.cards).mockResolvedValue([]);
  });

  it("draws a tile from the part that names it, under the tile's id and label, and leaves the others waiting", async () => {
    await open();
    const parts = await screen.findByRole("region", { name: "The report's parts" });
    const web = parts.querySelector('[data-lm-panel="web"]')!;
    expect(web.getAttribute("aria-label")).toBe("Critical path");
    expect(web.querySelector(".lm-f-web")).toBeTruthy();
    expect(parts.querySelector('[data-lm-panel="path"]')).toBeNull(); // drawn in its tile, not beside it
    expect(parts.querySelector('[data-lm-panel="forecast"] .lm-w-ghost')).toBeTruthy(); // nothing fills it: it waits
    expect(parts.querySelector('[data-lm-panel="chance"]')).toBeTruthy(); // a part beyond the blueprint follows
  });

  it("lets a part of her reply take its tile while the reply stands", async () => {
    const own = globalThis.CSS; // jsdom has no CSS.escape: the lens following the reply needs one
    globalThis.CSS = { ...own, escape: (s: string) => s } as typeof CSS;
    await open();
    const reply: Block = { id: "part-1", kind: "graph", title: "The path as it stands", span: 12, binding: { kind: "commitment" }, config: {}, tile: "web" };
    await act(async () => {
      useTurn.setState({ turnId: "trn_1", spaceId: "spc_r", blocks: [{ blocks: [reply], values: { "part-1": { graph: GRAPH } }, dropped: 0, reasons: [] }] });
    });
    const parts = await screen.findByRole("region", { name: "The report's parts" });
    const shown = parts.querySelector('[data-lm-panel="reply-trn_1-1-part-1"]')!;
    expect(shown).toBeTruthy();
    expect(shown.getAttribute("aria-label")).toBe("The path as it stands");
    expect(parts.querySelector('[data-lm-panel="web"]')).toBeNull(); // the reply stands in its place
    const ids = [...parts.querySelectorAll("[data-lm-panel]")].map((p) => p.getAttribute("data-lm-panel"));
    expect(ids.slice(0, 2)).toEqual(["forecast", "reply-trn_1-1-part-1"]); // the tile's own slot, after the flow's lead
    globalThis.CSS = own;
  });

  it("words a part left out by its code in the reader's language, and an older reason as written", async () => {
    const why = "“Path”: the blueprint has no tile “garden”.";
    const old = "“Followers”: this project keeps no follower readings yet.";
    vi.mocked(api.spaceReport).mockResolvedValue({
      ...FILLED,
      dropped: 2,
      reasons: [why, old],
      reasons_code: [
        { code: "report.reason", values: { who: { code: "report.who.title", values: { title: "Path" } }, why: { code: "report.tile.unknown", values: { tile: "garden" } } } },
        { code: "common.text", values: { text: old } },
      ],
    });
    await open();
    await act(async () => setLocale("ar")); // the stage remounts in the reader's language
    const chip = await screen.findByText((_, el) => !!el?.classList.contains("lm-chip--warn") && !!el.getAttribute("title"));
    const lines = chip.getAttribute("title")!.split("\n");
    expect(lines[0]).toContain("لا لوحة «");
    expect(lines[0]).toContain("garden");
    expect(lines[0]).not.toContain("blueprint");
    expect(lines[1]).toContain(old); // no code of its own: as written, in its own direction
  });
});
