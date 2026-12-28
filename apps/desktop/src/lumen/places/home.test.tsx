// Home, every project and the old addresses as Lumen places (ADR 0099), over a mocked daemon: home's count of
// what waits with the first cards and the signing sheet, its doors to her book, core memory, the chores and
// the twins, devices and Settings; the newest projects with their life and what waits; every project
// newest first with its facts, its column one layer up and Work here; the name form closed at the most
// projects; and the addresses: an empty one lands home, and a stage address is rewritten in place.
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Card, PendingCounts, SettingsView, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { isRedirected, parseHash, toHash } from "../../main/route";
import { resetMain, useMain } from "../../main/store";
import { homeIs } from "../home/testing/homes";
import { useLocalPrefs } from "../prefs";
import { resetShell, useSheet } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { openProject } from "./parts";
import { aProject } from "../../testing/made";
import { h1, panel } from "../../testing/hands";
import { tidy } from "../../testing/tidy";
import { openShell, type MainState } from "../../testing/shell";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const space = (over: Partial<SpaceSummary> = {}) => aProject({ name: "Taxes", brief: "File the year's return\nKeep the receipts", updated: "2026-12-10T10:00:00Z", counts: { episodes: 2, facts: 3 }, ...over });
const A = space();
const B = space({ id: "spc_b", name: "Garden", brief: "", hue: 120, updated: "2026-12-20T10:00:00Z", counts: { episodes: 0, facts: 1 } });

const pending = (total: number): PendingCounts => ({ total, cards: total, drafts: 0, unknown: 0, overdue: 0, routines: 0 });

const card = (id: string, space_id: string, label: string): Card => ({ id, space_id, action: "propose_brief", label, args: {}, state: "waiting", created: "2026-12-21T10:00:00Z" });

async function open(hash: string, over: MainState = {}) {
  await openShell(hash, { spaces: [A, B], ...over });
}

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  homeIs("panels"); // the page of panels, one of Home's four kinds
  resetShell();
  resetVoice();
  resetTurn();
  useSheet.setState({ open: false });
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.chores).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.conversationPage).mockResolvedValue({ turns: [] });
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.forgotten).mockResolvedValue([]);
  vi.mocked(api.memoryConflicts).mockResolvedValue({ conflicts: [], total: 0 });
  vi.mocked(api.ledger).mockResolvedValue({ rows: [], totals: { calls: 0, cost_usd: 0, cost_estimated: true } });
  vi.mocked(api.retention).mockResolvedValue({ space_id: "spc_a", kept: [], stopped: [], elsewhere: "", erase: "Erasing Taxes removes its memory and its conversation." });
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
  vi.mocked(api.spaceSites).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
  vi.mocked(api.listAgents).mockResolvedValue([]);
});

tidy();

