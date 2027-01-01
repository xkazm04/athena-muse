// Athena's days, over a made-up daemon (testing/life.ts): the table of them, and a day opened in it: her page first and what was
// done gathered by project; what one line opens, what was said and decided on it, a day without a page, the way to other days
// by the keys, and two years of days.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { DaemonError } from "../../../lib/daemon";
import { useMain } from "../../../main/store";
import { tidy } from "../../../testing/tidy";
import { setLocale } from "../../locale/t";
import { usePoint, useSheet } from "../../shell/state";
import { runTurn } from "../../shell/turn";
import { useNeeds } from "../../needs/store";
import { useHere } from "../../shell/words";
import { dayAfter } from "./model";
import { at, begin, button, click, did, FLAT, flat, h2, life, open, page, press, read, site, tells, turn, type } from "./testing/life";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));
vi.mock("../../shell/turn", async (real) => ({ ...(await real<object>()), runTurn: vi.fn() }));

beforeEach(begin);
tidy();

const lines = () => [...document.querySelectorAll(".lm-ath-group__line")].map((l) => [l.querySelector("b")!.textContent, l.querySelector(":scope > span")?.textContent?.replaceAll("\u00a0", " ")]);
const line = (name: string) => within(screen.getByRole("list", { name: "What was done, project by project" })).getByRole("button", { name: new RegExp(`^${name}`) });
const TODAY = "#athena/days/2026-12-28";
const rows = () => [...document.querySelectorAll<HTMLElement>(".lm-ath-table tr[data-day]")].map((r) => r.dataset.day);
const row = (day: string) => document.querySelector<HTMLElement>(`.lm-ath-table [data-day="${day}"]`)!;

describe("a day", () => {
  it("has her page, then one line for each project, what waits for the person first", async () => {
    await open(TODAY);
    expect(h2()).toBe("Monday, December 28");
    expect([...document.querySelectorAll(".lm-ath-words p")].map((p) => p.textContent)).toEqual(["The bank's letter came, and two of seven flats are left.", "You asked about the deposit three times."]);
    expect(lines()).toEqual([
      ["The studio's site", "waits for you: Make the first page readable"],
      ["Flat in Vinohrady", "something new: Two rooms · you decided one"],
      ["You and me", "learned: The deposit worries you."],
    ]);
  });

  it("with nothing on it says so", async () => {
    life.pages = life.did = life.kept = life.turns = life.cards = [];
    await open(TODAY);
    expect(screen.getByText("Nothing happened between us that day.")).toBeTruthy();
  });

  it("opens a line on its things: why, when, what came of it, and one of them taken back", async () => {
    await open("#athena/days/2026-12-26");
    await click(line("Flat in Vinohrady"));
    // a fact is told once, where it can be put right
    expect(screen.getAllByText("It has no lift.")).toHaveLength(1);
    life.did[3]!.undo = { space_id: FLAT, mem_id: "mem_other" };
    await tells({ type: "journal_changed" });
    await waitFor(() => expect(document.querySelector('[data-did="mem_lift"]')).toBeTruthy());
    await click(button("Take it back"));
    expect(api.undoMemory).toHaveBeenCalledWith(FLAT, "mem_other");
    expect(screen.getByText("Taken back.")).toBeTruthy();
  });

  it("tells the looks that found nothing only when they are asked for, and says when each was", async () => {
    life.did.push(did("eve", { what: "Kept watch", why: "The evening", at: at(27, 22) }));
    await open("#athena/days/2026-12-28");
    await click(line("Flat in Vinohrady"));
    expect(screen.queryByText(/50 times/)).toBeNull();
    // the evening before is this page's too
    expect(document.querySelector('[data-did="eve"] time')!.textContent).toBe("Sunday, 10:00 PM");
    expect(document.querySelector('[data-did="look"] time')!.textContent).toBe("10:00 AM");
    await click(button("Show the looks that found nothing too"));
    expect(screen.getByText(/50 times/)).toBeTruthy();
  });

  it("leads from what waits to where it is signed, and from a line to its project", async () => {
    const waits = { id: "crd_w", space_id: site.id, action: "record_put", label: "Put it in", args: {}, state: "waiting", created: at(28) } as never;
    await open(TODAY, { waiting: [waits] });
    await click(line("The studio's site"));
    await click(button("Open what waits"));
    expect(useSheet.getState()).toMatchObject({ open: true, at: "crd_w" });
    act(() => useSheet.setState({ open: false }));
    await click(button("Open the project"));
    expect(useMain.getState().route).toMatchObject({ view: "lumen", id: site.id });
  });

  it("names a need that is no project yet, opens it, and calls a place gone only once both lists were read", async () => {
    const need = { ...flat, id: "spc_need", name: "A week of dinners", life: "once" } as typeof flat;
    vi.mocked(api.needs).mockResolvedValue({ needs: [need] });
    life.did = [did("n", { space_id: need.id }), did("g", { space_id: "spc_gone" })];
    life.kept = life.turns = life.cards = [];
    await open(TODAY);
    await waitFor(() => expect(lines().map(([name]) => name)).toEqual(["A week of dinners", "A project that is gone"]));
    await click(line("A week of dinners"));
    await click(button("Open the project"));
    expect(useMain.getState().route).toEqual({ view: "lumen", id: need.id, phase: null });
    cleanup();
    act(() => useNeeds.setState({ needs: [], load: "idle" }));
    vi.mocked(api.needs).mockRejectedValue(new DaemonError(500, "bad_request", "The list is broken."));
    await open(TODAY);
    expect(lines().map(([name]) => name)).toEqual(["A project whose name I cannot read just now", "A project whose name I cannot read just now"]);
  });

  it("holds what the person decided on it, however many were decided since", async () => {
    await open("#athena/days/2026-12-28");
    expect(api.cards).toHaveBeenCalledWith("resolved", { since: at(27, 21), until: at(28, 21) });
    await click(line("Flat in Vinohrady"));
    expect(within(screen.getByRole("list", { name: "What you decided" })).getByText(/^signed · .* · Done\.$/)).toBeTruthy();
  });

  it("keeps what came after the hour of today's page apart, for tomorrow's", async () => {
    vi.setSystemTime(new Date(2026, 11, 28, 23));
    life.did.push(did("late", { what: "Looked after the page", at: at(28, 22) }));
    await open(TODAY);
    const later = document.querySelector<HTMLElement>("[data-later]")!;
    expect(later.querySelector("h3")!.textContent).toBe("Later this evening, for tomorrow's page");
    expect(later.textContent).toContain("Looked after the page");
  });

  it("does not say it does not know what still goes on, and says it of what may have gone", async () => {
    life.did = [did("going", { kind: "run", outcome: "unknown", what: "Is working on it", why: "The gallery" }), did("sent", { kind: "action", outcome: "unknown", what: "Sent a letter. Whether it went is not known", why: undefined, space_id: site.id })];
    life.kept = life.turns = life.cards = [];
    await open(TODAY);
    expect(lines()).toEqual([
      ["The studio's site", "of one I do not know whether it went through"],
      ["Flat in Vinohrady", "still being built: The gallery"],
    ]);
  });
});

