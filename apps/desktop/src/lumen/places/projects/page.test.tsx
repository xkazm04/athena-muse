// The page of all projects in the whole window, over a mocked daemon: all of the projects are there, one opens
// into the talk about it, what is asked there is answered there, and her reading can be corrected.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { ProjectReading, SpaceSummary } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { resetMain, useMain } from "../../../main/store";
import { aProject } from "../../../testing/made";
import { openShell } from "../../../testing/shell";
import { tidy } from "../../../testing/tidy";
import { herIn } from "../../her/testing/quiet";
import { resetHome } from "../../home/store";
import { aHome, at, NOW, wait } from "../../home/testing/homes";
import { useLocalPrefs } from "../../prefs";
import { resetShell } from "../../shell/state";
import { done, heldRuns, runs, send, text } from "../../shell/testing/runs";
import { resetSaid } from "./ask";
import { useFixing } from "./fix";
import { resetSpending } from "./money";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

const reading = (over: Partial<ProjectReading> = {}): ProjectReading => ({ category: "Home", stand: "Two flats are left to see.", steps: [{ text: "The bank", state: "done" }, { text: "The deposit", state: "now" }, { text: "The move", state: "ahead" }], at: at(9), by: "scripted", stale: false, ...over }) as ProjectReading;
const pending = (total: number): SpaceSummary["pending"] => ({ total, cards: total, drafts: 0, unknown: 0, overdue: 0, days: 0, routines: 0 });
const one = (id: string, name: string, over: Partial<SpaceSummary> = {}) => aProject({ id, name, used: at(10), updated: at(10), ...over });
const flat = one("spc_flat", "Flat in the old town (simulated)", { reading: reading(), pending: pending(1) });
const garden = one("spc_garden", "Allotment", { reading: reading({ category: "Garden", stand: "The beds sleep." }), used: at(9) });
const taxes = one("spc_taxes", "Taxes", { reading: reading({ category: "Money", stand: "Paid.", steps: [{ text: "Paid", state: "done" }] }), phase: "closed", used: at(9, 200) });
const someday = one("spc_someday", "Someday", { reading: undefined, used: at(9, 90) });
const FEW = [flat, garden, taxes, someday];
const MANY = [...FEW, ...Array.from({ length: 10 }, (_, i) => one(`spc_more${i}`, `Errand ${i}`, { reading: reading({ category: "Town" }) }))];

async function page(spaces = FEW) {
  vi.mocked(api.spaces).mockResolvedValue(spaces);
  await openShell("#projects", { spaces });
  expect(document.querySelector(".lm-portfolio")).not.toBeNull();
}
const project = (id: string) => document.querySelector<HTMLElement>(`[data-project="${id}"]`)!;
const talk = () => document.querySelector<HTMLElement>(".lm-portfolio-talk");
const click = (el: Element) => act(async () => void fireEvent.click(el));
const press = (key: string) => act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key }));
const inTalk = () => within(talk()!);

beforeEach(() => {
  vi.stubGlobal("CSS", { escape: (id: string) => id }); // jsdom has none
  heldRuns();
  document.documentElement.setAttribute("data-motion", "calm");
  Object.assign(window, { innerWidth: 1440, innerHeight: 900 });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  useLocalPrefs.getState().reread();
  resetShell();
  resetSaid();
  resetSpending();
  useFixing.setState({ busy: null, problem: null, moved: null });
  window.location.hash = "#projects";
  resetMain();
  resetHome();
  herIn("home");
  vi.mocked(api.home).mockResolvedValue(aHome({ waits: [wait({ kind: "card", space_id: "spc_flat", ref: "crd_1", title: "Agree the deposit" })] }));
  vi.mocked(api.needs).mockResolvedValue({ needs: [] });
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.conversationPage).mockResolvedValue({ turns: [], earlier: 0 });
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
  vi.mocked(api.spaceSites).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
  vi.mocked(api.listAgents).mockResolvedValue([]);
});
tidy();

