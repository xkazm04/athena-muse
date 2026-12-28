import { describe, expect, it } from "vitest";
import type { LedgerRow, UsageSetting } from "../../../lib/contract";
import { across, gpt, HERE, inHours, key, local, plan, session, there, week } from "../../around/testing/around";
import { NOW } from "../../home/testing/homes";
import { hillOf, soft, thinned } from "./hill";
import { axisOf, limitFor, marksOf, namedOf } from "./lanes";
import { accountOf, amount, apart, between, callsOf, computersOf, DAY, endOf, headOf, HOUR, leftOf, monthSpan, monthsOf, otherOf, sourceOf, spansOf, stepped, tally, unusedOf, usedAt } from "./model";
import { drawVessel, levelAt, radiusAt, shapeOf, strands } from "./shapes";

const other = (over = {}) => plan({ id: "plan:claude_code:acc_studio", name: "Studio", on: [HERE], ...over });
const row = (over: Partial<LedgerRow> = {}): LedgerRow => ({ id: 1, ts: inHours(-1), surface: "chat", space_id: "a", engine: "claude_code", model: "m", cost_estimated: true, latency_ms: 1, ok: true, ...over }) as LedgerRow;

describe("what is left", () => {
  it("is of the limit that ends first, of the budget, and not known where nothing was read", () => {
    expect(leftOf(plan(), NOW)).toBeCloseTo(0.38);
    expect(leftOf(key(), NOW)).toBeCloseTo(0.43);
    expect(leftOf(key({}, { budget_usd: undefined, used_pct: undefined }), NOW)).toBeNull();
    expect(leftOf(plan({ state: "signed_out", windows: [], first: undefined, room: "unknown" }), NOW)).toBeNull();
  });

  it("knows an account and what may be asked of its history only for the ways of this computer", () => {
    expect(accountOf(plan())).toBe("acc_default");
    expect(accountOf(key())).toBeNull();
    expect(sourceOf(gpt())).toBe("plan:codex");
    expect(sourceOf(plan({ id: "dev_studio/plan:codex" }))).toBeNull();
    expect(sourceOf(key())).toBeNull();
  });
});

describe("the one thing that matters", () => {
  const head = (...ways: Parameters<typeof across>[0]) => headOf(across(ways), NOW);
  it("is that we can go on, or that there is nothing to go on with", () => {
    expect(head().kind).toBe("none");
    expect(head(plan({ on: [HERE] }))).toMatchObject({ kind: "idle", act: { do: "engine" } });
    expect(head(plan())).toMatchObject({ kind: "ok" });
    expect(head(plan()).act).toBeUndefined();
    expect(head(local({ on: [{ ...HERE, in_use: true }] })).kind).toBe("free");
    expect(head(key({ on: [{ ...HERE, in_use: true }] }, { budget_usd: undefined })).kind).toBe("open");
  });

  it("offers the other account of the same program first, and only one that has room", () => {
    const out = plan({ room: "out" });
    expect(head(out, other())).toMatchObject({ kind: "out", act: { do: "switch", account: "acc_studio" } });
    expect(head(out, other({ room: "low" }))).toMatchObject({ kind: "out", act: { do: "engine" } });
    expect(head(out, key())).toMatchObject({ act: { do: "engine" }, other: { id: "key:anthropic" } });
    expect(otherOf(out, [out, key(), other()], NOW)?.id).toBe("plan:claude_code:acc_studio");
  });

  it("says what runs low on another computer when all is well here", () => {
    expect(head(plan(), gpt()).elsewhere).toMatchObject({ way: { id: "plan:codex" }, on: { name: "Laptop" } });
    expect(head(plan(), gpt({ on: [there("Laptop", { in_use: true, online: false })] })).elsewhere).toBeUndefined();
  });

  it("asks to sign in where a login ended", () => {
    expect(head(plan({ state: "signed_out", room: "unknown", windows: [], first: undefined }))).toMatchObject({ kind: "unknown", act: { do: "sign_in", account: "acc_default" } });
  });
});

it("tells of a week that would be left over, and never of a session", () => {
  const much = plan({ windows: [session({ unused_pct: 90 }), week({ unused_pct: 45 })] });
  expect(unusedOf([much, gpt()], 30, NOW)).toMatchObject([{ share: 0.45 }]);
  expect(unusedOf([much], 50, NOW)).toEqual([]);
  // an older reading still leads somewhere, until its week is over
  const old = { ...much, state: "stale" as const, room: "unknown" as const };
  expect(unusedOf([old], 30, NOW)).toMatchObject([{ share: 0.45 }]);
  expect(unusedOf([old], 30, Date.parse(week().resets_at!))).toEqual([]);
  expect(unusedOf([{ ...much, state: "signed_out" }], 30, NOW)).toEqual([]);
});

