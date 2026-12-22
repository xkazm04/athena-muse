// The chores as a Lumen place (ADR 0005, ADR 0099), over a mocked daemon: the library proven first and by
// area, colours that never make a rehearsal look proven, a chore's record read whole (its promise, where it
// stands, the bench's figures on invented cases, its proofs, its brief and the command), a record that
// cannot be read, where the library stands, a chore of the person's own through the build-up, and what
// Athena does on her own in every project, naming a project that could not be read.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { BenchSummary, ChoreDetail, ChoreSummary, EngineStatus, Routine, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { parseHash, toHash } from "../../main/route";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { STATUS, VERDICT, arrange, dollars, passTone, tally } from "./choreWords";
import routinesFixture from "./project/routines.fixture.json";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
}));

// --- fixtures (invented; the figures are made up for these tests, not bench results) ---

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };

const space = (over: Partial<SpaceSummary> = {}): SpaceSummary => ({
  id: "spc_a",
  name: "Taxes",
  brief: "",
  apps: [],
  hue: 210,
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-10T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
  ...over,
});

const bench = (over: Partial<BenchSummary> = {}): BenchSummary => ({
  verdict: "exceeds",
  reasons: ["Recall 0.83 against a bar of 0.75", "No false claims"],
  found: 10,
  eligible: 12,
  value_found_usd: 10400,
  value_total_usd: 12500.5,
  false_claims: 0,
  duplicates: 1,
  traps_filed: 0,
  turns: 14,
  minutes: 38.44,
  engine: "claude_code",
  model: "claude-dev",
  run_at: "2026-10-27T09:30:00Z",
  ...over,
});

const chore = (over: Partial<ChoreSummary> = {}): ChoreSummary => ({
  id: "paper-flip-through",
  title: "A parent's mail, filmed once",
  short_title: "A parent's medical mail",
  promise: "A parent's pile of medical mail filmed once, every date and dollar read twice.",
  category: "health",
  job: "contest",
  senses: ["paper"],
  featured: "rehearsed",
  origin: "library",
  bench: bench(),
  ...over,
});

const CHORES: ChoreSummary[] = [
  chore({ id: "plain", title: "A plain chore", short_title: "Plain", senses: [], featured: "unproven", bench: undefined, category: "housing", job: "claim" }),
  chore({ id: "renovation-witness", title: "A kitchen remodel held to its walks", short_title: "Remodel walks", senses: ["walk"], featured: "unproven", bench: undefined, category: "construction" }),
  chore(),
  chore({ id: "prior-auth", title: "A plan denial appealed", short_title: "Plan denial", senses: ["paper", "call"], featured: "failing", bench: bench({ verdict: "short", engine: "muse", model: "muse-spark", cost_usd: 0.4213 }) }),
  chore({ id: "care-circle", title: "A parent home from hospital", short_title: "A parent's care", senses: ["circle", "paper"], featured: "proven", category: "family", job: "comply", bench: bench({ verdict: "meets" }), origin: "yours" }),
];

const detail = (over: Partial<ChoreDetail> = {}): ChoreDetail => ({
  chore: chore({ bench: bench({ cost_usd: 1234.5 }) }),
  brief: "An adult child films **a parent's pile of mail** once.",
  persona: "An adult child handling a retired parent's mail",
  apps: [
    { app_id: "camera", name: "Phone camera" },
    { app_id: "harbor", name: "Harbor Health member portal" },
  ],
  proofs: [
    { sense: "paper", id: "field-agreement", question: "Do the two reads agree on dates and dollars?", bar: 0.9, op: ">=", passed: true, n: 212, measured: 0.934, note: "Six fields were asked instead of read." },
    { sense: "paper", id: "misreads", question: "How many fields were misread?", bar: 0.02, op: "<=", passed: false, n: 212, measured: 0.05 },
  ],
  backends: { reader: "fixture", segmenter: "fixture" },
  ...over,
});

async function open(hash: string, over: Partial<ReturnType<typeof useMain.getState>> = {}) {
  window.location.hash = hash;
  resetMain();
  useMain.setState({ spaces: [], spacesLoad: "ready", engine, active: "", waiting: [], ...over });
  await act(async () => {
    render(<Shell />);
  });
}

