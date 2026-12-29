// The days of a project's page on Home (ADR 0188), in the whole window over a mocked daemon: how they are told, what one
// press answers and takes back, and the way to the record itself.
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { HomeAnswer, HomeView, HomeWait, PageActed } from "../../lib/contract";
import { resetMain, useMain } from "../../main/store";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { herIn } from "../her/testing/quiet";
import { setLocale } from "../locale/t";
import { resetNeeds } from "../needs/store";
import { resetPartner } from "../partner/store";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { useOpens } from "../use/opens";
import { resetVoice } from "../shell/words";
import { resetActed } from "./act";
import { type HomeKind, useHomeKind } from "./kind";
import { resetHome } from "./store";
import { aHome, at, cafe, flat, homeIs, mark, NOW, shed, wait } from "./testing/homes";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const row = (fields: Record<string, unknown>, key = "law") => ({ kind: "exam", key, fields });
const DONE: HomeAnswer = { says: "done", row: row({ done: true }) };
const LATER: HomeAnswer = { says: "later", row: row({ on: "2026-12-28" }) };
const exam = (over: Partial<HomeWait> = {}): HomeWait => wait({ kind: "day", space_id: "spc_flat", ref: "exam:law", title: "Exam in law", since: at(0), day: "2026-12-27", when: "today", n: 1, answers: [DONE, LATER], ...over });
const behind = (n: number, over: Partial<HomeWait> = {}): HomeWait =>
  exam({ kind: "behind", ref: "", space_id: "", title: "", when: undefined, answers: undefined, day: "2026-12-06", n, spaces: 2, rest: Array.from({ length: n }, (_, i) => ({ space_id: i % 2 ? "spc_cafe" : "spc_flat", ref: `exam:${i}`, title: `Task ${i}`, day: "2026-12-20", answers: [{ says: "done", row: row({ done: true }, String(i)) }] })), ...over });

async function home(kind: HomeKind, ...waits: HomeWait[]) {
  homeIs(kind);
  stands(...waits);
  await openShell("#home", { spaces: [cafe, flat, shed] });
  await screen.findByRole("heading", { level: 1 });
}
const stands = (...waits: HomeWait[]) => vi.mocked(api.home).mockResolvedValue(aHome({ waits } satisfies Partial<HomeView>));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => act(async () => void fireEvent.click(button(name)));
const lead = () => document.querySelector(".lm-near__lead")?.textContent;
const name = () => document.querySelector(".lm-near__say h2")?.textContent;
const deeds = () => [...document.querySelectorAll(".lm-near__deeds button")].map((b) => b.textContent);
const kept = () => document.querySelector(".lm-near__kept")?.textContent;
const acted = (change?: number) => ({ rows: [], removed: [], figures: [], lists: [], passed: [], ...(change ? { change } : {}) }) as unknown as PageActed;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute("data-motion", "calm");
  Object.assign(window, { innerWidth: 1280, innerHeight: 800 });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetNeeds();
  resetPartner();
  resetActed();
  useOpens.setState({ space: "", opens: undefined });
  vi.mocked(api.isOnPage).mockReset().mockResolvedValue(true);
  vi.mocked(api.actOnPage).mockResolvedValue(acted(7));
  vi.mocked(api.undoOnPage).mockResolvedValue(acted());
  herIn("home");
  return () => (cleanup(), resetHome(), resetMain(), setLocale("en"), tidy());
});

