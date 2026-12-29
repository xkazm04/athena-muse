// When the bar reads what stands around her: at once, when the daemon says something moved, and every so often while
// somebody could see it. Not while nobody can, and not once it is let go.
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { DaemonError } from "../../lib/daemon";
import { resetMain, useMain } from "../../main/store";
import { deferred } from "../../testing/hands";
import { tidy } from "../../testing/tidy";
import { NOW } from "../home/testing/homes";
import { resetDevicesForTests, useDevices } from "../settings/devices/store";
import { followDevices, followFriends, followWays, readAgain, resetAround, useAround } from "./store";
import { across, devices, friend, friends, key, pc, plan } from "./testing/around";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const event = (type: string, more: object = {}) => useMain.getState().handleEvent({ type, ...more } as never);
const reads = (of: "usageAcross" | "friends" | "askFriends" | "devices") => vi.mocked(api[of]).mock.calls.length;
let hidden = false;
const hide = async (now: boolean) => {
  hidden = now;
  document.dispatchEvent(new Event("visibilitychange"));
  await later(0);
};

beforeEach(() => {
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  resetMain();
  resetAround();
  resetDevicesForTests();
  vi.useFakeTimers({ now: NOW });
  vi.mocked(api.usageAcross).mockResolvedValue(across([plan()]));
  vi.mocked(api.friends).mockResolvedValue(friends(friend("Jana", { state: "away" })));
  vi.mocked(api.askFriends).mockResolvedValue({ ok: true } as never);
  vi.mocked(api.devices).mockResolvedValue(devices(pc("Laptop")));
});

tidy();

describe("the ways she can think", () => {
  it("are read at once, each minute, and when the daemon says that they moved", async () => {
    const stop = followWays();
    await later(0);
    expect(useAround.getState().ways?.ways).toHaveLength(1);
    await later(MINUTE);
    expect(reads("usageAcross")).toBe(2);
    for (const type of ["usage", "engine", "settings", "resync"]) event(type);
    await later(0);
    expect(reads("usageAcross")).toBeGreaterThan(2);
    const before = reads("usageAcross");
    event("settings", { look: { theme: "dark" } }); // another look is no other way to think
    event("turn_done", { space_id: "" });
    await later(0);
    expect(reads("usageAcross")).toBe(before);
    stop();
    event("usage");
    await later(5 * MINUTE);
    expect(reads("usageAcross")).toBe(before);
  });

  it("are not read for a page that shows them again within the minute, unless they moved meanwhile", async () => {
    followWays()();
    await later(MINUTE / 2);
    followWays()();
    await later(0);
    expect(reads("usageAcross")).toBe(1);
    event("usage");
    const stop = followWays();
    await later(0);
    expect(reads("usageAcross")).toBe(2);
    stop();
  });

  it("draw nothing again when the answer says the same", async () => {
    const stop = [followWays(), followFriends()];
    await later(0);
    const { ways, friends: there } = useAround.getState();
    await later(MINUTE);
    expect([reads("usageAcross"), reads("friends")]).toEqual([2, 3]);
    expect(useAround.getState().ways).toBe(ways);
    expect(useAround.getState().friends).toBe(there);
    vi.mocked(api.usageAcross).mockResolvedValue(across([plan(), key()]));
    await later(MINUTE);
    expect(useAround.getState().ways!.ways).toHaveLength(2);
    expect(useAround.getState().ways!.ways[0]).toBe(ways!.ways[0]);
    stop.forEach((s) => s());
  });

  it("are not read while nobody can see them, and at once when somebody can again", async () => {
    const stop = followWays();
    await hide(true);
    await later(10 * MINUTE);
    expect(reads("usageAcross")).toBe(1);
    await hide(false);
    expect(reads("usageAcross")).toBe(2);
    stop();
  });

  it("stand as they were when they could not be read, and say so", async () => {
    const stop = followWays();
    await later(0);
    vi.mocked(api.usageAcross).mockRejectedValue(new DaemonError(0, "bad_request", "gone"));
    await later(MINUTE);
    expect(useAround.getState()).toMatchObject({ waysOld: true, ways: { ways: [{ id: plan().id }] } });
    vi.mocked(api.usageAcross).mockResolvedValue(across([plan(), key()]));
    await later(MINUTE);
    expect(useAround.getState()).toMatchObject({ waysOld: false, ways: { ways: [{}, {}] } });
    stop();
  });

  it("are read from their programs again when somebody asks, and only then listed", async () => {
    const read = deferred<never>();
    vi.mocked(api.refreshUsage).mockReturnValue(read.promise);
    const done = readAgain();
    await later(0);
    expect(reads("usageAcross")).toBe(0);
    read.resolve(undefined as never);
    await done;
    expect(reads("usageAcross")).toBe(1);
    vi.mocked(api.refreshUsage).mockRejectedValue(new DaemonError(0, "bad_request", "gone"));
    await expect(readAgain()).rejects.toThrow();
  });
});

