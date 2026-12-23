// The window and a background service that stops and comes back (round 5, direction 60).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getConnection, request, resetConnection, subscribe, UNREACHABLE } from "./daemon";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));

const first = { url: "http://127.0.0.1:5001", token: "one" };
const second = { url: "http://127.0.0.1:5002", token: "two" };

class FakeSource {
  static opened: FakeSource[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((m: { data: string; lastEventId: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSource.opened.push(this);
  }
  close() {}
}

let current = first;

beforeEach(() => {
  vi.useFakeTimers();
  resetConnection();
  current = first;
  invoke.mockReset();
  invoke.mockImplementation(async () => current);
  FakeSource.opened = [];
  vi.stubGlobal("EventSource", FakeSource);
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const settle = () => vi.advanceTimersByTimeAsync(0);
const source = (n: number) => FakeSource.opened[n]!;

describe("a service started again", () => {
  it("is found by the event stream on its new port, and everything missed is read again", async () => {
    const heard: unknown[] = [];
    const stop = subscribe((e) => heard.push(e));
    await settle();
    source(0).onopen?.();
    current = second;
    source(0).onerror?.();
    await vi.advanceTimersByTimeAsync(1000);
    expect(source(1).url).toBe(`${second.url}/events?token=two`);
    source(1).onopen?.();
    // no event was ever heard, so no id tells the new service what this window missed
    expect(heard).toEqual([{ type: "resync" }]);
    stop();
  });

  it("gets the next request; the one that failed says so and is not sent again", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(request("POST", "/cards/c1", { approve: true })).rejects.toMatchObject({ status: 0, reason: UNREACHABLE });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    current = second;
    await request("GET", "/spaces");
    expect(fetchMock.mock.calls[1]![0]).toBe(`${second.url}/spaces`);
  });

  it("is asked for again after a token it refuses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"error":"unauthorized","reason":"no"}', { status: 401 })));
    await expect(request("GET", "/spaces")).rejects.toMatchObject({ status: 401 });
    current = second;
    await expect(getConnection()).resolves.toEqual(second);
  });
});

describe("why there is no service", () => {
  it("carries the shell's reason and the service's last words", async () => {
    invoke.mockRejectedValue({ why: "stopped", words: "Traceback: boom" });
    await expect(getConnection()).rejects.toMatchObject({ name: "ServiceDown", why: "stopped", words: "Traceback: boom", status: 0 });
  });

  it("is only unreachable while the service is coming back", async () => {
    invoke.mockRejectedValue({ why: "away", words: "" });
    await expect(getConnection()).rejects.toMatchObject({ name: "DaemonError", reason: UNREACHABLE });
  });
});
