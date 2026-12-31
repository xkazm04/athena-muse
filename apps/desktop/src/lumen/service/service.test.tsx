import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetConnection, subscribe } from "../../lib/daemon";
import { App } from "../../main/App";
import { resetMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { PREF_KEYS } from "../prefs";
import { Notices } from "../notices/Notices";
import { resetNotices } from "../notices/store";
import { useServiceNotice } from "./notice";

const Line = () => (useServiceNotice(), <Notices />);

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));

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
  resetNotices();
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
const said = () => document.querySelector('[data-notice="service"] .lm-nt__says')?.textContent ?? "";
const aloud = () => document.querySelector(".lm-nt-aloud")!.textContent;
const drop = () => act(async () => FakeSource.opened.at(-1)!.onerror?.());

describe("what is told while the service is away", () => {
  it("comes after a few seconds, is read out once, stays and goes by itself", async () => {
    invoke.mockResolvedValue({ url: "http://127.0.0.1:1", token: "t" });
    render(<Line />);
    const stop = subscribe(() => undefined);
    await after(0);
    await drop();
    await after(2000);
    expect(said()).toBe("");
    await after(1500);
    expect(said()).toBe("Reconnecting to Athena. What you see may be out of date.");
    expect(aloud()).toBe(said());
    await after(60_000);
    expect(said()).not.toBe("");
    await act(async () => FakeSource.opened.at(-1)!.onopen?.());
    expect(said()).toBe("");
    stop();
  });

  it("says a stopped service stopped, with its last words, and Try again really asks for a new one", async () => {
    invoke.mockResolvedValue({ url: "http://127.0.0.1:1", token: "t" });
    render(<Line />);
    const stop = subscribe(() => undefined);
    await after(0);
    invoke.mockImplementation(async (command: string) => {
      if (command === "daemon_info") throw { why: "stopped", words: "MemoryError" };
    });
    await drop();
    await after(1000);
    expect(said()).toContain("stopped and did not stay up");
    expect(said()).toContain("Its last words: MemoryError");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(invoke).toHaveBeenCalledWith("daemon_retry");
    expect(said()).not.toBe(""); // it stands until the service is back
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

  it("says to install again when what came with the installer is not there, in both languages", async () => {
    invoke.mockRejectedValue({ why: "runtime", words: "runtime/python.exe" });
    await act(async () => void render(<App />));
    await after(0);
    expect(screen.getByRole("alert").textContent).toContain("Install Athena again; what you have with her stays.");
    cleanup();
    localStorage.setItem(PREF_KEYS.locale, "ar");
    resetMain();
    resetConnection();
    await act(async () => void render(<App />));
    await after(0);
    expect(screen.getByRole("alert").textContent).toContain("ثبّت Athena مرة أخرى");
  });

  it("words why the service does not open the data, in the person's language, and not as a service that died", async () => {
    // as the shell hands it over: the service's last lines, joined
    const code = { code: "data.newer_copy", values: { version: "2.81", day: "2026-12-28", copy: "athena-v1-2026-12-28.db" } };
    const down = { why: "exited", words: `a warning / athena-refused: ${JSON.stringify(code)}` };
    invoke.mockRejectedValue(down);
    await act(async () => void render(<App />));
    await after(0);
    const said = screen.getByRole("alert").textContent!;
    expect(said).toContain("This data was last used by a newer Athena (version 2.81). Start that one, or go back to the copy of Dec 28, 2026: athena-v1-2026-12-28.db");
    expect(document.body.textContent).not.toContain("athena-refused");
    expect(document.body.textContent).not.toContain("Its last words");
    cleanup();
    localStorage.setItem(PREF_KEYS.locale, "ar");
    resetMain();
    resetConnection();
    await act(async () => void render(<App />));
    await after(0);
    expect(screen.getByRole("alert").textContent).toContain("نسخة أحدث من Athena");
  });

  it("shows a refusal cut short as the service's last words", async () => {
    invoke.mockRejectedValue({ why: "exited", words: 'athena-refused: {"code":"data.ne' });
    await act(async () => void render(<App />));
    await after(0);
    expect(screen.getByRole("alert").textContent).toBe("Athena's background service stopped at start.");
    expect(document.body.textContent).toContain('Its last words: athena-refused: {"code":"data.ne');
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
