// What Athena's page asks for and draws again (AGENTS.md: one read of a thing at a time), over a made-up daemon
// (testing/life.ts): a day is read once however many ask for it, an equal answer changes nothing, what the person did is read
// again once, and what is said of now moves on without all of the page being drawn anew.

import { act, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { CORE } from "../../../lib/contract";
import { subscribe } from "../../../lib/daemon";
import { useMain } from "../../../main/store";
import { tidy } from "../../../testing/tidy";
import { pageComes } from "../../motion/turns";
import { useStill } from "./kit";
import { followAthena, useAthena, useDays } from "./store";
import { at, begin, button, click, did, life, open, read, site, tells } from "./testing/life";
import { choose } from "./tries/pick";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

beforeEach(async () => {
  begin();
  await act(async () => choose("you", "now"));
});
tidy();

/** Longer than what was heard waits to be read. */
const heard = () => act(() => new Promise<void>((done) => setTimeout(done, 320)));

describe("what is asked for", () => {
  it("is read anew once the page stands, when it is there already; on the first visit at once", async () => {
    const asks = () => [api.journal, api.aloneDays, api.memory].map((f) => vi.mocked(f).mock.calls.length);
    pageComes(9);
    followAthena()();
    expect(asks().every((n) => n > 0)).toBe(true);
    await waitFor(() => expect(useAthena.getState().kept.data && useAthena.getState().sums.data && useAthena.getState().facts.data && useAthena.getState().pages.data).toBeTruthy());
    const before = asks();
    const stop = followAthena();
    expect(asks()).toEqual(before);
    pageComes(0);
    expect(asks().every((n, i) => n > before[i]!)).toBe(true);
    stop();
    await read();
  });

  it("is one reading of the day, on the first visit and on every one after", async () => {
    await open("#athena/days/2026-12-28");
    const times = () => vi.mocked(api.conversationBetween).mock.calls.length;
    expect(times()).toBe(1);
    await act(async () => useMain.getState().navigate({ view: "athena" }));
    await act(async () => useMain.getState().navigate({ view: "home" }));
    await act(async () => useMain.getState().navigate({ view: "athena", in: "days", id: "2026-12-28" }));
    await waitFor(() => expect(document.querySelector(".lm-ath-day")).toBeTruthy());
    await read();
    expect(times()).toBe(2);
  });

  it("is not the settings for two hours, which come with her pages and say when a day ends", async () => {
    vi.mocked(api.journal).mockImplementation(async () => ({ days: life.pages, more: false, hours: { hour: 10, starts: 0 } }));
    await open("#athena/days/2026-12-28");
    expect(api.usageSettings).not.toHaveBeenCalled();
    const until = new Date(2026, 11, 28, 10).toISOString();
    await waitFor(() => expect(vi.mocked(api.conversationBetween).mock.calls).toContainEqual([at(27, 10), until]));
  });

  it("is only the last days once a minute, and the ones before them stay", async () => {
    life.did.push(...Array.from({ length: 20 }, (_, i) => did(`old${i}`, { at: at(28 - i) })));
    const every = vi.spyOn(window, "setInterval");
    await open("#athena/days/2026-12-28");
    const had = useAthena.getState().sums.data!;
    expect(had.rows.length).toBe(20);
    vi.mocked(api.aloneDays).mockClear();
    life.did.push(did("new"));
    await act(async () => every.mock.calls.filter(([, ms]) => ms === 60_000).forEach(([minute]) => (minute as () => void)()));
    expect(vi.mocked(api.aloneDays).mock.calls).toEqual([[undefined, 14]]);
    const now = useAthena.getState().sums.data!;
    expect(now.rows.length).toBe(20);
    expect(now.rows[0]).not.toEqual(had.rows[0]);
    expect(now.rows.slice(1).every((row, i) => row === had.rows[i + 1])).toBe(true);
  });

  it("is each list once after something was done, also when the daemon's word of it was here first", async () => {
    vi.mocked(api.holdMemory).mockImplementation(async (_ref, id) => {
      life.kept = life.kept.map((m) => (m.id === id ? { ...m, always: true } : m));
      vi.mocked(subscribe).mock.calls.forEach(([on]) => on({ type: "memory_changed", space_id: CORE } as never));
      return {} as never;
    });
    await open("#athena/you");
    await click(button("The deposit worries you."));
    await waitFor(() => expect(button("Hold to it always")).toBeTruthy());
    vi.mocked(api.memory).mockClear();
    vi.mocked(api.forgotten).mockClear();
    vi.mocked(api.journal).mockClear();
    await click(button("Hold to it always"));
    await heard();
    expect(screen.queryByText("The deposit worries you.")).toBeNull();
    expect(vi.mocked(api.memory).mock.calls.map(([ref, kind, limit]) => `${ref} ${kind} ${limit}`).filter((c) => c.includes("fact")).sort()).toEqual([
      `${CORE} fact 1`, // the shell's own, for its counts
      `${CORE} fact 200`,
      `${CORE} fact 40`,
      `${CORE} fact 60`,
    ]);
    expect(api.forgotten).toHaveBeenCalledTimes(1);
    expect(api.journal).toHaveBeenCalledTimes(1);
  });
});

describe("an answer that says the same", () => {
  it("changes nothing that is drawn, and one that says something else only that", async () => {
    await open("#athena/days/2026-12-28");
    const [all, day] = [useAthena.getState(), useDays.getState()["2026-12-28"]!];
    const reads = vi.mocked(api.alone).mock.calls.length;
    await tells({ type: "journal_changed" });
    await heard();
    expect(vi.mocked(api.alone).mock.calls.length).toBe(reads + 1);
    expect(useAthena.getState()).toBe(all);
    expect(useDays.getState()["2026-12-28"]).toBe(day);
    life.did[0]!.what = "Found three flats";
    await tells({ type: "journal_changed" });
    await heard();
    const now = useDays.getState()["2026-12-28"]!;
    expect(now.did.data!.items[0]!.what).toBe("Found three flats");
    expect(now.did.data!.items[1]).toBe(day.did.data!.items[1]);
    expect(now.talk).toBe(day.talk);
  });

  it("is read again after one that failed, and the page says so no longer", async () => {
    await open("#athena/days/2026-12-28");
    vi.mocked(api.alone).mockRejectedValueOnce(new Error("The list is broken."));
    await tells({ type: "journal_changed" });
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    await tells({ type: "journal_changed" });
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(document.querySelector(`[data-space="${site.id}"]`)).toBeTruthy();
  });
});

describe("what is said of now", () => {
  it("moves on by itself, and is drawn anew only when it says something else", () => {
    vi.useRealTimers();
    vi.useFakeTimers({ now: 0 });
    let drawn = 0;
    const { result } = renderHook(() => (drawn++, useStill(() => `${Math.floor(Date.now() / 60_000)} minutes`)));
    act(() => void vi.advanceTimersByTime(30_000));
    expect([result.current, drawn]).toEqual(["0 minutes", 1]);
    act(() => void vi.advanceTimersByTime(30_000));
    expect([result.current, drawn]).toEqual(["1 minutes", 2]);
  });
});