describe("a day without her page", () => {
  beforeEach(() => void (life.pages = [life.pages[1]!]));

  it("says so, tells in the daemon's words what happened, and offers to write it", async () => {
    vi.mocked(api.writeJournal).mockRejectedValueOnce(new DaemonError(409, "bad_request", "Nothing happened that day.")).mockImplementation(async () => (life.pages = [page(28, "Another page."), ...life.pages])[0]!);
    await open(TODAY);
    expect(screen.getByText("I have not written about today yet.")).toBeTruthy();
    expect([...document.querySelectorAll(".lm-ath-words p")].map((p) => p.textContent)).toEqual(["Built a piece, which waits for your signature", "Found two flats"]);
    await click(button("Write this day's page now"));
    expect(await screen.findByText("Nothing happened that day.")).toBeTruthy();
    await click(button("Write this day's page now"));
    expect(await screen.findByText("Another page.")).toBeTruthy();
    expect(button("Write it again")).toBeTruthy();
  });

  it("says it in the window's language, where the daemon worded it by a code", async () => {
    life.did = [did("bad", { what: "Looked, and it did not work", what_code: { code: "alone.look.failed", values: {} }, outcome: "failed" })];
    await open(TODAY);
    expect(document.querySelector(".lm-ath-words")!.textContent).toBe("Looked, and it did not work");
    await act(async () => setLocale("ar"));
    expect(document.querySelector(".lm-ath-words")!.textContent).not.toContain("Looked");
  });

  it("says what could not be read, reads it again, and the rest stands", async () => {
    vi.mocked(api.alone).mockRejectedValueOnce(new DaemonError(500, "bad_request", "The list is broken."));
    await open(TODAY);
    expect(screen.getByText("The list is broken.")).toBeTruthy();
    expect(line("You and me")).toBeTruthy();
    await click(button("Try again"));
    await waitFor(() => expect(line("The studio's site")).toBeTruthy());
  });
});

