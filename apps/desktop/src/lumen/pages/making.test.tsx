// The way of a new page into the window: tried wherever the person is, put in its place only when nobody is at what is
// shown, and one line that says how far it is and what to know at the end.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AppEvent, OwnSet, PageAtWork, PageFinding, PageRun, PageVersion, PageView } from "../../lib/contract";
import { setLocale } from "../locale/t";
import type { CheckingProps } from "./frame/checks/Checking";
import { Making } from "./Making";
import { Page } from "./Page";
import { Progress, toKnow } from "./Progress";

const trial: { now: CheckingProps | null } = { now: null }, inside = { busy: false, opened: 0 };
const heard = vi.hoisted(() => new Set<(e: unknown) => void>());
const tell = (e: AppEvent) => heard.forEach((f) => f(e));
vi.mock("./frame/checks/Checking", async (real) => ({ ...(await real<object>()), Checking: (p: CheckingProps) => ((trial.now = p), null) }));
vi.mock("./frame/Frame", async () => {
  const { useEffect } = await import("react");
  return { Frame: ({ quiet }: { quiet: { current: unknown } }) => (useEffect(() => ((inside.opened++, (quiet.current = () => Promise.resolve(!inside.busy))), () => void (quiet.current = null)), [quiet]), <div data-testid="hers" />) };
});
vi.mock("./Say", () => ({ Say: () => null }));
vi.mock("../shell/api", () => ({ useLumen: () => ({ palette: "nocturne" }) }));
vi.mock("../../ui", async (real) => {
  const { useEffect, useRef } = await import("react");
  return { ...(await real<object>()), useAppEvents: (f: (e: AppEvent) => void) => {
    const now = useRef(f);
    now.current = f;
    useEffect(() => {
      const mine = (e: unknown) => now.current(e as AppEvent);
      heard.add(mine);
      return () => void heard.delete(mine);
    }, []);
  } };
});

const kept = JSON.parse(readFileSync(resolve("../../src/athena/pages/example/exam.json"), "utf8")) as { own: OwnSet; promise: PageVersion["promise"]; records: PageView["records"] };
const version: PageVersion = { n: 1, kind: "picture", day: "2027-01-11", by: "athena", asked: "", code: "x", bytes: 1, promise: kept.promise, found: [], read: [], used: true };
const plain: PageView = { space_id: "sp_1", state: "writing", own: kept.own, figures: [], lists: [], passed: [], records: kept.records };
const run = (more: Partial<PageRun> = {}): PageRun => ({ id: "run_1", step: "trying", n: 1, ...more });
const at = (more: Partial<PageRun> = {}, space = "sp_1"): PageAtWork => ({ space_id: space, language: "en", shown: 0, run: run(more) });
const line = (view: PageView, does: Partial<Parameters<typeof Progress>[0]> = {}) => {
  const p = { onStop: vi.fn(async () => {}), onGo: vi.fn(async () => {}), onReady: vi.fn(async () => {}), onUndo: vi.fn(async () => {}), ...does };
  render(<Progress view={view} {...p} />);
  return p;
};
const page = (view: PageView) => <Page space="sp_1" name="Exams" view={view} onView={vi.fn()} onAsk={vi.fn()} />;
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  Object.assign(trial, { now: null });
  Object.assign(inside, { busy: false, opened: 0 });
  vi.useFakeTimers({ now: new Date("2027-01-11T10:00:00Z") });
  vi.spyOn(api, "pageFill").mockRejectedValue(new Error("none"));
  vi.spyOn(api, "usePageVersion").mockResolvedValue(plain);
});
afterEach(() => (cleanup(), vi.useRealTimers(), vi.restoreAllMocks()));