describe("all of them", () => {
  it("has all of the projects, in the groups she named, and says how they stand", async () => {
    await page();
    for (const s of FEW) expect(project(s.id)).toBeTruthy();
    for (const name of ["Home", "Garden", "Money", "Not sorted yet"]) expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    expect(screen.getByText("3 projects are open. 1 of them waits for you.")).toBeTruthy();
    expect(project("spc_flat").getAttribute("aria-label")).toContain("1 waits for you Two flats are left to see. 1 of 3 steps done. Now: The deposit.");
    // the overview is one read of all of them
    expect(api.pending).not.toHaveBeenCalled();
  });

  it("leaves out an Athena that is being made, from the count too", async () => {
    await page([...FEW, one("spc_mira", "Mira", { making: true, reading: reading({ category: "Athenas" }) })]);
    expect(document.querySelectorAll("[data-project]")).toHaveLength(FEW.length);
    const sky = document.querySelector(".lm-portfolio")!.textContent;
    expect(sky).toContain("3 projects are open");
    expect(sky).not.toMatch(/Mira|Athenas/);
  });

  it("names the next thing that waits where the first belongs to an Athena that is being made", async () => {
    const old = wait({ space_id: "spc_mira", ref: "drf_0", title: "Her first words", since: at(8, 3) });
    vi.mocked(api.home).mockResolvedValue(aHome({ waits: [old, wait({ space_id: "spc_flat", title: "Agree the deposit" })] }));
    await page([...FEW, one("spc_mira", "Mira", { making: true })]);
    expect(document.querySelector(".lm-portfolio__first")?.textContent).toContain("Agree the deposit");
  });

  it("opens the talk about one, and Escape goes back to the same place", async () => {
    await page();
    await click(project("spc_flat"));
    expect(inTalk().getByRole("heading", { level: 2 }).textContent).toContain("Flat in the old town");
    const road = inTalk().getByRole("list", { name: "The road" });
    expect(within(road).getAllByRole("listitem").map((x) => x.textContent)).toEqual(["The bankdone", "The depositnow", "The moveahead"]);
    expect(inTalk().getByRole("button", { name: /Agree the deposit/ }).textContent).toContain("Read and sign");
    await press("Escape");
    expect(talk()).toBeNull();
    expect(document.activeElement).toBe(project("spc_flat"));
  });

  it("answers in the talk, and the shell does not say it a second time", async () => {
    await page();
    await click(project("spc_flat"));
    await click(inTalk().getByRole("button", { name: "What exactly waits for me here?" }));
    expect(runs[0]!.body).toMatchObject({ text: "What exactly waits for me here?", space_id: "spc_flat" });
    await send(runs[0]!, { type: "start", turn_id: "turn_1", engine: "scripted", simulated: true });
    await text(runs[0]!, "turn_1", "Only the deposit.");
    expect(inTalk().getAllByText("Only the deposit.")).toHaveLength(1);
    expect(inTalk().getByText("Simulated")).toBeTruthy();
    await done(runs[0]!, "turn_1");
    expect(inTalk().queryByRole("button", { name: "Stop" })).toBeNull();
    expect(screen.getAllByText("Only the deposit.")).toHaveLength(1);
  });
});

