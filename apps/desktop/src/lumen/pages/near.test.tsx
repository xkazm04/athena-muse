// What is due today and tomorrow stands in the corner over every page of hers, once a day by itself, before any news.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { OwnSet, PageNear, PageVersion, PageView } from "../../lib/contract";
import { setLocale } from "../locale/t";
import type { FrameProps } from "./frame/Frame";
import { Page } from "./Page";

const shown: { now: FrameProps | null } = { now: null };
vi.mock("./frame/Frame", () => ({ Frame: (p: FrameProps) => ((shown.now = p), <div />) }));
vi.mock("./Say", () => ({ Say: () => null }));
vi.mock("../shell/api", () => ({ useLumen: () => ({ palette: "nocturne" }) }));

const kept = JSON.parse(readFileSync(resolve("../../src/athena/pages/example/exam.json"), "utf8")) as { own: OwnSet; promise: PageVersion["promise"] };
const version: PageVersion = { n: 1, kind: "picture", day: "2027-01-11", by: "athena", asked: "", code: "x", bytes: 1, promise: kept.promise, found: [], read: [], used: true };
const near: PageNear = { day: "2027-01-11", rows: [{ of: "exam:law", title: "Law", day: "2027-01-12", how: "tomorrow", who: "Ruth" }, { of: "exam:art", title: "Art", day: "2027-01-08", how: "late" }], more: 2 };
const view: PageView = { space_id: "sp_1", state: "in_use", own: kept.own, figures: [], lists: [], passed: [], version, near, run: { id: "run_1", step: "done", line: 4 } };
const draw = (more: Partial<PageView> = {}) => render(<Page space="sp_1" name="Exams" view={{ ...view, ...more }} onView={vi.fn()} onAsk={vi.fn()} />);
/** The page stands, and says of each record that is named whether it shows it. */
const stand = async (said?: { seen: boolean[]; clear: boolean }) => {
  if (said) shown.now!.there!.current = vi.fn(async () => said);
  act(() => shown.now!.onView!("home", true));
  await pass(500);
};
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const open = (name: string) => screen.queryByRole("button", { name })?.getAttribute("aria-expanded");

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  vi.useFakeTimers({ now: new Date("2027-01-11T10:00:00Z") });
  vi.spyOn(api, "pageFill").mockRejectedValue(new Error("none"));
});
afterEach(() => (cleanup(), vi.useRealTimers(), vi.restoreAllMocks()));

it("says what is due before any news, once a day, and opens it", async () => {
  draw();
  await pass(10);
  expect([open("Due"), open("News")]).toEqual(["false", "false"]); // the page first
  await stand();
  expect([open("Due"), open("News")]).toEqual(["true", "false"]);
  expect(screen.getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Tomorrow Law Ruth", "Was due Jan 8 Art", "and 2 more"]);
  fireEvent.click(screen.getByRole("button", { name: "Tomorrow Law Ruth" }));
  expect(shown.now!.go).toEqual({ to: "record:exam:law" });
  await pass(15_000);
  expect([open("Due"), open("News")]).toEqual(["false", "true"]); // the news has its turn after it
  await pass(15_000);
  expect(open("News")).toBe("false");
  cleanup();
  draw(); // opened again the same day: the word stands there, and what was told is no news
  await pass(10);
  expect([open("Due"), open("News")]).toEqual(["false", undefined]);
  cleanup();
  draw({ near: { ...near, day: "2027-01-12" } });
  await pass(10);
  await stand();
  expect(open("Due")).toBe("true");
});
it("tells a day of hers as her idea, and one that asks without a word of being late", async () => {
  draw({ near: { day: near.day, more: 0, rows: [{ of: "exam:law", title: "Law", day: near.day, how: "today", drafted: true }] } });
  await stand();
  expect(open("My idea")).toBe("true");
  expect(screen.getAllByRole("listitem").map((l) => l.textContent)).toEqual(["My idea for today Law"]);
  cleanup();
  localStorage.clear();
  draw({ near: { day: near.day, more: 0, rows: [{ of: "exam:art", title: "Did Art go well?", day: "2027-01-08", how: "asks" }] } });
  await stand();
  expect(screen.getByRole("listitem").textContent).toBe("Jan 8 Did Art go well?");
});
it("lets go of what was settled with a press", async () => {
  const onView = vi.fn(), left = { ...near, rows: near.rows.slice(1) };
  vi.spyOn(api, "actOnPage").mockResolvedValue({ change: 7, rows: [], removed: [], figures: [], lists: [], passed: [] });
  vi.spyOn(api, "spacePage").mockResolvedValue({ ...view, near: left });
  render(<Page space="sp_1" name="Exams" view={view} onView={onView} onAsk={vi.fn()} />);
  await act(async () => void (await shown.now!.onAct({ n: 1, says: "Paid" })));
  expect(onView).toHaveBeenCalledExactlyOnceWith({ ...view, near: left });
});
it("stays folded where the page shows all of it, and says how much it does not where it would lie over its words", async () => {
  draw({ near: { ...near, more: 1, rest: ["exam:pe"] } });
  await stand({ seen: [true, true, true], clear: false });
  expect([open("Due"), open("News")]).toEqual(["false", "true"]); // the news need not wait for it
  expect(vi.mocked(shown.now!.there!.current!).mock.calls[0]![0]).toEqual(["exam:law", "exam:art", "exam:pe"]);
  fireEvent.click(screen.getByRole("button", { name: "Due" })); // a press shows the whole list all the same
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  cleanup();
  draw();
  await stand({ seen: [true, false], clear: false });
  expect(open("Due: 3 more")).toBe("false");
  cleanup();
  draw();
  await stand({ seen: [false, false], clear: false });
  expect(open("Due: 4")).toBe("false");
  cleanup();
  draw({ near: { ...near, more: 0 } });
  await stand({ seen: [true, false], clear: true });
  expect(open("Due")).toBe("true");
});
it("hides nothing when the page does not come", async () => {
  draw();
  await pass(14_000);
  expect(open("Due")).toBe("false");
  await pass(1100);
  expect(open("Due")).toBe("true");
});
it("opens one at a time, and says nothing on a day that has nothing", async () => {
  draw();
  await stand();
  fireEvent.click(screen.getByRole("button", { name: "News" }));
  await pass(10);
  expect([open("Due"), open("News")]).toEqual(["false", "true"]);
  cleanup();
  draw({ near: undefined });
  await pass(10);
  expect(open("Due")).toBeUndefined();
});