describe("a page on its way", () => {
  it("is tried wherever the person is, one after the other, and again when the service could not be told", async () => {
    const asked = vi.spyOn(api, "pagesAtWork").mockResolvedValue([at({ first: true }), at({ n: 4 }, "sp_2")]);
    render(<Making />);
    await pass(1);
    expect([trial.now!.space, trial.now!.n, trial.now!.first]).toEqual(["sp_1", 1, true]);
    asked.mockResolvedValue([at({ n: 4 }, "sp_2")]);
    act(() => tell({ type: "page_changed", space_id: "sp_1" }));
    await pass(1);
    expect([trial.now!.space, trial.now!.n]).toEqual(["sp_2", 4]);
    const before = trial.now;
    act(() => trial.now!.onFailed(new Error("away")));
    await pass(10_000);
    expect(trial.now).not.toBe(before);
  });
  it("comes into use at once where nobody is", async () => {
    vi.spyOn(api, "pagesAtWork").mockResolvedValue([at({ ready: 1 })]);
    render(<Making />);
    await pass(1);
    expect(api.usePageVersion).toHaveBeenCalledWith("sp_1", 1);
  });
  it("waits while something is half typed in the plain view, and comes when it is not", async () => {
    vi.spyOn(api, "pagesAtWork").mockResolvedValue([at({ ready: 1 })]);
    render(<>{page({ ...plain, run: run({ ready: 1 }) })}<Making /></>);
    const [box] = screen.getAllByPlaceholderText(/^New/);
    fireEvent.change(box!, { target: { value: "Bio" } });
    await pass(30_000);
    expect(api.usePageVersion).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Open it now" })).toBeTruthy();
    fireEvent.change(box!, { target: { value: "" } });
    await pass(2000);
    expect(api.usePageVersion).toHaveBeenCalledWith("sp_1", 1);
  });
  it("waits while the page of hers says that somebody is at it, and for three seconds after a press", async () => {
    vi.spyOn(api, "pagesAtWork").mockResolvedValue([at({ n: 2, ready: 2 })]);
    inside.busy = true;
    render(<>{page({ ...plain, version, run: run({ ready: 2 }) })}<Making /></>);
    await pass(9000);
    expect(api.usePageVersion).not.toHaveBeenCalled();
    inside.busy = false;
    fireEvent.pointerDown(screen.getByRole("button", { name: "Find" }));
    await pass(1500);
    expect(api.usePageVersion).not.toHaveBeenCalled();
    await pass(3000);
    expect(api.usePageVersion).toHaveBeenCalledWith("sp_1", 2);
  });
  it("is opened again with its scene when that came later, once nobody is at it", async () => {
    inside.busy = true;
    const { rerender } = render(page({ ...plain, version }));
    rerender(page({ ...plain, version: { ...version, drawn: true } }));
    await pass(5000);
    expect(inside.opened).toBe(1);
    inside.busy = false;
    await pass(5000);
    expect(inside.opened).toBe(2);
  });
});

describe("the line over it", () => {
  it("says what is happening, how long it takes, and stops it", async () => {
    const p = line({ ...plain, run: run({ step: "writing", minutes: 6 }) });
    expect(screen.getByRole("status").textContent).toMatch(/Athena is writing the page.*About 6 minutes to go/);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Stop" })));
    expect(p.onStop).toHaveBeenCalled();
  });
  it("says why it did not go on, and tries again", async () => {
    const p = line({ ...plain, reason: "x", reason_code: { code: "pages.run.failed", values: {} }, run: run({ step: "failed" }) });
    expect(screen.getByRole("status").textContent).toBe("The page is not finished: something went wrong on the way. What you entered stays.");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(p.onGo).toHaveBeenCalled();
  });
  it("says at the end that the page changed, with its Undo, until that is read", async () => {
    const view = { ...plain, version: { ...version, n: 2 }, run: run({ step: "done", line: 5 }) }, p = line(view);
    expect(screen.getByRole("status").textContent).toBe("Athena went through the page and improved it.");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Undo" })));
    expect(p.onUndo).toHaveBeenCalledWith(5);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    cleanup();
    line(view);
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("tells at most three things, what matters most first, and never calls checked what nobody tried", () => {
    const no = (check: string): PageFinding => ({ check, ok: "no" }), open = (check: string): PageFinding => ({ check, ok: "not_tried" });
    const all = toKnow([no("cut"), no("figures"), no("walk"), no("kept_from"), open("dragging"), open("later"), open("second"), open("idle")]);
    expect(all).toHaveLength(3);
    expect(all[0]).toContain("message");
    expect(all[2]).toMatch(/could not try everything, for example /);
    line({ ...plain, version: { ...version, found: [open("dragging")] }, run: run({ step: "done" }) });
    expect(screen.getByRole("status").textContent).toMatch(/^Athena went through the page\. .*Not tried: dragging/);
    expect(toKnow([{ check: "cut", ok: "yes" }])).toEqual([]);
  });
});