describe("how a limit was used", () => {
  const reset = Date.parse(week().resets_at!);
  const read = (at: number, used_pct: number, to = reset) => ({ at: new Date(at).toISOString(), used_pct, resets_at: new Date(to).toISOString() });

  it("is one window after another, told apart by their reset", () => {
    const spans = spansOf(week(), [read(reset - 8 * DAY, 90, reset - 7 * DAY), read(reset - 6 * DAY, 10), read(reset - 5 * DAY, 20, reset + 40_000)], NOW);
    expect(spans.map((s) => [s.now, s.read.length])).toEqual([
      [false, 1],
      [true, 3],
    ]);
    expect(endOf(spans[0]!)).toBe(0.9);
    expect(endOf(spans[1]!)).toBeNull();
  });

  it("does not take a reading from the middle for the end", () => {
    expect(endOf(spansOf(week({ state: "unreadable" as never }), [read(reset - 11 * DAY, 30, reset - 7 * DAY)], NOW)[0]!)).toBeNull();
  });

  it("leads to where it is full, or to what will be left", () => {
    const full = spansOf(week({ run_out_at: new Date(reset - DAY).toISOString() }), [], NOW)[0]!;
    expect(full.full).toBe(reset - DAY);
    expect(full.ahead.map((p) => p.used)).toEqual([1, 1]);
    const calm = spansOf(week({ unused_pct: 20 }), [], NOW)[0]!;
    expect(calm).toMatchObject({ full: null, ahead: [{ at: reset, used: 0.8 }] });
    expect(usedAt([calm], reset)).toMatchObject({ used: 0.8, est: true });
    expect(usedAt([calm], calm.from)).toMatchObject({ used: 0, est: false });
    expect(usedAt([calm], reset + 1)).toBeNull();
  });

  it("follows the calls of a key only when they come to what the daemon says", () => {
    const at = Date.parse("2026-12-10T10:00:00Z");
    expect(monthSpan(key(), [{ at, usd: 11.4 }], NOW)!.read).toHaveLength(2);
    expect(monthSpan(key(), [{ at, usd: 3 }], NOW)!.read).toHaveLength(1);
    expect(monthSpan(key({}, { budget_usd: undefined }), null, NOW)).toBeNull();
    const over = monthSpan(key({}, { forecast_usd: 30 }), null, NOW)!;
    expect(over.full).toBeGreaterThan(NOW);
    expect(over.full).toBeLessThan(over.to);
  });
});

describe("where it went", () => {
  it("keeps billed, plan and calls apart", () => {
    const m = { calls: 7, cost_usd: 2, plan_usd: 30 };
    expect([amount(m, "billed"), amount(m, "plan"), amount(m, "calls"), amount(undefined, "calls")]).toEqual([2, 30, 7, 0]);
  });

  it("begins with the first month that had a call, and shows a year at least where it is asked to", () => {
    const m = (month: string) => ({ month, calls: 1, cost_usd: 1, cost_estimated: true });
    expect(monthsOf([m("2026-12"), m("2026-09")], NOW, 24).map((x) => [x.month, x.calls])).toEqual([["2026-09", 1], ["2026-10", 0], ["2026-11", 0], ["2026-12", 1]]);
    expect(monthsOf([], NOW, 24, 12)).toHaveLength(12);
    expect(monthsOf([m("2020-01")], NOW, 24)).toHaveLength(24);
  });

  it("says when two accounts share the calls of one program", () => {
    const rows = [row(), row({ id: 2, engine: "codex" })];
    expect(callsOf(plan(), [plan(), other()], rows)).toMatchObject({ shared: true, rows: [{ id: 1 }] });
    expect(callsOf(plan(), [plan(), gpt()], rows).shared).toBe(false);
    expect(tally([row(), row(), row({ space_id: "b" })], (r) => r.space_id).map((x) => [x.key, x.calls])).toEqual([["a", 2], ["b", 1]]);
  });
});

describe("the computers", () => {
  it("are this one first, and one that is off last", () => {
    const all = computersOf(across([plan(), gpt()], [there("Attic PC", { online: false }), there("Old PC")]), "");
    expect(all.map((c) => [c.name, c.online, c.silent, c.uses.length])).toEqual([["Desk", true, false, 1], ["Laptop", true, false, 1], ["Old PC", true, true, 0], ["Attic PC", false, true, 0]]);
  });

  it("stand apart and inside, each as near as it can be to where it wants to be", () => {
    const xs = apart([100, 100, 900], 200, 100, 900);
    expect(xs).toEqual([100, 300, 900]);
    expect(apart([500, 500, 500], 400, 0, 600)).toEqual([0, 300, 600]);
    expect(apart([], 10, 0, 1)).toEqual([]);
  });

  it("that use nothing stand where there is most room", () => {
    expect(between([200, 900, 1700], 1, 180, 1740)).toEqual([1300]);
    expect(between([500], 2, 0, 1000)).toEqual([0, 1000]);
    expect(between([], 1, 0, 100)).toEqual([50]);
  });
});

