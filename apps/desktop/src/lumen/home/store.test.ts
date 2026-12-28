// When Home is read, and what it asks for: since when things are new, half a day at least of what happened, again
// whenever something changed, and never an older answer over a newer one.
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { HomeView } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { resetMain, useMain } from "../../main/store";
import { deferred } from "../../testing/hands";
import { tidy } from "../../testing/tidy";
import { AWAY_MS, followHome, here, loadHome, resetHome, useHome } from "./store";
import { aHome, NOW } from "./testing/homes";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const KEY = "athena.home.seen";
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const iso = (at: number) => new Date(at).toISOString();
const asked = () => vi.mocked(api.home).mock.calls;

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "#home";
  resetMain();
  resetHome();
  vi.useFakeTimers({ now: NOW });
  vi.mocked(api.home).mockResolvedValue(aHome());
});

tidy();

const kept = () => Number(localStorage.getItem(KEY));
const go = (route: Parameters<ReturnType<typeof useMain.getState>["navigate"]>[0]) => useMain.getState().navigate(route);
const page = (id: string) => ({ view: "lumen", id, phase: null }) as const;

describe("when they were here last", () => {
  it("is kept on this computer, and moves on only once Home has shown what came since", async () => {
    localStorage.setItem(KEY, String(NOW - 9 * HOUR));
    here();
    expect(useHome.getState().seen).toBe(NOW - 9 * HOUR);
    expect(kept()).toBe(NOW - 9 * HOUR); // nothing was told yet
    vi.mocked(api.home).mockRejectedValueOnce(new Error("away"));
    await loadHome();
    here(NOW + MINUTE);
    expect(kept()).toBe(NOW - 9 * HOUR); // nor now
    await loadHome();
    here(NOW + 2 * MINUTE);
    expect(kept()).toBe(NOW + 2 * MINUTE);
    expect(useHome.getState().seen).toBe(NOW - 9 * HOUR);
  });

  it("is not moved on by a page that does not tell it", async () => {
    localStorage.setItem(KEY, String(NOW - 9 * HOUR));
    go(page("spc_cafe"));
    await loadHome(); // the corner reads it too, for what waits
    here();
    here(NOW + AWAY_MS + 1); // and back again after an hour or so: what they were never told is new all the same
    expect(useHome.getState().seen).toBe(NOW - 9 * HOUR);
    expect(kept()).toBe(NOW - 9 * HOUR);
  });

  it("is not moved on by a window that opened by itself, with nobody there", async () => {
    localStorage.setItem(KEY, String(NOW - 9 * HOUR));
    const stop = followHome();
    await vi.advanceTimersByTimeAsync(2 * HOUR);
    here(NOW + 2 * HOUR);
    expect(useHome.getState().seen).toBe(NOW - 9 * HOUR);
    stop();
  });

  it("stays the same while they are here, and moves on when they come back after they were away", async () => {
    here();
    await loadHome();
    expect(useHome.getState().seen).toBeNull(); // their first visit
    for (let i = 1; i <= 5; i++) here(NOW + i * 20 * MINUTE);
    expect(useHome.getState().seen).toBeNull();
    const last = NOW + 100 * MINUTE;
    here(last + AWAY_MS + 1);
    expect(useHome.getState().seen).toBe(last);
  });

  it("is felt on every page that follows it: an hour in a project is no hour away", async () => {
    const stop = followHome();
    await vi.advanceTimersByTimeAsync(0);
    dispatchEvent(new MouseEvent("pointermove"));
    go(page("spc_cafe"));
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(20 * MINUTE);
      dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    }
    go({ view: "home" });
    dispatchEvent(new MouseEvent("pointermove"));
    expect(useHome.getState()).toMatchObject({ seen: null, looked: { spc_cafe: NOW + 80 * MINUTE } });
    stop();
  });

  it("is written down now and then, not with every move of a hand, and once more when the window goes", async () => {
    await loadHome();
    const set = vi.spyOn(Storage.prototype, "setItem");
    for (let ms = 0; ms < 60_000; ms += 100) here(NOW + ms);
    expect(set).toHaveBeenCalledTimes(2);
    const stop = followHome();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(kept()).toBe(NOW + 59_900);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(set).toHaveBeenCalledTimes(3);
    stop();
    hidden.mockRestore();
    set.mockRestore();
  });

  it("is only this visit's where nothing can be kept", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => here()).not.toThrow();
    expect(useHome.getState().seen).toBeNull();
    get.mockRestore();
    set.mockRestore();
  });
});

