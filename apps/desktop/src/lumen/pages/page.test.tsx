// A project's own page in its place: a press goes to the service and stands with its Undo, an Undo is laid into the open
// page, what was found opens in it, and without a version every field stands in the plain view.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { DaemonError } from "../../lib/daemon";
import type { OwnSet, PageActed, PageRecord, PageVersion, PageView } from "../../lib/contract";
import { setLocale } from "../locale/t";
import type { FrameProps } from "./frame/Frame";
import { Page } from "./Page";
import { Plain } from "./Plain";
import type { SayProps } from "./Say";

const shown: { now: FrameProps | null; opened: number; gone: string[] } = { now: null, opened: 0, gone: [] };
vi.mock("./frame/Frame", async () => {
  const { useEffect } = await import("react");
  return { Frame: (props: FrameProps) => (useEffect(() => void shown.opened++, []), useEffect(() => void (props.go && shown.gone.push(props.go.to)), [props.go]), (shown.now = props), <div data-testid="hers" />) };
});
const say: { now: SayProps | null } = { now: null };
vi.mock("./Say", () => ({ Say: (p: SayProps) => ((say.now = p), <section data-testid="answer" />) }));
vi.mock("../shell/api", () => ({ useLumen: () => ({ palette: "pearl" }) }));

const kept = JSON.parse(readFileSync(resolve("../../src/athena/pages/example/exam.json"), "utf8")) as { own: OwnSet; promise: PageVersion["promise"]; records: PageRecord[] };
const version: PageVersion = { n: 2, kind: "picture", day: "2027-01-11", by: "athena", asked: "", code: "x", bytes: 1, promise: kept.promise, found: [], read: [], used: true };
const view: PageView = { space_id: "sp_1", state: "in_use", own: kept.own, figures: [], lists: [], passed: [], version };
const acted: PageActed = { change: 7, rows: [], removed: ["exam:law"], figures: [], lists: [], passed: [] };
const onView = vi.fn();
const draw = (more: Partial<Parameters<typeof Page>[0]> = {}) => <Page space="sp_1" name="Exams" view={view} onView={onView} onAsk={vi.fn()} {...more} />;

beforeEach(() => {
  setLocale("en");
  Object.assign(shown, { now: null, opened: 0, gone: [] });
  onView.mockClear();
  vi.spyOn(api, "actOnPage").mockResolvedValue(acted);
  vi.spyOn(api, "undoOnPage").mockResolvedValue(acted);
  vi.spyOn(api, "spacePage").mockResolvedValue(view);
});
afterEach(() => (cleanup(), vi.restoreAllMocks()));