describe("a day of a page", () => {
  it("is told by its name with what one press answers, and goes with it", async () => {
    await home("near", exam());
    expect(lead()).toBe("This has its day today.");
    expect(name()).toBe("Exam in law");
    expect(deeds()).toEqual(["Done", "Not today", "Open"]);
    stands();
    await click("Done");
    expect(api.actOnPage).toHaveBeenCalledWith("spc_flat", { n: 0, says: "Done: Exam in law", put: [DONE.row] });
    await waitFor(() => expect(name()).toBe("That's everything."));
    expect(kept()).toBe("Done: Exam in lawUndo");
    stands(exam());
    await click("Undo");
    expect(api.undoOnPage).toHaveBeenCalledWith("spc_flat", 7);
    await waitFor(() => expect(name()).toBe("Exam in law"));
    expect(kept()).toBe("Taken back");
  });
  it("says why it was not kept, and stays", async () => {
    vi.mocked(api.actOnPage).mockRejectedValue(new Error("no"));
    await home("near", exam());
    await click("Done");
    expect(name()).toBe("Exam in law");
    expect(kept()).not.toContain("Done");
    expect(kept()).not.toBe("");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });
  it("counts what is told as one, and names the first", async () => {
    await home("near", exam({ n: 3 }), exam({ when: "tomorrow", n: 1, ref: "exam:tax", title: "Exam in tax", answers: undefined }));
    expect(lead()).toBe("3 things for today. The first:");
    await act(async () => void fireEvent.keyDown(document.body, { key: "ArrowRight" }));
    expect(lead()).toBe("This is tomorrow.");
    expect(deeds()).toEqual(["Open", "Not now"]);
  });
  it("says of what she only drafted that it was her idea", async () => {
    await home("near", exam({ drafted: true }), exam({ drafted: true, when: "tomorrow", ref: "exam:tax", title: "Exam in tax", answers: undefined }));
    expect([lead(), name()]).toEqual(["I had this in mind for today:", "Exam in law"]);
    expect(deeds()).toEqual(["Done", "Not today", "Open"]);
    await act(async () => void fireEvent.keyDown(document.body, { key: "ArrowRight" }));
    expect(lead()).toBe("I have this in mind for tomorrow:");
  });
  it("says so on the dial too, and of what comes", async () => {
    vi.mocked(api.home).mockResolvedValue(aHome({ waits: [exam({ drafted: true, n: 4 })], next: [mark({ kind: "day", space_id: "spc_flat", at: at(24), day: "2026-12-28", title: "Exam in tax", ref: "exam:tax", n: 1, drafted: true })] }));
    homeIs("day");
    await openShell("#home", { spaces: [cafe, flat, shed] });
    expect((await screen.findByRole("button", { name: /Exam in law/ })).textContent).toContain("My idea for today, the first of 4");
    expect(document.body.textContent).toContain("My idea: Exam in tax");
  });
  it("goes on in the same project when the first of several is done, not back to the most urgent of all", async () => {
    const bank = exam({ space_id: "spc_cafe", ref: "task:bank", title: "Tell the bank" });
    await home("near", bank, exam({ n: 2 }));
    await act(async () => void fireEvent.keyDown(document.body, { key: "ArrowRight" }));
    stands(bank, exam({ ref: "exam:tax", title: "Exam in tax" }));
    await click("Done");
    await waitFor(() => expect(name()).toBe("Exam in tax"));
  });
  it("opens the page at the record, once for each press, and says so to the page where it is gone", async () => {
    await home("near", exam());
    await click("Open");
    expect(useMain.getState().route).toEqual({ view: "lumen", id: "spc_flat", phase: "use" });
    expect(api.isOnPage).toHaveBeenCalledWith("spc_flat", "exam:law");
    const first = useOpens.getState().opens;
    expect(useOpens.getState()).toEqual({ space: "spc_flat", opens: { to: "record:exam:law" } });
    vi.mocked(api.isOnPage).mockResolvedValue(false);
    await act(async () => useMain.getState().navigate({ view: "home" }));
    await click("Open");
    expect(useOpens.getState().opens).toEqual({ to: "" });
    expect(useOpens.getState().opens).not.toBe(first);
  });
  it("keeps a secret: there is something, and what it is stands on its page alone", async () => {
    const sealed = { ref: "", title: "", sealed: true, answers: undefined };
    await home("near", exam(sealed), exam({ ...sealed, when: "tomorrow" }));
    expect(name()).toBe("Something in Flat in the old town has its day today");
    expect(lead()).toBe("What it is stands only on its page.");
    expect(deeds()).toEqual(["Open", "Not now"]);
    expect(document.querySelectorAll(".lm-beads li")).toHaveLength(2); // two lines of one project, each its own
    await click("Open");
    expect(api.isOnPage).not.toHaveBeenCalled();
    expect(useMain.getState().route).toMatchObject({ id: "spc_flat" });
  });
});

