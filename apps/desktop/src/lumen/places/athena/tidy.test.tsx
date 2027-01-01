// What she tidied in her memory by herself (ADR 0180), on Athena's page over a made-up daemon (testing/life.ts): one quiet
// line on its day, opened every line with where it was said and its way back, the whole day taken back in every place at
// once; and that she does it, at the foot of what she knows of the person.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { CORE, type TidiedLine } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { useMain } from "../../../main/store";
import { tidy } from "../../../testing/tidy";
import { dayAfter } from "./model";
import { begin, button, click, FLAT, flat, h2, life, open, read, tells } from "./testing/life";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));
vi.mock("../../shell/turn", async (real) => ({ ...(await real<object>()), runTurn: vi.fn() }));

const said = { id: "ep_9", line: "What do I cook? Ben is vegan since March.", created: "2026-12-20T10:00:00Z" };
type Kept = Omit<TidiedLine, "space_id">;
const LINES: Kept[] = [
  { id: "tidy_1", what: "kept", line: "Ben is vegan since March", said },
  { id: "tidy_2", what: "changed", was: "The dentist is on Tuesday", line: "The dentist is on Friday", said },
  { id: "tidy_3", what: "joined", was: "Ana does the taxes", line: "Ana, the accountant, does the taxes" },
];
const ENDED: Kept = { id: "tidy_4", what: "ended", line: "The gate code is with Petr", said };

beforeEach(() => {
  begin();
  life.tidied = { [CORE]: { on: true, days: [{ day: "2026-12-28", lines: LINES }] }, [FLAT]: { on: true, days: [{ day: "2026-12-28", lines: [ENDED] }] } };
});
tidy();

const line = () => button(/^I tidied my memory/);
const words = () => line().textContent!.replaceAll("\u00a0", " ");
const list = () => screen.getByRole("list", { name: "I tidied my memory" });
const undo = (of: string) => within(list()).getByRole("button", { name: `Take it back: ${of}` });

