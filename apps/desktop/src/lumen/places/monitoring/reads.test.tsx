// What Monitoring asks the daemon for, how much of it and when: never the same thing twice, and what only a whole view
// shows only once one is opened.
import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { HomeView, UsageReading } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { tidy } from "../../../testing/tidy";
import { useAround } from "../../around/store";
import { across, inHours, plan, week } from "../../around/testing/around";
import { aHome, cafe } from "../../home/testing/homes";
import { loadReadings, useWatch } from "./store";
import { again, begin, click, door, monitoring, page, WAY } from "./testing/page";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

beforeEach(begin);
tidy();

const press = (el: Element) => act(async () => void fireEvent.pointerDown(el));
const days = () => vi.mocked(api.usageHistory).mock.calls.map(([source, , n]) => [source, n]);
const mine = () => days().flatMap(([source, n]) => (source === "plan:claude_code:acc_default" ? [n] : []));

describe("the readings of a limit", () => {
  it("are asked for as far back as the scale shows, and further while another is being pressed", async () => {
    await monitoring();
    expect(days().sort()).toEqual([["plan:claude_code:acc_default", 15], ["plan:claude_code:acc_studio", 15], ["plan:codex", 15]]);
    const month = screen.getByRole("button", { name: "A month" });
    await press(month);
    expect(mine()).toEqual([15, 39]);
    await click(month);
    await click(screen.getByRole("button", { name: "A week" }));
    expect(mine()).toEqual([15, 39]); // what reaches further back has the week in it
  });

  it("are all asked for while one is being opened, and once", async () => {
    await monitoring();
    await press(door(WAY));
    expect(mine()).toEqual([15, 90]);
    await click(door(WAY));
    expect(mine()).toEqual([15, 90]);
  });

  it("are not asked for again on the next visit, but as soon as the limit was read once more", async () => {
    await monitoring();
    await again();
    expect(mine()).toEqual([15]);
    await act(async () => useAround.setState({ ways: across([plan({ windows: [week({ read_at: inHours(0) })] })]) }));
    expect(mine()).toEqual([15, 15]);
  });

  it("stay when less of them, or none, comes after", async () => {
    const [near, far] = [1, 2].map((n) => Array.from({ length: n }, () => ({ at: inHours(-1), used_pct: 1 }) as UsageReading)) as [UsageReading[], UsageReading[]];
    const answers: ((of: UsageReading[] | Error) => void)[] = [];
    vi.mocked(api.usageHistory).mockImplementation((source, window) => new Promise((ok, no) => answers.push((of) => (of instanceof Error ? no(of) : ok({ source, window, readings: of })))));
    const kept = () => useWatch.getState().readings["p|week"];
    const [first, second] = [loadReadings("p", "week", 15, "a"), loadReadings("p", "week", 90, "a")];
    answers[1]!(far);
    answers[0]!(near); // asked for before the other, and late
    await Promise.all([first, second]);
    expect(kept()).toBe(far);
    const third = loadReadings("p", "week", 15, "b");
    expect(vi.mocked(api.usageHistory).mock.lastCall).toEqual(["p", "week", 90]);
    answers[2]!(new Error("no"));
    await third;
    expect(kept()).toBe(far);
    void loadReadings("p", "week", 15, "b"); // it failed: it is asked for again
    expect(api.usageHistory).toHaveBeenCalledTimes(4);
  });
});

describe("the parts of the page", () => {
  const whole = [api.usage, api.usageAccounts, api.globalSpend, api.everyRoutine] as const;
  const counts = (of: readonly unknown[]) => of.map((f) => vi.mocked(f as () => void).mock.calls.length);
  const told = () => act(async () => useMain.setState((s) => ({ waysRev: s.waysRev + 1 })));

  it("are asked for when they are shown: those of a whole view while its door is being pressed, and once", async () => {
    await monitoring();
    expect(counts([api.usageSettings, api.ledger, api.home])).toEqual([1, 1, 1]);
    expect(counts(whole)).toEqual([0, 0, 0, 0]);
    await press(door(WAY));
    expect(counts(whole)).toEqual([1, 1, 1, 1]);
    await click(door(WAY));
    expect(counts(whole)).toEqual([1, 1, 1, 1]);
    expect(page().querySelector(".lm-monitoring__deep")!.textContent).toContain("can wait");
  });

  it("are read again when the daemon tells of it, as far as they are shown", async () => {
    await monitoring();
    await told();
    expect(counts([api.usageAcross, api.usageSettings, api.ledger])).toEqual([2, 2, 2]);
    expect(counts([...whole, api.home])).toEqual([0, 0, 0, 0, 1]);
    await click(door(WAY)); // with the keyboard nothing is pressed before
    expect(counts(whole)).toEqual([1, 1, 1, 1]);
    await told();
    expect(counts([...whole, api.usageSettings])).toEqual([2, 2, 2, 2, 3]);
  });

  it("say that they could not be read where they are shown", async () => {
    vi.mocked(api.usageAccounts).mockRejectedValue(new Error("no"));
    vi.mocked(api.home).mockRejectedValue(new Error("no"));
    await monitoring();
    await click(door(WAY));
    const failed = () => [".lm-monitoring__deep", ".lm-monitoring__foot"].map((of) => page().querySelector(`${of} .lm-monitoring__failed`)?.textContent);
    expect(failed()).toEqual(["I could not read the accounts.", "I could not read what runs now."]);
  });

  it("have what runs now from Home, which has read it", async () => {
    vi.mocked(api.home).mockResolvedValue(aHome({ going: [{ space_id: cafe.id, title: "" }] as HomeView["going"] }));
    await monitoring();
    expect(page().querySelector(".lm-monitoring__goes")!.textContent).toContain(cafe.name);
  });
});