describe("the friends", () => {
  it("are told first and asked then, as often as the daemon says", async () => {
    const answer = deferred<never>();
    vi.mocked(api.askFriends).mockReturnValueOnce(answer.promise);
    const stop = followFriends();
    await later(0);
    expect(useAround.getState()).toMatchObject({ friends: { online: 0 }, asked: false });
    vi.mocked(api.friends).mockResolvedValue({ ...friends(friend("Jana")), every_s: 120 });
    answer.resolve({ ok: true } as never);
    await later(0);
    expect(useAround.getState()).toMatchObject({ friends: { online: 1 }, asked: true });
    await later(MINUTE); // the first round was set before the daemon had said how long one is
    await later(2 * MINUTE);
    expect(reads("askFriends")).toBe(3);
    await later(2 * MINUTE);
    expect(reads("askFriends")).toBe(4);
    stop();
    await later(10 * MINUTE);
    expect(reads("askFriends")).toBe(4);
  });

  it("are read again when one came or went", async () => {
    const stop = followFriends();
    await later(0);
    const [read, asked] = [reads("friends"), reads("askFriends")];
    event("friends");
    await later(0);
    expect([reads("friends"), reads("askFriends")]).toEqual([read + 1, asked]);
    stop();
  });

  it("are asked by nobody while there are none, or nobody looks", async () => {
    vi.mocked(api.friends).mockResolvedValue(friends());
    const stop = followFriends();
    await later(3 * MINUTE);
    expect(reads("askFriends")).toBe(0);
    vi.mocked(api.friends).mockResolvedValue(friends(friend("Jana")));
    event("friends");
    await hide(true);
    await later(3 * MINUTE);
    expect(reads("askFriends")).toBe(0);
    await hide(false);
    expect(reads("askFriends")).toBe(1);
    stop();
  });

  it("are unknown, not away, when they could not be asked", async () => {
    vi.mocked(api.askFriends).mockRejectedValue(new DaemonError(0, "bad_request", "gone"));
    const stop = followFriends();
    await later(0);
    expect(useAround.getState().asked).toBe(false);
    stop();
  });

  it("are not asked once Home was left while they were read", async () => {
    const read = deferred<ReturnType<typeof friends>>();
    vi.mocked(api.friends).mockReturnValue(read.promise);
    followFriends()();
    read.resolve(friends(friend("Jana")));
    await later(MINUTE);
    expect(reads("askFriends")).toBe(0);
  });
});

it("the devices are read as often as this computer looks at them, and when what one says has changed", async () => {
  const stop = followDevices();
  await later(0);
  expect(useDevices.getState().view?.peers).toHaveLength(1);
  await later(MINUTE);
  expect(reads("devices")).toBe(3);
  event("usage");
  await later(0);
  expect(reads("devices")).toBe(4);
  stop();
  event("usage");
  await later(5 * MINUTE);
  expect(reads("devices")).toBe(4);
});
