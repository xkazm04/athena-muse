// What the page asks of the shell: a page in the person's own browser, and the folder they mean.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Heard = (e: { payload: unknown }) => void;
const bus = vi.hoisted(() => ({ listeners: [] as { event: string; fn: (e: { payload: unknown }) => void }[], sent: [] as string[] }));

const listen = async (event: string, fn: Heard) => {
  const mine = { event, fn };
  bus.listeners.push(mine);
  return () => void bus.listeners.splice(bus.listeners.indexOf(mine), 1);
};
vi.mock("@tauri-apps/api/event", () => ({
  listen: (event: string, fn: Heard) => listen(event, fn),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async (command: string, args?: { url?: string }) => void bus.sent.push(`invoke ${command}${args?.url ? ` ${args.url}` : ""}`) }));

import { DROPPED_EVENT, droppedFolder, pickFolder, openExternal } from "./windows";

beforeEach(() => {
  Object.assign(window, { __TAURI_INTERNALS__: {} });
  Object.assign(bus, { listeners: [], sent: [] });
});
afterEach(() => {
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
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
