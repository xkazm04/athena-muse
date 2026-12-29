// The frame in the window: what it does with what a page says, and the cards it lays over it. The page itself is a line
// held by the test; a real one stands in tests/pages/bridge.test.mjs and in the running app (scripts/frame.mjs).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { DaemonError } from "../../../lib/daemon";
import type { OwnSet, PageActed, PageVersion } from "../../../lib/contract";
import { watchPresent } from "../../../lib/present";
import { Frame, type FrameProps } from "./Frame";
import type { Told } from "./line";

/** The person is at the page: the pointer over it, and the keyboard came to it by a press. */
const goTo = (frame: HTMLIFrameElement) => (fireEvent.pointerEnter(frame), frame.focus(), window.dispatchEvent(new Event("blur")));

const kept = JSON.parse(readFileSync(resolve("../../src/athena/pages/example/exam.json"), "utf8")) as { own: OwnSet; promise: PageVersion["promise"] };
const own: OwnSet = { ...kept.own, kinds: kept.own.kinds.map((k) => (k.key === "exam" ? { ...k, fields: k.fields.map((f) => (f.key === "move_by" ? { ...f, careful: true as const } : f)) } : k)) };
const version: PageVersion = { n: 4, kind: "picture", day: "2027-01-11", by: "athena", asked: "", code: "x", bytes: 1, promise: kept.promise, found: [], read: [], used: true };
const acted: PageActed = { change: 7, rows: [], removed: [], figures: [], lists: [], passed: [] };

