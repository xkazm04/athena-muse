// The reports people sent: which of them are new, one open over the page, its versions, and two beside each other.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { ReportSpec, SentReport, SentReportView } from "../../lib/contract";
import { resetMain, useMain } from "../../main/store";
import { aProject } from "../../testing/made";
import { tidy } from "../../testing/tidy";
import { bringStage } from "../stages";
import { Letters } from "./Letters";
import { Sent } from "./Sent";
import { chooseForm, lettersOf, openSent, resetSent, useSent } from "./store";

vi.mock("../../lib/api");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const NOW = new Date(2026, 11, 31, 14).getTime();
const report = (share_id: string, version: number, title: string, hoursAgo: number, owner_name = "Hana"): SentReport => ({ share_id, space_id: `spc_${share_id}`, project: `Project ${share_id}`, owner_name, version, title, parts: 1, received: new Date(NOW - hoursAgo * 3_600_000).toISOString() });
const MARKET = [report("market", 2, "Can it open", 2), report("market", 1, "Who is coming", 200)];
const SHOW = report("show", 1, "How far it is", 30, "Martin");

/** A report with a figure for each title. */
const viewed = (r: SentReport, titles: string[], dropped = 0): SentReportView => ({
  report: r,
  view: {
    spec: { v: 1, vocab: 4, title: r.title, blocks: titles.map((title, i) => ({ id: `b${i}`, kind: "stat", title, span: 4, binding: { kind: "note" }, config: {} })) } as ReportSpec,
    default: !titles.length, rendered_at: "", dropped, reasons: [], values: Object.fromEntries(titles.map((_, i) => [`b${i}`, { count: 7 + i }])), pinned: [],
  } as unknown as SentReportView["view"],
});

beforeEach(async () => {
  localStorage.clear();
  resetSent();
  resetMain();
  vi.mocked(api.sentReports).mockResolvedValue({ items: [MARKET[0]!, SHOW, MARKET[1]!] });
  vi.mocked(api.sentReport).mockImplementation(async (share, version) =>
    share === "show" ? viewed(SHOW, []) : version === 2 ? viewed(MARKET[0]!, ["Open promises", "Stalls"], 1) : viewed(MARKET[1]!, ["Stalls", "Helpers"]),
  );
  await bringStage("use");
});
tidy();

const show = () => act(async () => void render(<><Letters now={NOW} /><Sent /></>));
const press = (el: Element) => act(async () => void fireEvent.click(el));
const key = (k: string) => act(async () => void fireEvent.keyDown(document.body, { key: k }));
const letters = () => [...document.querySelectorAll<HTMLElement>(".lm-letters li")];

describe("which are new", () => {
  it("is one letter for each project, the newest first, new until its newest version was opened", async () => {
    await show();
    expect(letters().map((l) => [l.querySelector("strong")!.textContent, l.dataset.fresh])).toEqual([["Can it open", ""], ["How far it is", ""]]);
    act(() => openSent("market", 1));
    expect(letters()[0]!.dataset.fresh).toBe("");
    act(() => openSent("market", 2));
    expect(letters().map((l) => l.dataset.fresh)).toEqual([undefined, ""]);
    // it is still read when the window opens again
    act(resetSent);
    expect(lettersOf(MARKET, useSent.getState().seen)[0]!.fresh).toBe(false);
  });

  it("hangs no letters where the others stand elsewhere, or nobody sent any", async () => {
    await show();
    act(() => chooseForm("people"));
    expect(letters()).toHaveLength(0);
    act(() => {
      chooseForm("letters");
      useSent.setState({ items: [] });
    });
    expect(letters()).toHaveLength(0);
  });
});

describe("one open", () => {
  it("shows its parts with their figures and says what was left out; the arrows go to the other versions, Escape puts it away", async () => {
    await show();
    await press(letters()[0]!.querySelector("button")!);
    const dialog = await screen.findByRole("dialog", { name: "Can it open" });
    expect(within(dialog).getByRole("region", { name: "Open promises" }).textContent).toContain("7");
    expect(dialog.textContent).toContain("1 part is about something that is not shared with you");
    await key("ArrowLeft");
    expect(screen.getByRole("dialog", { name: "Who is coming" })).toBeTruthy();
    await key("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says so when nothing in it is shared, and when it cannot be opened, and tries again", async () => {
    await show();
    await act(async () => openSent("show", 1));
    expect((await screen.findByRole("dialog")).textContent).toContain("Everything in it is about something that is not shared with you.");
    vi.mocked(api.sentReport).mockRejectedValueOnce(new Error("no"));
    await act(async () => openSent("market", 2));
    expect(screen.getByRole("alert").textContent).toContain("I cannot open it right now.");
    await press(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("region", { name: "Stalls" })).toBeTruthy();
  });

  it("leads to the project, where that is still here", async () => {
    useMain.setState({ spaces: [aProject({ id: "spc_market", name: "Project market" })] });
    await show();
    await act(async () => openSent("market", 2));
    await press(await screen.findByRole("button", { name: "Project market" }));
    expect(useMain.getState().route).toMatchObject({ view: "lumen", id: "spc_market" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("with the people", () => {
  it("has everybody who sent one beside it, and lays two versions side by side with what came and went", async () => {
    await show();
    await act(async () => openSent("market", 2, true));
    const people = await screen.findByRole("navigation", { name: "Who sent you a report" });
    expect(within(people).getAllByRole("heading").map((h) => h.textContent)).toEqual(["H Hana", "M Martin"]);
    await press(screen.getByRole("button", { name: "Beside the one before" }));
    const pages = screen.getAllByRole("article");
    expect(pages).toHaveLength(2);
    expect([...pages[0]!.querySelectorAll("h3")].map((h) => h.textContent!.trim())).toEqual(["Stalls", "Helpers gone since"]);
    expect([...pages[1]!.querySelectorAll("h3")].map((h) => h.textContent!.trim())).toEqual(["Open promises new", "Stalls"]);
    await press(within(people).getByRole("button", { name: /How far it is/ }));
    expect(screen.getByRole("dialog", { name: "How far it is" })).toBeTruthy();
  });
});