describe("where they have been", () => {
  it("is noted when they leave it, not on the way between its own pages", () => {
    go(page("spc_cafe"));
    go({ view: "project", id: "spc_cafe" });
    expect(useHome.getState().looked).toEqual({});
    vi.setSystemTime(NOW + MINUTE);
    go({ view: "home" });
    expect(useHome.getState().looked).toEqual({ spc_cafe: NOW + MINUTE });
    go({ view: "athena" });
    go(page("spc_flat"));
    expect(Object.keys(useHome.getState().looked)).toEqual(["spc_cafe", ""]);
  });

  it("is of this visit: after they were away, all of it can have news again", async () => {
    here();
    await loadHome();
    go(page("spc_cafe"));
    go({ view: "home" });
    expect(useHome.getState().looked).toEqual({ spc_cafe: NOW });
    here(NOW + AWAY_MS + MINUTE);
    expect(useHome.getState().looked).toEqual({});
  });
});

describe("the reading", () => {
  it("goes half a day back for the dial, and as far as they were away; what is new is counted from then", async () => {
    await loadHome();
    expect(asked()).toEqual([[iso(NOW - 12 * HOUR), undefined]]);
    useHome.setState({ seen: NOW - 2 * HOUR });
    await loadHome();
    expect(asked()[1]).toEqual([iso(NOW - 12 * HOUR), iso(NOW - 2 * HOUR)]);
    useHome.setState({ seen: NOW - 62 * HOUR });
    await loadHome();
    expect(asked()[2]).toEqual([iso(NOW - 62 * HOUR), iso(NOW - 62 * HOUR)]);
  });

  it("says why it failed, keeps what it had, and is well again with the next one", async () => {
    vi.mocked(api.home).mockRejectedValueOnce(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await loadHome();
    expect(useHome.getState()).toMatchObject({ load: "problem", view: null });
    expect(useHome.getState().problem).toContain("not reachable");
    await loadHome();
    expect(useHome.getState()).toMatchObject({ load: "ready", problem: "", view: aHome() });
    vi.mocked(api.home).mockRejectedValueOnce(new Error("gone"));
    await loadHome();
    expect(useHome.getState()).toMatchObject({ load: "problem", view: aHome() });
  });

  it("never puts an older answer over a newer one", async () => {
    const [slow, fast] = [deferred<HomeView>(), deferred<HomeView>()];
    vi.mocked(api.home).mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise);
    const both = [loadHome(), loadHome()];
    fast.resolve(aHome({ waits_total: 2 }));
    slow.resolve(aHome({ waits_total: 1 }));
    await Promise.all(both);
    expect(useHome.getState().view!.waits_total).toBe(2);
  });

  it("comes again once for several changes, when they are back, and every minute, until it is let go", async () => {
    const stop = followHome();
    await vi.advanceTimersByTimeAsync(0);
    expect(asked()).toHaveLength(1);
    useMain.setState({ spaces: [] });
    useMain.setState({ waiting: [] });
    useMain.setState({ spaces: [] });
    await vi.advanceTimersByTimeAsync(400);
    expect(asked()).toHaveLength(2);
    useHome.setState({ seen: NOW - HOUR });
    await vi.advanceTimersByTimeAsync(400);
    expect(asked()).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(asked().length).toBeGreaterThan(3);
    const n = asked().length;
    useMain.setState({ spaces: [] });
    stop();
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect(asked()).toHaveLength(n);
  });
});