describe("what was said on a day", () => {
  it("opens whole: what was asked, her answer, how long it took and what it cost (est.); the next one, and back to its line", async () => {
    await open("#athena/days/2026-12-28");
    await click(line("Flat in Vinohrady"));
    await click(within(screen.getByRole("list", { name: "What we said" })).getByRole("button", { name: /^What does the bank ask for/ }));
    expect(window.location.hash).toBe("#athena/days/2026-12-28/ask");
    const talk = screen.getByRole("article");
    expect(talk.textContent).toContain("Ten years of income.");
    expect(talk.textContent).toMatch(/took 4\.2 s · \$0\.0123 at list prices/);
    expect((button("Said before") as HTMLButtonElement).disabled).toBe(true);
    await click(button("Said after"));
    expect(screen.getByRole("article").textContent).toContain("Three rents at most.");
    expect((button("Said after") as HTMLButtonElement).disabled).toBe(true);
    await press("Escape");
    expect(document.activeElement?.getAttribute("data-turn")).toBe("ask2");
  });

  it("is asked about in its own project", async () => {
    await open("#athena/days/2026-12-28/ask");
    const box = await screen.findByPlaceholderText("Ask me about Flat in Vinohrady");
    await type(box, "And the fee?");
    await act(async () => void fireEvent.submit(box.closest("form")!));
    expect(runTurn).toHaveBeenCalledWith("And the fee?", FLAT, { typed: true });
    // and answered here, not only where the project is open (shell/words.ts)
    expect(useHere.getState().id).toBe(FLAT);
    await act(async () => useMain.getState().navigate({ view: "athena", in: "days" }));
    expect(useHere.getState().id).toBeNull();
  });

  it("can be forgotten, and comes back", async () => {
    await open("#athena/days/2026-12-28/ask");
    await click(await screen.findByRole("button", { name: "Forget it" }));
    expect(api.deleteMemory).toHaveBeenCalledWith(FLAT, "ep_bank");
    await click(button("Bring it back"));
    expect(api.restoreMemory).toHaveBeenCalledWith(FLAT, "ep_bank");
  });

  it("says when an answer was stopped, and when there was none", async () => {
    life.turns = [turn("a", "person", "One?"), turn("b", "athena", "", { stopped: "The model did not answer.", created: at(28, 11, 1) }), turn("c", "person", "Two?", { created: at(28, 12) })];
    await open("#athena/days/2026-12-28/a");
    expect(await screen.findByText("Stopped: The model did not answer.")).toBeTruthy();
    await click(button("Said after"));
    expect(screen.getByText("No answer was kept.")).toBeTruthy();
  });

  it("is read again when a turn ends", async () => {
    await open("#athena/days/2026-12-28");
    life.turns.push(turn("new", "person", "One more thing", { created: at(28, 17) }));
    await act(async () => useMain.setState((s) => ({ turnDone: { space: "", n: s.turnDone.n + 1 } })));
    await click(line("You and me"));
    expect(await screen.findByText("One more thing")).toBeTruthy();
  });

  it("is found by its words on any day, and opens there", async () => {
    await open("#athena/days");
    const find = screen.getByRole("searchbox", { name: "Find a day by its words" });
    await type(find, "nothing like it");
    expect(await screen.findByText("No such day.")).toBeTruthy();
    await type(find, "bank ask");
    await waitFor(() => expect(row("2026-12-28").textContent).toContain("What does the bank ask for"));
    await click(row("2026-12-28"));
    expect(window.location.hash).toBe("#athena/days/2026-12-28/ask");
    expect(await screen.findByText("Ten years of income.")).toBeTruthy();
  });
});

describe("the way to another day", () => {
  it("goes by the arrows and by its words, and never past today", async () => {
    await open(TODAY);
    expect((button("Day after") as HTMLButtonElement).disabled).toBe(true);
    await press("ArrowRight");
    expect(h2()).toBe("Monday, December 28");
    await press("ArrowLeft");
    expect(h2()).toBe("Sunday, December 27");
    await click(button("Day before"));
    expect(h2()).toBe("Saturday, December 26");
    expect(screen.getByText("Thursday's guests are six.")).toBeTruthy();
    await press("ArrowLeft", { shiftKey: true });
    expect(h2()).toBe("Saturday, December 19");
  });

  it("goes the other way in Arabic", async () => {
    await open(TODAY);
    await act(async () => setLocale("ar"));
    await press("ArrowRight");
    expect(window.location.hash).toBe("#athena/days/2026-12-27");
  });
});

