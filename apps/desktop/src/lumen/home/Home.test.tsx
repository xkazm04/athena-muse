// The three homes in the whole window, over a mocked daemon: what each says, which doors it has, and that they are one
// place, seen from nearer or further. She is there without being drawn (her/testing/quiet.ts).
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { HomeView, Turn, TurnEvent } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { resetMain, useMain } from "../../main/store";
import { deferred, go } from "../../testing/hands";
import { aProject } from "../../testing/made";
import { openShell, type MainState } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { useHer } from "../her/store";
import { herIn } from "../her/testing/quiet";
import { setLocale } from "../locale/t";
import { resetNeeds } from "../needs/store";
import { resetPartner } from "../partner/store";
import { useLocalPrefs } from "../prefs";
import { keepUnsent, setDraft } from "../shell/drafts";
import { resetShell, useSheet } from "../shell/state";
import { ask, done, heldRuns, runs, send, text } from "../shell/testing/runs";
import { resetTurn } from "../shell/turn";
import { resetVoice, say } from "../shell/words";
import { type HomeKind, useHomeKind } from "./kind";
import { resetHome, useHome } from "./store";
import { aHome, at, cafe, find, flat, homeIs, mark, NOW, oven, shed, wait } from "./testing/homes";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const draft = wait();
const card = wait({ kind: "card", ref: "crd_1", title: "Ask three places for a day in May", since: at(14) });
const question = wait({ kind: "ask", space_id: "spc_oven", ref: "turn_1", ask: "where", title: "Which part of town?", since: at(9, 1), options: [{ id: "old", label: "The old town" }, { id: "any", label: "Any" }] });
const late = wait({ kind: "overdue", space_id: "spc_flat", ref: "rec_1", title: "Send the papers to the bank", since: at(0, 3), day: "2026-12-24", owed: { by: "Ms. Nová" } });
const FULL: Partial<HomeView> = {
  waits: [draft, card, question, late],
  waits_total: 6,
  waits_in: { spc_cafe: 2, spc_oven: 1, spc_flat: 3 },
  done: [mark({ kind: "worked", how: "review", space_id: "spc_cafe", at: at(11.25), title: "Compare five coffee machines" }), mark({ at: at(8) }), mark({ kind: "failed", at: at(7, 2), title: "Papers of the house" })],
  done_total: 9,
  news: { spc_cafe: 1, spc_flat: 6 },
  going: [mark({ kind: "working", space_id: "spc_cafe", at: at(19), title: "Price the new menu" })],
  next: [mark({ kind: "looks", at: at(6.5, -1), title: "Weather for the terrace", space_id: "spc_cafe" }), mark({ kind: "event", at: at(0, -1), day: "2026-12-28", title: "Visit the orchard barn", space_id: "spc_cafe" })],
  next_total: 5,
};

let her: ReturnType<typeof herIn>;

async function home(kind: HomeKind, view: Partial<HomeView> = FULL, over: MainState = {}) {
  homeIs(kind);
  vi.mocked(api.home).mockResolvedValue(aHome(view));
  await openShell("#home", { spaces: [cafe, flat, shed], ...over });
  await screen.findByRole("heading", { level: 1 });
}
const click = (el: Element) => act(async () => void fireEvent.click(el));
const press = (key: string, code = "") => act(async () => void fireEvent.keyDown(document.body, { key, code }));
const list = (name: string) => within(screen.getByRole("list", { name }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const route = () => useMain.getState().route;
const said = () => document.querySelector(".lm-home__say")?.textContent;
const kind = () => useHomeKind.getState().kind;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("athena.home.seen", String(Date.parse(at(6, 2))));
  document.documentElement.setAttribute("data-motion", "calm"); // one home gives way to the next at once
  Object.assign(window, { innerWidth: 1280, innerHeight: 800 });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetNeeds();
  resetPartner();
  vi.mocked(api.openDay).mockResolvedValue({});
  window.location.hash = "#home"; // from the place the last one ended at nobody comes
  resetMain();
  resetHome();
  her = herIn("home");
  vi.mocked(api.needs).mockResolvedValue({ needs: [oven] });
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.conversationPage).mockResolvedValue({ turns: [], earlier: 0 });
  vi.mocked(api.spaces).mockResolvedValue([cafe, flat, shed]);
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.spaceReport).mockRejectedValue(new Error("not read here"));
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
  vi.mocked(api.spaceSites).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
  vi.mocked(api.listAgents).mockResolvedValue([]);
});

tidy();

