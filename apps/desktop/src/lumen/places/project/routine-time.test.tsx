// A routine's last run is worded as time past (a real walk: "in 1 minute · ran" right after a run). The
// window's clock for these rows ticks once a minute and the daemon's may run ahead, so a run that just
// ended can stamp after the row's `now`: it reads "just now", never a future time beside "ran".
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangeItem, Routine, SinceAnswer } from "../../../lib/contract";
import * as api from "../../../lib/api";
import { resetMain } from "../../../main/store";
import { setLocale } from "../../locale/t";
import { SinceStrip } from "../../standing/SinceStrip";
import { since } from "../load";
import routinesFixture from "./routines.fixture.json";
import { RoutineRow } from "./Routines";

vi.mock("../../../lib/api");

const ROUTINES = (routinesFixture as unknown as { routines: { routines: Routine[] } }).routines.routines;
const stats = ROUTINES.find((r) => r.kind === "stats")!;
const NOW = new Date("2026-11-01T16:24:25Z");
const plus = (s: number) => new Date(NOW.getTime() + s * 1000).toISOString();

function lastLine(endedAt: string): string {
  const routine: Routine = { ...stats, last_run: { ...stats.last_run!, started: endedAt, ended: endedAt } };
  const { container } = render(
    <ul>
      <RoutineRow routine={routine} now={NOW} />
    </ul>,
  );
  const text = container.querySelector(".lm-pl-routine__last p")!.textContent ?? "";
  cleanup();
  return text;
}

beforeEach(() => {
  setLocale("en");
  resetMain();
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.useRealTimers();
  setLocale("en");
});

describe("a routine's last run, in time past", () => {
  it("says just now for a run that ended after the row's minute tick, or by a clock running ahead", () => {
    // ended 40 s after the tick: the row has not ticked yet
    expect(lastLine(plus(40))).toMatch(/^just now · ran: /);
    // the daemon's clock two minutes ahead of the window's
    expect(lastLine(plus(120))).toMatch(/^just now · ran: /);
    // under a minute ago is just now too, so it does not turn into "this minute" at the next tick
    expect(lastLine(plus(-20))).toMatch(/^just now · ran: /);
    expect(lastLine(plus(-12 * 60))).toMatch(/^12 minutes ago · ran: /);
    expect(lastLine(plus(40))).not.toMatch(/\bin \d/);
  });

  it("words the same in Arabic, and a schedule's change since the person last looked too", async () => {
    setLocale("ar");
    expect(since(plus(40), NOW)).toBe("قبل لحظات");
    setLocale("en");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const change: ChangeItem = { at: plus(30), kind: "run", title: "Prices" };
    const answer: SinceAnswer = { at: change.at, changes: [change] };
    vi.mocked(api.spaceRoutines).mockResolvedValue([]);
    vi.mocked(api.changesSince).mockResolvedValue(answer);
    const { findByText } = render(<SinceStrip spaceId={stats.space_id} />);
    expect((await findByText("Prices")).closest("li")!.querySelector("time")!.textContent).toBe("just now");
  });
});
