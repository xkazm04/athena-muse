// Her book in its three new versions, over a mocked daemon: all four themes in each, what a person can do there, and what
// is said when something is missing. She is there without being drawn (her/testing/quiet.ts).

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { type AloneItem, type AppEvent, CORE, type MemoryRow } from "../../../lib/contract";
import { DaemonError, subscribe } from "../../../lib/daemon";
import { resetMain, useMain } from "../../../main/store";
import { aProject } from "../../../testing/made";
import { openShell } from "../../../testing/shell";
import { tidy } from "../../../testing/tidy";
import { herIn } from "../../her/testing/quiet";
import { setLocale } from "../../locale/t";
import { CALM } from "../../setup/tone";
import { resetShell } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { useProto } from "../kind";
import { resetBook, useBook } from "./store";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

const NOW = new Date(2026, 11, 28, 18).getTime();
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour).toISOString();
const flat = aProject({ id: "spc_flat", name: "Flat in Vinohrady" });
const done = (over: Partial<AloneItem>): AloneItem => ({ id: "x", kind: "schedule", at: at(28), what: "Found two flats", why: "Two rooms", outcome: "ok", space_id: "spc_flat", ...over });
const fact = (id: string, line: string, over: Partial<MemoryRow> = {}) => ({ id, space_id: CORE, kind: "fact", line, created: at(28, 9), by: "athena", ...over }) as MemoryRow;

const PAGES = [
  { day: "2026-12-28", page: "The bank's letter came. It was less than we thought.\n\nYou asked three times.", at: at(28, 17), projects: ["spc_flat", "spc_gone"] },
  { day: "2026-12-26", page: "Thursday's guests are six.", at: at(26, 19), projects: [] },
];
const DID = [
  done({ id: "look" }),
  done({ id: "idle", what: "Looked 50 times in a row, nothing new", outcome: "nothing" }),
  done({ id: "run", kind: "run", what: "Built a piece, which waits for your signature", why: "Make the first page readable", outcome: "waiting", at: at(28, 1) }),
  done({ id: "mem_p", kind: "memory", what: "Kept: It has no lift.", why: undefined, at: at(26), undo: { space_id: "spc_flat", mem_id: "mem_p" } }),
];
const worry = fact("mem_worry", "The deposit worries you.");
const petr = fact("mem_petr", "Petr eats no fish.", { created: at(26), by: "person", was: { line: "Petr eats everything." } as MemoryRow["was"] });
const short = fact("mem_short", "Write to me in short sentences.", { created: at(1), always: true, by: "person" });

const click = (el: Element) => act(async () => void fireEvent.click(el));
const press = (key: string) => act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const box = () => document.querySelector<HTMLTextAreaElement>(".lm-dock textarea, .lm-dock input");

async function book(version: "one" | "two" | "three") {
  useProto.setState((s) => ({ kinds: { ...s.kinds, book: version } }));
  await openShell("#athena", { spaces: [flat], settings: { person: { name: "" }, tone: { writing: CALM }, manner: { checkins: "off" }, locale: {}, look: {} } as never });
  await waitFor(() => expect(document.querySelector(`.lm-pp-book[data-v="${version}"]`)).toBeTruthy());
  await waitFor(() => expect(useBook.getState().rules.data ?? useBook.getState().rules.problem).toBeTruthy());
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute("data-motion", "calm");
  Object.assign(window, { innerWidth: 1440, innerHeight: 900 });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  resetShell();
  resetTurn();
  resetMain();
  resetBook();
  herIn("home");
  vi.mocked(api.openDay).mockResolvedValue({});
  vi.mocked(api.needs).mockResolvedValue({ needs: [] });
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.conversationPage).mockResolvedValue({ turns: [], earlier: 0 });
  vi.mocked(api.spaces).mockResolvedValue([flat]);
  vi.mocked(api.listAgents).mockResolvedValue([]);
  vi.mocked(api.journal).mockResolvedValue({ days: PAGES, more: false });
  vi.mocked(api.alone).mockResolvedValue({ items: DID, more: false });
  vi.mocked(api.usageSettings).mockResolvedValue([]);
  vi.mocked(api.memory).mockResolvedValue({ rows: [worry, petr, short], standing: [short], showing: 3, total: 3 });
  vi.mocked(api.forgotten).mockResolvedValue([{ ...fact("mem_gone", "You want two balconies."), deleted: at(28, 8), restore_until: at(29, 8) }]);
  vi.mocked(api.reusePlaybooks).mockResolvedValue([]);
  vi.mocked(api.spaceRules).mockResolvedValue({ rules: [{ id: "r", covers: "Changing the project's brief", source: "catalog" }] } as never);
  vi.mocked(api.memoryDetail).mockImplementation(async (_, id) => ({ row: worry, text: id === "mem_worry" ? "The deposit worries you.\nAll of it." : "Petr eats no fish." }));
  for (const change of [api.editMemory, api.holdMemory, api.undoMemory, api.deleteMemory, api.restoreMemory, api.dropJournal]) vi.mocked(change as () => Promise<unknown>).mockResolvedValue({});
});
tidy();