describe("today", () => {
  it("is what the window opens on, and says how much is new and how much waits", async () => {
    localStorage.removeItem("athena.home.kind");
    useHomeKind.getState().reread();
    vi.mocked(api.home).mockResolvedValue(aHome(FULL));
    await openShell("#home", { spaces: [cafe, flat, shed] });
    expect(said()).toBe("Good evening. 7 things are new. 6 things wait for you.");
    expect(button("Today").getAttribute("aria-pressed")).toBe("true");
    expect(api.home).toHaveBeenCalledWith(new Date(at(6, 2)).toISOString(), new Date(at(6, 2)).toISOString());
  });

  it("has what happened, what goes on and what comes on the dial, each a door to where it is", async () => {
    await home("day");
    const marks = list("What happened and what comes").getAllByRole("listitem");
    expect(marks.map((li) => li.querySelector(".lm-mark__what")!.textContent)).toEqual([
      "Ready to sign:Compare five coffee machines",
      "Found 3 new:New flats under €320,000",
      "Will look:Weather for the terrace",
      "Working on it:Price the new menu", // the evening is on the other side
    ]);
    expect(marks.filter((li) => li.hasAttribute("data-fresh"))).toHaveLength(2);
    expect(marks.find((li) => li.dataset.when === "is")!.textContent).toContain("Now");
    await click(within(marks.find((li) => li.textContent!.includes("New flats"))!).getByRole("button"));
    expect(route()).toEqual({ view: "lumen", id: "spc_flat", phase: "use" });
  });

  it("tells what came of it in its own words, and what it was about to who asks", async () => {
    await home("day", {
      done: [
        mark({ kind: "answered", at: at(18.5), title: "Who brings the wine?", n: 2, came: "Nobody yet. The shop delivers until Thursday." }),
        mark({ at: at(16), came: "Two rooms by the river, €1,100", n: 1 }),
        mark({ at: at(12.5), space_id: "spc_cafe", came: "A roaster in Ghent", n: 4 }),
        mark({ kind: "answered", at: at(10), space_id: "spc_oven", title: oven.name }), // it is what its place is called
      ],
    });
    const all = [...document.querySelectorAll(".lm-mark")];
    expect(all.map((li) => li.querySelector(".lm-mark__what")!.textContent)).toEqual([
      "Answered", // morning is on the left
      "Found 4, the newest:A roaster in Ghent",
      "Found:Two rooms by the river, €1,100",
      "Answered:Nobody yet. The shop delivers until Thursday.",
    ]);
    expect(all[3]!.querySelector("button")!.title).toBe("Answered: Nobody yet. The shop delivers until Thursday. (Who brings the wine?)");
  });

  it("says where she looks next, and keeps her other looks as dots", async () => {
    const looks = [21, 22, 23].map((h) => mark({ kind: "looks", at: at(h), title: `Look at ${h}` }));
    await home("day", { next: [...looks, mark({ kind: "looks", at: at(12, -2), title: "In two days" })] });
    const words = list("What happened and what comes").getAllByRole("listitem");
    expect(words.map((li) => li.querySelector(".lm-mark__what")!.textContent)).toEqual(["Will look:Look at 21"]);
    expect(list("The rest of the day").getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([expect.stringContaining("Look at 22"), expect.stringContaining("Look at 23")]);
    expect(screen.queryByRole("list", { name: "What comes after today" })).toBeNull(); // that she will look again is no news
  });

  it("writes out the hours no wire runs through, and never midnight, where she speaks", async () => {
    const hours = () => [...document.querySelectorAll(".lm-dial__hour:not(.lm-dial__time)")].map((el) => el.textContent);
    await home("day", {});
    expect(hours()).toEqual(["6 AM", "Noon", "6 PM"]);
    cleanup();
    await home("day", { done: [mark({ kind: "answered", at: at(18) })] });
    expect(hours()).toEqual(["6 AM", "Noon"]);
  });

  it("has the clock beside the place that is now, unless something says now there already", async () => {
    const clock = () => document.querySelector(".lm-dial__time")?.textContent;
    await home("day", { ...FULL, going: [] });
    expect(clock()).toMatch(/7:40/);
    cleanup();
    await home("day");
    expect(clock()).toBeUndefined();
  });

  it("tells beside the dial what came while they were away, how much more is new, and what comes later; a day has no hour", async () => {
    await home("day");
    const before = list("While you were away").getAllByRole("listitem");
    expect(before[0]!.textContent).toContain("Papers of the house");
    expect(before[1]!.textContent).toBe("4 more are new");
    expect(before[0]!.hasAttribute("data-fresh")).toBe(true);
    const after = list("What comes after today").getAllByRole("listitem");
    expect(after.map((li) => li.textContent)).toEqual([expect.stringMatching(/^tomorrow\s+Visit the orchard barn$/)]);
    expect(document.querySelector(".lm-home__then")!.textContent).toBe("Now");
    await click(within(before[1]!).getByRole("button"));
    expect(kind()).toBe("far");
  });

  it("hangs the three most urgent things from the line, and the rest one step nearer to her", async () => {
    await home("day");
    const cards = list("What waits for you").getAllByRole("listitem");
    expect(cards.map((li) => li.querySelector(".lm-hcard__kind")?.textContent ?? li.textContent)).toEqual(["May I send this?", "May I do this?", "A question", "3 more"]);
    await click(within(cards[0]!).getByRole("button"));
    expect(useSheet.getState().open).toBe(true);
    await act(async () => useSheet.setState({ open: false }));
    // her question opens where its answers are: one step nearer, and that one first
    await click(within(cards[2]!).getByRole("button"));
    expect([kind(), route()]).toEqual(["near", { view: "home" }]);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Which part of town?");
    expect(button("The old town")).toBeTruthy();
    await press("2", "Digit2");
    await press("1", "Digit1"); // who only goes nearer has the most urgent one
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Reply to the coffee roaster");
  });

  it("opens a question that has no answers to choose from in its own place", async () => {
    await home("day", { waits: [{ ...question, options: undefined }] });
    await click(list("What waits for you").getAllByRole("button")[0]!);
    expect([kind(), route()]).toEqual(["day", { view: "lumen", id: "spc_oven", phase: null }]);
  });

  it("goes on to the rest of them near to her", async () => {
    await home("day");
    await click(button("3 more"));
    expect(kind()).toBe("near");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Reply to the coffee roaster");
  });

  it("says when nothing waits, and nothing about what is new on their first visit", async () => {
    localStorage.removeItem("athena.home.seen");
    await home("day", { done: [mark()] }, { settings: { person: { name: "Magda" } } as never });
    expect(said()).toBe("Good evening, Magda. Nothing waits for you.");
    expect(document.querySelector("[data-fresh]")).toBeNull();
    expect(screen.queryByRole("list", { name: "What waits for you" })).toBeNull();
  });

  it("tells her answers in their talk apart from what else lies outside any project, each with its door", async () => {
    await home("day", { done: [mark({ kind: "answered", space_id: "", at: at(18), came: "At the flour." }), mark({ space_id: "", at: at(12), title: "Fairs nearby" })] });
    await click(screen.getByRole("button", { name: /^.*Outside any project.*Fairs nearby/ }));
    expect(route()).toEqual({ view: "athena", in: "days" });
    await go("#home");
    await click(await screen.findByRole("button", { name: /You and Athena.*At the flour/ }));
    expect([kind(), route()]).toEqual(["panels", { view: "home" }]);
  });

  it("lets what she is made of step back behind the words", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 300, top: 470, right: 900, bottom: 500, width: 600, height: 30 } as DOMRect);
    await home("day");
    expect(her.told.words).toEqual({ left: 300, top: 470, right: 900, bottom: 500 });
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockRestore();
  });
});

