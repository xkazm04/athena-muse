// A day on Athena's page, over a made-up daemon (testing/life.ts): it opens on today, her page first and what was done
// gathered by project; what one line opens, what was said and decided on it, a day without a page, the way to other days by
// the keys, the wheel and the river of weeks, and two years of days.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { DaemonError } from "../../../lib/daemon";
import { useMain } from "../../../main/store";
import { tidy } from "../../../testing/tidy";
import { setLocale } from "../../locale/t";
import { useSheet } from "../../shell/state";
import { runTurn } from "../../shell/turn";
import { useNeeds } from "../../needs/store";
import { useHere } from "../../shell/words";
import { dayAfter } from "./model";
import { resetAthena } from "./store";
import { at, begin, button, click, did, fact, FLAT, flat, h2, life, open, page, press, read, site, tells, turn, type } from "./testing/life";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));
vi.mock("../../shell/turn", async (real) => ({ ...(await real<object>()), runTurn: vi.fn() }));

beforeEach(begin);
tidy();

const lines = () => [...document.querySelectorAll(".lm-ath-group__line")].map((l) => [l.querySelector("b")!.textContent, l.querySelector(":scope > span")?.textContent?.replaceAll("\u00a0", " ")]);
const line = (name: string) => within(screen.getByRole("list", { name: "What was done, project by project" })).getByRole("button", { name: new RegExp(`^${name}`) });
const onRiver = (name: RegExp) => within(screen.getByRole("group", { name: "The days" })).getByRole("button", { name });