describe("the table", () => {
  const head = (name: string) => screen.getByRole("combobox", { name });

  it("puts a day beside the question box, for the person to ask about it", async () => {
    await open("#athena/days/2026-12-26");
    await click(button("Ask about this day"));
    expect(usePoint.getState().refs.map((r) => r.label)).toEqual(["Saturday, December 26, 2026"]);
  });

  it("has a row for each day there is something of, and is sorted and sieved in its own head", async () => {
    await open("#athena/days");
    expect(rows()).toEqual(["2026-12-28", "2026-12-27", "2026-12-26"].filter((d) => rows().includes(d)));
    expect(rows()[0]).toBe("2026-12-28");
    const all = rows();
    await click(button("Day"));
    expect(rows()).toEqual([...all].reverse());
    await act(async () => void fireEvent.change(head("What came of it"), { target: { value: "waiting" } }));
    expect(rows()).toEqual(["2026-12-28"]);
    await act(async () => void fireEvent.change(head("What came of it"), { target: { value: "" } }));
    await type(screen.getByRole("searchbox", { name: "Find a day by its words" }), "guests");
    await waitFor(() => expect(rows()).toEqual(["2026-12-26"]));
  });

  it("opens a day under its row, and closes it again", async () => {
    await open("#athena/days");
    await click(document.querySelector('[data-day="2026-12-26"]')!);
    expect(h2()).toBe("Saturday, December 26");
    expect(document.querySelector('[data-day="2026-12-26"] + .lm-ath-table__open')).toBeTruthy();
    await press("Escape");
    expect(document.querySelector(".lm-ath-day")).toBeNull();
    expect(window.location.hash).toBe("#athena/days");
    await click(document.querySelector('[data-day="2026-12-28"]')!);
    expect(h2()).toBe("Monday, December 28");
  });

  it("keeps an open day where it belongs among the others, also one with nothing on it, and brings it to where it is read", async () => {
    const seen = vi.fn();
    Element.prototype.scrollIntoView = seen;
    await open("#athena/days/2026-12-20");
    expect(rows().at(-1)).toBe("2026-12-20");
    expect(rows()[0]).toBe("2026-12-28");
    expect(seen).toHaveBeenCalledWith({ block: "start" });
    await press("ArrowRight");
    expect(h2()).toBe("Monday, December 21");
    expect(rows()).not.toContain("2026-12-20");
  });
});

describe("her page of a day", () => {
  it("is taken away on a hold and is hidden with what it was written from, and the day stands", async () => {
    await open("#athena/days/2026-12-26");
    expect(screen.getByText("Thursday's guests are six.")).toBeTruthy();
    life.pages = [life.pages[0]!];
    await tells({ type: "journal_changed" });
    await waitFor(() => expect(screen.queryByText("Thursday's guests are six.")).toBeNull());
    expect(screen.getByText("I wrote nothing that day.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("two years of days", () => {
  it("are read as far back as one goes, and no more of them stand than are shown", async () => {
    const back = (n: number) => dayAfter("2026-12-28", -n);
    const noon = (n: number) => new Date(`${back(n)}T12:00:00`).toISOString();
    life.pages = Array.from({ length: 730 }, (_, i) => ({ day: back(i), page: `Day ${i} in one breath.\n\nAnd the rest of it.`, at: noon(i), projects: [] }));
    life.did = Array.from({ length: 730 }, (_, i) => did(`d${i}`, { at: noon(i) }));
    await open("#athena/days");
    expect(screen.getByText("Day 0 in one breath.")).toBeTruthy();
    expect(vi.mocked(api.journal).mock.calls.length).toBeLessThan(10);
    expect(rows()).toHaveLength(40);
    await click(button("Earlier days"));
    expect(rows()).toHaveLength(80);
    // an address of long ago is read back to
    await act(async () => useMain.getState().navigate({ view: "athena", in: "days", id: back(700) }));
    await read();
    await waitFor(() => expect(screen.getAllByText("Day 700 in one breath.").length).toBeGreaterThan(0));
    expect(rows()).toHaveLength(81);
    expect(rows().at(-1)).toBe(back(700));
  });
});
