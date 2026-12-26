// The places (ADR 0099): each old view's Lumen home, live on the daemon, in its states; every old address
// landing on its home; and the words the places share with the daemon (the library's taxonomy, the tool
// names an agent sees, the body an app or an agent is added with).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { App, AppTool, ChoreDetail, ChoreSummary, EngineStatus, LedgerPage, MemoryRow, Routine, RoutineRun, SpaceSummary, Turn } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { AREAS, JOBS, areaWord, jobWord } from "./choreWords";
import { bodyOf, deviceSlug, emptyForm, offeredTools } from "./project/agentWords";
import { appBody, appReady, argvOf } from "./project/appWords";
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

// --- fixtures (invented) ---

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };

const space = (over: Partial<SpaceSummary> = {}): SpaceSummary => ({
  id: "spc_a",
  name: "Taxes",
  brief: "File the year's return",
  apps: [],
  hue: 210,
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-10T10:00:00Z",
  counts: { episodes: 2, facts: 3 },
  ...over,
});
const A = space();
const B = space({ id: "spc_b", name: "Garden", brief: "", hue: 120, updated: "2026-12-20T10:00:00Z" });

const fact = (id: string, line: string, over: Partial<MemoryRow> = {}): MemoryRow =>
  ({ id, kind: "fact", line, created: "2026-12-20T10:00:00Z", by: "person", ...over }) as MemoryRow;

const chore = (over: Partial<ChoreSummary> = {}): ChoreSummary => ({
  id: "care-circle",
  title: "A parent's care circle",
  short_title: "A parent's care",
  promise: "Keeps the family's care in step",
  category: "family",
  job: "claim",
  senses: [],
  featured: "proven",
  origin: "library",
  ...over,
});
const CHORES = [chore(), chore({ id: "freight-claim", title: "A freight claim", short_title: "Freight claim", category: "freight", job: "recover", featured: "rehearsed" })];
const DETAIL: ChoreDetail = { chore: CHORES[0]!, brief: "Who visits when, and what was said.", persona: "", apps: [], proofs: [], backends: {} };

const turn = (id: string, role: "person" | "athena", text: string, created: string): Turn => ({ id, space_id: "", role, text, created });
const LEDGER: LedgerPage = { rows: [], totals: { calls: 0, cost_usd: 0, cost_estimated: true } };

async function open(hash: string, over: Partial<ReturnType<typeof useMain.getState>> = {}) {
  window.location.hash = hash;
  resetMain();
  useMain.setState({ spaces: [A, B], spacesLoad: "ready", engine, active: "", waiting: [], ...over });
  await act(async () => {
    render(<Shell />);
  });
}

const h1 = () => screen.getByRole("heading", { level: 1 }).textContent;
const panel = (name: string) => screen.getByRole("region", { name });

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.chores).mockResolvedValue(CHORES);
  vi.mocked(api.chore).mockResolvedValue(DETAIL);
  vi.mocked(api.ledger).mockResolvedValue(LEDGER);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.forgotten).mockResolvedValue([]);
  vi.mocked(api.memoryConflicts).mockResolvedValue({ conflicts: [], total: 0 } as never);
  vi.mocked(api.memoryDetail).mockImplementation(async (ref, id) => ({ row: fact(id, "Files jointly with Sam", { space_id: ref }), text: "Files jointly with Sam" }));
  vi.mocked(api.retention).mockResolvedValue({ space_id: "spc_a", kept: [], stopped: [], elsewhere: "", erase: "Erasing Taxes removes its memory and its conversation." });
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
  vi.mocked(api.spaceSites).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
  vi.mocked(api.listAgents).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
  document.documentElement.removeAttribute("data-motion");
});