describe("the journal", () => {
  const tab = (name: string) => within(screen.getByRole("navigation", { name: "Parts of the book" })).getByRole("button", { name: new RegExp(`^${name}`) });

  it("opens at her newest page, with what that day held beside it", async () => {
    await book("one");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Monday, December 28");
    expect(screen.getByText("You asked three times.")).toBeTruthy();
    expect(screen.getByText("I did 2 things")).toBeTruthy();
    // what waits for the person stands first, and a look that found nothing is not told
    expect([...document.querySelectorAll(".lm-pp-book-did__what")].map((p) => p.textContent)).toEqual(["Built a piece, which waits for your signature", "Found two flats"]);
    expect(screen.getByText("The deposit worries you.")).toBeTruthy();
    // a project that is gone is not named
    expect(within(screen.getByRole("list", { name: "The projects this page speaks of" })).getAllByRole("button")).toHaveLength(1);
  });

  it("is leafed with the arrows, by the line of days and with its words", async () => {
    await book("one");
    const day = () => screen.getByRole("heading", { level: 2 }).textContent;
    await press("ArrowLeft");
    expect(day()).toBe("Saturday, December 26");
    expect((button("Page before") as HTMLButtonElement).disabled).toBe(true);
    await press("ArrowRight");
    expect(day()).toBe("Monday, December 28");
    await click(within(screen.getByRole("list", { name: "The days I wrote on" })).getByRole("button", { name: "Saturday, December 26" }));
    expect(day()).toBe("Saturday, December 26");
    expect(screen.getByText("Petr eats everything.").tagName).toBe("DEL");
  });

  it("goes the other way in Arabic", async () => {
    await book("one");
    await act(async () => setLocale("ar"));
    await press("ArrowRight");
    expect(screen.getByText("Thursday's guests are six.")).toBeTruthy();
  });

  it("sets beside a page what that page tells: the evening before, and not what came later", async () => {
    const eve = done({ id: "eve", what: "Kept watch in the evening", at: at(27, 22) });
    const late = done({ id: "late", what: "Looked after the page", at: at(28, 17) });
    vi.mocked(api.alone).mockResolvedValue({ items: [late, eve], more: false });
    vi.mocked(api.usageSettings).mockResolvedValue([{ key: "journal_hour", label: "", kind: "number", value: 17 }]);
    await book("one");
    expect(screen.getByRole("heading", { name: "I did one thing" })).toBeTruthy();
    expect(document.querySelector('[data-did="eve"] time')!.textContent).toMatch(/^Yesterday, /);
    const later = document.querySelector<HTMLElement>("[data-later]")!;
    expect(within(later).getByText("Looked after the page")).toBeTruthy();
  });

  it("leaves a day without its page when the page is gone, and goes on from there", async () => {
    await book("one");
    await press("ArrowLeft");
    expect(screen.getByText("Thursday's guests are six.")).toBeTruthy();
    vi.mocked(api.journal).mockResolvedValue({ days: [PAGES[0]!], more: false });
    const heard = vi.mocked(subscribe).mock.calls.map(([on]) => on);
    act(() => heard.forEach((on) => on({ type: "journal_changed" } as AppEvent)));
    await waitFor(() => expect(screen.queryByText("Thursday's guests are six.")).toBeNull());
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Saturday, December 26");
    expect(screen.getByText("I wrote nothing that day.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    await press("ArrowRight");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Monday, December 28");
  });

  it("reads the journal again once a fact is forgotten", async () => {
    vi.mocked(api.deleteMemory).mockResolvedValue({ ok: true } as never);
    await book("one");
    await click(button(/^You/));
    await click(screen.getByRole("button", { name: "Petr eats no fish." }));
    const before = vi.mocked(api.journal).mock.calls.length;
    await click(button("Forget it"));
    await waitFor(() => expect(vi.mocked(api.journal).mock.calls.length).toBeGreaterThan(before));
  });

  it("says what she did in the window's language, where the daemon worded it", async () => {
    vi.mocked(api.alone).mockResolvedValue({ items: [done({ what: "Looked, and it did not work", what_code: { code: "alone.look.failed", values: {} } })], more: false });
    await book("one");
    expect(screen.getByText("Looked, and it did not work")).toBeTruthy();
    await act(async () => setLocale("ar"));
    expect(screen.queryByText("Looked, and it did not work")).toBeNull();
  });

  it("puts a thing she learned right from every word of it, and back", async () => {
    await book("one");
    await click(button("The deposit worries you."));
    const field = await screen.findByLabelText<HTMLTextAreaElement>("Put it right");
    await waitFor(() => expect(field.value).toBe("The deposit worries you.\nAll of it."));
    fireEvent.change(field, { target: { value: "The rent worries me." } });
    await click(button("Keep it like this"));
    expect(api.editMemory).toHaveBeenCalledWith(CORE, "mem_worry", "The rent worries me.");
    await click(await screen.findByRole("button", { name: "As it was before" }));
    expect(api.editMemory).toHaveBeenLastCalledWith(CORE, "mem_worry", "The deposit worries you.\nAll of it.");
    await press("Escape");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Monday, December 28");
  });

  it("does not write a fact that could not be read whole", async () => {
    vi.mocked(api.memoryDetail).mockRejectedValue(new DaemonError(500, "bad_request", "The store is locked."));
    await book("one");
    await click(button("The deposit worries you."));
    expect(await screen.findByText("The store is locked.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Put it right"), { target: { value: "Something else" } });
    expect((button("Keep it like this") as HTMLButtonElement).disabled).toBe(true);
  });

  it("holds, takes back and forgets, and what was let go can come back", async () => {
    await book("one");
    await click(tab("You"));
    await click(within(screen.getByRole("list", { name: "What I know of you" })).queryByText("Petr eats no fish.") ?? screen.getAllByText("Petr eats no fish.")[0]!);
    await click(button("What was before is true"));
    expect(api.undoMemory).toHaveBeenCalledWith(CORE, "mem_petr");
    await click(button("The deposit worries you."));
    await click(button("Hold to it always"));
    expect(api.holdMemory).toHaveBeenCalledWith(CORE, "mem_worry", true);
    await click(button("The deposit worries you."));
    await click(button("Forget it"));
    expect(api.deleteMemory).toHaveBeenCalledWith(CORE, "mem_worry");
    await click(within(document.querySelector<HTMLElement>(".lm-pp-book-said")!).getByRole("button", { name: "Bring it back" }));
    expect(api.restoreMemory).toHaveBeenCalledWith(CORE, "mem_worry");
    await click(within(screen.getByText("You want two balconies.").closest("li")!).getByRole("button", { name: "Bring it back" }));
    expect(api.restoreMemory).toHaveBeenLastCalledWith(CORE, "mem_gone");
  });

  it("tells all she did, the looks that found nothing when they are asked for, and takes one back", async () => {
    await book("one");
    await click(tab("What I did"));
    expect(screen.queryByText(/50 times/)).toBeNull();
    await click(button("Show the looks that found nothing too"));
    expect(screen.getByText(/50 times/)).toBeTruthy();
    await click(button("Take it back"));
    expect(api.undoMemory).toHaveBeenCalledWith("spc_flat", "mem_p");
  });

  it("says how she is with the person, and changes it where it stands", async () => {
    vi.mocked(api.setManner).mockResolvedValue({ ...useMain.getState().settings, person: { name: "" }, tone: { writing: CALM }, manner: { checkins: "often" } } as never);
    await book("one");
    await click(tab("The two of us"));
    expect(screen.getByText("Write to me in short sentences.")).toBeTruthy();
    expect(screen.getByText("Changing the project's brief")).toBeTruthy();
    await click(button("often"));
    expect(api.setManner).toHaveBeenCalledWith({ checkins: "often" });
    expect(button("often").getAttribute("aria-pressed")).toBe("true");
    screen.getByRole("slider", { name: /^Warmth/ }).focus();
    await press("Escape"); // leaves the dial, as everywhere (shell/keys.ts)
    await press("Escape");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Monday, December 28");
  });

  it("puts the beginning of a sentence into the question box, for the person to end", async () => {
    await book("one");
    await click(button("From now on…"));
    await waitFor(() => expect(box()?.value).toBe("From now on, always "));
  });

  it("writes a page again, and says why where it could not", async () => {
    vi.mocked(api.writeJournal).mockRejectedValueOnce(new DaemonError(409, "bad_request", "Nothing happened that day.")).mockResolvedValue({ ...PAGES[0]!, page: "Another page." });
    await book("one");
    await click(button("Write it again"));
    expect(await screen.findByText("Nothing happened that day.")).toBeTruthy();
    await click(button("Write it again"));
    expect(await screen.findByText("Another page.")).toBeTruthy();
  });

  it("does not say she did nothing on a day it has not read yet", async () => {
    vi.mocked(api.alone).mockImplementation((before) => (before ? new Promise(() => undefined) : Promise.resolve({ items: DID.slice(0, 1), more: true })));
    await book("one");
    await press("ArrowLeft");
    expect(screen.queryByText("I did nothing that day.")).toBeNull();
    expect(document.querySelector('[data-of="day"] [aria-busy]')).toBeTruthy();
  });

  it("reads on until every day on the line is known", async () => {
    vi.mocked(api.alone).mockImplementation(async (before) => (before ? { items: [done({ id: "old", at: new Date(2026, 8, 1).toISOString() })], more: true } : { items: DID, more: true }));
    await book("one");
    await waitFor(() => expect(useBook.getState().did.data!.rows.some((i) => i.id === "old")).toBe(true));
    expect(api.alone).toHaveBeenCalledTimes(2);
  });

  it("says what could not be read where it belongs, and the rest stands", async () => {
    vi.mocked(api.alone).mockRejectedValue(new DaemonError(500, "bad_request", "The list is broken."));
    await book("one");
    expect(await screen.findByText("The list is broken.")).toBeTruthy();
    expect(screen.getByText("You asked three times.")).toBeTruthy();
  });

  it("invites on a first evening", async () => {
    vi.mocked(api.journal).mockResolvedValue({ days: [], more: false });
    vi.mocked(api.alone).mockResolvedValue({ items: [], more: false });
    vi.mocked(api.memory).mockResolvedValue({ rows: [], standing: [], showing: 0, total: 0 });
    await book("one");
    expect(screen.getByText("This is my book, and it is empty.")).toBeTruthy();
    expect(button("Remember that…")).toBeTruthy();
  });

  it("leads to the conversation page by page, which is the page there was", async () => {
    await book("one");
    await click(tab("The two of us"));
    await click(button("Our conversation, page by page"));
    expect(useProto.getState().kinds.book).toBe("now");
    expect(document.querySelector(".lm-pp-book")).toBeNull();
  });
});

describe("the portrait", () => {
  const theme = (name: string) => button(new RegExp(`^${name}`));

  it("says one sentence of each, and what the person can do", async () => {
    await book("two");
    expect(theme("What I did").textContent).toContain("Today I did 2 things.");
    expect(theme("What I did").textContent).toContain("One thing waits for you.");
    expect(theme("My journal").textContent).toContain("The bank's letter came.");
    expect(theme("What I know of you").textContent).toContain("The deposit worries you.");
    expect(theme("The two of us").textContent).toContain("Write to me in short sentences.");
    expect(document.querySelector(".lm-home__say")!.textContent).toContain("Put me right where I am wrong.");
  });

  it("opens each whole, goes from one to another, and back with Escape to where one was", async () => {
    await book("two");
    theme("My journal").focus();
    await click(theme("My journal"));
    expect(screen.getByRole("region", { name: "My journal" })).toBe(document.activeElement);
    await click(button(/Thursday's guests/));
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Saturday, December 26");
    await click(button("What I know of you"));
    expect(screen.getByText("You want two balconies.")).toBeTruthy();
    await press("Escape");
    expect(screen.queryByRole("region", { name: "What I know of you" })).toBeNull();
    expect(theme("My journal")).toBe(document.activeElement);
  });

  it("closes a fact that is open with Escape before it goes back", async () => {
    await book("two");
    await click(theme("What I know of you"));
    await click(button("The deposit worries you."));
    fireEvent.keyDown(await screen.findByLabelText("Put it right"), { key: "Escape" });
    expect(screen.queryByLabelText("Put it right")).toBeNull();
    expect(screen.getByRole("region", { name: "What I know of you" })).toBeTruthy();
  });
});

describe("the river", () => {
  const day = (name: RegExp) => within(screen.getByRole("group", { name: "The days" })).getByRole("button", { name });

  it("tells the weeks in one line, and each part of it opens whole", async () => {
    await book("three");
    const head = screen.getByRole("navigation", { name: "What this book holds" });
    expect([...head.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["I did 3 things", "wrote 2 pages", "learned 2 things of you", "one thing holds always"]);
    await click(button("learned 2 things of you"));
    expect(screen.getByRole("region", { name: "What I know of you" })).toBeTruthy();
    await press("Escape");
    await click(within(screen.getByRole("list", { name: "What we agreed on" })).getByRole("button", { name: "Write to me in short sentences." }));
    expect(await screen.findByLabelText("Put it right")).toBeTruthy();
  });

  it("comes near to a day, goes to the one before it, and back", async () => {
    await book("three");
    await click(day(/^Monday, December 28\. I wrote a page\. I did 2 things: waits for you\. Learned of you, one thing$/));
    expect(screen.getByRole("region", { name: "Monday, December 28" })).toBeTruthy();
    expect((button("Day after") as HTMLButtonElement).disabled).toBe(true);
    await click(button("Day before"));
    expect(screen.getByText("I did nothing that day.")).toBeTruthy();
    await press("ArrowLeft");
    expect(screen.getByText("Thursday's guests are six.")).toBeTruthy();
    await press("Escape");
    expect(document.activeElement).toBe(day(/^Saturday, December 26/));
  });

  it("is gone along with the arrows, one day in the order of Tab at a time", async () => {
    await book("three");
    await press("ArrowLeft");
    await press("ArrowLeft");
    expect(document.activeElement).toBe(day(/^Saturday, December 26/));
    expect(document.querySelectorAll('.lm-pp-book-col[tabindex="0"]')).toHaveLength(1);
  });

  it("goes back in time with the wheel, says which weeks these are, and comes back to today", async () => {
    vi.mocked(api.memory).mockResolvedValue({ rows: [worry, fact("old", "You sing.", { created: new Date(2024, 5, 1).toISOString() })], standing: [], showing: 2, total: 2 });
    await book("three");
    const stands = () => document.querySelector(".lm-pp-book-head p span")!.textContent!;
    const was = stands();
    await act(async () => void fireEvent.wheel(document.querySelector(".lm-pp-book-field")!, { deltaY: -800 }));
    expect(stands()).not.toBe(was);
    await click(button("Back to today"));
    expect(stands()).toBe(was);
  });

  it("says the marks of a day in words where it is pointed at, and names those that are in the window", async () => {
    await book("three");
    const said = () => [...(document.querySelector(".lm-pp-book-said")?.children ?? [])].map((c) => c.textContent);
    const line = [...document.querySelectorAll(".lm-pp-book-marks > span")].map((c) => c.textContent);
    // no moon, no triangle and no ring in these weeks, so they are not named
    expect(line).toEqual(["kept in memory", "waits for you", "wrote a page", "learned of you"]);
    expect(said()).toEqual([]);
    await act(async () => void fireEvent.pointerOver(day(/^Monday, December 28/).querySelector(".lm-pp-book-stack i")!));
    expect(said()).toEqual(["Today", "waits for you", "wrote a page", "learned of you"]);
    await act(async () => void fireEvent.pointerLeave(document.querySelector(".lm-pp-book-field")!));
    expect(said()).toEqual([]);
  });

  it("says the marks of the day the arrows stand on, also to who only hears it", async () => {
    vi.mocked(api.alone).mockResolvedValue({ items: [1, 2].map((n) => done({ id: `run${n}`, kind: "run", at: at(27, n) })).concat(done({ id: "bad", kind: "action", outcome: "failed", at: at(27) })), more: false });
    await book("three");
    await press("ArrowLeft");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Sunday, December 27. I did 3 things: worked in the night ×2 and did not work");
    expect(document.querySelector(".lm-pp-book-said")?.textContent).toMatch(/worked in the night ×2did not work$/);
  });
});