describe("a day", () => {
  it("opens on today: her page, then one line for each project, what waits for the person first", async () => {
    await open("#athena/days");
    expect(h2()).toBe("Monday, December 28");
    expect([...document.querySelectorAll(".lm-ath-words p")].map((p) => p.textContent)).toEqual(["The bank's letter came, and two of seven flats are left.", "You asked about the deposit three times."]);
    expect(lines()).toEqual([
      ["The studio's site", "waits for you: Make the first page readable"],
      ["Flat in Vinohrady", "something new: Two rooms · you decided one"],
      ["You and me", "learned: The deposit worries you."],
    ]);
  });

  it("opens on yesterday while today has nothing yet, and on a quiet today when yesterday has nothing either", async () => {
    const away = ["look", "idle", "run"];
    life.pages = [page(27, "A quiet day.")];
    life.did = life.did.filter((i) => !away.includes(i.id));
    life.kept = life.kept.filter((m) => m.created < at(28, 0));
    life.turns = [];
    life.cards = [];
    await open("#athena/days");
    expect(h2()).toBe("Sunday, December 27");
    cleanup();
    resetAthena();
    life.pages = [];
    await open("#athena/days");
    expect(h2()).toBe("Monday, December 28");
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
    await open("#athena/days", { waiting: [waits] });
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
    await open("#athena/days");
    await waitFor(() => expect(lines().map(([name]) => name)).toEqual(["A week of dinners", "A project that is gone"]));
    await click(line("A week of dinners"));
    await click(button("Open the project"));
    expect(useMain.getState().route).toEqual({ view: "lumen", id: need.id, phase: null });
    cleanup();
    act(() => useNeeds.setState({ needs: [], load: "idle" }));
    vi.mocked(api.needs).mockRejectedValue(new DaemonError(500, "bad_request", "The list is broken."));
    await open("#athena/days");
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
    await open("#athena/days");
    const later = document.querySelector<HTMLElement>("[data-later]")!;
    expect(later.querySelector("h3")!.textContent).toBe("Later this evening, for tomorrow's page");
    expect(later.textContent).toContain("Looked after the page");
  });

  it("does not say it does not know what still goes on, and says it of what may have gone", async () => {
    life.did = [did("going", { kind: "run", outcome: "unknown", what: "Is working on it", why: "The gallery" }), did("sent", { kind: "action", outcome: "unknown", what: "Sent a letter. Whether it went is not known", why: undefined, space_id: site.id })];
    life.kept = life.turns = life.cards = [];
    await open("#athena/days");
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
    await open("#athena/days");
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
    await open("#athena/days");
    expect(document.querySelector(".lm-ath-words")!.textContent).toBe("Looked, and it did not work");
    await act(async () => setLocale("ar"));
    expect(document.querySelector(".lm-ath-words")!.textContent).not.toContain("Looked");
  });

  it("says what could not be read, reads it again, and the rest stands", async () => {
    vi.mocked(api.alone).mockRejectedValueOnce(new DaemonError(500, "bad_request", "The list is broken."));
    await open("#athena/days");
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

  it("is found by its words on any day, from over the weeks", async () => {
    await open("#athena/days");
    await click(button("The weeks"));
    const find = screen.getByRole("searchbox", { name: "Find what we said, on any day" });
    await type(find, "nothing like it");
    expect(await screen.findByText("We said nothing like that.")).toBeTruthy();
    await type(find, "bank");
    await click(await screen.findByRole("button", { name: /^What does the bank ask for/ }));
    expect(await screen.findByText("Ten years of income.")).toBeTruthy();
  });
});

describe("the way to another day", () => {
  it("goes by the arrows, by its words and by the wheel, and never past today", async () => {
    await open("#athena/days");
    expect((button("Day after") as HTMLButtonElement).disabled).toBe(true);
    await press("ArrowRight");
    expect(h2()).toBe("Monday, December 28");
    await press("ArrowLeft");
    expect(h2()).toBe("Sunday, December 27");
    await click(button("Day before"));
    expect(h2()).toBe("Saturday, December 26");
    expect(screen.getByText("Thursday's guests are six.")).toBeTruthy();
    await act(async () => void fireEvent.wheel(document.querySelector(".lm-ath-field")!, { deltaY: 120 }));
    expect(h2()).toBe("Sunday, December 27");
    await press("ArrowLeft", { shiftKey: true });
    expect(h2()).toBe("Sunday, December 20");
  });

  it("goes the other way in Arabic", async () => {
    await open("#athena/days");
    await act(async () => setLocale("ar"));
    await press("ArrowRight");
    expect(window.location.hash).toBe("#athena/days/2026-12-27");
  });

  it("is the overview when the weeks are drawn wide: her sentence of each day, and a press on one opens it", async () => {
    await open("#athena/days");
    await click(button("The weeks"));
    expect([...document.querySelectorAll(".lm-ath-told")].map((p) => p.textContent)).toEqual(["The bank's letter came, and two of seven flats are left.", "Thursday's guests are six."]);
    // only the marks that are in the window are named
    expect([...document.querySelectorAll(".lm-ath-marks > span")].map((c) => c.textContent)).toEqual(["waits for you", "wrote a page", "learned of you"]);
    await press("ArrowLeft");
    await press("ArrowLeft");
    expect(document.activeElement).toBe(onRiver(/^Saturday, December 26\. Flat in Vinohrady\. wrote a page\. learned of you$/));
    // the marks are named once
    expect(document.querySelectorAll(".lm-ath-field .lm-ath-over-day .lm-ath-mark")).toHaveLength(0);
    expect(document.querySelectorAll('.lm-ath-col[tabindex="0"]')).toHaveLength(1);
    await click(document.activeElement!);
    expect(h2()).toBe("Saturday, December 26");
  });

  it("goes back in time with the wheel there, says which weeks these are, and comes back to today", async () => {
    life.kept.push(fact("old", "You sing.", { created: new Date(2024, 5, 1).toISOString() }));
    await open("#athena/days");
    await click(button("The weeks"));
    const stands = () => document.querySelector(".lm-ath-over p span")!.textContent;
    const was = stands();
    await act(async () => void fireEvent.wheel(document.querySelector(".lm-ath-field")!, { deltaY: -800 }));
    expect(stands()).not.toBe(was);
    // the arrows begin with what is in the window then
    await press("ArrowLeft");
    const day = document.activeElement?.getAttribute("data-day");
    expect(day! < "2026-12-01").toBe(true);
    await click(button("Back to today"));
    expect(stands()).toBe(was);
    await press("Escape");
    expect(h2()).toBe("Monday, December 28");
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
  it("are read as far back as one goes, and only what is in the window is drawn", async () => {
    const back = (n: number) => dayAfter("2026-12-28", -n);
    const noon = (n: number) => new Date(`${back(n)}T12:00:00`).toISOString();
    life.pages = Array.from({ length: 730 }, (_, i) => ({ day: back(i), page: `Day ${i} in one breath.\n\nAnd the rest of it.`, at: noon(i), projects: [] }));
    life.did = Array.from({ length: 730 }, (_, i) => did(`d${i}`, { at: noon(i) }));
    await open("#athena/days");
    expect(screen.getByText("Day 0 in one breath.")).toBeTruthy();
    const first = vi.mocked(api.journal).mock.calls.length;
    expect(first).toBeLessThan(6);
    expect(document.querySelectorAll(".lm-ath-col").length).toBeLessThan(120);
    // an address of long ago is read back to, and the river with it
    await act(async () => useMain.getState().navigate({ view: "athena", in: "days", id: back(700) }));
    await read();
    await waitFor(() => expect(screen.getByText("Day 700 in one breath.")).toBeTruthy());
    await waitFor(() => expect(document.querySelector(`.lm-ath-col[data-day="${back(700)}"]`)?.hasAttribute("data-page")).toBe(true));
    expect(document.querySelectorAll(".lm-ath-col").length).toBeLessThan(120);
  });
});