describe("every old address lands on its Lumen home", () => {
  it.each([
    ["#home", "Nothing waits on you"],
    ["#projects", "2 projects"],
    ["#projects/spc_a", "Taxes"],
    ["#projects/core", "What Athena keeps in core"],
    ["#projects/core/memory", "What Athena keeps in core"],
    ["#projects/spc_a/memory", "What Athena keeps in Taxes"],
    ["#athena", "Your conversation in Core"],
    ["#athena/p1", "Your conversation in Core"],
    ["#chores", "2 chores"],
    ["#lab", "Design something too big for one answer"],
  ])("%s", async (hash, title) => {
    await open(hash);
    expect(document.querySelector("[data-lumen]")).toBeTruthy();
    expect(h1()).toBe(title);
  });

  it("#chores/<id> opens that chore over the library, and closing it returns to the library", async () => {
    await open("#chores/care-circle");
    await waitFor(() => expect(screen.getByRole("region", { name: "A parent's care" })).toBeTruthy());
    expect(api.chore).toHaveBeenCalledWith("care-circle");
    expect(await screen.findByText("Who visits when, and what was said.")).toBeTruthy();
    await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
    await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
    expect(useMain.getState().route).toEqual({ view: "chores" });
  });

  it("a place is the same for everyone: the bar says nothing here was composed for the person", async () => {
    await open("#home");
    expect(screen.getByTitle("This place is the same for everyone: nothing here was composed for you")).toBeTruthy();
  });
});

describe("home", () => {
  it("lists the projects newest first, says what waits, and starts a project in the build-up", async () => {
    await open("#home", { coreCounts: { facts: 4, episodes: 9 } });
    const projects = panel("Your projects");
    expect([...projects.querySelectorAll(".lm-pl-project b")].map((b) => b.textContent)).toEqual(["Garden", "Taxes"]);
    expect(within(panel("Core memory")).getByText("4 facts and 9 exchanges Athena keeps in core.")).toBeTruthy();
    expect(within(panel("Waiting on your signature")).getByText("Nothing waits on your signature.")).toBeTruthy();
    await act(async () => void fireEvent.click(within(projects).getByRole("button", { name: "Start a project" })));
    expect(window.location.hash).toBe("#start");
  });

  it("titles itself with what waits on the person's signature", async () => {
    const waiting = [{ id: "card_1", space_id: "spc_a", action: "propose_brief", label: "Change the brief", args: {}, state: "waiting", created: "2026-12-21T10:00:00Z" }] as never;
    await open("#home", { waiting });
    expect(h1()).toBe("1 thing waits on your signature");
  });
});

describe("every project", () => {
  it("says it reads, then a refusal with a retry that reads again", async () => {
    await open("#projects", { spaces: [], spacesLoad: "problem", spacesProblem: "Athena's background service is not reachable" });
    expect(screen.getByRole("alert").textContent).toContain("not reachable");
    vi.mocked(api.spaces).mockResolvedValue([A]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(h1()).toBe("1 project");
  });

  it("makes an empty project by name and opens its page; a refusal stays by the form", async () => {
    await open("#projects");
    const start = panel("Start a project");
    vi.mocked(api.createSpace).mockRejectedValueOnce(new DaemonError(409, "bad_request", "A project by that name exists."));
    fireEvent.change(within(start).getByRole("textbox"), { target: { value: "Taxes" } });
    await act(async () => void fireEvent.click(within(start).getByRole("button", { name: "Make it" })));
    expect(within(start).getByRole("alert").textContent).toBe("A project by that name exists.");
    const made = space({ id: "spc_c", name: "Move house" });
    vi.mocked(api.createSpace).mockResolvedValue(made);
    vi.mocked(api.spaces).mockResolvedValue([A, B, made]);
    fireEvent.change(within(start).getByRole("textbox"), { target: { value: "  Move house " } });
    await act(async () => void fireEvent.click(within(start).getByRole("button", { name: "Make it" })));
    expect(api.createSpace).toHaveBeenLastCalledWith({ name: "Move house" });
    expect(useMain.getState().route).toEqual({ view: "project", id: "spc_c" });
  });

  it("reaches every project from the bar's More, and offers a start when there are none", async () => {
    const many = Array.from({ length: 9 }, (_, i) => space({ id: `spc_${i}`, name: `Project ${i}` }));
    await open("#home", { spaces: many });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /more/ })));
    const more = screen.getByRole("dialog", { name: "More projects" });
    await act(async () => void fireEvent.click(within(more).getByRole("button", { name: /^All projects/ })));
    expect(useMain.getState().route).toEqual({ view: "projects" });
    cleanup();
    await open("#home", { spaces: [] });
    const rail = screen.getByRole("navigation", { name: "Your projects" });
    await act(async () => void fireEvent.click(within(rail).getByRole("button", { name: "Start a project" })));
    expect(window.location.hash).toBe("#start");
  });
});