describe("a page in its project", () => {
  it("says a rounded figure in the plain view as the page does, with the exact number under it", () => {
    const own: OwnSet = { ...kept.own, figures: [{ key: "left", label: "Garage weeks left", says: "The days left, in weeks.", unit: "weeks", rule: { value: "x" } }] };
    render(<Plain view={{ ...view, own, records: [], figures: [{ id: "left", key: "left", value: 13.57, said: { n: 13, about: "about " }, missing: 0, assumed: 0, records: [] }] }} onAct={vi.fn()} />);
    expect(document.querySelector(".lm-plain dl")!.textContent).toMatch(/^Garage weeks leftabout 13\D.*Exactly 13\.57/);
  });

  it("keeps a press through the service and takes it back there", async () => {
    render(draw());
    expect(shown.now!.show).toEqual({ look: "light" });
    await act(async () => void (await shown.now!.onAct({ n: 2, says: "Read 8 pages" })));
    expect(screen.getByRole("status").textContent).toContain("Read 8 pages");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Undo" })));
    expect(api.undoOnPage).toHaveBeenCalledWith("sp_1", 7);
    expect(shown.now!.fresh).toEqual({ rows: [], removed: ["exam:law"] });
    expect(shown.opened).toBe(1); // laid into the open page
    await act(async () => shown.now!.onUndo());
    expect(api.undoOnPage).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toContain("nothing to take back");
  });
  it("makes room for what changed, or leads there, and lays nothing over the answer", async () => {
    render(draw());
    act(() => shown.now!.onView!("home", true));
    const sight = (shown.now!.sight!.current = vi.fn());
    await act(async () => void say.now!.onChanged({ ...acted, rows: kept.records.slice(0, 1), stands: [], offers: [] } as never));
    await waitFor(() => expect(sight).toHaveBeenCalled());
    const over = document.querySelector(".lm-own__over")!;
    expect([...over.children]).toEqual([document.querySelector(".lm-own__said"), screen.getByTestId("answer")]);
    act(() => shown.now!.onLit!({ here: true, seen: false, of: "exam:law" }));
    expect([over.hasAttribute("data-up"), say.now!.away]).toEqual([true, undefined]);
    act(() => shown.now!.onLit!({ here: false, seen: false, of: "exam:law" }));
    expect(over.hasAttribute("data-up")).toBe(false);
    act(() => say.now!.away!());
    expect(shown.now!.go).toEqual({ to: "record:exam:law" });
  });
  it("opens the page again when an Undo took rules or the page back, and says why one was refused", async () => {
    render(draw());
    await act(async () => void (await shown.now!.onAct({ n: 2 })));
    vi.mocked(api.undoOnPage).mockRejectedValueOnce(new DaemonError(409, "bad_request", "Take that back first."));
    await act(async () => shown.now!.onUndo());
    expect(screen.getByRole("status").textContent).toContain("Take that back first.");
    vi.mocked(api.undoOnPage).mockResolvedValueOnce({ ...acted, anew: true });
    await act(async () => shown.now!.onUndo());
    expect(onView).toHaveBeenCalledWith(view);
    await waitFor(() => expect(shown.opened).toBe(2));
  });
  it("opens what was found, and keeps a file and a message to take away", async () => {
    vi.spyOn(api, "findOnPage").mockResolvedValue([{ of: "exam:law", title: "Law", kind: "exam", opens: true }]);
    render(draw());
    act(() => shown.now!.onView!("home", true));
    fireEvent.click(screen.getByRole("button", { name: "Find" }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "law" } });
    fireEvent.click(await screen.findByRole("option"));
    expect(shown.now!.go).toEqual({ to: "record:exam:law" });
    expect(screen.queryByRole("dialog")).toBeNull();
    const file = { id: "tak_1", space_id: "sp_1", name: "a.txt", mime: "text/plain", size: 1, sha256: "", origin: "page", created: "2027-01-11T08:00:00Z" };
    const take = vi.spyOn(api, "takeFromPage").mockResolvedValue(file);
    await act(async () => void (await shown.now!.onOut({ name: "a", kind: "text", body: "b" })));
    await act(async () => void expect(await shown.now!.onPropose({ what: "Ask Eva", to: "Eva", words: "Hello", checks: [] })).toBe("kept"));
    expect(take).toHaveBeenLastCalledWith("sp_1", { name: "Ask Eva", kind: "text", body: "To Eva\n\nHello" });
    fireEvent.click(screen.getByRole("button", { name: "To take away" }));
    vi.spyOn(api, "leaveTaken").mockResolvedValue([]);
    fireEvent.click(screen.getByRole("button", { name: "Delete a.txt" }));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Yes, delete a.txt" })));
    expect(api.leaveTaken).toHaveBeenCalledWith("sp_1", "tak_1");
    expect(screen.getByText("a.txt is deleted.")).toBeTruthy();
  });
  describe("pressed outside of it", () => {
    const stand = () => act(async () => shown.now!.onView!("home", true));
    const law = () => ({ to: "record:exam:law" });

    it("opens at the record once: neither a new version, an Undo nor coming back goes there again, a second press does", async () => {
      const first = law();
      const { rerender, unmount } = render(draw({ opens: first }));
      expect(shown.gone).toEqual([]); // not before the page stands
      await stand();
      expect(shown.gone).toEqual(["record:exam:law"]);
      expect(shown.now!.go).toBeUndefined(); // used up: a frame that is opened anew is given none
      rerender(draw({ opens: first, view: { ...view, version: { ...version, n: 3 } } }));
      await act(async () => shown.now!.onView!("home", true));
      await act(async () => shown.now!.onUndo());
      unmount();
      render(draw({ opens: first }));
      await act(async () => shown.now!.onView!("home", true));
      expect(shown.gone).toHaveLength(1);
      cleanup();
      render(draw({ opens: law() }));
      await act(async () => shown.now!.onView!("home", true));
      expect(shown.gone).toHaveLength(2);
    });
    it("waits while somebody is at the page, and goes there when they are done", async () => {
      vi.useFakeTimers();
      let busy = true;
      render(draw({ opens: law() }));
      shown.now!.quiet!.current = () => Promise.resolve(!busy);
      await stand();
      await act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
      expect(shown.gone).toEqual([]);
      busy = false;
      await act(async () => void (await vi.advanceTimersByTimeAsync(2000)));
      expect(shown.gone).toEqual(["record:exam:law"]);
      vi.useRealTimers();
    });
    it("says calmly that it is not there any more, and stays at the beginning", async () => {
      render(draw({ opens: { to: "" } }));
      await stand();
      expect(shown.gone).toEqual([]);
      expect(screen.getByRole("status").textContent).toContain("not on this page any more");
    });
    it("opens it in the plain view too", async () => {
      const one = kept.records.find((r) => r.kind === "exam")!;
      const seen = vi.fn();
      Element.prototype.scrollIntoView = seen;
      const plain = draw({ view: { ...view, version: undefined, state: "plain", records: kept.records }, opens: { to: `record:exam:${one.key}` } });
      const { container } = render(plain);
      await act(async () => undefined);
      expect([...container.querySelectorAll<HTMLElement>("details[open]")].map((d) => d.dataset.of)).toEqual([`exam:${one.key}`]);
      expect(seen).toHaveBeenCalledTimes(1);
    });
  });
  it("shows the way out when the page stopped answering", async () => {
    vi.spyOn(api, "pageVersions").mockResolvedValue([version, { ...version, n: 1, used: false }]);
    vi.spyOn(api, "usePageVersion").mockResolvedValue({ ...view, version: { ...version, n: 3, by: "back" } });
    render(draw());
    act(() => shown.now!.onStuck());
    expect(screen.queryByTestId("hers")).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Show the page before it" })));
    expect(api.usePageVersion).toHaveBeenCalledWith("sp_1", 1);
  });
  it("is the plain view while there is no version: every field can be changed by hand", async () => {
    const bare = { ...view, version: undefined };
    render(draw({ view: { ...bare, state: "plain", records: kept.records } }));
    const exam = kept.records.find((r) => r.kind === "exam")!;
    const name = String(exam.fields.name);
    fireEvent.click(screen.getByText(name, { selector: "summary" }));
    const box = screen.getAllByDisplayValue(name)[0]!;
    fireEvent.change(box, { target: { value: "Another name" } });
    await act(async () => void fireEvent.blur(box));
    expect(api.actOnPage).toHaveBeenCalledWith("sp_1", { n: 0, says: name, put: [{ kind: "exam", key: exam.key, fields: { name: "Another name" } }] });
    expect(onView).toHaveBeenCalled(); // its records come with the view
  });
});
