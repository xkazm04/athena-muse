import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetConnection, subscribe } from "../../lib/daemon";
import { App } from "../../main/App";
import { resetMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { PREF_KEYS } from "../prefs";
import { ServiceLine } from "./ServiceLine";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));

class FakeSource {
  static opened: FakeSource[] = [];
  onopen: (() => void) | null = null;
  onmessage: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeSource.opened.push(this);
  }
  close() {}
}

beforeEach(() => {
  vi.useFakeTimers();
  resetMain();
  resetConnection();
  localStorage.clear();
  invoke.mockReset();
  FakeSource.opened = [];
  vi.stubGlobal("EventSource", FakeSource);
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
});
afterEach(() => {
  cleanup();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  setLocale("en");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const after = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const line = () => document.querySelector(".lm-service[aria-live=polite]")!;
const drop = () => act(async () => FakeSource.opened.at(-1)!.onerror?.());

describe("the line while the service is away", () => {
  it("shows after a few seconds, stays in one announced place and goes by itself", async () => {
    invoke.mockResolvedValue({ url: "http://127.0.0.1:1", token: "t" });
    render(<ServiceLine />);
    const stop = subscribe(() => undefined);
    await after(0);
    await drop();
    await after(2000);
    expect(line().textContent).toBe("");
    await after(1500);
    expect(line().textContent).toBe("Reconnecting to Athena. What you see may be out of date.");
    await act(async () => FakeSource.opened.at(-1)!.onopen?.());
    expect(line().textContent).toBe("");
    stop();
  });

  it("says a stopped service stopped, with its last words, and Try again really asks for a new one", async () => {
    invoke.mockResolvedValue({ url: "http://127.0.0.1:1", token: "t" });
    render(<ServiceLine />);
    const stop = subscribe(() => undefined);
    await after(0);
    invoke.mockImplementation(async (command: string) => {
      if (command === "daemon_info") throw { why: "stopped", words: "MemoryError" };
    });
    await drop();
    await after(1000);
    expect(line().textContent).toContain("stopped and did not stay up");
    expect(line().textContent).toContain("Its last words: MemoryError");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(invoke).toHaveBeenCalledWith("daemon_retry");
    stop();
  });
});

describe("the starting screen", () => {
  it("speaks the last language before the service answers, and says when the start is slow", async () => {
    localStorage.setItem(PREF_KEYS.locale, "ar");
    invoke.mockReturnValue(new Promise(() => undefined));
    await act(async () => void render(<App />));
    expect(screen.getByText("يجري إيقاظ Athena")).toBeTruthy();
    expect(document.documentElement.getAttribute("dir")).toBe("rtl");
    expect(document.body.textContent).not.toContain("وقتًا أطول");
    await after(20_000);
    expect(screen.getByText(/وقتًا أطول من المعتاد/)).toBeTruthy();
  });

  it("says why a start failed, and Try again starts a new one", async () => {
    invoke.mockRejectedValue({ why: "exited", words: "port taken" });
    await act(async () => void render(<App />));
    await after(0);
    expect(screen.getByRole("alert").textContent).toBe("Athena's background service stopped at start.");
    expect(document.body.textContent).toContain("Its last words: port taken");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(invoke).toHaveBeenCalledWith("daemon_retry");
  });
});