describe("after weeks away", () => {
  it("is one thing that is gone through one after the other, and today stands before it", async () => {
    await home("near", exam(), behind(12));
    expect(name()).toBe("Exam in law");
    await act(async () => void fireEvent.keyDown(document.body, { key: "ArrowRight" }));
    expect(lead()).toBe("Shall we go through them together?");
    expect(name()).toBe("12 things have passed their day, in 2 projects");
    expect(document.querySelector(".lm-near__where")?.textContent).toBe("since December 6"); // no single project beside it
    expect(deeds()).toEqual(["Go through them", "Not now"]);
    await click("Go through them");
    expect([lead(), name()]).toEqual(["Its day has passed. 12 are still open.", "Task 0"]);
    expect(deeds()).toEqual(["Done", "Open", "Next one"]);
    await click("Next one");
    expect([lead(), name()]).toEqual(["Its day has passed. 11 are still open.", "Task 1"]);
    const rest = behind(12).rest!.filter((r) => r.title !== "Task 1");
    stands(exam(), behind(11, { rest }));
    await click("Done");
    expect(api.actOnPage).toHaveBeenLastCalledWith("spc_cafe", expect.objectContaining({ put: [row({ done: true }, "1")] }));
    await waitFor(() => expect(name()).toBe("Task 2"));
  });
  it("goes on to what else there is after the last of them", async () => {
    await home("near", exam(), behind(6));
    await act(async () => void fireEvent.keyDown(document.body, { key: "ArrowRight" }));
    await click("Go through them");
    for (let i = 0; i < 6; i++) await click("Next one");
    expect(name()).toBe("Exam in law");
  });
});

describe("on the day's dial", () => {
  it("hangs from the line with its day over it, and a press leads to the record; many open near to her", async () => {
    await home("day", exam({ n: 3 }), behind(12), exam({ space_id: "spc_cafe", ref: "", title: "", sealed: true, answers: undefined }));
    expect(screen.getByRole("button", { name: /Something/ }).textContent).toBe("TodaySomething on its pageCafé on Linden Street");
    const card = screen.getByRole("button", { name: /Exam in law/ });
    expect(card.textContent).toBe("Today, the first of 3Exam in lawFlat in the old town");
    expect(screen.getByRole("button", { name: /12 things/ }).textContent).toContain("Shall we go through them together?");
    await click(/Exam in law/);
    expect(useOpens.getState().opens).toEqual({ to: "record:exam:law" });
    await act(async () => useMain.getState().navigate({ view: "home" }));
    await click(/12 things/);
    expect(useHomeKind.getState().kind).toBe("near");
    expect(name()).toContain("12 things");
  });
  it("says what comes tomorrow, without a word of what is kept from somebody", async () => {
    homeIs("day");
    const day = { kind: "day" as const, at: at(0, -1), day: "2026-12-28", n: 1 };
    vi.mocked(api.home).mockResolvedValue(aHome({ next: [mark({ ...day, title: "Exam in tax", ref: "exam:tax", n: 3 }), mark({ ...day, title: "", sealed: true, space_id: "spc_cafe" })] }));
    await openShell("#home", { spaces: [cafe, flat, shed] });
    await screen.findByText("Exam in tax and 2 more");
    expect(screen.getByText("Something on its page")).toBeTruthy();
    await click(/Exam in tax/);
    await waitFor(() => expect(useOpens.getState()).toEqual({ space: "spc_flat", opens: { to: "record:exam:tax" } }));
  });
});

it("is counted over the panels too, and not called something to sign", async () => {
  await home("panels", exam());
  await screen.findByRole("heading", { level: 1, name: "1 thing waits on you" });
});

it("says it in Arabic too", async () => {
  await home("near", exam({ n: 3 }));
  await act(async () => setLocale("ar"));
  expect(lead()).toBe("3 أمور لهذا اليوم. أولها:");
  expect(deeds()).toEqual(["تم", "ليس اليوم", "فتح"]);
});
