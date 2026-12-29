// What stays as it is on Monitoring while something else changes: the hills are worked out only for what they show, and
// now moves on when that could be seen. The words that count from now keep their own time.
import { act, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { tidy } from "../../../testing/tidy";
import { across, inHours, plan, session, week } from "../../around/testing/around";
import { NOW } from "../../home/testing/homes";
import { hillOf } from "./hill";
import { loadReadings, readParts, useWatch } from "./store";
import { begin, click, door, monitoring, page, studio, WAY } from "./testing/page";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));
vi.mock("./hill", async (real) => {
  const hill = await real<typeof import("./hill")>();
  return { ...hill, hillOf: vi.fn(hill.hillOf) };
});

beforeEach(begin);
tidy();

/** The hills worked out again by `what`. */
async function hills(what: () => unknown): Promise<number> {
  vi.mocked(hillOf).mockClear();
  await act(async () => void (await what()));
  return vi.mocked(hillOf).mock.calls.length;
}
/** The kit holds the day alone; here time goes by. */
function timers(now: Date | number): void {
  vi.useRealTimers();
  vi.useFakeTimers({ now, toFake: ["Date", "setInterval", "clearInterval"] });
}
const minutes = (n: number) => act(async () => void vi.advanceTimersByTime(n * 60_000));

it("works no lane out again for a whole view that opens and closes, nor for a part it does not show", async () => {
  await monitoring();
  const lanes = page().querySelector(".lm-monitoring__lanelist")!.innerHTML;
  expect(await hills(() => click(door(WAY)))).toBe(0);
  expect(await hills(() => click(page().querySelector(".lm-monitoring__back")!))).toBe(0);
  await waitFor(() => expect(page().querySelector(".lm-monitoring__deep")).toBeNull());
  expect(page().querySelector(".lm-monitoring__lanelist")!.innerHTML).toBe(lanes);
});

it("keeps the settings and the calls as they are when the answer says the same", async () => {
  await monitoring();
  // each answer is another object, as from the daemon
  for (const read of [api.usageSettings, api.ledger]) {
    const answer = await vi.mocked(read)();
    vi.mocked(read as () => Promise<unknown>).mockImplementation(async () => structuredClone(answer));
  }
  const before = useWatch.getState();
  expect(before.ledger).not.toBeNull();
  await act(readParts);
  expect(useWatch.getState().settings).toBe(before.settings);
  expect(useWatch.getState().ledger).toBe(before.ledger);
});

it("works out the one lane whose readings came", async () => {
  await monitoring();
  const readings = [{ at: inHours(-30), used_pct: 4, resets_at: week().resets_at }];
  vi.mocked(api.usageHistory).mockResolvedValue({ source: studio.id, window: "week", readings } as never);
  expect(await hills(() => loadReadings(studio.id, "week", 40, week().read_at))).toBe(1);
});

it("moves now on when a px of the scale has gone by, and keeps the words' own time", async () => {
  timers(NOW);
  // what the daemon tells every minute is left out: only time goes by
  await monitoring(across([plan({ windows: [session(), week()] })]));
  vi.mocked(api.usageAcross).mockImplementation(() => new Promise(() => undefined));
  const read = () => page().querySelector(".lm-monitoring__read")!.textContent;
  const before = read();
  vi.mocked(hillOf).mockClear();
  await minutes(4);
  expect(hillOf).not.toHaveBeenCalled();
  expect(read()).not.toBe(before);
  await minutes(6);
  expect(hillOf).toHaveBeenCalledTimes(1);
  await click([...page().querySelectorAll(".lm-monitoring__scale button")][0]!); // a day
  vi.mocked(hillOf).mockClear();
  await minutes(2);
  expect(hillOf).toHaveBeenCalledTimes(1);
});

it("begins a new day with the day", async () => {
  timers(new Date(2026, 11, 27, 23, 57, 40));
  await monitoring(across([plan()]));
  vi.mocked(api.usageAcross).mockImplementation(() => new Promise(() => undefined));
  vi.mocked(hillOf).mockClear();
  await minutes(2);
  expect(hillOf).not.toHaveBeenCalled();
  await minutes(0.5);
  expect(hillOf).toHaveBeenCalled();
});

it("lets every name go before it reads how wide one is: the page is laid out once for all of them", async () => {
  const free: number[] = [];
  const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    if (this.style.inlineSize === "max-content") free.push([...this.closest("ul")!.querySelectorAll<HTMLElement>("li > button > .lm-monitoring__lanename > span")].filter((row) => row.style.inlineSize !== "max-content").length);
    return 100;
  });
  await monitoring();
  width.mockRestore();
  expect(free.length).toBeGreaterThan(3);
  expect(Math.max(...free)).toBe(0);
});