it("steps a setting inside its range", () => {
  const s = { key: "hold_at_pct", label: "", kind: "number", value: 95, min: 50, max: 100, unit: "percent" } as UsageSetting;
  expect(stepped(s, 1)).toBe(100);
  expect(stepped({ ...s, value: 100 }, 1)).toBe(100);
  expect(stepped({ ...s, value: 50 }, -1)).toBe(50);
});

describe("a vessel", () => {
  it("has the shape of its kind", () => {
    expect([plan(), key(), key({}, { budget_usd: undefined }), local()].map(shapeOf)).toEqual(["jar", "glass", "open", "spring"]);
  });

  it("is as full as there is left: half of what it holds, and not half of its height", () => {
    const y = levelAt("jar", 0.5);
    let [under, all] = [0, 0];
    for (let i = 0; i < 1000; i++) {
      const t = (i + 0.5) / 1000;
      const area = radiusAt("jar", t) ** 2;
      all += area;
      if (t < (levelAt("jar", 0) - y) / (levelAt("jar", 0) - levelAt("jar", 1))) under += area;
    }
    expect(under / all).toBeCloseTo(0.5, 1);
  });

  it("says that it is empty, and that nothing is known, in different ways", () => {
    expect(drawVessel("jar", 0)).toMatchObject({ body: "", level: null });
    expect(drawVessel("jar", null).full).toBe("");
    expect(drawVessel("jar", 1).bare.length).toBeLessThan(drawVessel("jar", 0.5).bare.length);
    expect(drawVessel("glass", 0.4).marks.match(/M/g)).toHaveLength(9);
    expect(drawVessel("spring", null).full).not.toBe("");
  });

  it("lets its light arrive at one point", () => {
    const ends = strands(0, 0, 100, 80).map((d) => Number(d.split(" ").at(-2)));
    expect(Math.max(...ends) - Math.min(...ends)).toBeLessThan(5);
  });
});

describe("a hill", () => {
  const scale = { x: (at: number) => (at - NOW) / HOUR, y: (used: number) => 100 - used * 100 };
  it("is dotted where nothing was read", () => {
    const span = { from: NOW, to: NOW + 100 * HOUR, read: [{ at: NOW + 60 * HOUR, used: 0.5 }], ahead: [{ at: NOW + 100 * HOUR, used: 0.7 }], full: null, now: true };
    const hill = hillOf(span, scale);
    expect(hill.unread).toBe("M0 100L60 50");
    expect(hill.ahead).toBe("M60 50L100 30");
    expect(hillOf({ ...span, read: [] }, scale).body).toBe("");
  });

  it("keeps both of its ends when points are left out", () => {
    const p = Array.from({ length: 50 }, (_, i) => [i, i] as const);
    expect(thinned(p)[0]).toEqual([0, 0]);
    expect(thinned(p).at(-1)).toEqual([49, 49]);
    expect(soft([])).toBe("");
  });
});

describe("the axis of time", () => {
  const axis = axisOf("week", NOW, 70, 720, 940);
  it("has now where she stands, and a week before her", () => {
    expect(axis.x(NOW)).toBe(720);
    expect(axis.x(NOW + 7 * DAY)).toBeLessThan(940);
    expect(axis.x(NOW - 400 * DAY)).toBe(70);
  });

  it("marks where days begin, and names no more of them than have room", () => {
    const marks = marksOf("week", axis);
    expect(marks.every((at) => new Date(at).getHours() === 0)).toBe(true);
    expect(namedOf("week", axis).every((at) => new Date(at).getDay() === 1)).toBe(true);
    expect(namedOf("week", axisOf("week", NOW, 0, 1000, 2000)).length).toBe(marksOf("week", axisOf("week", NOW, 0, 1000, 2000)).length);
  });

  it("shows the shortest limit over a day and the longest over a week, and one that ran out over both", () => {
    expect([limitFor(plan(), "day")?.id, limitFor(plan(), "week")?.id]).toEqual(["session", "week"]);
    expect(limitFor(plan({ room: "out" }), "day")?.id).toBe("week");
    expect(limitFor(local(), "day")).toBeUndefined();
  });
});
