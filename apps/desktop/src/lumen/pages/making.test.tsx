// The way of a new page into the window: tried wherever the person is, put in its place only when nobody is at what is
// shown, and one line that says how far it is and what to know at the end.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AppEvent, Fill, OwnSet, PageAtWork, PageFinding, PageRun, PageVersion, PageView } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { Notices } from "../notices/Notices";
import { resetNotices, useNotices } from "../notices/store";
import type { CheckingProps } from "./frame/checks/Checking";
import { Making } from "./Making";
import { Page } from "./Page";
import { Progress, toKnow } from "./Progress";
import { Versions } from "./Versions";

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
  resetNotices();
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

describe("a look that comes after the page", () => {
  const theme = { name: "Record label", day: { ground: "#f0f0ec" }, night: { ground: "#19191d", accent: "#ff7959", waits: "#b9abff" } } as PageVersion["theme"];
  it("is laid into it once nobody is at it, and with it the window's words over the page stand in full ink", async () => {
    inside.busy = true;
    const { container, rerender } = render(page({ ...plain, version }));
    const own = () => container.querySelector(".lm-own")!.hasAttribute("data-worn");
    expect(own()).toBe(false);
    rerender(page({ ...plain, version: { ...version, theme } }));
    await pass(5000);
    expect([inside.opened, own()]).toEqual([1, true]);
    rerender(page({ ...plain, version: { ...version, theme, drawn: true } }));
    inside.busy = false;
    await pass(5000);
    expect(inside.opened).toBe(2); // both at once
  });
  it("is named among the versions, with its colours", () => {
    render(<Versions versions={[{ ...version, n: 2, asked: "Like a record shop", theme }, { ...version, used: false }]} onUse={vi.fn()} onClose={vi.fn()} />);
    const [mine, first] = screen.getAllByRole("listitem");
    expect(mine!.textContent).toMatch(/Like a record shop.*Record label/);
    expect(mine!.querySelector("rect")!.getAttribute("fill")).toBe("#19191d");
    expect(first!.querySelector("rect")).toBeNull();
  });
});

describe("the line over it", () => {
  it("says what is happening, how long it takes, and stops it", async () => {
    const p = line({ ...plain, run: run({ step: "writing", minutes: 6 }) });
    expect(screen.getByRole("status").textContent).toMatch(/Athena is writing the page.*About 6 minutes to go/);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Stop working on the page" })));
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
    expect(document.body.textContent).not.toContain("wished");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Undo" })));
    expect(p.onUndo).toHaveBeenCalledWith(5);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    cleanup();
    line(view);
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("says what they wished for when the page changed with their wish, the last mend of it too", () => {
    const wish = `Can you show ${"what each of us gets, ".repeat(8)}at the top?`;
    line({ ...plain, version: { ...version, n: 3, asked: wish, found: [{ check: "walk", ok: "no" }] }, run: run({ step: "done", line: 7 }) });
    expect(screen.getByRole("status").textContent).toMatch(/^The page changed with what you said: “Can you show what each of us gets, .{20,90}…”$/);
  });
  it("takes back what she said of the page and the page does not show", () => {
    line({ ...plain, version: { ...version, n: 3, asked: "Each wage at the top" }, run: run({ step: "done", line: 7, absent: ["Still owed: Hana"] }) });
    expect(screen.getByRole("status").textContent).toBe("The page changed with what you said: “Each wage at the top” She said that this stands there, and it does not: Still owed: Hana.");
  });
  it("frightens nobody at the end, and says what to mind before a message goes out", () => {
    line({ ...plain, version: { ...version, found: [{ check: "walk", ok: "no" }] }, run: run({ step: "done" }) });
    expect(screen.getByRole("status").textContent).not.toMatch(/error|stop/i);
    cleanup();
    line({ ...plain, version: { ...version, found: [{ check: "leaves", ok: "no" }] }, run: run({ step: "done" }) });
    expect(screen.getByRole("status").textContent).toMatch(/read a message on it closely before you send it/);
  });
  it("has one Stop while what they said is put in, which ends both, and one way to go on with both", async () => {
    const parts = [{ kind: "exam", state: "working", lines: 0, assumed: 0, read: 0 }];
    const fill = { space_id: "sp_1", state: "running", started: "2027-01-11T10:00:00Z", parts, asks: [] } as unknown as Fill;
    vi.spyOn(api, "pageFill").mockResolvedValue(fill);
    const page_ = vi.spyOn(api, "stopPage").mockResolvedValue(plain), fill_ = vi.spyOn(api, "stopFill").mockResolvedValue(fill as never);
    render(page({ ...plain, run: run({ step: "waiting" }) }));
    await pass(10);
    const stops = screen.getAllByRole("button", { name: /stop/i });
    expect(stops.map((b) => b.textContent)).toEqual(["Stop filling and writing"]);
    await act(async () => void fireEvent.click(stops[0]!));
    expect(page_.mock.invocationCallOrder[0]!).toBeLessThan(fill_.mock.invocationCallOrder[0]!);
    cleanup();
    vi.spyOn(api, "pageFill").mockResolvedValue({ ...fill, state: "stopped" });
    render(page({ ...plain, run: run({ step: "stopped" }) }));
    await pass(10);
    expect(screen.getAllByRole("button", { name: "Go on" })).toHaveLength(1);
  });
  it("takes no room from a page of hers: it is a notice, which waits in the bar after a while", async () => {
    const told = () => document.querySelector(".lm-notices .lm-nt__words")?.textContent ?? "";
    const over = () => <>{page({ ...plain, version, run: run({ step: "trying" }) })}<Notices /></>;
    const { rerender } = render(over());
    await pass(10);
    expect(told()).toMatch(/still going through it/);
    expect(document.querySelector(".lm-making")).toBeNull();
    await pass(15_000);
    expect(told()).toBe("");
    expect(useNotices.getState().rows).toHaveLength(1);
    // the same work goes on: its next step is no news
    rerender(<>{page({ ...plain, version, run: run({ step: "mending" }) })}<Notices /></>);
    await pass(10);
    expect(told()).toBe("");
    rerender(<>{page({ ...plain, version, run: run({ step: "done" }) })}<Notices /></>);
    await pass(10);
    expect(told()).toMatch(/found nothing to put right/);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    cleanup();
    expect(useNotices.getState().rows).toHaveLength(0);
    render(over());
    await pass(10);
    expect(told()).toBe(""); // it was said once
    expect(useNotices.getState().rows).toHaveLength(1);
  });
  it("tells at most three things, what matters most first, and never calls checked what nobody tried", () => {
    const no = (check: string): PageFinding => ({ check, ok: "no" }), open = (check: string): PageFinding => ({ check, ok: "not_tried" });
    const all = toKnow([no("cut"), no("figures"), no("walk"), no("kept_from"), open("dragging"), open("later"), open("second"), open("idle")]);
    expect(all).toHaveLength(3);
    expect(all[0]).toContain("message");
    expect(all[2]).toMatch(/could not try everything, for example /);
    line({ ...plain, version: { ...version, found: [open("dragging")] }, run: run({ step: "done" }) });
    // the line says what one can do; what was not tried is never called checked, and stands under Versions
    expect(screen.getByRole("status").textContent).toBe("The page is yours to use; what Athena is not sure of stands under Versions.");
    expect(toKnow([{ check: "cut", ok: "yes" }])).toEqual([]);
  });
});