describe("the talk", () => {
  const turns = [
    { id: "q", space_id: "spc_flat", role: "person" as const, text: "Is the bank's offer settled?", created: at(15, 1) },
    { id: "a", space_id: "spc_flat", role: "athena" as const, text: "Yes, since Sunday.", created: at(15, 1), answers: "q" },
  ];
  const log = () => inTalk().getByRole("log");

  it("begins with her: her sentence, and what could be done next; no model is asked", async () => {
    await page();
    await click(project("spc_flat"));
    expect(document.querySelector(".lm-portfolio-talk__stand")!.textContent).toBe("Two flats are left to see.One thing waits for you: “Agree the deposit”. Shall we settle it now?");
    expect(runs).toHaveLength(0);
    await press("ArrowRight");
    expect(document.querySelector(".lm-portfolio-talk__stand")!.textContent).toBe("The beds sleep.Nothing waits for you. We are at “The deposit”.");
  });

  it("goes on from what was said there last, and gives the talk the room with the first question", async () => {
    vi.mocked(api.conversation).mockResolvedValue(turns);
    await page();
    await click(project("spc_flat"));
    expect(log().textContent).toBe("What we said here last · yesterdayIs the bank's offer settled?Yes, since Sunday.");
    await click(inTalk().getByRole("button", { name: "What happens if I let it lie?" }));
    expect([...log().querySelectorAll("article")].map((x) => x.textContent)).toEqual([expect.stringContaining("Is the bank's offer settled?"), expect.stringContaining("Two flats are left to see."), expect.stringContaining("What happens if I let it lie?")]);
    expect(document.querySelector("[data-room]")).toBeTruthy();
    // who hears the page still has the whole road, and the hand can have it back
    expect(within(inTalk().getByRole("list", { name: "The road" })).getAllByRole("listitem")).toHaveLength(3);
    await click(inTalk().getByRole("button", { name: "Show the road" }));
    expect(document.querySelector("[data-room]")).toBeNull();
    await click(inTalk().getByRole("button", { name: "Make room for the talk" }));
    expect(document.querySelector("[data-room]")).toBeTruthy();
    expect(vi.mocked(api.conversation).mock.calls).toEqual([["spc_flat"]]);
  });

  it("says so when nothing was said there, and when that cannot be read", async () => {
    await page();
    await click(project("spc_flat"));
    expect(log().textContent).toContain("We have not talked here yet.");
    vi.mocked(api.conversation).mockRejectedValue(new Error("gone"));
    await press("ArrowRight");
    await waitFor(() => expect(log().textContent).toContain("I cannot read what we said here last."));
  });

  it("answers her own question with one press, and that is said in the talk", async () => {
    vi.mocked(api.home).mockResolvedValue(aHome({ waits: [wait({ kind: "ask", space_id: "spc_flat", ref: "turn_9", ask: "day", title: "Which day?", options: [{ id: "fri", label: "Friday" }, { id: "sat", label: "Saturday" }] })] }));
    await page();
    await click(project("spc_flat"));
    await click(inTalk().getByRole("button", { name: "Friday" }));
    expect(runs[0]!.body).toMatchObject({ text: "Which day? Friday", space_id: "spc_flat", answers: { day: "fri" } });
    expect(log().textContent).toContain("Which day? Friday");
  });

  it("takes the question box: what is typed there is about the project that is open", async () => {
    await page();
    await click(project("spc_garden"));
    const box = screen.getByPlaceholderText("Ask me about Allotment");
    fireEvent.change(box, { target: { value: "When do I sow?" } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    expect(runs[0]!.body).toMatchObject({ text: "When do I sow?", space_id: "spc_garden" });
    expect(inTalk().getByText("When do I sow?")).toBeTruthy();
  });

  it("goes on to the next project with an arrow", async () => {
    await page();
    await click(project("spc_flat"));
    await press("ArrowRight");
    expect(talk()!.getAttribute("aria-label")).toBe("Allotment");
    await press("ArrowLeft");
    expect(talk()!.getAttribute("aria-label")).toBe("Flat in the old town");
  });

  it("reads what waits there only for the one that is open, when Home does not name all of it", async () => {
    vi.mocked(api.pending).mockResolvedValue({ space_id: "spc_garden", items: [{ kind: "card", ref: "crd_9", line: "Keep the day the water is turned off" }], counts: { total: 1, cards: 1, drafts: 0, unknown: 0, overdue: 0, days: 0, routines: 0 }, at: at(9) });
    await page([flat, { ...garden, pending: pending(1) }]);
    await click(project("spc_garden"));
    expect(await inTalk().findByText("Keep the day the water is turned off")).toBeTruthy();
    expect(vi.mocked(api.pending).mock.calls).toEqual([["spc_garden"]]);
  });

  it("puts it under another kind, and takes that back", async () => {
    const moved = reading({ category: "Garden", category_by: "person" });
    vi.mocked(api.setReading).mockResolvedValue({ reading: moved });
    vi.mocked(api.dropReading).mockResolvedValue({ reading: reading() });
    await page();
    await click(project("spc_flat"));
    await click(inTalk().getByRole("button", { name: "Kind: Home. Choose another" }));
    await click(inTalk().getByRole("button", { name: "Garden" }));
    expect(api.setReading).toHaveBeenCalledWith("spc_flat", { category: "Garden" });
    expect(inTalk().getByRole("button", { name: "Kind: Garden. Choose another" })).toBeTruthy();
    await press("Escape");
    expect(screen.getByText(/Flat in the old town stands under Garden now/)).toBeTruthy();
    await click(screen.getByRole("button", { name: "Take it back" }));
    expect(api.dropReading).toHaveBeenCalledWith("spc_flat");
    expect(useMain.getState().spaces.find((s) => s.id === "spc_flat")!.reading!.category).toBe("Home");
  });

  it("keeps the steps the person wrote, with the place they pressed as now", async () => {
    vi.mocked(api.setReading).mockImplementation(async (_id, body) => ({ reading: reading({ ...(body as Partial<ProjectReading>), steps_by: "person" }) }));
    await page();
    await click(project("spc_flat"));
    await click(inTalk().getByRole("button", { name: "Correct the steps" }));
    fireEvent.change(inTalk().getByRole("textbox", { name: "Step 3" }), { target: { value: "The keys" } });
    await click(inTalk().getByRole("button", { name: "I am here: The keys" }));
    await click(inTalk().getByRole("button", { name: "Keep these steps" }));
    expect(api.setReading).toHaveBeenCalledWith("spc_flat", { steps: [{ text: "The bank", state: "done" }, { text: "The deposit", state: "done" }, { text: "The keys", state: "now" }] });
    expect(inTalk().getByText(/These are your steps/)).toBeTruthy();
  });

  it("leaves a correction with Escape, and the talk only with the next", async () => {
    await page();
    await click(project("spc_flat"));
    await click(inTalk().getByRole("button", { name: "Correct the steps" }));
    inTalk().getByRole("textbox", { name: "Step 3" }).focus();
    await press("Escape");
    expect(inTalk().queryByRole("textbox")).toBeNull();
    expect(api.setReading).not.toHaveBeenCalled();
    await press("Escape");
    expect(talk()).toBeNull();
  });

  it("says why it could not be read again", async () => {
    vi.mocked(api.readAgain).mockRejectedValue(new Error("no engine is connected"));
    await page([{ ...flat, reading: reading({ stale: true }) }, garden]);
    await click(project("spc_flat"));
    await click(inTalk().getByRole("button", { name: "Read it again" }));
    expect(inTalk().getByRole("alert").textContent).toContain("I could not read it again.");
  });

  it("says of a project without a reading that there is none", async () => {
    await page();
    await click(project("spc_someday"));
    expect(inTalk().getByText("I have not read this one yet.")).toBeTruthy();
    expect(inTalk().getByText("I see no road here yet.")).toBeTruthy();
    expect(inTalk().getByRole("button", { name: "Kind: Not sorted yet. Choose another" })).toBeTruthy();
  });
});

describe("finding", () => {
  it("is there from the thirteenth project on: a letter begins it, Enter opens the first", async () => {
    await page(MANY);
    await press("a");
    const find = screen.getByRole("searchbox", { name: "Find a project" });
    fireEvent.change(find, { target: { value: "allot" } });
    // what fits is lit and has its name; the others stay where they are and step back
    await waitFor(() => expect(document.querySelectorAll("[data-project]:not([data-dim])")).toHaveLength(1));
    expect(document.querySelectorAll("[data-project]")).toHaveLength(MANY.length);
    expect(project("spc_garden").textContent).toContain("Allotment");
    fireEvent.keyDown(find, { key: "Enter" });
    await waitFor(() => expect(talk()?.getAttribute("aria-label")).toBe("Allotment"));
  });

  it("is not there for a few", async () => {
    await page();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });
});

const mouse = (type: "pointermove" | "click", at: [number, number]) => act(async () => void document.querySelector(".lm-sky")!.dispatchEvent(new MouseEvent(type, { clientX: at[0], clientY: at[1], bubbles: true })));
/** Where a mark stands, out of its style. */
const spot = (el: HTMLElement): [number, number] => {
  const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(el.style.transform)!;
  return [Number(m[1]), Number(m[2])];
};

/** What she says beside her, as it is read. */
const said = () => document.querySelector(".lm-portfolio__say")!.textContent!.replace(/\s+/g, " ").trim();

describe("a sky", () => {
  it("goes nearer to a constellation, on to the next, and back out", async () => {
    await page();
    await click(screen.getByRole("button", { name: "Home, 1 project. Go nearer" }));
    expect(project("spc_flat").dataset.says).toBe("all");
    // what is left behind can be neither pressed nor reached
    expect(project("spc_garden").closest("section")!.hasAttribute("inert")).toBe(true);
    await press("Escape");
    expect(project("spc_flat").dataset.says).toBeUndefined();
    expect(project("spc_garden").closest("section")!.hasAttribute("inert")).toBe(false);
  });

  it("names a star when the hand comes near to it, and opens it there", async () => {
    await page();
    const at = spot(project("spc_garden"));
    expect(project("spc_garden").textContent).toBe("");
    await mouse("pointermove", [at[0] + 9, at[1] + 6]);
    expect(project("spc_garden").textContent).toContain("Allotment");
    await mouse("click", [at[0] + 9, at[1] + 6]);
    expect(talk()!.getAttribute("aria-label")).toBe("Allotment");
  });

  it("names by itself every one that waits, whatever Home's order; she says what the hand is on, a kind or a project", async () => {
    const waiting = Array.from({ length: 9 }, (_, i) => one(`spc_w${i}`, `Wait ${i}`, { reading: reading({ category: `Kind ${i}` }), pending: pending(1) }));
    vi.mocked(api.home).mockResolvedValue(aHome({ waits: waiting.map((s) => wait({ kind: "card", space_id: s.id, ref: `crd_${s.id}`, title: "x" })).reverse() }));
    await page([...waiting, garden]);
    await waitFor(() => expect(document.querySelectorAll("[data-named]")).toHaveLength(9));
    for (const s of waiting) expect(project(s.id).textContent).toContain(s.name);
    expect(said()).toContain("10 projects are open. 9 of them wait for you.");
    await act(async () => void fireEvent.pointerMove(screen.getByRole("button", { name: "Kind 3, 1 project. Go nearer" })));
    expect(said()).toBe("Kind 3 1 project1 of them waits for you.");
    // one that does not wait says its name beside it while it is pointed at, and the rest of it she says
    const at = spot(project("spc_garden"));
    expect(project("spc_garden").textContent).toBe("");
    await mouse("pointermove", [at[0] + 5, at[1] + 4]);
    expect(project("spc_garden").textContent).toBe("Allotment ");
    expect(said()).toBe("Allotment Used todayThe beds sleep.");
    await act(async () => void fireEvent.pointerLeave(document.querySelector(".lm-sky")!));
    expect(said()).toContain("10 projects are open.");
  });

  it("is one sky from near: the stars of a constellation stand where the camera sees them, the others leave with it", async () => {
    await page();
    const [flatWas, gardenWas] = [spot(project("spc_flat")), spot(project("spc_garden"))];
    await click(screen.getByRole("button", { name: "Home, 1 project. Go nearer" }));
    const flatIs = spot(project("spc_flat"));
    expect(flatIs).not.toEqual(flatWas);
    // what is left behind goes with the camera as a whole: one mark is moved, and no star of it is asked anything
    expect(spot(project("spc_garden"))).toEqual(gardenWas);
    const cam = /matrix\(([^)]+)\)/.exec(project("spc_garden").closest("section")!.style.transform)![1]!.split(",").map(Number);
    expect(Math.hypot(cam[0]!, cam[1]!)).toBeGreaterThan(1.5);
    // and the camera sees the star that is near where its mark stands
    expect(cam[0]! * flatWas[0] + cam[2]! * flatWas[1] + cam[4]!).toBeCloseTo(flatIs[0], 0);
    expect(cam[1]! * flatWas[0] + cam[3]! * flatWas[1] + cam[5]!).toBeCloseTo(flatIs[1], 0);
    expect(said()).toBe("Home 1 project1 of them waits for you.");
    expect(project("spc_flat").textContent).toContain("1 waits for you");
    expect(project("spc_flat").textContent).toContain("Two flats are left to see.");
  });

  it("keeps the keyboard's place when it goes nearer: on the star of the constellation that waits", async () => {
    await page([flat, one("spc_cellar", "The cellar", { reading: reading() }), garden]);
    const name = screen.getByRole("button", { name: "Home, 2 projects. Go nearer" });
    await act(async () => name.focus());
    await click(name);
    expect(document.activeElement).toBe(project("spc_flat"));
    await press("Escape");
    expect(document.querySelector(".lm-sky[data-near]")).toBeNull();
    expect(document.activeElement).toBe(project("spc_flat"));
  });

  it("has one night: before the first project, over all of them and behind the talk about one", async () => {
    await page([]);
    const night = document.querySelector(".lm-sky__ground");
    expect(night).not.toBeNull();
    await act(async () => useMain.setState({ spaces: FEW }));
    await click(project("spc_flat"));
    expect(talk()).not.toBeNull();
    expect(document.querySelector("[data-talks] > .lm-sky__ground")).toBe(night);
  });

  it("keeps the place of a kind when others come and go", async () => {
    await page();
    const was = spot(project("spc_garden"));
    expect(JSON.parse(Object.entries(localStorage).find(([k]) => k.includes("lumen.sky"))![1] as string).map((p: { name: string }) => p.name)).toContain("Garden");
    await act(async () => useMain.setState({ spaces: [garden, taxes, someday, one("spc_new", "New", { reading: reading({ category: "Music" }) })] }));
    expect(spot(project("spc_garden"))).toEqual(was);
  });
});

it("says once what is left of an erased one, also when it was the last", async () => {
  await page([]);
  await act(async () => useMain.setState({ erasedLeft: "Taxes" }));
  expect(screen.getByText(/^Taxes is erased/)).toBeTruthy();
  await click(screen.getByRole("button", { name: "Understood" }));
  expect(screen.queryByText(/^Taxes is erased/)).toBeNull();
});

describe("a page without projects", () => {
  it("invites to the first one", async () => {
    await page([]);
    expect(screen.getByText("Nothing is on its way yet.")).toBeTruthy();
    await click(screen.getByRole("button", { name: "Begin something new" }));
    expect(useMain.getState().route).toMatchObject({ view: "buildup", id: null });
  });
});

describe("what they cost", () => {
  const spend = (space_id: string, spent_usd: number, month_usd?: number) => ({ space_id, spent_usd, held_usd: 0, caps: month_usd === undefined ? {} : { month_usd }, plan_calls: 2, plan_usd: 1.5 });
  const shows = () => screen.queryByRole("button", { name: "What it costs" });
  beforeEach(() => {
    vi.mocked(api.projectsSpend).mockResolvedValue({ month: "2026-12", cost_estimated: true, items: [spend("spc_flat", 4.5, 5), spend("spc_garden", 0.583), spend("spc_taxes", 0), spend("spc_someday", 0)] });
  });

  it("is shown in place of the roads: the sum, the one closest to its limit, and a figure only where there is one", async () => {
    await page();
    expect(project("spc_garden").textContent).toBe("");
    await click(shows()!);
    expect(shows()!.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".lm-portfolio__say")!.textContent).toBe("$5.08 est. was billed this month.Closest to its limit Flat in the old town $4.50 of $5.00");
    expect(project("spc_flat").textContent).toContain("$4.50 of $5.00");
    expect(project("spc_flat").dataset.life).toBe("waits");
    expect(project("spc_garden").textContent).toContain("$0.58");
    expect(project("spc_taxes").textContent).toBe("");
    await click(shows()!);
    expect(screen.getByText("3 projects are open. 1 of them waits for you.")).toBeTruthy();
  });

  it("is not offered while it cannot be read, and the page stands without it", async () => {
    vi.mocked(api.projectsSpend).mockRejectedValue(new Error("no"));
    await page();
    expect(shows()).toBeNull();
    await click(project("spc_garden"));
    expect(talk()!.querySelector(".lm-spending")).toBeNull();
  });

  it("has a limit that is pulled or typed; at the end of the line there is none", async () => {
    vi.mocked(api.setSpaceSpend).mockImplementation(async (space_id, body) => ({ space_id, month: "2026-12", spent_usd: 0.583, held_usd: 0, cost_estimated: true, caps: body.month_usd ? { month_usd: body.month_usd } : {} }));
    await page();
    await click(project("spc_garden"));
    const line = () => inTalk().getByRole<HTMLInputElement>("slider");
    expect(line().getAttribute("aria-valuetext")).toBe("no limit");
    await act(async () => void fireEvent.change(line(), { target: { value: "2" } }));
    expect(api.setSpaceSpend).not.toHaveBeenCalled();
    await act(async () => void fireEvent.pointerUp(line()));
    expect(api.setSpaceSpend).toHaveBeenLastCalledWith("spc_garden", { month_usd: 3 });
    const typed = () => inTalk().getByRole<HTMLInputElement>("textbox", { name: "At most in a month $" });
    expect(typed().value).toBe("3");
    await act(async () => void fireEvent.change(typed(), { target: { value: "lots" } }));
    await act(async () => void fireEvent.blur(typed()));
    expect(typed().getAttribute("aria-invalid")).toBe("true");
    expect(api.setSpaceSpend).toHaveBeenCalledTimes(1);
    await act(async () => void fireEvent.change(typed(), { target: { value: "" } }));
    await act(async () => void fireEvent.blur(typed()));
    expect(api.setSpaceSpend).toHaveBeenLastCalledWith("spc_garden", { month_usd: null });
    expect(line().getAttribute("aria-valuetext")).toBe("no limit");
  });

  it("puts back what was there when a limit is not kept, and says why", async () => {
    vi.mocked(api.setSpaceSpend).mockRejectedValue(new DaemonError(400, "bad_request", "The limit is too small."));
    await page();
    await click(project("spc_flat"));
    const line = inTalk().getByRole<HTMLInputElement>("slider");
    await act(async () => void fireEvent.change(line, { target: { value: "0" } }));
    await act(async () => void fireEvent.pointerUp(line));
    expect(inTalk().getByRole("alert").textContent).toBe("That could not be kept. The limit is too small.");
    expect(line.getAttribute("aria-valuetext")).toBe("$5.00");
  });
});