describe("home", () => {
  it("says of a design that it is one, never how many facts it has", async () => {
    await open("#home", { spaces: [space({ id: "spc_lab", name: "Keepers", lab: true, counts: { episodes: 0, facts: 0 } }), A] });
    const rows = [...panel("Your projects").querySelectorAll<HTMLElement>(".lm-pl-project")].map((r) => r.textContent);
    expect(rows.find((r) => r!.startsWith("Keepers"))).toContain("Think lab");
    expect(rows.find((r) => r!.startsWith("Keepers"))).not.toContain("fact");
    expect(rows.find((r) => r!.startsWith("Taxes"))).toContain("3 facts");
  });

  it("counts what waits on the person, lists the first with their project, and opens the signing sheet", async () => {
    const waiting = [card("card_1", "spc_a", "Change the brief"), card("card_2", "", "Keep a fact"), card("card_3", "spc_b", "Order the seeds"), card("card_4", "spc_b", "Water on Friday")];
    await open("#home", { waiting });
    expect(h1()).toBe("4 things wait on your signature");
    const box = panel("Waiting on your signature");
    expect(within(box).getByText("4")).toBeTruthy();
    expect([...box.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Change the briefTaxes", "Keep a factCore", "Order the seedsGarden"]);
    await act(async () => void fireEvent.click(within(box).getByRole("button", { name: "Open what waits" })));
    expect(screen.getByRole("dialog", { name: "Review and sign" })).toBeTruthy();
  });

  it("lists at most six projects, the last used first, each with where it stands, what waits there and where Athena works", async () => {
    const many = Array.from({ length: 8 }, (_, i) => space({ id: `spc_${i}`, name: `Project ${i}`, updated: `2026-12-1${i}T10:00:00Z`, counts: { episodes: 0, facts: i } }));
    many[7] = { ...many[7]!, pending: pending(2) };
    many[6] = { ...many[6]!, phase: "delivered" };
    many[4] = { ...many[4]!, empty: true };
    many[3] = { ...many[3]!, life: "open", goals: { done: 2, of: 7 } };
    await open("#home", { spaces: many, active: "spc_5" });
    const projects = panel("Your projects");
    expect(within(projects).getByText("8 projects, last used first")).toBeTruthy();
    const rows = [...projects.querySelectorAll<HTMLElement>(".lm-pl-project")];
    expect(rows.map((r) => r.querySelector("b")!.textContent)).toEqual(["Project 7", "Project 6", "Project 5", "Project 4", "Project 3", "Project 2"]);
    expect(rows[0]!.textContent).toContain("2 wait on you");
    expect(rows[1]!.textContent).toContain("Delivered");
    expect(rows[2]!.textContent).toContain("In use · Athena works here");
    expect(rows[3]!.textContent).toContain("Empty so far");
    expect(rows[3]!.textContent).toContain("4 facts");
    expect(rows[4]!.textContent).toContain("2 of 7 goals done");
    expect(within(projects).getByRole("button", { name: "All projects (8)" })).toBeTruthy();
    await act(async () => void fireEvent.click(rows[0]!));
    expect(useMain.getState().route).toEqual({ view: "lumen", id: "spc_7", phase: "use" });
  });

  it("orders by when a project was last used, and leaves a closed one out", async () => {
    const shut = space({ id: "spc_c", name: "Shut", phase: "closed", used: "2026-12-24T10:00:00Z" });
    await open("#home", { spaces: [B, { ...A, used: "2026-12-23T10:00:00Z" }, shut] });
    const names = () => [...panel("Your projects").querySelectorAll(".lm-pl-project b")].map((b) => b.textContent);
    expect(names()).toEqual(["Taxes", "Garden"]);
    expect(within(panel("Your projects")).getByText("2 projects, last used first")).toBeTruthy();
    // a turn ended in the other one: the list is read again and the order follows
    vi.mocked(api.spaces).mockResolvedValue([{ ...B, used: "2026-12-24T11:00:00Z" }, A]);
    await act(async () => useMain.getState().handleEvent({ type: "turn_done", space_id: "spc_b" }));
    expect(names()).toEqual(["Garden", "Taxes"]);
  });

  it("says how much is new beside what waits, and follows the daemon's count", async () => {
    await open("#home", { spaces: [{ ...A, pending: pending(2) }, { ...B, finds: 3 }] });
    const rows = () => [...panel("Your projects").querySelectorAll<HTMLElement>(".lm-pl-project")].map((r) => r.querySelector(".lm-pl-waiting")?.textContent);
    expect(rows()).toEqual(["3 new", "2 wait on you"]);
    await act(async () => useMain.setState({ spaces: [{ ...A, pending: pending(2), finds: 1 }, B] }));
    expect(rows()).toEqual([undefined, "2 wait on you · 1 new"]);
  });

  it("says what a project kept from a need holds, which is records, not facts", async () => {
    // Played on Sonnet (22 Dec 2026): a kept wedding with its budget and checklist read "0 facts" on home.
    const kept = space({ id: "spc_w", name: "Wedding", kept_turn: "turn_w", life: "static", counts: { episodes: 0, facts: 0, records: 12 } });
    await open("#home", { spaces: [kept, B] });
    const rows = [...panel("Your projects").querySelectorAll<HTMLElement>(".lm-pl-project")];
    expect(rows.map((r) => r.querySelector(".lm-pl-meta")!.textContent)).toEqual(["1 fact", "12 things kept"]);
  });

  it("opens a project on its own phase: Use while open, Develop once delivered or closed", () => {
    resetMain();
    openProject(space({ phase: "delivered" }));
    expect(useMain.getState().route).toEqual({ view: "lumen", id: "spc_a", phase: "develop" });
    openProject(space({ phase: "closed" }));
    expect(useMain.getState().route).toEqual({ view: "lumen", id: "spc_a", phase: "develop" });
    openProject(space({ phase: "active" }));
    expect(useMain.getState().route).toEqual({ view: "lumen", id: "spc_a", phase: "use" });
  });

  it("says what her book's calls were billed, plan use apart, and whose conversation it holds, and opens her book", async () => {
    await open("#home", { active: "spc_a", ledger: { rows: [], totals: { calls: 3, cost_usd: 0.0123, cost_estimated: true, plan_calls: 2, plan_usd: 1.5 } } });
    const book = panel("Her book");
    expect(within(book).getByText("3 calls so far · $0.0123 est. billed on your keys").title).toBe("$0.0123 est. billed on your keys, plan use worth $1.50 at list prices");
    expect(within(book).getByText("Your conversation in Taxes: what you asked, what she did, and what it cost.")).toBeTruthy();
    await act(async () => void fireEvent.click(within(book).getByRole("button", { name: "Open her book" })));
    expect(useMain.getState().route).toEqual({ view: "athena" });
  });

  it("opens core memory and the chores, counting each, and says when core's count is not known yet", async () => {
    vi.mocked(api.chores).mockResolvedValue([
      { id: "care-circle", title: "A parent's care circle", short_title: "A parent's care", promise: "", category: "family", job: "claim", senses: [], featured: "proven", origin: "library" },
    ]);
    await open("#home");
    expect(within(panel("Core memory")).getByText("What Athena keeps in core.")).toBeTruthy();
    const chores = panel("Chores");
    expect(within(chores).getByText("1 chore in the library, each with where it stands.")).toBeTruthy();
    await act(async () => void fireEvent.click(within(chores).getByRole("button", { name: "Open the chores" })));
    expect(useMain.getState().route).toEqual({ view: "chores" });
    cleanup();
    await open("#home", { coreCounts: { facts: 4, episodes: 9 } });
    await act(async () => void fireEvent.click(within(panel("Core memory")).getByRole("button", { name: "Open core memory" })));
    expect(useMain.getState().route).toEqual({ view: "core" });
  });

  it("says why the chores could not be read, and reads them again", async () => {
    vi.mocked(api.chores).mockRejectedValueOnce(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await open("#home");
    const chores = panel("Chores");
    expect(within(chores).getByRole("alert").textContent).toContain("not reachable");
    await act(async () => void fireEvent.click(within(chores).getByRole("button", { name: "Try again" })));
    expect(within(panel("Chores")).queryByRole("alert")).toBeNull();
  });

  it("reaches the twins, the devices and Settings, each on a page of its own", async () => {
    await open("#home");
    const elsewhere = panel("Twins and Settings");
    await act(async () => void fireEvent.click(within(elsewhere).getByRole("button", { name: "Devices" })));
    expect(useMain.getState().route).toEqual({ view: "settings", item: "devices" });
    cleanup();
    vi.mocked(api.twins).mockResolvedValue({ twins: [], stats: { live: 0, waiting_for_you: 0, missions_open: 0 } } as never);
    vi.mocked(api.connections).mockResolvedValue([]);
    await open("#home");
    await act(async () => void fireEvent.click(within(panel("Twins and Settings")).getByRole("button", { name: "Twins" })));
    expect(useMain.getState().route).toEqual({ view: "twins" });
  });
});

describe("every project", () => {
  it("with none: a start, core memory, and a title that says so", async () => {
    await open("#projects", { spaces: [], coreCounts: { facts: 7, episodes: 4 } });
    expect(h1()).toBe("No projects yet");
    expect(within(panel("Start a project")).getByRole("textbox", { name: "Or name an empty project" })).toBeTruthy();
    expect(within(panel("Core memory")).getByText("7 facts and 4 exchanges Athena keeps in core.")).toBeTruthy();
  });

  it("one panel per project, newest first, with its brief's first line, what she keeps and what waits; Open goes to its phase and Its page to its page", async () => {
    await open("#projects", { spaces: [A, { ...B, pending: pending(1) }] });
    expect(h1()).toBe("2 projects");
    const grid = screen.getByRole("region", { name: "Every project" });
    expect([...grid.querySelectorAll(".lm-panel")].map((p) => p.getAttribute("aria-label"))).toEqual(["Start a project", "Work on a folder", "Garden", "Taxes", "Core memory"]);
    const taxes = panel("Taxes");
    expect(within(taxes).getByText("File the year's return")).toBeTruthy();
    expect(taxes.textContent).toContain("3 facts, 2 exchanges");
    expect(within(panel("Garden")).getByText("No brief yet.")).toBeTruthy();
    expect(within(panel("Garden")).getByText("1 waits on you")).toBeTruthy();
    await act(async () => void fireEvent.click(within(taxes).getByRole("button", { name: "Open" })));
    expect(useMain.getState().route).toEqual({ view: "lumen", id: "spc_a", phase: "use" });
    cleanup();
    await open("#projects");
    await act(async () => void fireEvent.click(within(panel("Taxes")).getByRole("button", { name: "Its page" })));
    expect(useMain.getState().route).toEqual({ view: "project", id: "spc_a" });
  });

  it("a project one layer up lists its fields and leads to its memory; Work here makes it the active project", async () => {
    await open("#projects", { spaces: [space({ core_recall: false }), B] });
    await act(async () => void fireEvent.click(within(panel("Taxes")).getByRole("button", { name: "Open Taxes" })));
    const column = screen.getByRole("complementary", { name: "About Taxes" });
    const fields = Object.fromEntries([...column.querySelectorAll(".lm-fields > div")].map((d) => [d.querySelector("dt")!.textContent, d.querySelector("dd")!.textContent]));
    expect(fields["Where it stands"]).toBe("In use");
    expect(fields["What she keeps"]).toBe("3 facts, 2 exchanges");
    expect(fields["Waiting on you"]).toBe("Nothing");
    expect(fields["Core's facts"]).toBe("Kept out: only this project's own memory");
    await act(async () => void fireEvent.click(within(column).getByRole("button", { name: "Work here" })));
    expect(api.setActiveSpace).toHaveBeenCalledWith("spc_a");
    expect(useMain.getState().active).toBe("spc_a");
    expect(within(screen.getByRole("complementary", { name: "About Taxes" })).getByText("Athena is working in this project")).toBeTruthy();
    await act(async () => void fireEvent.click(within(screen.getByRole("complementary", { name: "About Taxes" })).getByRole("button", { name: "Memory" })));
    expect(useMain.getState().route).toEqual({ view: "memory", id: "spc_a" });
  });

  it("tags the project with a draft open and the one Athena works in, and says how each stands", async () => {
    const garden = { ...B, life: "open" as const, goals: { done: 2, of: 7 } };
    await open("#projects", { spaces: [space({ draft: { id: "drf_1", step: "shape" }, empty: true }), garden], active: "spc_b" });
    expect(panel("Taxes").querySelector(".lm-tag")?.textContent).toBe("Draft open");
    expect(panel("Garden").querySelector(".lm-tag")?.textContent).toBe("Athena works here");
    // in the line under the brief: beside the name there is no room for it next to a tag
    expect(panel("Taxes").querySelector(".lm-pl-meta")?.textContent).toMatch(/^Empty so far · /);
    expect(panel("Garden").querySelector(".lm-pl-meta")?.textContent).toMatch(/^2 of 7 goals done · /);
  });

  it("at as many open projects as the limit allows, the name form is closed and says why; closed ones do not count", async () => {
    const full = Array.from({ length: 10 }, (_, i) => space({ id: `spc_${i}`, name: `Project ${i}` }));
    const shut = space({ id: "spc_c", name: "Shut", phase: "closed" });
    const settings = { projects_max: 11, look: { theme: "dark", type_scale: "standard", motion: "system", palette: "lumen" } } as SettingsView;
    await open("#projects", { spaces: [...full, shut], settings });
    const name = () => within(panel("Start a project")).getByRole("textbox", { name: "Or name an empty project" }) as HTMLInputElement;
    expect(name().disabled).toBe(false);
    await act(async () => useMain.setState({ settings: { ...settings, projects_max: 10 } }));
    expect(name().disabled).toBe(true);
    expect(within(panel("Start a project")).getByText("10 projects are open, the most the limit allows. Close or erase one, or raise the limit in Settings, under Your data.")).toBeTruthy();
  });
});

describe("finding a project", () => {
  const many = [
    ...Array.from({ length: 6 }, (_, i) => space({ id: `spc_${i}`, name: `Project ${i}`, brief: "", used: `2026-12-1${i}T10:00:00Z` })),
    space({ id: "spc_cafe", name: "Café Rénové", brief: "the terrace", used: "2026-12-01T10:00:00Z" }),
    space({ id: "spc_ar", name: "مكتبة الأسرة", brief: "", used: "2026-12-02T10:00:00Z", pending: pending(1) }),
    space({ id: "spc_old", name: "Old café", brief: "", phase: "closed" }),
  ];
  const shown = (name: string) => screen.queryByRole("region", { name });
  const type = (words: string) => act(async () => void fireEvent.change(screen.getByRole("searchbox", { name: "Find a project" }), { target: { value: words } }));

  it("puts what waits first, folds the closed ones into one group, and opens it on asking", async () => {
    await open("#projects", { spaces: many });
    expect(shown("Old café")).toBeNull();
    expect(within(panel("Closed")).getByText("1 closed project")).toBeTruthy();
    const before = (a: string, b: string) => Boolean(panel(a).compareDocumentPosition(panel(b)) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before("مكتبة الأسرة", "Project 5")).toBe(true); // it waits on the person
    expect(before("Project 5", "Project 4")).toBe(true); // then the last used
    await act(async () => void fireEvent.click(within(panel("Closed")).getByRole("button", { name: "Show them" })));
    expect(shown("Old café")).toBeTruthy();
  });

  it("finds by name or brief, ignoring case, accents and Arabic letters' variants, closed ones too", async () => {
    await open("#projects", { spaces: many });
    await type("CAFE");
    expect(shown("Café Rénové")).toBeTruthy();
    expect(shown("Old café")).toBeTruthy();
    expect(shown("Project 1")).toBeNull();
    expect(screen.getByText("2 projects match")).toBeTruthy();
    await type("terrace reno");
    expect(screen.getByText("1 project matches")).toBeTruthy();
    await type("مكتبه الاسرة");
    expect(shown("مكتبة الأسرة")).toBeTruthy();
    await type("zebra");
    expect(screen.getByText("No project matches.")).toBeTruthy();
  });

  it("draws a list of hundreds part by part, what stood after them before them, and finds in all of it", async () => {
    const hundreds = Array.from({ length: 200 }, (_, i) => space({ id: `spc_${i}`, name: `Plan ${i}`, brief: "", used: `2026-12-10T10:${String(59 - (i % 60)).padStart(2, "0")}:00Z` }));
    await open("#projects", { spaces: [...hundreds, space({ id: "spc_old", name: "Old café", brief: "", phase: "closed" })] });
    const drawn = () => screen.getAllByRole("region").filter((r) => /^Plan /.test(r.getAttribute("aria-label") ?? "")).length;
    expect(drawn()).toBe(24);
    expect(Boolean(panel("Closed").compareDocumentPosition(panel("Plan 0")) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "and 176 more" })));
    expect(drawn()).toBe(48);
    await type("plan 199");
    expect(shown("Plan 199")).toBeTruthy();
    expect(screen.getByText("1 project matches")).toBeTruthy();
  });

  it("shows no box while Home lists every project anyway", async () => {
    await open("#projects");
    expect(screen.queryByRole("searchbox", { name: "Find a project" })).toBeNull();
  });

  it("says beside Work here why it was refused", async () => {
    vi.mocked(api.setActiveSpace).mockRejectedValue(new DaemonError(409, "space_busy", "Athena is working; try again when she is done"));
    await open("#projects");
    await act(async () => void fireEvent.click(within(panel("Taxes")).getByRole("button", { name: "Open Taxes" })));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Work here" })));
    expect(screen.getByRole("alert").textContent).toBe("Athena is working; try again when she is done");
  });
});

describe("the old addresses", () => {
  it("an empty address lands on home, and the book's own addresses round-trip", () => {
    expect(parseHash("")).toEqual({ view: "home" });
    expect(parseHash("#")).toEqual({ view: "home" });
    for (const hash of ["#athena/costs", "#athena/waiting", "#athena/report", "#projects/core/memory"]) expect(toHash(parseHash(hash))).toBe(hash);
    expect(parseHash("#projects/core")).toEqual({ view: "core" });
    expect(parseHash("#projects/core/memory")).toEqual({ view: "memory", id: "" });
  });

  it.each(["#stage", "#stage/drf_00000000c1b0", "#/stage/new"])("%s is rewritten to #start in place, adding no step to the history", async (hash) => {
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");
    try {
      expect(isRedirected(hash)).toBe(true);
      window.location.hash = hash; // the test's own step to the old address
      const steps = window.history.length;
      await open(hash);
      expect(window.location.hash).toBe("#start");
      expect(replace).toHaveBeenCalledWith(null, "", "#start");
      expect(push).not.toHaveBeenCalled();
      expect(window.history.length).toBe(steps);
      expect(useMain.getState().route).toEqual({ view: "buildup", id: null });
    } finally {
      push.mockRestore();
      replace.mockRestore();
    }
  });
});