describe("on its day", () => {
  it("is one line in numbers, over core and the projects, after what was done, and opens to where each was said", async () => {
    await open("#athena/days/2026-12-28");
    await waitFor(line);
    expect(words()).toBe("I tidied my memory1 kept · 1 changed · 1 ended · 1 joined");
    expect([...document.querySelectorAll(".lm-ath-group__line")].pop()).toBe(line());
    expect(vi.mocked(api.tidiedDay).mock.calls).toEqual([["2026-12-28"]]);
    await click(line());
    const rows = within(list()).getAllByRole("listitem").map((l) => l.textContent);
    expect(rows[0]).toMatch(/^Ben is vegan since Marchkept · you said on .*: What do I cook\? Ben is vegan since March\./);
    expect(rows[1]).toMatch(/^The dentist is on FridayBefore: The dentist is on Tuesdaychanged/);
    expect(rows[2]).toMatch(/^Ana, the accountant, does the taxesTogether with: Ana does the taxesjoined/);
    expect(rows[3]).toMatch(/^The gate code is with Petrholds no more · Flat in Vinohrady · you said on/);
  });

  it("is told of any day by one reading, however long ago it was and however many projects there are", async () => {
    life.spaces = [...life.spaces, ...Array.from({ length: 40 }, (_, i) => ({ ...flat, id: `spc_${i}`, name: `Flat ${i}` }))];
    life.tidied[CORE]!.days = Array.from({ length: 30 }, (_, i) => ({ day: dayAfter("2026-12-28", -i), lines: LINES }));
    await open(`#athena/days/${dayAfter("2026-12-28", -25)}`);
    await waitFor(line);
    expect(words()).toBe("I tidied my memory1 kept · 1 changed · 1 joined");
    expect(vi.mocked(api.tidiedDay).mock.calls).toEqual([[dayAfter("2026-12-28", -25)]]);
    expect(api.tidied).not.toHaveBeenCalled();
  });

  it("is not there on another day, and a day with nothing else is not called empty", async () => {
    await open("#athena/days/2026-12-26");
    expect(screen.queryByRole("button", { name: /^I tidied/ })).toBeNull();
    cleanup();
    life.tidied[CORE]!.days = [{ day: "2026-12-10", lines: LINES }];
    await open("#athena/days/2026-12-10");
    await waitFor(line);
    expect(screen.queryByText("Nothing happened between us that day.")).toBeNull();
  });

  it("takes one line back and reads again, and says why when it cannot", async () => {
    vi.mocked(api.undoTidied).mockResolvedValue({ undone: 1, stayed: 0 });
    await open("#athena/days/2026-12-28");
    await waitFor(line);
    await click(line());
    const facts = vi.mocked(api.memory).mock.calls.length;
    life.tidied[CORE]!.days = [{ day: "2026-12-28", lines: [{ ...LINES[0]!, undone: true }, ...LINES.slice(1)] }];
    await click(undo("Ben is vegan since March"));
    expect(api.undoTidied).toHaveBeenCalledWith(CORE, "tidy_1");
    expect(vi.mocked(api.memory).mock.calls.length).toBeGreaterThan(facts);
    await waitFor(() => expect(within(list()).queryByRole("button", { name: /Ben is vegan/ })).toBeNull());
    expect(screen.getByRole("status").textContent).toBe("Taken back.");
    expect(document.activeElement).toBe(within(list()).getAllByRole("listitem")[0]);
    vi.mocked(api.undoTidied).mockRejectedValue(new DaemonError(409, "bad_request", "This changed since she kept it"));
    await click(undo("The gate code is with Petr"));
    expect(api.undoTidied).toHaveBeenLastCalledWith(FLAT, "tidy_4");
    expect(screen.getByRole("status").textContent).toContain("This changed since");
    expect(undo("The gate code is with Petr")).toBeTruthy();
  });

  it("takes the whole day back in every place, and says what changed since", async () => {
    vi.mocked(api.undoTidiedDay).mockImplementation(async (ref) => {
      life.tidied[ref]!.days = life.tidied[ref]!.days.map((d) => ({ ...d, lines: d.lines.map((l) => ({ ...l, undone: true as const })) }));
      return { undone: 1, stayed: ref === CORE ? 1 : 0 };
    });
    await open("#athena/days/2026-12-28");
    await waitFor(line);
    await click(line());
    await click(button("Take back all of it"));
    expect(vi.mocked(api.undoTidiedDay).mock.calls).toEqual([[CORE, "2026-12-28"], [FLAT, "2026-12-28"]]);
    expect(screen.getByRole("status").textContent).toBe("Taken back. 1 line changed since, so it stays as it is.");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Take back all of it" })).toBeNull());
    // what holds no more is struck out: what was kept, and no longer what had ended
    expect([...list().querySelectorAll("del")].map((d) => d.textContent)).toEqual(["Ben is vegan since March", "The dentist is on Friday"]);
    await click(line());
    expect(words()).toBe("I tidied my memoryall of it taken back");
  });

  it("comes while the day is open, by the word of the daemon", async () => {
    life.tidied = {};
    await open("#athena/days/2026-12-28");
    expect(screen.queryByRole("button", { name: /^I tidied/ })).toBeNull();
    life.tidied = { [CORE]: { on: true, days: [{ day: "2026-12-28", lines: LINES }] } };
    vi.mocked(api.tidiedDay).mockClear();
    await tells({ type: "memory_changed", space_id: "" });
    await waitFor(line);
    expect(api.tidiedDay).toHaveBeenCalledTimes(1);
  });

  it("says when it could not be read, and reads it again", async () => {
    vi.mocked(api.tidiedDay).mockRejectedValueOnce(new DaemonError(500, "bad_request", "The memory did not answer."));
    await open("#athena/days/2026-12-28");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("The memory did not answer."));
    expect(screen.queryByRole("button", { name: /^I tidied/ })).toBeNull();
    await click(button("Try again"));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(words()).toContain("1 kept");
  });
});

describe("that she does it", () => {
  const more = () => click(button("What I let go and tidied"));
  const real = { engine: { simulated: false } as never };
  it("is said at the foot of what she knows, with how far the older talk is read, and leads to the last of it, open", async () => {
    life.tidied[CORE]!.older = { read: 40, of: 200 };
    life.tidied[FLAT]!.older = { read: 8, of: 100 };
    await open("#athena/you", real);
    await more();
    await waitFor(() => screen.getByText(/^Once a day, when you have been away/));
    expect(screen.getByText(/48 of 300 so far/)).toBeTruthy();
    await click(button(/^What I tidied last/));
    await read();
    expect(h2()).toBe("Monday, December 28");
    await waitFor(list);
    await waitFor(() => expect(document.activeElement).toBe(line()));
  });

  it("says that it is switched off, and leads to the switch; and that a simulated engine does none of it", async () => {
    life.tidied = { [CORE]: { on: false, days: [] } };
    await open("#athena/you", real);
    await more();
    await waitFor(() => screen.getByText(/switched off/));
    await act(async () => void fireEvent.click(button("Switch it on in Settings")));
    expect(useMain.getState().route).toEqual({ view: "settings", item: "data" });
    cleanup();
    begin();
    await open("#athena/you", { engine: { simulated: true } as never });
    await more();
    await waitFor(() => screen.getByText(/With a simulated engine I leave it as it is/));
  });

  it("is nowhere on her portrait", async () => {
    await open("#athena");
    expect(document.querySelector(".lm-ath")!.textContent).not.toMatch(/tid/i);
    expect(api.tidied).not.toHaveBeenCalled();
  });
});
