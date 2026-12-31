// How hard this computer works (ADR 0217): what is reckoned of a day, and the page of it in each of its states.
import { act, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { HomeView, LoadPoint, LoadView } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { tidy } from "../../../testing/tidy";
import { aHome, NOW } from "../../home/testing/homes";
import { setLocale } from "../../locale/t";
import { hoursOf, MINUTE, nowOf, pointAt, resetLoad, stretches, sumOf } from "./load";
import { begin, click, door, monitoring, page, SETTINGS } from "./testing/page";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

const now = NOW.valueOf();
/** `ago` minutes ago. */
const minute = (ago: number, over: Partial<LoadPoint> = {}): LoadPoint => ({ at: new Date(now - ago * MINUTE).toISOString(), ram_pct: 60, cpu_pct: 40, runs: 3, agents: 5, agents_mb: 12_595, ...over });
const view = (points: LoadPoint[], over: Partial<LoadView> = {}): LoadView => ({ points, ram_limit: 80, cpu_limit: 75, at_once: 5, ...over });
const answer = (v: LoadView) => vi.mocked(api.load).mockImplementation(async () => structuredClone(v));
/** An hour long ago, then a gap, then up to now. */
const DAY = [minute(300, { runs: 1 }), minute(299, { runs: 1, ram_pct: 90 }), minute(2, { ram_pct: 82, waited: true }), minute(1, { cpu_pct: undefined }), minute(0)];

beforeEach(() => {
  begin();
  resetLoad();
  vi.mocked(api.load).mockReset();
});
tidy();

const open = async (v?: LoadView) => {
  if (v) answer(v);
  await monitoring();
  await waitFor(() => expect(door("load")).not.toBeNull());
  await click(door("load"));
};
const whole = () => page().querySelector<HTMLElement>('[data-kind="load"]')!;

describe("a day of minutes", () => {
  it("is broken where nothing was written down, and where a figure is missing", () => {
    expect(stretches(DAY, "ram_pct", 0, now).map((s) => s.map(([, v]) => v))).toEqual([[60, 90], [82, 60, 60]]);
    const points = [minute(4), minute(3), minute(2, { cpu_pct: undefined }), minute(1, { cpu_pct: undefined }), minute(0)];
    expect(stretches(points, "cpu_pct", 0, now)).toHaveLength(2);
    expect(stretches(points, "ram_pct", 0, now)).toHaveLength(1);
  });

  it("comes to a mean, a most and the time at the limit, of what was read alone", () => {
    expect(sumOf(DAY, "ram_pct", 80)).toEqual({ mean: 70.4, most: 90, over: 2 });
    expect(sumOf(DAY, "cpu_pct", 75)).toEqual({ mean: 40, most: 40, over: 0 });
    expect(sumOf([minute(0, { cpu_pct: undefined })], "cpu_pct")).toEqual({ mean: null, most: null, over: 0 });
  });

  it("has a now only while the last minute is a fresh one", () => {
    expect(nowOf(DAY, now)?.at).toBe(DAY[4]!.at);
    expect(nowOf(DAY, now + 10 * MINUTE)).toBeUndefined();
    expect(nowOf([], now)).toBeUndefined();
    expect(pointAt(DAY, now - 150 * MINUTE)).toBeUndefined();
    expect(pointAt(DAY, now - 299 * MINUTE)?.ram_pct).toBe(90);
  });

  it("goes by the hour, the hours without a minute among them", () => {
    const hours = hoursOf(DAY, now);
    expect(hours).toHaveLength(24);
    expect(hours.flatMap((h) => h.points)).toHaveLength(DAY.length);
    expect(hours.some((h) => !h.points.length)).toBe(true);
    for (const h of hours) for (const p of h.points) expect(Date.parse(p.at) - h.from).toBeLessThan(60 * MINUTE);
  });
});

describe("the line on the page", () => {
  it("says how it stands now, and leads to the day", async () => {
    answer(view(DAY));
    await monitoring();
    await waitFor(() => expect(door("load").textContent).toBe("This computer: memory 60%, processors 40%"));
    expect(api.load).toHaveBeenCalledWith(1);
    expect(api.load).not.toHaveBeenCalledWith(24); // the day only once somebody looks
    await click(door("load"));
    expect(api.load).toHaveBeenCalledWith(24);
  });

  it("says why nothing begins", async () => {
    answer(view(DAY, { held: "Waiting for room: memory is 82% full." }));
    await monitoring();
    await waitFor(() => expect(door("load").textContent).toBe("Waiting for room: memory is 82% full."));
  });

  it("is not there with a daemon that does not know of it, and the page is", async () => {
    vi.mocked(api.load).mockRejectedValue(new DaemonError(404, "bad_request", "Not Found"));
    await monitoring();
    expect(door("load")).toBeNull();
    expect(page().textContent).not.toContain("could not read");
    expect(door("way:key:anthropic") ?? page().querySelector(".lm-monitoring__lane")).not.toBeNull();
  });
});

describe("the day", () => {
  it("says what works, what the day came to and what it keeps to", async () => {
    vi.mocked(api.usageSettings).mockResolvedValue([...SETTINGS, { key: "room_ram_pct", label: "Memory", kind: "number", value: 80, min: 40, max: 97, unit: "%" }]);
    await open(view(DAY));
    const text = whole().textContent!;
    expect(text).toContain("Now: memory 60%, processors 40%");
    expect(text).toContain("3 projects");
    expect(text).toContain("at most 5 at a time");
    expect(text).toContain("5 agents12.3 GB of memory with all they started");
    expect(text).toContain("70% on average, 90% at most, 2 min at the limit");
    expect(text).toContain("work waited for room for 1 min");
    expect(text).toContain("From the 5 min that are written down.");
    const picture = within(whole()).getByRole("img");
    expect(picture.getAttribute("aria-label")).toBe("Memory: 70% on average, 90% at most, 2 min at the limit. Processors: 40% on average, 40% at most. 3 projects at once, at most");
    const ram = within(whole()).getByRole("group", { name: "Begin nothing new from this much memory" });
    expect(ram.textContent).toContain("80%");
    vi.mocked(api.setUsageSetting).mockResolvedValue([{ key: "room_ram_pct", label: "Memory", kind: "number", value: 85, min: 40, max: 97, unit: "%" }]);
    vi.mocked(api.load).mockClear();
    await click(within(ram).getByRole("button", { name: "More" }));
    expect(api.setUsageSetting).toHaveBeenCalledWith("room_ram_pct", 85);
    await waitFor(() => expect(api.load).toHaveBeenCalledWith(24)); // its line in the picture is another one
  });

  it("is a list by the hour too, where an hour without a minute says so", async () => {
    await open(view(DAY));
    await click(within(whole()).getByRole("button", { name: "As a list" }));
    const rows = within(whole()).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(24);
    expect(rows[0]!.textContent).toContain("67% on average, 82% at most");
    expect(rows.filter((r) => r.textContent!.includes("not written down")).length).toBeGreaterThan(20);
    expect(within(whole()).queryByRole("img")).toBeNull();
  });

  it("says that nothing is written down yet", async () => {
    await open(view([]));
    expect(whole().textContent).toContain("Nothing is written down yet.");
    expect(whole().textContent).not.toContain("At work now");
    expect(within(whole()).queryByRole("img")).toBeNull();
    expect(whole().textContent).not.toMatch(/0%|0 projects/);
  });

  it("tells reading from failing, and reads again when asked", async () => {
    let fail!: (e: unknown) => void;
    vi.mocked(api.load).mockImplementation(async (hours) => (hours === 1 ? view(DAY) : new Promise<LoadView>((_, no) => (fail = no))));
    await open();
    expect(whole().textContent).toContain("Reading the last 24 hours");
    await act(async () => fail(new DaemonError(500, "bad_request", "It broke.")));
    const alert = within(whole()).getByRole("alert");
    expect(alert.textContent).toContain("I could not read how hard this computer worked.");
    expect(whole().textContent).not.toContain("Reading the last 24 hours");
    answer(view(DAY));
    await click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(within(whole()).getByRole("img")).toBeTruthy());
    vi.mocked(api.load).mockRejectedValue(new DaemonError(500, "bad_request", "It broke."));
    await act(async () => void (await import("./load").then((m) => m.readLoad())));
    expect(within(whole()).getByRole("alert").textContent).toContain("this is from before");
    expect(within(whole()).getByRole("img")).toBeTruthy(); // what was read stays
  });

  it("does not call an old minute now", async () => {
    await open(view([minute(20)]));
    expect(whole().textContent).toContain("I have no reading of the last minutes.");
    expect(whole().textContent).not.toContain("5 agents");
  });

  it("reads in Arabic", async () => {
    answer(view(DAY));
    await monitoring();
    await act(async () => setLocale("ar"));
    await waitFor(() => expect(door("load").textContent).toContain("هذا الحاسوب"));
    await click(door("load")); // another language draws the page anew
    expect(whole().textContent).toContain("آخر 24 ساعة");
    expect(whole().textContent).not.toMatch(/Memory|projects|at most/);
    await act(async () => setLocale("en"));
  });
});

describe("what goes on now", () => {
  const goes = () => page().querySelector<HTMLElement>(".lm-monitoring__goes");
  it.each([
    [["Shop"], "at work now: Shop", ""],
    [["Shop", "Garden"], "at work now: Shop and Garden", ""],
    [["Shop", "Garden", "Shop", "Tax"], "at work now on 3 things", "Shop, Garden, and Tax"],
    [["A", "B", "C", "D", "E", "F", "G", "H"], "at work now on 8 things", "A, B, C, D, E, F, G, and H"],
  ])("names %j", async (names, says, behind) => {
    vi.mocked(api.home).mockResolvedValue(aHome({ going: names.map((title) => ({ space_id: `spc_${title}`, title, kind: "working", at: DAY[0]!.at })) as HomeView["going"] }));
    await monitoring();
    await waitFor(() => expect(goes()?.textContent).toBe(says));
    if (behind) expect(goes()!.title).toBe(behind);
  });
});