describe("a project's own page", () => {
  it("says plainly when the project is not among the person's", async () => {
    await open("#projects/spc_gone");
    expect(h1()).toBe("This project is gone");
    expect(screen.getByText("There is no project spc_gone among yours. It may have been erased.")).toBeTruthy();
  });

  it("saves its name on leaving the field, and keeps the old name when the field is emptied", async () => {
    vi.mocked(api.updateSpace).mockResolvedValue(space({ name: "Taxes 2026" }));
    vi.mocked(api.spaces).mockResolvedValue([space({ name: "Taxes 2026" }), B]);
    await open("#projects/spc_a");
    const name = screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement;
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: "   " } });
    fireEvent.blur(name);
    expect(name.value).toBe("Taxes");
    expect(api.updateSpace).not.toHaveBeenCalled();
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: "Taxes 2026" } });
    await act(async () => void fireEvent.blur(name));
    expect(api.updateSpace).toHaveBeenCalledWith("spc_a", { name: "Taxes 2026" });
  });

  it("says what erasing does in the daemon's words, and why a busy project is not erased", async () => {
    vi.mocked(api.eraseSpace).mockRejectedValue(new DaemonError(409, "space_busy", "busy"));
    document.documentElement.setAttribute("data-motion", "calm");
    await open("#projects/spc_a");
    const erase = panel("Erase");
    expect(await within(erase).findByText("Erasing Taxes removes its memory and its conversation.")).toBeTruthy();
    await act(async () => {
      fireEvent.pointerDown(within(erase).getByRole("button", { name: "Hold to erase Taxes" }));
      await new Promise((r) => setTimeout(r, 40));
    });
    await waitFor(() => expect(within(erase).getByRole("alert").textContent).toBe("Athena is working in this project; try again when she is done."));
  });
});

// The daemon's own routines (scripts/routines_fixture.py: the simulated music channel through the real host).
describe("what Athena does on her own, on a project's page", () => {
  const ROUTINES = (routinesFixture as unknown as { routines: { routines: Routine[] } }).routines.routines;
  const SID = ROUTINES[0]!.space_id;
  const outreach = ROUTINES.find((r) => r.kind === "outreach")!;
  const rowOf = (name: string) => [...document.querySelectorAll<HTMLElement>(".lm-pl-routine")].find((li) => li.querySelector("b")?.textContent === name)!;

  function deferred<T>() {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((res) => (resolve = res));
    return { promise, resolve };
  }

  it("Run now is busy while it runs, then the run it recorded is the row's last run and its last success", async () => {
    vi.mocked(api.spaceRoutines).mockResolvedValue(structuredClone(ROUTINES));
    const d = deferred<RoutineRun>();
    vi.mocked(api.runRoutine).mockReturnValueOnce(d.promise);
    await open(`#projects/${SID}`, { spaces: [space({ id: SID, name: "Music channel (simulated)" })] });
    expect(api.spaceRoutines).toHaveBeenCalledWith(SID);
    const run = () => within(rowOf(outreach.name)).getByRole("button", { name: /^Run/ }) as HTMLButtonElement;
    await act(async () => void fireEvent.click(run()));
    expect(api.runRoutine).toHaveBeenCalledWith(outreach.id);
    expect(run().textContent).toBe("Running…");
    expect(run().disabled).toBe(true);
    expect(rowOf(outreach.name).getAttribute("aria-busy")).toBe("true");
    const now = new Date().toISOString();
    await act(async () => d.resolve({ id: "run_new", routine_id: outreach.id, started: now, ended: now, outcome: "ran", found: 2, kept: 1, cards: 1, spent_usd: 0.04, note: "Drafted 1 offer for the person to sign." }));
    expect(run().textContent).toBe("Run now");
    expect(within(rowOf(outreach.name)).getByText("Drafted 1 offer for the person to sign.")).toBeTruthy();
    expect(rowOf(outreach.name).textContent).toContain("$0.04 est.");
    const kept = useMain.getState().routines[SID]!.list.find((r) => r.id === outreach.id)!;
    expect(kept.last_success?.id).toBe("run_new");
  });

  it("a run that did not run whole leaves the last success where it was, and says why it could not run", async () => {
    const before = structuredClone(ROUTINES);
    const earlier = before.find((r) => r.id === outreach.id)!;
    earlier.last_success = { ...earlier.last_run!, id: "run_worked", outcome: "ran" };
    vi.mocked(api.spaceRoutines).mockResolvedValue(before);
    const now = new Date().toISOString();
    vi.mocked(api.runRoutine).mockResolvedValueOnce({ id: "run_failed", routine_id: outreach.id, started: now, ended: now, outcome: "failed", found: 0, kept: 0, cards: 0, note: "It stopped." });
    await open(`#projects/${SID}`, { spaces: [space({ id: SID, name: "Music channel (simulated)" })] });
    await act(async () => void fireEvent.click(within(rowOf(outreach.name)).getByRole("button", { name: "Run now" })));
    const kept = useMain.getState().routines[SID]!.list.find((r) => r.id === outreach.id)!;
    expect(kept.last_run?.id).toBe("run_failed");
    expect(kept.last_success?.id).toBe("run_worked");
    vi.mocked(api.runRoutine).mockRejectedValueOnce(new DaemonError(409, "bad_request", "A closed project starts nothing new."));
    await act(async () => void fireEvent.click(within(rowOf(outreach.name)).getByRole("button", { name: "Run now" })));
    expect(within(rowOf(outreach.name)).getByRole("alert").textContent).toBe("A closed project starts nothing new.");
  });
});

