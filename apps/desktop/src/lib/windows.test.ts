// Her window is made the first time it is called for, so what is handed to it waits until its page listens.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Heard = (e: { payload: unknown }) => void;
const bus = vi.hoisted(() => ({ listeners: [] as { event: string; fn: (e: { payload: unknown }) => void }[], sent: [] as string[], made: () => {} }));

const listen = async (event: string, fn: Heard) => {
  const mine = { event, fn };
  bus.listeners.push(mine);
  return () => void bus.listeners.splice(bus.listeners.indexOf(mine), 1);
};
vi.mock("@tauri-apps/api/event", () => ({
  listen: (event: string, fn: Heard) => listen(event, fn),
  emitTo: async (to: string, event: string, payload: unknown) => {
    bus.sent.push(`${to} ${event}`);
    for (const l of [...bus.listeners]) if (l.event === event) l.fn({ payload });
  },
}));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ listen: (event: string, fn: Heard) => listen(event, fn) }) }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async (command: string, args?: { url?: string }) => (bus.sent.push(`invoke ${command}${args?.url ? ` ${args.url}` : ""}`), bus.made()) }));

import { DROPPED_EVENT, droppedFolder, pickFolder, SETUP_EVENT, onSetupStart, openExternal, startSetupInAthena } from "./windows";

const settled = () => new Promise((done) => setTimeout(done, 0));

beforeEach(() => {
  Object.assign(window, { __TAURI_INTERNALS__: {} });
  Object.assign(bus, { listeners: [], sent: [], made: () => {} });
});
afterEach(() => {
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  vi.useRealTimers();
});

describe("handing something to her window", () => {
  it("waits for a window just made until its page listens, and hands it over once", async () => {
    let answered = false;
    const handed = startSetupInAthena().then((ok) => (answered = ok));
    await settled();
    expect(bus.sent[0]).toBe("invoke show_athena");
    expect(answered).toBe(false); // nothing listens yet
    expect(bus.sent).not.toContain(`athena ${SETUP_EVENT}`);

    const begun = vi.fn();
    await onSetupStart(begun);
    await handed;
    expect(answered).toBe(true);
    expect(begun).toHaveBeenCalledTimes(1);
  });

  it("hands it at once to one that listens already", async () => {
    const begun = vi.fn();
    await onSetupStart(begun);
    expect(await startSetupInAthena()).toBe(true);
    expect(begun).toHaveBeenCalledTimes(1);
    expect(bus.listeners).toHaveLength(2); // the asker listens no longer; her side still does
  });

  it("says so when her window never listens, and does nothing outside the app", async () => {
    vi.useFakeTimers();
    const late = expect(startSetupInAthena()).rejects.toThrow("did not open");
    await vi.advanceTimersByTimeAsync(20_000);
    await late;
    expect(bus.listeners).toHaveLength(0);
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    expect(await startSetupInAthena()).toBe(false);
  });
});

describe("a page for the person's own browser", () => {
  it("is asked of the shell, which keeps the browser from being its child", async () => {
    await openExternal("https://example.org/a");
    expect(bus.sent).toEqual(["invoke open_link https://example.org/a"]);
  });
});

describe("the folder the person means", () => {
  it("is told by the shell, which hears what was dropped", async () => {
    const posted = vi.fn(() => bus.listeners.filter((l) => l.event === DROPPED_EVENT).forEach((l) => l.fn({ payload: "D:\\Work" })));
    Object.assign(window, { chrome: { webview: { postMessageWithAdditionalObjects: posted } } });
    const files = [] as unknown as FileList;
    expect(await droppedFolder(files)).toBe("D:\\Work");
    expect(posted).toHaveBeenCalledWith("athena-folder", files);
    expect(bus.listeners).toHaveLength(0);
    delete (window as { chrome?: unknown }).chrome;
    expect(await droppedFolder(files)).toBeNull();
  });

  it("is asked for in the system's dialog", async () => {
    await pickFolder("Where?");
    expect(bus.sent).toContain("invoke pick_folder");
  });
});
