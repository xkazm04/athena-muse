// What is due today and tomorrow: its word stands in the corner over every page of hers, and once a day a notice tells it.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { OwnSet, PageNear, PageVersion, PageView } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { Notices } from "../notices/Notices";
import { resetNotices } from "../notices/store";
import { closePop } from "../shell/state";
import type { FrameProps } from "./frame/Frame";
import { Page } from "./Page";

const shown: { now: FrameProps | null } = { now: null };
vi.mock("./frame/Frame", () => ({ Frame: (p: FrameProps) => ((shown.now = p), <div />) }));
vi.mock("./Say", () => ({ Say: () => null }));
vi.mock("../shell/api", () => ({ useLumen: () => ({ palette: "nocturne" }) }));

const kept = JSON.parse(readFileSync(resolve("../../src/athena/pages/example/exam.json"), "utf8")) as { own: OwnSet; promise: PageVersion["promise"] };
const version: PageVersion = { n: 1, kind: "picture", day: "2027-01-11", by: "athena", asked: "", code: "x", bytes: 1, promise: kept.promise, found: [], read: [], used: true };
const near: PageNear = { day: "2027-01-11", rows: [{ of: "exam:law", title: "Law", day: "2027-01-12", how: "tomorrow", who: "Ruth" }, { of: "exam:art", title: "Art", day: "2027-01-08", how: "late" }], more: 2 };
const view: PageView = { space_id: "sp_1", state: "in_use", own: kept.own, figures: [], lists: [], passed: [], version, near };
const draw = (more: Partial<PageView> = {}) => render(<><Page space="sp_1" name="Exams" view={{ ...view, ...more }} onView={vi.fn()} onAsk={vi.fn()} /><Notices /></>);
/** The page stands, and says of each record that is named whether it shows it. */
const stand = async (seen?: boolean[]) => {
  if (seen) shown.now!.there!.current = vi.fn(async () => ({ seen, clear: false }));
  act(() => shown.now!.onView!("home", true));
  await pass(500);
};
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const told = () => [...document.querySelectorAll(".lm-notices .lm-nt__says > p")].map((p) => p.textContent);
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const items = () => within(screen.getByRole("dialog")).getAllByRole("listitem").map((l) => l.textContent);

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  vi.useFakeTimers({ now: new Date("2027-01-11T10:00:00Z") });
  vi.spyOn(api, "pageFill").mockRejectedValue(new Error("none"));
});
afterEach(() => (cleanup(), closePop(), resetNotices(), vi.useRealTimers(), vi.restoreAllMocks()));

it("tells what is due once a day, and opens the list of it", async () => {
  draw();
  await pass(10);
  expect(told()).toEqual([]); // the page first
  await stand();
  expect(told()).toEqual(["Tomorrow: Law", "and 3 more"]);
  await press("Show them");
  expect(told()).toEqual([]);
  expect(items()).toEqual(["Tomorrow Law Ruth", "Was due Jan 8 Art", "and 2 more"]);
  await press("Tomorrow Law Ruth");
  expect(shown.now!.go).toEqual({ to: "record:exam:law" });
  expect(screen.queryByRole("dialog")).toBeNull();
  cleanup();
  draw(); // opened again the same day: the word stands there, and nothing is told
  await stand();
  expect(told()).toEqual([]);
  expect(screen.getByRole("button", { name: "Due" })).toBeTruthy();
  cleanup();
  draw({ near: { ...near, day: "2027-01-12" } });
  await stand();
  expect(told()).toEqual(["Tomorrow: Law", "and 3 more"]);
});
it("opens the only one at once, tells a day of hers as her idea, and one that asks without a word of being late", async () => {
  draw({ near: { day: near.day, more: 0, rows: [{ of: "exam:law", title: "Law", day: near.day, how: "today", drafted: true }] } });
  await stand();
  expect(told()).toEqual(["My idea for today: Law"]);
  await press("Open it");
  expect(shown.now!.go).toEqual({ to: "record:exam:law" });
  cleanup();
  localStorage.clear();
  draw({ near: { day: near.day, more: 0, rows: [{ of: "exam:art", title: "Did Art go well?", day: "2027-01-08", how: "asks" }] } });
  await stand();
  expect(told()).toEqual(["Jan 8: Did Art go well?"]);
});
it("lets go of what was settled with a press", async () => {
  const onView = vi.fn(), left = { ...near, rows: near.rows.slice(1) };
  vi.spyOn(api, "actOnPage").mockResolvedValue({ change: 7, rows: [], removed: [], figures: [], lists: [], passed: [] });
  vi.spyOn(api, "spacePage").mockResolvedValue({ ...view, near: left });
  render(<Page space="sp_1" name="Exams" view={view} onView={onView} onAsk={vi.fn()} />);
  await act(async () => void (await shown.now!.onAct({ n: 1, says: "Paid" })));
  expect(onView).toHaveBeenCalledExactlyOnceWith({ ...view, near: left });
});
it("tells nothing where the page shows all of it, and says how much it does not", async () => {
  draw({ near: { ...near, more: 1, rest: ["exam:pe"] } });
  await stand([true, true, true]);
  expect(told()).toEqual([]);
  expect(vi.mocked(shown.now!.there!.current!).mock.calls[0]![0]).toEqual(["exam:law", "exam:art", "exam:pe"]);
  await press("Due"); // a press shows the whole list all the same
  expect(items()).toHaveLength(3);
  cleanup();
  draw();
  await stand([true, false]);
  expect(screen.getByRole("button", { name: "Due: 3 more" })).toBeTruthy();
  expect(told()).toEqual(["Tomorrow: Law", "and 3 more"]);
  cleanup();
  localStorage.clear();
  draw();
  await stand([false, false]);
  expect(screen.getByRole("button", { name: "Due: 4" })).toBeTruthy();
});
it("hides nothing when the page does not come", async () => {
  draw();
  await pass(14_000);
  expect(told()).toEqual([]);
  await pass(1100);
  expect(told()).toEqual(["Tomorrow: Law", "and 3 more"]);
});
it("says nothing on a day that has nothing", async () => {
  draw({ near: undefined });
  await pass(16_000);
  expect(told()).toEqual([]);
  expect(screen.queryByRole("button", { name: "Due" })).toBeNull();
});