describe("one thing", () => {
  const thing = () => screen.getByRole("article");
  const name = () => within(thing()).getByRole("heading", { level: 2 }).textContent;
  const beads = () => screen.getByRole("region", { name: "What waits for you" }).querySelectorAll(".lm-beads button");

  it("shows the most urgent one with its picture, what she asks, where it belongs and since when", async () => {
    await home("near");
    expect(name()).toBe("Reply to the coffee roaster");
    expect(thing().textContent).toContain("I wrote this. May I send it?");
    expect(thing().textContent).toContain("Café on Linden Street");
    expect(her.told.picture).toBe("home draft");
    expect(beads()).toHaveLength(4);
    await click(button("Read and sign"));
    expect(useSheet.getState().open).toBe(true);
  });

  it("goes on with the arrows, by its bead, and round; and what is put off comes last", async () => {
    await home("near");
    await press("ArrowRight");
    expect(name()).toBe("Ask three places for a day in May");
    expect(her.told.picture).toBe("home card");
    await press("ArrowLeft");
    await press("ArrowLeft");
    expect(name()).toBe("Send the papers to the bank");
    expect(thing().textContent).toContain("Ms. Nová is waiting for this.");
    expect(thing().textContent).toContain("was due Thursday");
    await click(beads()[0]!);
    await click(button("Not now"));
    expect(name()).toBe("Ask three places for a day in May");
    expect([...beads()].map((b) => (b as HTMLElement).title)).toEqual(["Ask three places for a day in May", "Which part of town?", "Send the papers to the bank", "Reply to the coffee roaster"]);
  });

  it("shows what she found after all that waits, with a bead of her own light", async () => {
    await home("near", { waits: [draft], finds: [find()] });
    expect([...beads()].map((b) => b.querySelector("i")!.hasAttribute("data-hers"))).toEqual([false, true]);
    await press("ArrowRight");
    expect(name()).toBe("3 new finds");
    expect(her.told.picture).toBe("home found");
    expect(thing().textContent).toContain("I found something.");
    await click(button("Show me"));
    expect(route()).toEqual({ view: "lumen", id: "spc_flat", phase: "use" });
  });

  it("turns the arrows round where the page is read from the right", async () => {
    setLocale("ar");
    await home("near", FULL, { settings: { locale: { locale: "ar" } } as never });
    await press("ArrowLeft");
    expect(name()).toContain("Ask three places for a day in May");
  });

  it("answers her question here with the option's own id, says what she was told, and goes on", async () => {
    const turn = deferred<void>();
    vi.mocked(daemon.streamRun).mockImplementation(async (_body, on) => {
      on({ type: "start", turn_id: "t1", engine: "scripted", model: "scripted", simulated: true, seq: 1 } as TurnEvent);
      await turn.promise;
      on({ type: "done", turn_id: "t1", waiting: false, seq: 2 } as TurnEvent);
    });
    await home("near", { waits: [question, late] });
    vi.useRealTimers();
    vi.useFakeTimers({ now: NOW, toFake: ["Date", "setTimeout", "clearTimeout"] });
    await click(button("The old town"));
    expect(vi.mocked(daemon.streamRun).mock.calls[0]![0]).toEqual({ text: "Which part of town? The old town", space_id: "spc_oven", answers: { where: "old" } });
    expect(within(thing()).getByRole("status").textContent).toBe("You told me: The old town");
    expect(screen.queryByRole("button", { name: "Any" })).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(1400));
    expect(name()).toBe("Send the papers to the bank");
    expect(her.told.runs).toBe(1); // it runs along the line to her
    // nothing came of it: the question is back
    await act(async () => {
      turn.resolve();
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(beads()).toHaveLength(2);
  });

  it("answers in words where only words are read: in a project that was kept from a need", async () => {
    vi.mocked(daemon.streamRun).mockResolvedValue(undefined as never);
    await home("near", { waits: [{ ...question, space_id: "spc_flat", ask: undefined }] });
    await click(button("Any"));
    expect(vi.mocked(daemon.streamRun).mock.calls[0]![0]).toEqual({ text: "Which part of town? Any", space_id: "spc_flat" });
  });

  it("gives a long question smaller letters and long answers more room, so both are read whole", async () => {
    const long = "Would you take a flat on the fifth floor without a lift, if the landlord pays for the new windows before the winter?";
    await home("near", { waits: [question, { ...question, ref: "turn_2", title: long, options: [{ id: "a", label: "Only if the heating is changed before the winter, too" }, { id: "b", label: "No" }] }] });
    const isLong = () => [...thing().querySelectorAll("h2, .lm-near__deeds")].map((el) => el.hasAttribute("data-long"));
    expect(isLong()).toEqual([false, false]);
    await press("ArrowRight");
    expect(name()).toBe(long);
    expect(isLong()).toEqual([true, true]);
  });

  /** The ring follows one picture after the thing itself is gone. It is not there while nothing was settled. */
  const ring = (share: number) => waitFor(() => expect([her.her.stage.now("ringA"), her.her.stage.now("prog")]).toEqual([share ? 1 : 0, expect.closeTo(share)]));

  it("closes her ring by as much as was settled, and rests when nothing waits any more", async () => {
    await home("near", { waits: [draft, card] });
    await ring(0);
    const go = async (waits: HomeView["waits"]) => {
      vi.mocked(api.home).mockResolvedValue(aHome({ waits, next: [mark({ kind: "forgets", at: at(12, -1), space_id: "spc_oven", title: oven.name }), mark({ kind: "looks", at: at(21), title: "New flats under €320,000" })] }));
      await act(async () => useMain.setState({ waiting: [] }));
    };
    await go([card]);
    await waitFor(() => expect(name()).toBe("Ask three places for a day in May"));
    await ring(0.5);
    await go([]);
    await waitFor(() => expect(name()).toBe("That's everything."));
    await ring(1);
    expect(her.told.picture).toBe("home calm");
    // what comes next is told, and that something will be forgotten is not worth it here
    expect(thing().textContent).toContain("New flats under €320,000");
    await go([card]); // it was not over after all
    await waitFor(() => expect(name()).toBe("Ask three places for a day in May"));
    await ring(0.5);
  });

  it("says what has a date before one more look at a page, when nothing waits", async () => {
    await home("near", { next: [mark({ kind: "looks", at: at(21) }), mark({ kind: "due", at: at(17, -3), title: "the price of the barn", space_id: "spc_cafe", owed: { by: "Ada" } })] });
    expect(thing().textContent).toMatch(/Next: Wednesday, .*Ada is waiting for: the price of the barn$/);
  });

  it("does not call settled what the daemon only had no more room to list", async () => {
    const many = Array.from({ length: 12 }, (_, i) => wait({ ref: `drf_${i}`, title: `Letter ${i}` }));
    const cut = (waits: HomeView["waits"], spc_cafe: number, spc_flat: number) => ({ waits, waits_total: spc_cafe + spc_flat, waits_in: { spc_cafe, spc_flat } });
    await home("near", cut(many, 14, 0));
    const go = async (...view: Parameters<typeof cut>) => {
      vi.mocked(api.home).mockResolvedValue(aHome(cut(...view)));
      await act(async () => useMain.setState({ waiting: [] }));
    };
    const urgent = wait({ kind: "overdue", space_id: "spc_flat", ref: "rec_9", title: "Pay the deposit" });
    await go([urgent, ...many.slice(0, 11)], 14, 1);
    await waitFor(() => expect(beads()[0]!.getAttribute("title")).toBe("Pay the deposit"));
    await ring(0);
    expect(her.told.runs).toBe(0);
    await go([urgent, ...many.slice(1)], 13, 1); // and now one of that place is settled
    await waitFor(() => expect(her.told.runs).toBe(1));
    await ring(1 / 15);
  });
});

describe("everything", () => {
  const rows = () => [...document.querySelectorAll<HTMLElement>(".lm-far__name")];

  it("has every open project and need, the one used last in front, how much waits and how it is", async () => {
    await home("far", FULL, { spaces: [cafe, flat, shed, aProject({ id: "spc_x", name: "Shut", phase: "closed", used: at(19) })] });
    expect(said()).toBe("3 projects and 1 need. 6 things wait for you.");
    expect(rows().map((li) => li.querySelector("b")!.textContent)).toEqual(["Garden shed", oven.name, flat.name, cafe.name]);
    const of = (name: string) => rows().find((li) => li.textContent!.includes(name))!;
    expect(of("Garden shed").textContent).toContain("Quiet since December 8");
    expect(of(flat.name).textContent).toContain("6 new");
    expect(of(flat.name).querySelectorAll(".lm-far__beads i")).toHaveLength(3);
    expect(of(cafe.name).textContent).toMatch(/Working on it:\s*Price the new menu/);
    expect(her.told.picture).toMatch(/^land /);
    await click(within(of(flat.name)).getByRole("button"));
    expect(route()).toEqual({ view: "lumen", id: "spc_flat", phase: "use" });
  });

  it("says quiet since the last day its hills show, and goes by that", async () => {
    // the shed was opened yesterday, and nothing was done there; the flat's page was read on Tuesday while nobody was there
    const days = { until: "2026-12-27", spaces: { spc_shed: [[12, 4], [30, 1]], spc_flat: [[5, 2]] } };
    await home("far", { days }, { spaces: [{ ...shed, used: at(9, 1) }, { ...flat, used: at(9, 8) }] });
    const quiet = rows().map((li) => [li.querySelector("b")!.textContent, li.querySelector(".lm-far__is")!.textContent!.trim()]);
    expect(quiet).toEqual([["Garden shed", "Quiet since December 15"], [flat.name, "Quiet since Tuesday"], [oven.name, "Quiet since yesterday"]]);
  });

  it("says until when a need is kept, once", async () => {
    await home("far", { next: [mark({ kind: "forgets", space_id: "spc_oven", at: at(19.7, -5), title: oven.name })] }, { spaces: [] });
    expect(rows()[0]!.querySelector(".lm-far__is")!.textContent!.trim()).toBe("Kept until Friday");
  });

  it("says what is new even where the daemon had no room to tell it, and never that somebody is quiet since today", async () => {
    await home("far", { news: { spc_cafe: 1 }, next: [mark({ kind: "looks", space_id: "spc_cafe", at: at(23) })] }, { spaces: [cafe, { ...flat, used: at(18) }] });
    const [, inFlat, inCafe] = rows().map((li) => li.querySelector(".lm-far__is")!.textContent!.trim());
    expect(inCafe).toBe("1 new");
    expect(inFlat).toBe("Active today");
  });

  it("says what was found and nobody has looked at, where nothing else is to be told", async () => {
    await home("far", { finds: [find(), find({ space_id: "spc_cafe", n: 1 })], news: { spc_cafe: 2 } }, { spaces: [cafe, flat] });
    const [, inFlat, inCafe] = rows().map((li) => li.querySelector(".lm-far__is")!.textContent!.trim());
    expect([inFlat, inCafe]).toEqual(["3 new finds", "2 new"]);
  });

  it("has a row for what belongs to no project, once there is any, and it leads to the days of her page", async () => {
    await home("far", { days: { until: "2026-12-27", spaces: { "": [[2, 5], [9, 1]] } } }, { spaces: [shed] });
    const core = rows().find((li) => li.querySelector("b")?.textContent === "Outside any project")!;
    expect(core.textContent).toContain("Quiet since Friday");
    expect(said()).toBe("1 project and 1 need. Nothing waits for you.");
    await click(within(core).getByRole("button"));
    expect(route()).toEqual({ view: "athena", in: "days" });
  });

  it("calls that row their talk only where all it tells is what she answered there", async () => {
    const answer = mark({ kind: "answered", space_id: "", at: at(18), came: "At the flour." });
    const names = () => rows().map((li) => li.querySelector("b")?.textContent);
    await home("far", { done: [answer], waits: [wait({ kind: "card", space_id: "" })] }, { spaces: [shed] });
    expect(names()).toContain("Outside any project"); // something waits there as well
    cleanup();
    await home("far", { done: [answer, mark({ space_id: "", at: at(12), title: "Fairs nearby" })] }, { spaces: [shed] });
    expect(names()).toContain("Outside any project"); // a schedule ran there as well
    cleanup();
    await home("far", { done: [answer] }, { spaces: [shed] });
    expect(names()).not.toContain("Outside any project");
    await click(screen.getByRole("button", { name: /You and Athena/ }));
    expect([kind(), route()]).toEqual(["panels", { view: "home" }]);
    expect(screen.getByRole("region", { name: "What you two said, the newest last" })).toBeTruthy();
  });

  it("lets those asleep lie at the horizon, with a way to all of them", async () => {
    const old = aProject({ id: "spc_old", name: "Stamps", used: at(9, 60), updated: at(9, 60), created: at(9, 200) });
    await home("far", {}, { spaces: [cafe, old] });
    expect(rows()[0]!.textContent).toBe("1 asleep");
    expect(document.querySelector(".lm-far__names")!.textContent).not.toContain("Stamps");
    await click(within(rows()[0]!).getByRole("button"));
    expect(route()).toEqual({ view: "projects" });
  });

  it("says of a day under the hand how much was done there, and opens the project under it", async () => {
    await home("far");
    const field = document.querySelector<HTMLElement>(".lm-far__field")!;
    const px = (v: string) => Number.parseFloat(v);
    const [left, width, bottom] = [px(field.style.left), px(field.style.width), px(field.style.top) + px(field.style.height)];
    // jsdom has no PointerEvent, and one without a place says nothing
    const hand = (x: number, y: number) => act(async () => void field.dispatchEvent(new MouseEvent("pointermove", { clientX: x, clientY: y, bubbles: true })));
    await hand(left + width, bottom - 50);
    expect(document.querySelector(".lm-far__day")!.textContent).toBe("today: 6 things");
    expect(her.told.looks.slice(-1)[0]).not.toBe("you"); // she looks where the hand is
    await click(field);
    expect(route()).toEqual({ view: "lumen", id: "spc_cafe", phase: "use" });
  });

  it("says so when there is nothing yet", async () => {
    vi.mocked(api.needs).mockResolvedValue({ needs: [] });
    await home("far", { first: undefined, days: { until: "2026-12-27", spaces: {} } }, { spaces: [] });
    expect(said()).toBe("Nothing is here yet. Tell me what you need.");
    expect(her.told.picture).toBe("");
  });
});

describe("the distances", () => {
  it("are chosen in the bar and by the keys 1 to 4, and the choice is kept on this computer", async () => {
    await home("day");
    await press("1", "Digit1");
    expect(kind()).toBe("near");
    await press("é", "Digit2"); // a keyboard with other signs on its numbers
    expect(kind()).toBe("day");
    await click(button("Everything"));
    expect(kind()).toBe("far");
    expect(localStorage.getItem("athena.home.kind")).toBe("far");
    await press("4", "Digit4");
    expect(screen.getByRole("region", { name: "Your projects" })).toBeTruthy();
    await press("2", "Digit2");
    expect(said()).toContain("Good evening.");
  });

  it("say one number of what waits, and it is the sum of what waits in the rows; what she found is none of it", async () => {
    const shut = aProject({ id: "spc_x", name: "Shut", phase: "closed", used: at(9, 40) });
    const waits = [draft, card, wait({ kind: "card", space_id: "", ref: "crd_3" }), question, wait({ kind: "unknown", space_id: "spc_x", ref: "rcp_1" })];
    await home("day", { waits, finds: [find()] }, { spaces: [cafe, flat, shed, shut] });
    expect(said()).toContain("5 things wait for you.");
    await press("3");
    expect(said()).toContain("5 things wait for you.");
    const beads = [...document.querySelectorAll<HTMLElement>(".lm-far__beads[title]")].map((el) => Number.parseInt(el.title, 10));
    expect(beads.sort()).toEqual([1, 1, 1, 2]);
    await go("#projects");
    expect(button(/^Athena: /).getAttribute("aria-label")).toContain("5 things wait for you.");
  });

  it("stay as they are while something is typed", async () => {
    await home("day");
    const box = screen.getByRole("textbox", { name: "Ask Athena" });
    box.focus();
    await act(async () => void fireEvent.keyDown(box, { key: "1", code: "Digit1" }));
    expect(kind()).toBe("day");
  });

  it("follow the wheel, one step for one turn, and stop at the ends", async () => {
    await home("day");
    const page = document.querySelector(".lm-home")!;
    const turn = (deltaY: number, timeStamp: number) => {
      const e = new WheelEvent("wheel", { deltaY, bubbles: true });
      Object.defineProperty(e, "timeStamp", { value: timeStamp });
      return act(async () => void page.dispatchEvent(e));
    };
    await turn(80, 1000);
    expect(kind()).toBe("day");
    await turn(80, 1100);
    expect(kind()).toBe("far");
    await turn(-300, 1300); // the same turn runs on
    expect(kind()).toBe("far");
    await turn(300, 3000);
    expect(kind()).toBe("far");
    await turn(-300, 5000);
    await turn(-300, 7000);
    expect(kind()).toBe("near");
  });

  it("are one place: she stays in her seat and only stands somewhere else", async () => {
    await home("day");
    const seat = document.querySelector(".lm-her")!;
    const [day] = her.told.stands.slice(-1);
    await press("3", "Digit3");
    expect(document.querySelector(".lm-her")).toBe(seat);
    expect(her.told.stands.slice(-1)[0]!.line).toBeLessThan(day!.line);
    expect(her.her.seat).toBe("home");
  });
});

describe("home as it is", () => {
  it.each(["day", "near", "far"] as const)("lets what is typed reach her (%s): her answer hangs from the line, and one press begins what she offers", async (kind) => {
    heldRuns();
    await home(kind);
    const box = screen.getByRole("textbox", { name: "Ask Athena" }) as HTMLInputElement;
    expect(box.placeholder).toBe("Say anything: a thought, your projects, something new");
    const run = await ask("Plan our wedding", "turn_1");
    expect(run.body).toEqual({ text: "Plan our wedding" }); // the one conversation, no project
    expect(api.startNeed).not.toHaveBeenCalled();
    const reply = within(screen.getByRole("region", { name: "Athena's reply" }));
    await text(run, "turn_1", "Let us begin with a page.");
    await send(run, { type: "begin", turn_id: "turn_1", what: "page", text: "Plan our wedding" });
    expect(document.querySelector(".lm-bubble, .lm-corner .lm-voice")).toBeNull(); // she says it once
    vi.mocked(api.conversation).mockResolvedValue([
      { id: "turn_1p", space_id: "", role: "person", text: "Plan our wedding", created: at(20) },
      { id: "turn_1", space_id: "", role: "athena", text: "", created: at(20), answers: "turn_1p", focus: { kind: "new" }, parts: [{ kind: "text", text: "Let us begin with a page." }, { kind: "begin", what: "page", text: "Plan our wedding" }] },
    ]);
    await done(run, "turn_1");
    await act(async () => useMain.getState().handleEvent({ type: "turn_done", space_id: "", turn_id: "turn_1" }));
    expect(reply.getAllByText("Let us begin with a page.")).toHaveLength(1);
    // what it was about is theirs to correct here, too
    expect(reply.getByRole("button", { name: /Something new/ }).getAttribute("aria-disabled")).toBeNull();
    vi.mocked(api.startNeed).mockResolvedValue({ need: oven });
    await click(reply.getByRole("button", { name: "Answer it on a page" }));
    expect(api.startNeed).toHaveBeenCalledWith({ text: "Plan our wedding" });
    expect(route()).toMatchObject({ view: "lumen", id: oven.id });
  });

  it("hangs up what she says first, with check-ins on, and leads to the whole talk", async () => {
    const opening: Turn = { id: "turn_o", space_id: "", role: "athena", text: "", created: at(19), parts: [{ kind: "opening", lines: [{ line: "I would start with the café.", line_code: { code: "partner.opening.first", values: { name: "the café" } }, space_id: "spc_cafe" }] }] };
    vi.mocked(api.openDay).mockResolvedValueOnce({ turn: opening });
    await home("day");
    expect(screen.getByRole("region", { name: "Athena's reply" }).textContent).toContain("I would start with the café.");
    await click(button("Everything we said"));
    expect(kind()).toBe("panels");
    expect(screen.getByRole("region", { name: "What you two said, the newest last" })).toBeTruthy();
  });

  it("keeps quiet about what was said before, and about what was put away", async () => {
    vi.mocked(api.conversation).mockResolvedValue([{ id: "turn_o", space_id: "", role: "athena", text: "", created: at(8), parts: [{ kind: "opening", lines: [{ line: "I would start with the café.", line_code: { code: "partner.opening.first", values: { name: "the café" } } }] }] }]);
    heldRuns();
    await home("day");
    expect(screen.queryByRole("region", { name: "Athena's reply" })).toBeNull();
    const run = await ask("Hello", "turn_1");
    await text(run, "turn_1", "Good evening.");
    await done(run, "turn_1");
    await press("Escape");
    expect(screen.queryByRole("region", { name: "Athena's reply" })).toBeNull();
    act(() => useHomeKind.getState().choose("near"));
    expect(screen.queryByRole("region", { name: "Athena's reply" })).toBeNull();
  });

  it("hangs her answer from the line, until it is put away", async () => {
    await home("day");
    await act(async () => say("Three things are open."));
    const reply = await screen.findByRole("region", { name: "Athena's reply" });
    expect(reply.textContent).toContain("Three things are open.");
    expect(document.querySelector(".lm-home")!.hasAttribute("data-says")).toBe(true);
    await press("Escape");
    expect(screen.queryByRole("region", { name: "Athena's reply" })).toBeNull();
  });

  it("keeps what was typed and not sent, for each place its own, on a page without the box too", async () => {
    await home("day");
    const box = () => screen.getByRole("textbox", { name: "Ask Athena" }) as HTMLInputElement;
    const type = (value: string) => act(async () => void fireEvent.change(box(), { target: { value } }));
    await type("What about the terrace");
    await go("#avatar");
    expect(screen.queryByRole("textbox", { name: "Ask Athena" })).toBeNull();
    await go(`#lumen/${cafe.id}/use`);
    await waitFor(() => expect(box().value).toBe(""));
    await type("Which machine");
    await go("#home");
    await waitFor(() => expect(box().value).toBe("What about the terrace"));
    await go(`#lumen/${cafe.id}/use`);
    await waitFor(() => expect(box().value).toBe("Which machine"));
  });

  it("keeps every sentence that never reached her: in the box, or over it, to be sent again or dropped", async () => {
    heldRuns();
    await home("day");
    const box = () => screen.getByRole("textbox", { name: "Ask Athena" }) as HTMLInputElement;
    const type = (value: string) => act(async () => void fireEvent.change(box(), { target: { value } }));
    const put = async (value: string) => {
      await type(value);
      await act(async () => void fireEvent.submit(box().closest("form")!));
      return runs[runs.length - 1]!;
    };
    const gone = () => act(async () => runs[runs.length - 1]!.cut(new Error("Athena's background service is not reachable")));
    // the first comes back into the box, and leaving Home does not take it away
    await put("Order the flour");
    await gone();
    expect(box().value).toBe("Order the flour");
    expect(screen.getByRole("region", { name: "Athena's reply" }).textContent).toContain("not reachable");
    await go(`#lumen/${cafe.id}/use`);
    await go("#home");
    await waitFor(() => expect(box().value).toBe("Order the flour"));
    // something else was written meanwhile: it waits over the box
    await put("Order the flour");
    await type("Call the roaster");
    await gone();
    expect(box().value).toBe("Call the roaster");
    expect(list("Not sent").getByText("Order the flour")).toBeTruthy();
    // the next one fails too: neither is lost
    await put("Call the roaster");
    await gone();
    expect(box().value).toBe("Call the roaster");
    await click(list("Not sent").getByRole("button", { name: "Send again: Order the flour" }));
    expect(runs[runs.length - 1]!.body).toEqual({ text: "Order the flour" });
    expect(screen.queryByRole("list", { name: "Not sent" })).toBeNull();
    // one that hangs without a sign from her gives way to the next and is kept as well
    await put("Call the roaster");
    await waitFor(() => expect(box().value).toBe("Order the flour"));
    await send(runs[runs.length - 1]!, { type: "start", turn_id: "turn_9", engine: "scripted", simulated: true });
    await done(runs[runs.length - 1]!, "turn_9");
    expect(box().value).toBe("Order the flour"); // hers came, so only the other is still here
  });

  it("does not call unsent what she had already heard when the next question came", async () => {
    heldRuns();
    await home("day");
    const box = screen.getByRole("textbox", { name: "Ask Athena" }) as HTMLInputElement;
    vi.mocked(api.conversation).mockResolvedValue([{ id: "turn_1p", space_id: "", role: "person", text: "Order the flour", created: new Date(NOW).toISOString() }]);
    for (const value of ["Order the flour", "Call the roaster"]) {
      fireEvent.change(box, { target: { value } });
      await act(async () => void fireEvent.submit(box.closest("form")!));
    }
    await act(async () => {});
    expect(box.value).toBe("");
    expect(screen.queryByRole("list", { name: "Not sent" })).toBeNull();
  });

  it("tells nobody that an answer is new which they have just read here", async () => {
    heldRuns();
    await home("day", { news: {} });
    const run = await ask("Where were we?", "turn_1");
    await text(run, "turn_1", "At the flour.");
    vi.setSystemTime(NOW + 60_000);
    vi.mocked(api.home).mockResolvedValue(aHome({ done: [mark({ kind: "answered", space_id: "", at: new Date(NOW + 60_000).toISOString(), title: "Where were we?", came: "At the flour.", n: 1 })], news: { "": 1 } }));
    await done(run, "turn_1");
    await act(async () => useMain.getState().handleEvent({ type: "turn_done", space_id: "", turn_id: "turn_1" }));
    await waitFor(() => expect(useHome.getState().view!.news).toEqual({ "": 1 }));
    vi.setSystemTime(NOW + 90_000);
    await click(button("Hide this reply"));
    expect(said()).not.toContain("new");
    expect(document.querySelector("[data-fresh]")).toBeNull();
    // it stands on the dial as what it was, and leads to the talk
    await click(screen.getByRole("button", { name: /You and Athena/ }));
    expect([kind(), route()]).toEqual(["panels", { view: "home" }]);
  });

  it("shows an answer that came on her own page, there and with replies in the corner too, and says it once", async () => {
    heldRuns();
    act(() => useLocalPrefs.getState().set("reply", "corner"));
    await home("day");
    const run = await ask("Where were we?", "turn_1");
    await go("#avatar");
    await text(run, "turn_1", "At the flour.");
    await done(run, "turn_1");
    expect(document.querySelector(".lm-bubble")!.textContent).toContain("At the flour.");
    await go("#home");
    await waitFor(() => expect(document.querySelector(".lm-home")).toBeTruthy());
    expect(screen.queryByRole("region", { name: "Athena's reply" })).toBeNull(); // it stood there whole
  });

  it("hangs here what stood nowhere whole while they were away", async () => {
    heldRuns();
    await home("day");
    const run = await ask("Where were we?", "turn_1");
    const away = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await go("#avatar");
    await text(run, "turn_1", "At the flour.");
    await done(run, "turn_1");
    await go("#home");
    away.mockRestore();
    expect((await screen.findByRole("region", { name: "Athena's reply" })).textContent).toContain("At the flour.");
  });

  it("keeps the keyboard where the person is when the kind of Home changes, and in the box when a reply is put away", async () => {
    heldRuns();
    document.documentElement.removeAttribute("data-motion"); // the page leaves a moment later than it is chosen
    await home("day");
    const enter = async (el: HTMLElement) => {
      el.focus();
      await click(el);
    };
    const at = () => document.activeElement?.textContent;
    await enter(button("Panels"));
    await waitFor(() => expect(at()).toBe("Panels"));
    await enter(button("Today"));
    await waitFor(() => expect([document.activeElement!.isConnected, at()]).toEqual([true, "Today"]));
    // from the page itself, which goes
    await enter(button("3 more"));
    await waitFor(() => expect(at()).toBe("One thing"));
    const run = await ask("Hello", "turn_1");
    await text(run, "turn_1", "Good evening.");
    await done(run, "turn_1");
    await enter(button("Everything we said"));
    await waitFor(() => expect(at()).toBe("Panels"));
    await enter(button("Everything"));
    await act(async () => say("Three things are open."));
    await enter(button("Hide this reply"));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Ask Athena" }));
  });

  it("drops what the person drops, and the keyboard goes on in the box", async () => {
    heldRuns();
    await home("day");
    act(() => {
      setDraft("", "Something else");
      keepUnsent("", "Order the flour");
    });
    await click(list("Not sent").getByRole("button", { name: "Drop: Order the flour" }));
    expect(screen.queryByRole("list", { name: "Not sent" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Ask Athena" }));
  });

  it("says that nothing could be read, and reads it again", async () => {
    homeIs("day");
    vi.mocked(api.home).mockRejectedValue(new Error("gone"));
    await openShell("#home", { spaces: [cafe] });
    expect(screen.getByRole("alert").textContent).toContain("I cannot read your day right now.");
    vi.mocked(api.home).mockResolvedValue(aHome(FULL));
    await click(button("Try again"));
    expect(said()).toContain("6 things wait for you.");
  });

  it("keeps what it knew when it cannot be read again, and says from when that is", async () => {
    await home("day");
    vi.mocked(api.home).mockRejectedValue(new Error("gone"));
    await act(async () => useMain.setState({ waiting: [] }));
    await waitFor(() => expect(document.querySelector(".lm-hc__how")!.textContent).toContain("This is how it was at"));
    expect(said()).toContain("6 things wait for you.");
    vi.mocked(api.home).mockResolvedValue(aHome({}));
    await click(button("Try again"));
    expect(said()).toContain("Nothing waits for you.");
    expect(document.querySelector(".lm-hc__how")!.textContent).toBe("");
  });

  it("is whole without her: nothing on the page waits for her", async () => {
    useHer.setState({ her: null, seen: null });
    for (const of of ["day", "near", "far"] as const) {
      await home(of);
      expect(document.querySelector(".lm-home__page")!.textContent, of).toMatch(/\S/);
      cleanup();
      resetHome();
    }
  });
});