describe("memory", () => {
  it("lists a project's facts, keeps one in the person's words, and makes one core from its record", async () => {
    vi.mocked(api.memory).mockImplementation(async (_ref, kind) =>
      kind === "fact" ? { rows: [fact("mem_1", "Files jointly with Sam")], showing: 1, total: 1 } : { rows: [], showing: 0, total: 0 },
    );
    vi.mocked(api.addMemory).mockResolvedValue(fact("mem_2", "The accountant is Ana") as never);
    vi.mocked(api.makeCore).mockResolvedValue(undefined as never);
    await open("#projects/spc_a/memory");
    const facts = panel("Facts");
    expect(within(facts).getByRole("button", { name: /Files jointly with Sam/ }).textContent).toContain("you told her");
    fireEvent.change(within(facts).getByRole("textbox", { name: "Tell Athena something to keep" }), { target: { value: "The accountant is Ana" } });
    await act(async () => void fireEvent.click(within(facts).getByRole("button", { name: "Keep" })));
    expect(api.addMemory).toHaveBeenCalledWith("spc_a", "The accountant is Ana");
    await act(async () => void fireEvent.click(within(facts).getByRole("button", { name: /Files jointly with Sam/ })));
    const record = screen.getByRole("region", { name: "A fact" });
    await act(async () => void fireEvent.click(within(record).getByRole("button", { name: "Make it core" })));
    expect(api.makeCore).toHaveBeenCalledWith("spc_a", "mem_1");
  });

  it("says a refusal with a retry, and reads again on the retry", async () => {
    vi.mocked(api.memory).mockRejectedValue(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await open("#projects/core");
    const facts = panel("Facts");
    expect(within(facts).getByRole("alert").textContent).toContain("not reachable");
    vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
    await act(async () => void fireEvent.click(within(facts).getByRole("button", { name: "Try again" })));
    expect(within(panel("Facts")).queryByRole("alert")).toBeNull();
  });
});

describe("her book", () => {
  it("lists the pages newest first and opens one whole", async () => {
    vi.mocked(api.conversation).mockResolvedValue([
      turn("t1", "person", "What is due in April?", "2026-12-20T10:00:00Z"),
      turn("t2", "athena", "The first instalment.", "2026-12-20T10:00:05Z"),
      turn("t3", "person", "And in June?", "2026-12-21T10:00:00Z"),
      turn("t4", "athena", "Nothing more.", "2026-12-21T10:00:04Z"),
    ]);
    await open("#athena");
    const pages = panel("Pages");
    const rows = [...pages.querySelectorAll(".lm-row b")].map((b) => b.textContent);
    expect(rows[0]).toContain("And in June?");
    expect(rows[1]).toContain("What is due in April?");
    await act(async () => void fireEvent.click(within(pages).getAllByRole("button", { name: /And in June/ })[0]!));
    const record = screen.getByRole("region", { name: "Page 2" });
    expect(within(record).getByText("Nothing more.")).toBeTruthy();
  });

  it("says plainly when nothing was said yet", async () => {
    await open("#athena");
    expect(within(panel("Pages")).getByText("Nothing said in Core yet. Ask below.")).toBeTruthy();
    expect(within(panel("What it cost")).getByText("No calls here yet.")).toBeTruthy();
  });
});

describe("the chores", () => {
  it("narrows the library to an area, and a refusal with a retry reads again", async () => {
    await open("#chores");
    const library = panel("The library");
    await act(async () => void fireEvent.click(within(library).getByRole("button", { name: "Freight & trade · 1" })));
    expect([...library.querySelectorAll(".lm-row b")].map((b) => b.textContent)).toEqual(["Freight claim"]);
    cleanup();
    vi.mocked(api.chores).mockRejectedValueOnce(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await open("#chores");
    await waitFor(() => expect(within(panel("The library")).getByRole("alert").textContent).toContain("not reachable"));
    await act(async () => void fireEvent.click(within(panel("The library")).getByRole("button", { name: "Try again" })));
    expect(within(panel("The library")).getAllByRole("button", { name: /A parent's care/ }).length).toBe(1);
  });
});

describe("the words the places share with the daemon", () => {
  it("names the library's areas and jobs as playbooks/taxonomy.json does", () => {
    const taxonomy = JSON.parse(readFileSync(resolve(process.cwd(), "../../playbooks/taxonomy.json"), "utf8")) as {
      categories: { id: string; label: string }[];
      jobs: { id: string; label: string }[];
    };
    expect(AREAS.map((id) => ({ id, label: areaWord(id) }))).toEqual(taxonomy.categories);
    expect(JOBS.map((id) => ({ id, label: jobWord(id) }))).toEqual(taxonomy.jobs);
  });

  const LIST: AppTool = { name: "list_scenes", description: "Lists the scenes", access: "auto" };
  const RENDER: AppTool = { name: "render_scene", description: "Renders one scene", access: "gated" };
  const PUBLISH: AppTool = { name: "publish", description: "Publishes a finished scene", access: "gated" };
  const app = (over: Partial<App> = {}): App => ({
    app_id: "app_0001",
    kind: "mcp_http",
    label: "Gravitone",
    slug: "gravitone",
    address: "http://127.0.0.1:8080/",
    status: "ok",
    tools: [LIST, RENDER],
    remotes: [{ peer_id: "dev_0000000000a2", device: "Studio PC", remote_app_id: "app_b001", status: "ok", tools: [LIST, RENDER, PUBLISH] }],
    sealed: false,
    ...over,
  });
  const APPS: App[] = [app(), app({ app_id: "web_aaaaaaaaaa", kind: "website", label: "example.com", slug: "example_com", tools: [RENDER], remotes: [] })];

  it("a device's name in a tool name: lowercase, runs of anything else one underscore, none at the ends", () => {
    expect(deviceSlug("Studio PC")).toBe("studio_pc");
    expect(deviceSlug("  Mia's  Laptop (2) ")).toBe("mia_s_laptop_2");
    expect(deviceSlug("__Big__Box__")).toBe("big_box");
    expect(deviceSlug("ÄÖ")).toBe("device");
  });

  it("offers <slug>__<tool> here and <slug>_on_<device>__<tool> on a paired computer; programs only, too long or taken twice not", () => {
    const long = { name: "x".repeat(60), description: "", access: "gated" as const };
    const names = offeredTools([...APPS, app({ app_id: "app_0002", label: "Gravitone again", tools: [RENDER, long], remotes: [] })]).map((x) => x.name);
    expect(names).toEqual([
      "gravitone__list_scenes",
      "gravitone__render_scene",
      "gravitone_on_studio_pc__list_scenes",
      "gravitone_on_studio_pc__render_scene",
      "gravitone_on_studio_pc__publish",
    ]);
  });

  it("connects an agent with only a name and a time when everything is ticked, and a ceiling only when asked", () => {
    expect(bodyOf({ ...emptyForm(), label: "  Builder " }, APPS)).toEqual({ label: "Builder", minutes: 30 });
    const form = { ...emptyForm(), label: "B", unattended: true, free: ["gravitone__render_scene"], calls: "7", fileMb: "" };
    expect(bodyOf(form, APPS).ceiling).toEqual({ tools: ["gravitone__render_scene"], max_calls: 7, minutes: 30 });
  });

  it("adds an app with only what its kind takes: an address, a command split into parts, a key only for a local app", () => {
    expect(argvOf("notes-tool --serve")).toEqual(["notes-tool", "--serve"]);
    expect(argvOf("notes tool\n--serve")).toEqual(["notes tool", "--serve"]);
    expect(appBody("website", { address: " https://example.com ", key: "k", command: "", label: "" })).toEqual({ kind: "website", address: "https://example.com" });
    expect(appReady("mcp_stdio", { address: "", key: "", command: " ", label: "" })).toBe(false);
  });
});