const h1 = () => screen.getByRole("heading", { level: 1 }).textContent;
const panel = (name: string) => screen.getByRole("region", { name });
const rows = (library: HTMLElement) => [...library.querySelectorAll(".lm-row b")].map((b) => b.textContent);

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.chores).mockResolvedValue(CHORES);
  vi.mocked(api.chore).mockResolvedValue(detail());
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
});

describe("the library", () => {
  it("puts featured chores first by where they stand (proven, rehearsed, failing, unproven), then by title, and the rest after", async () => {
    expect(arrange(CHORES).map((c) => c.id)).toEqual(["care-circle", "paper-flip-through", "prior-auth", "renovation-witness", "plain"]);
    await open("#chores");
    expect(h1()).toBe("5 chores");
    const library = panel("The library");
    expect(within(library).getByText("5 chores, proven first")).toBeTruthy();
    expect(rows(library)).toEqual(["A parent's care", "A parent's medical mail", "Plan denial", "Remodel walks", "Plain"]);
    const care = within(library).getByRole("button", { name: /A parent's care/ });
    expect(care.getAttribute("title")).toBe("A parent home from hospital");
    expect(care.textContent).toContain("Family & estate · Stay compliant · yours");
  });

  it("only a chore proven on Meta reads good: a rehearsal, a bench verdict or a proof on fixtures never does", async () => {
    expect(STATUS.proven.tone).toBe("good");
    expect([STATUS.rehearsed.tone, STATUS.failing.tone, STATUS.unproven.tone]).not.toContain("good");
    expect(Object.values(VERDICT).map((v) => v.tone)).not.toContain("good");
    expect(passTone(true, "proven")).toBe("good");
    expect(passTone(true, "rehearsed")).not.toBe("good");
    expect(passTone(false, "proven")).toBe("bad");
    await open("#chores");
    const library = panel("The library");
    const tone = (name: RegExp) => within(library).getByRole("button", { name }).querySelector(".lm-pl-state");
    expect(tone(/A parent's care/)?.textContent).toBe("Proven on Meta");
    expect(tone(/A parent's care/)?.getAttribute("data-tone")).toBe("good");
    expect(tone(/medical mail/)?.textContent).toBe("Rehearsed on fixtures");
    expect(tone(/medical mail/)?.getAttribute("data-tone")).not.toBe("good");
    expect(tone(/Plan denial/)?.textContent).toBe("A proof is failing");
  });

  it("counts each area, cannot pick an area with none, and narrows to one and back", async () => {
    await open("#chores");
    const library = panel("The library");
    const areas = within(library).getByRole("group", { name: "Areas" });
    expect(within(areas).getByRole("button", { name: "All areas · 5" }).getAttribute("aria-pressed")).toBe("true");
    expect((within(areas).getByRole("button", { name: "Freight & trade · 0" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => void fireEvent.click(within(areas).getByRole("button", { name: "Health & clinics · 2" })));
    expect(within(library).getByText("2 chores in Health & clinics")).toBeTruthy();
    expect(rows(library)).toEqual(["A parent's medical mail", "Plan denial"]);
    await act(async () => void fireEvent.click(within(areas).getByRole("button", { name: "Health & clinics · 2" })));
    expect(rows(library)).toHaveLength(5);
  });

  it("says where the library stands, one count per standing", async () => {
    expect(tally(CHORES)).toEqual({ proven: 1, rehearsed: 1, failing: 1, unproven: 2 });
    await open("#chores");
    const standing = [...panel("Where they stand").querySelectorAll("li")].map((li) => li.textContent);
    expect(standing).toEqual(["1Proven on Meta", "1Rehearsed on fixtures", "1A proof is failing", "2Not proven yet"]);
  });

  it("says so while it reads and when the library is empty", async () => {
    let answer!: (c: ChoreSummary[]) => void;
    vi.mocked(api.chores).mockReturnValueOnce(new Promise((r) => (answer = r)));
    await open("#chores");
    expect(within(panel("The library")).getByRole("status").textContent).toBe("Reading the chores…");
    await act(async () => answer([]));
    expect(within(panel("The library")).getByText("The library is empty.")).toBeTruthy();
    expect(h1()).toBe("Chores");
  });

  it("a chore of the person's own starts in the build-up", async () => {
    await open("#chores");
    await act(async () => void fireEvent.click(within(panel("A chore of your own")).getByRole("button", { name: "Start a project" })));
    expect(window.location.hash).toBe("#start");
  });
});

describe("one chore, one layer down", () => {
  it("reads it whole: its promise, area and job, where it stands, senses, who it acts for, its apps", async () => {
    await open("#chores");
    await act(async () => void fireEvent.click(within(panel("The library")).getByRole("button", { name: /medical mail/ })));
    expect(useMain.getState().route).toEqual({ view: "chore", id: "paper-flip-through" });
    expect(api.chore).toHaveBeenCalledWith("paper-flip-through");
    const record = await screen.findByRole("region", { name: "A parent's medical mail" });
    expect(within(record).getByText("A parent's pile of medical mail filmed once, every date and dollar read twice.")).toBeTruthy();
    const facts = Object.fromEntries([...record.querySelectorAll(".lm-pl-chore > .lm-fields > div")].map((d) => [d.querySelector("dt")!.textContent, d.querySelector("dd")!.textContent]));
    expect(facts).toEqual({
      "Area and job": "Health & clinics · Win a dispute",
      "Where it stands": "Rehearsed on fixtures",
      Senses: "Paper",
      "Who it acts for": "An adult child handling a retired parent's mail",
      "Apps it needs": "Phone camera, Harbor Health member portal",
    });
  });

  it("shows the latest bench run on invented cases: verdict, what it found, the money, what went wrong, the run and its reasons", async () => {
    await open("#chores/paper-flip-through");
    const record = await screen.findByRole("region", { name: "A parent's medical mail" });
    const run = within(record).getByRole("region", { name: "The latest bench run" });
    expect(within(run).getByText("Exceeds the bar").getAttribute("data-tone")).toBe("info");
    expect(within(run).getByText("on invented cases")).toBeTruthy();
    const figures = Object.fromEntries([...run.querySelectorAll(".lm-fields > div")].map((d) => [d.querySelector("dt")!.textContent, d.querySelector("dd")!.textContent]));
    expect(figures.Found).toBe("10 of 12 eligible items");
    expect(figures["Money found"]).toBe("$10,400 of $12,500.50");
    expect(figures.Wrong).toBe("0 false claims, 1 duplicates, 0 traps filed");
    expect(figures.Run).toBe("14 turns, 38.4 min, Claude Code, claude-dev · $1,234.50 est.");
    expect([...run.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Recall 0.83 against a bar of 0.75", "No false claims"]);
  });

  it("an unpriced run shows no cost; a chore never run on its bench says so; both show the command that rehearses it", async () => {
    vi.mocked(api.chore).mockResolvedValueOnce(detail({ chore: chore() }));
    await open("#chores/paper-flip-through");
    let record = await screen.findByRole("region", { name: "A parent's medical mail" });
    const run = within(record).getByRole("region", { name: "The latest bench run" });
    expect([...run.querySelectorAll("dd")].find((d) => d.textContent?.startsWith("14 turns"))?.textContent).toBe("14 turns, 38.4 min, Claude Code, claude-dev");
    expect(within(record).getByText("python -m athena.bench paper-flip-through")).toBeTruthy();
    cleanup();
    resetShell();
    vi.mocked(api.chore).mockResolvedValueOnce(detail({ chore: chore({ id: "renovation-witness", short_title: "Remodel walks", bench: undefined }), proofs: [], brief: "" }));
    await open("#chores/renovation-witness");
    record = await screen.findByRole("region", { name: "Remodel walks" });
    expect(within(record).getByText("Not rehearsed on its bench yet.")).toBeTruthy();
    expect(within(record).queryByRole("region", { name: "Proofs" })).toBeNull();
    expect(within(record).getByText("python -m athena.bench renovation-witness")).toBeTruthy();
  });

  it("lists its proofs with their bars, what was measured on how many, a note, and what they were read with; then its brief", async () => {
    await open("#chores/paper-flip-through");
    const record = await screen.findByRole("region", { name: "A parent's medical mail" });
    const proofs = within(record).getByRole("region", { name: "Proofs" });
    const items = [...proofs.querySelectorAll("li")];
    expect(items[0]!.textContent).toBe("passed Do the two reads agree on dates and dollars?Paper · bar ≥ 0.9, measured 0.934 on 212 · Six fields were asked instead of read.");
    expect(items[0]!.querySelector(".lm-pl-state")!.getAttribute("data-tone")).toBe("info");
    expect(items[1]!.textContent).toBe("failed How many fields were misread?Paper · bar ≤ 0.02, measured 0.05 on 212");
    expect(items[1]!.querySelector(".lm-pl-state")!.getAttribute("data-tone")).toBe("bad");
    expect(within(proofs).getByText("Read with: reader: fixture, segmenter: fixture")).toBeTruthy();
    const brief = within(record).getByRole("region", { name: "Its brief" });
    expect(within(brief).getByText("a parent's pile of mail").tagName).toBe("STRONG");
  });

  it("a chore that cannot be read says why in the daemon's words, and reads again", async () => {
    vi.mocked(api.chore).mockRejectedValueOnce(new DaemonError(404, "unknown_ref", "No chore is called nope"));
    await open("#chores/nope");
    const record = await screen.findByRole("region", { name: "nope" });
    expect(within(record).getByRole("alert").textContent).toContain("No chore is called nope");
    await act(async () => void fireEvent.click(within(record).getByRole("button", { name: "Try again" })));
    expect(api.chore).toHaveBeenCalledTimes(2);
    expect(within(screen.getByRole("region", { name: "nope" })).getByRole("region", { name: "Proofs" })).toBeTruthy();
  });

  it("formats bench dollars with separators, cents only when there are some", () => {
    expect(dollars(3107)).toBe("$3,107");
    expect(dollars(0)).toBe("$0");
    expect(dollars(1234.5)).toBe("$1,234.50");
  });

  it("keeps a chore's address, written with or without a leading slash", () => {
    for (const hash of ["#chores", "#chores/care-circle", "#chores/a%20b"]) expect(toHash(parseHash(hash))).toBe(hash);
    expect(parseHash("#/chores")).toEqual({ view: "chores" });
    expect(parseHash("#/chores/care-circle")).toEqual({ view: "chore", id: "care-circle" });
    expect(parseHash("#chores/a%20b")).toEqual({ view: "chore", id: "a b" });
  });
});

describe("what Athena does on her own, everywhere", () => {
  const ROUTINES = (routinesFixture as unknown as { routines: { routines: Routine[] } }).routines.routines;
  const music = space({ id: ROUTINES[0]!.space_id, name: "Music channel (simulated)" });
  const garden = space({ id: "spc_b", name: "Garden" });

  it("reads every project's routines and lists each with where it runs, and how many are on", async () => {
    vi.mocked(api.spaceRoutines).mockImplementation(async (id) => (id === music.id ? structuredClone(ROUTINES) : []));
    await open("#chores", { spaces: [music, garden] });
    expect(api.spaceRoutines).toHaveBeenCalledWith(music.id);
    expect(api.spaceRoutines).toHaveBeenCalledWith("spc_b");
    const everywhere = panel("What Athena does on her own, everywhere");
    expect(within(everywhere).getByText("3 of 4 on")).toBeTruthy();
    const names = [...everywhere.querySelectorAll(".lm-pl-routine b")].map((b) => b.textContent);
    expect(names).toEqual(ROUTINES.map((r) => r.name));
    for (const small of everywhere.querySelectorAll(".lm-pl-routine__what small")) expect(small.textContent).toMatch(/^Music channel \(simulated\) · /);
  });

  it("names a project whose routines could not be read, beside the ones that could, and reads it again", async () => {
    vi.mocked(api.spaceRoutines).mockImplementation(async (id) => {
      if (id === "spc_b") throw new DaemonError(0, "bad_request", "Athena's background service is not reachable");
      return structuredClone(ROUTINES);
    });
    await open("#chores", { spaces: [music, garden] });
    const everywhere = panel("What Athena does on her own, everywhere");
    expect(within(everywhere).getByText("Not read in Garden.")).toBeTruthy();
    expect(everywhere.querySelectorAll(".lm-pl-routine").length).toBe(4);
    vi.mocked(api.spaceRoutines).mockResolvedValue([]);
    await act(async () => void fireEvent.click(within(everywhere).getByRole("button", { name: "Try again" })));
    expect(within(panel("What Athena does on her own, everywhere")).queryByText("Not read in Garden.")).toBeNull();
  });

  it("says so when no project has a routine, and when none could be read", async () => {
    await open("#chores", { spaces: [garden] });
    expect(within(panel("What Athena does on her own, everywhere")).getByText("Athena does nothing on her own in any project yet.")).toBeTruthy();
    cleanup();
    vi.mocked(api.spaceRoutines).mockRejectedValue(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await open("#chores", { spaces: [garden] });
    expect(within(panel("What Athena does on her own, everywhere")).getByRole("alert").textContent).toContain("What she does on her own could not be read.");
  });
});