let active = true;
beforeEach(() => {
  active = true;
  Object.defineProperty(navigator, "userActivation", { value: { get isActive() { return active; } }, configurable: true });
  vi.spyOn(api, "showPage").mockResolvedValue("a".repeat(48));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function open(more: Partial<FrameProps> = {}) {
  const props: FrameProps = {
    space: "sp_1", version, own, show: { look: "dark" },
    onAct: vi.fn(async () => acted), onUndo: vi.fn(), onAsk: vi.fn(), onPropose: vi.fn(async () => "kept" as const), onOut: vi.fn(async () => {}), onStuck: vi.fn(), ...more,
  };
  const view = render(<Frame {...props} />);
  const frame = await waitFor(() => {
    const f = view.container.querySelector("iframe")!;
    expect(f.getAttribute("src")).toContain("design.");
    return f;
  });
  const c = new MessageChannel(), told: Told[] = [];
  c.port1.onmessage = (m) => void told.push(m.data as Told);
  const door = new MessageEvent("message", { data: { athena: 1, type: "door", bridge: 1 }, origin: "null", source: frame.contentWindow });
  Object.defineProperty(door, "ports", { value: [c.port2] });
  act(() => void window.dispatchEvent(door));
  act(() => void goTo(frame));
  let id = 0, n = 0;
  const say = async (m: object) => {
    await act(async () => {
      c.port1.postMessage(JSON.stringify({ id: ++id, ...m }));
      await new Promise((done) => setTimeout(done, 30));
    });
    return id;
  };
  const press = async (m: object) => (await say({ type: "press", n: ++n }), say({ ...m, press: n }));
  const answers = () => told.filter((t) => t.type === "answer");
  return { props, view, port: c.port1, frame, say, press, told, answers };
}
const put = { type: "act", put: [{ kind: "exam", key: "law", fields: { done: 8 } }] };

describe("the frame", () => {
  it("holds a page without an origin, at the address of its ticket, and sends what it wears", async () => {
    const { frame } = await open();
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.getAttribute("src")).toBe(`http://design.${"a".repeat(48)}.localhost:${window.location.port}/`);
    expect(frame.title).toBe(kept.promise.question);
    const [space, body] = vi.mocked(api.showPage).mock.calls[0]!;
    expect([space, body.n, body.look]).toEqual(["sp_1", 4, "dark"]);
  });
  it("says why it did not open, and tries again when asked", async () => {
    vi.mocked(api.showPage).mockRejectedValue(new DaemonError(400, "bad_request", "that version is gone"));
    render(<Frame {...{ space: "s", version, own, show: { look: "dark" }, onAct: vi.fn(), onUndo: vi.fn(), onAsk: vi.fn(), onPropose: vi.fn(), onOut: vi.fn(), onStuck: vi.fn() }} />);
    expect((await screen.findByRole("alert")).textContent).toContain("that version is gone");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.showPage).toHaveBeenCalledTimes(2));
  });
  it("passes on that somebody is in the page", async () => {
    const present = vi.spyOn(api, "present").mockResolvedValue({ ok: true } as never);
    const end = watchPresent();
    const { say, view } = await open();
    await say({ type: "somebody", words: "and what they typed" });
    expect(present).toHaveBeenCalledExactlyOnceWith();
    view.unmount();
    end();
  });
  it("keeps one act for one press, with the version it was pressed on, and tells the page", async () => {
    const { props, press, say, answers } = await open();
    const id = await press({ ...put, says: "Read 8 pages" });
    expect(props.onAct).toHaveBeenCalledWith({ n: 4, says: "Read 8 pages", put: put.put });
    expect(answers()).toEqual([{ type: "answer", id, what: "kept", rows: [], removed: [] }]);
    await say({ ...put, press: 1 });
    expect(props.onAct).toHaveBeenCalledTimes(1);
    expect(answers().at(-1)).toMatchObject({ what: "not_sent" });
    expect(screen.getByText(/nobody pressed for it/)).toBeTruthy();
  });
  it("keeps nothing when the browser does not vouch for the press", async () => {
    const { props, press } = await open();
    active = false;
    await press(put);
    await act(() => new Promise((done) => setTimeout(done, 300)));
    expect(props.onAct).not.toHaveBeenCalled();
  });
  it("counts no press while the person is at something of the window's, though the browser says there was one", async () => {
    const { props, press, frame, say } = await open();
    const theirs = document.body.appendChild(document.createElement("button"));
    fireEvent.pointerDown(theirs);
    theirs.focus();
    await press(put);
    await press({ type: "past", of: "exam:law", title: "Law", x: 40, y: 50 });
    await act(() => new Promise((done) => setTimeout(done, 300)));
    expect(props.onAct).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => void goTo(frame));
    await say({ type: "press", n: 50 });
    await say({ ...put, press: 50 });
    expect(props.onAct).toHaveBeenCalledTimes(1);
    theirs.remove();
  });
  it("closes a page that does not stop calling, and opens it again only when asked", async () => {
    const { port, view } = await open();
    await act(async () => {
      for (let i = 0; i < 1000; i++) port.postMessage('{"id":1,"type":"alive"}');
      await new Promise((done) => setTimeout(done, 60));
    });
    expect(screen.getByRole("alert").textContent).toContain("called Athena without a pause");
    expect(view.container.querySelector("iframe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(view.container.querySelector("iframe")?.getAttribute("src")).toContain("design."));
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("says why something was not kept, and the page takes it back", async () => {
    const { press, answers } = await open({ onAct: vi.fn().mockRejectedValue(new DaemonError(409, "conflict" as never, "a later entry changed the same")) });
    await press(put);
    expect(answers().at(-1)).toMatchObject({ what: "not_sent", failed: true });
    expect(screen.getByText(/a later entry changed the same/)).toBeTruthy();
  });
  it("does nothing with what is done on a trial", async () => {
    const { props, press } = await open({ show: { look: "dark", trial: "one" } });
    for (const m of [put, { type: "undo" }, { type: "ask", words: "x" }, { type: "propose", what: "x", to: "y", words: "z", checks: [] }]) await press(m);
    expect([props.onAct, props.onUndo, props.onAsk].map((f) => vi.mocked(f).mock.calls.length)).toEqual([0, 0, 0]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("lays in what changed outside, a new day and a new light, without opening the page again", async () => {
    const { props, view, told } = await open();
    view.rerender(<Frame {...props} fresh={{ rows: [], removed: ["exam:law"] }} day="2027-01-12" show={{ look: "light" }} />);
    await waitFor(() => expect(told.map((t) => t.type)).toEqual(expect.arrayContaining(["carried", "day", "look"])));
    expect(api.showPage).toHaveBeenCalledTimes(1);
  });
});

describe("what changed out here", () => {
  it("is not laid in again over what was done since, when the page is opened anew", async () => {
    const { told } = await open({ fresh: { rows: [], removed: ["exam:law"] } });
    await act(() => new Promise((done) => setTimeout(done, 60)));
    expect(told.map((t) => t.type)).not.toContain("carried");
  });
  it("is brought into sight above the answer, and the window hears where it stands", async () => {
    const sight: FrameProps["sight"] = { current: null }, onLit = vi.fn();
    const { told, say } = await open({ sight, onLit });
    act(() => sight.current!(400));
    await waitFor(() => expect(told).toContainEqual({ type: "sight", until: 400 }));
    act(() => sight.current!(400, { w: 500, h: 80 }));
    await waitFor(() => expect(told).toContainEqual({ type: "sight", until: 400, answer: [500, 80] }));
    await say({ type: "lit", here: true, seen: false, of: "exam:law" });
    await say({ type: "lit", here: "yes", seen: 1, of: "<b>", at: [1, 2, "wide", 4] });
    expect(onLit.mock.calls).toEqual([[{ here: true, seen: false, of: "exam:law" }], [{ here: false, seen: false, of: "" }]]);
    await say({ type: "lit", here: true, seen: true, of: "exam:law", at: [10, 20, 300, 40], words: "Law" });
    expect(onLit.mock.calls[2]).toEqual([{ here: true, seen: true, of: "exam:law", at: { x: 10, y: 20, w: 300, h: 40 } }]);
  });
  it("asks the page which records can be seen, and takes yes or no for each and nothing else", async () => {
    const there: FrameProps["there"] = { current: null }, at = { left: 10, top: 20, right: 30, bottom: 40 };
    const { told, say } = await open({ there });
    const first = there.current!(["exam:law", "exam:art"], at);
    await waitFor(() => expect(told).toContainEqual({ type: "there", of: ["exam:law", "exam:art"], at }));
    await say({ type: "there", seen: [true, "Law, 40 pages"], clear: "yes", words: "x" });
    expect(await first).toEqual({ seen: [true, false], clear: false });
    const second = there.current!(["exam:law"], at);
    await say({ type: "there", seen: [], clear: true });
    expect(await second).toBeNull();
  });
});

describe("before something that keeps somebody safe changes", () => {
  const careful = { type: "act", put: [{ kind: "exam", key: "law", fields: { move_by: "2027-01-20" } }], asks: [{ of: "exam:law", title: "Law", field: "move_by", held: "2027-01-13" }] };
  it("asks in the window's own words, and keeps it only after a yes", async () => {
    const { props, press, answers } = await open();
    await press(careful);
    const card = screen.getByRole("alertdialog");
    expect(within(card).getByRole("listitem").textContent).toMatch(/Law.*last day to withdraw.*13 Jan.*20 Jan|Law.*January 13.*January 20/s);
    expect(props.onAct).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(within(card).getByRole("button", { name: "Yes, change it" })));
    expect(props.onAct).toHaveBeenCalledWith(expect.objectContaining({ sure: true }));
    await waitFor(() => expect(answers().at(-1)).toMatchObject({ what: "kept" }));
  });
  it("asks about every careful thing in the act, not only those the page names", async () => {
    const { press } = await open();
    await press({ ...careful, put: [...careful.put, { kind: "exam", key: "maths", fields: { move_by: "2027-02-20" } }] });
    expect(within(screen.getByRole("alertdialog")).getAllByRole("listitem")).toHaveLength(2);
  });
  it("leaves it on Escape", async () => {
    const { props, press, answers } = await open();
    await press(careful);
    await act(async () => void fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" }));
    await waitFor(() => expect(answers().at(-1)).toMatchObject({ what: "not_sent" }));
    expect(props.onAct).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  it("asks also when only the service knows, and never twice", async () => {
    const onAct = vi.fn().mockRejectedValueOnce(new DaemonError(409, "conflict" as never, "asked first")).mockResolvedValue(acted);
    const { press } = await open({ onAct });
    await press({ ...careful, asks: [] });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Yes, change it" })));
    expect(onAct.mock.calls.map(([a]) => (a as { sure?: true }).sure)).toEqual([undefined, true]);
  });
});

describe("what would leave", () => {
  const mail = { type: "propose", what: "Ask to move the exam", to: "the exam office", words: "Dear all", checks: ["The last day is 13 January"], done: ["exam", "law", { move: "asked" }] };
  it("a message is hers to write and the person's to send: words, checks, Copy, and nothing was sent", async () => {
    const copy = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText: copy }, configurable: true });
    const { props, press, answers } = await open();
    const id = await press(mail);
    const card = screen.getByRole("dialog", { name: "Ask to move the exam" });
    for (const words of ["the exam office", "The last day is 13 January", /Nothing was sent/]) expect(within(card).getByText(words)).toBeTruthy();
    fireEvent.change(within(card).getByRole("textbox"), { target: { value: "Dear office" } });
    await act(async () => fireEvent.click(within(card).getByRole("button", { name: "Copy" })));
    expect(copy).toHaveBeenCalledWith("Dear office");
    expect(within(card).getByRole("status").textContent).toMatch(/Copied. Nothing was sent/);
    expect(props.onAct).toHaveBeenCalledWith({ n: 4, says: "Ask to move the exam", put: [{ kind: "exam", key: "law", fields: { move: "asked" } }] });
    await waitFor(() => expect(answers()[0]).toEqual({ type: "answer", id, what: "copied" }));
    await act(async () => fireEvent.click(within(card).getByRole("button", { name: "Keep in To take away" })));
    expect(props.onPropose).toHaveBeenCalledWith(expect.objectContaining({ words: "Dear office" }));
    expect(props.onAct).toHaveBeenCalledTimes(1); // noted once
  });
  it("somebody who must not know is never sent anything, and stands above whatever else leaves", async () => {
    const promise = { ...kept.promise, kept_from: [{ who: "Grandma", what: "the book", until: "2027-05-08" }] };
    const { props, view, press, answers } = await open({ version: { ...version, promise }, day: "2027-01-11" });
    for (const to of ["Grandma", "Aunt Jo, grandma "]) await press({ ...mail, to });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(answers().map((a) => (a as { what: string }).what)).toEqual(["not_sent", "not_sent"]);
    expect(view.container.querySelector(".lm-page__note")!.textContent).toMatch(/^This message is not shown. Grandma must not know of this until .*2027: the book\.$/);
    await press({ ...mail, words: "Bake Grandma's cake with me" }); // a text that names her is the person's to judge
    expect(within(screen.getByRole("dialog")).getByRole("note").textContent).toContain("the book");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Close" })));
    await press({ type: "out", as: "text", name: "Recipes", body: "Rye" });
    expect(within(screen.getByRole("dialog")).getByRole("note").textContent).toContain("the book");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Close" })));
    view.rerender(<Frame {...props} day="2027-05-08" />);
    await press({ ...mail, to: "Grandma" });
    expect(within(screen.getByRole("dialog")).queryByRole("note")).toBeNull(); // the day has come
  });
  it("closed without either, nothing is noted", async () => {
    const { props, press, answers } = await open();
    await press(mail);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Close" })));
    await waitFor(() => expect(answers().at(-1)).toMatchObject({ what: "not_sent" }));
    expect(props.onAct).not.toHaveBeenCalled();
  });
  it("a calendar is shown as days before it is kept", async () => {
    const { props, press } = await open();
    await press({ type: "out", as: "calendar", name: "Study plan", days: [{ title: "Law", day: "2027-01-12", time: "08:00" }, { title: "Rest", day: "2027-01-13" }] });
    const card = screen.getByRole("dialog");
    expect(within(card).getAllByRole("listitem").map((l) => l.textContent)).toEqual([expect.stringMatching(/12.*08:00Law/), expect.stringMatching(/13.*all dayRest/)]);
    expect(props.onOut).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(within(card).getByRole("button", { name: "Keep the file" })));
    expect(props.onOut).toHaveBeenCalledWith(expect.objectContaining({ name: "Study plan", kind: "calendar", body: expect.stringContaining("DTSTART:20270112T080000") }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("an empty one says so and cannot be kept", async () => {
    const { press } = await open();
    await press({ type: "out", as: "table", name: "Nobody", head: ["a"], rows: [] });
    expect(screen.getByText("There is nothing in it.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Keep the file" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("the levels of a page", () => {
  it("the window hears where the page stands, and opens a view or goes back in it", async () => {
    const onView = vi.fn(), { say, told, view, props } = await open({ onView });
    await say({ type: "view", at: "tenant:novak" });
    expect(onView).toHaveBeenCalledWith("tenant:novak", false);
    for (const to of ["tenant:kral", ""]) await act(async () => (view.rerender(<Frame {...props} onView={onView} go={{ to }} />), void (await new Promise((done) => setTimeout(done, 30)))));
    expect(told.filter((t) => t.type === "open" || t.type === "back")).toEqual([{ type: "open", to: "tenant:kral" }, { type: "back" }]);
  });
  it("a paper of words is copied as it stands, and the page hears that it was", async () => {
    const copy = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText: copy }, configurable: true });
    const { press, answers } = await open();
    const id = await press({ type: "out", as: "text", name: "To the chat", body: "Hello, we dig on Tuesday." });
    const card = screen.getByRole("dialog", { name: "To the chat" });
    await act(async () => fireEvent.click(within(card).getByRole("button", { name: "Copy" })));
    expect(copy).toHaveBeenCalledWith("Hello, we dig on Tuesday.");
    await waitFor(() => expect(answers()[0]).toEqual({ type: "answer", id, what: "copied" }));
  });
  it("a sheet to print is read as words here, and leaves as the page drew it", async () => {
    const { props, press } = await open(), sheet = `<h1>All steps</h1><p>Dig</p><img src="x" onerror="window.ran = 1"><script>window.ran = 1</script>`;
    await press({ type: "out", as: "print", name: "For the wall", body: "", sheet });
    const card = screen.getByRole("dialog");
    expect(card.querySelector("pre")!.textContent).toBe("All steps\nDig");
    expect([card.querySelector("img"), (window as unknown as { ran?: number }).ran]).toEqual([null, undefined]);
    await act(async () => fireEvent.click(within(card).getByRole("button", { name: "Keep the file" })));
    expect(props.onOut).toHaveBeenCalledWith(expect.objectContaining({ name: "For the wall", body: sheet }));
  });
});

describe("the past of a record", () => {
  const changes = [{ n: 9, day: "2027-01-11", by: "person" as const, words: "Law: seen", touched: ["exam:law"] }, { n: 3, day: "2027-01-10", by: "athena" as const, words: "Law was drafted", touched: ["exam:law"] }];
  it("says what was done, when and by whom, and takes the last thing back", async () => {
    vi.spyOn(api, "pageChanges").mockResolvedValue(changes);
    const undo = vi.spyOn(api, "undoOnPage").mockResolvedValue(acted);
    const { press } = await open();
    await press({ type: "past", of: "exam:law", title: "Law", x: 40, y: 50 });
    const card = await screen.findByRole("dialog", { name: /What was done with Law/ });
    await waitFor(() => expect(within(card).getAllByRole("listitem").map((l) => l.querySelector("small")!.textContent)).toEqual([expect.stringMatching(/11.*you$/), expect.stringMatching(/10.*Athena$/)]));
    await act(async () => fireEvent.click(within(card).getByRole("button", { name: "Not after all" })));
    expect(undo).toHaveBeenCalledWith("sp_1", 9);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("opens for a press only", async () => {
    const asked = vi.spyOn(api, "pageChanges").mockResolvedValue(changes);
    const { say } = await open();
    await say({ type: "past", of: "exam:law", title: "Law", x: 40, y: 50 });
    expect(asked).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("moves a tick of today to yesterday", async () => {
    vi.spyOn(api, "pageChanges").mockResolvedValue(changes);
    const { press, props } = await open();
    await press({ type: "past", of: "exam:law", title: "Law", x: 40, y: 50, last: { field: "date", day: "2027-01-11" } });
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "It was yesterday" })));
    expect(props.onAct).toHaveBeenCalledWith({ n: 4, says: "Law: it was yesterday", put: [{ kind: "exam", key: "law", fields: { date: "2027-01-10" } }] });
  });
});

describe("a page from somebody else", () => {
  it("stays closed where it was not tried whether it is held in", async () => {
    render(<Frame {...{ space: "s", version: { ...version, by: "file" as const }, own, show: { look: "dark" }, onAct: vi.fn(), onUndo: vi.fn(), onAsk: vi.fn(), onPropose: vi.fn(), onOut: vi.fn(), onStuck: vi.fn() }} />);
    expect((await screen.findByText(/came from somebody else and stays closed/)).textContent).toMatch(/could not try/);
    expect(document.querySelector("iframe")).toBeNull();
    expect(api.showPage).not.toHaveBeenCalled();
  });
});
