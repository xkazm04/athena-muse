import { describe, expect, it } from "vitest";
import type { LedgerRow, UsageSetting } from "../../../lib/contract";
import { across, gpt, HERE, inHours, key, local, plan, session, there, week } from "../../around/testing/around";
import { NOW } from "../../home/testing/homes";
import { heightOf, hillOf, soft, thinned } from "./hill";
import { axisOf, highsOf, LEAST, limitFor, marksOf, namedOf, TWO_LINES } from "./lanes";
import { accountOf, accountsOf, amount, billOf, callsOf, DAY, endOf, halfOf, headOf, HOUR, idle, leftOf, monthSpan, monthsOf, otherOf, sourceOf, spansOf, stepped, tally, unusedOf, usedAt, wholeOf, withoutAccount } from "./model";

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

describe("the two halves", () => {
  const unused = key({ id: "key:meta", provider: "meta" }, { spent_usd: 0, held_usd: 0, forecast_usd: 0, budget_usd: undefined, used_pct: undefined });
  const [spent, near] = [key({ id: "key:openai" }, { spent_usd: 40 }), key({ id: "dev_x/key:openai", room: "low" })];
  const ids = (ways: { id: string }[]) => ways.map((w) => w.id);

  it("have no model that runs on a computer of theirs, only who works without an account", () => {
    const mine = local({ on: [there("Studio PC", { in_use: true }), there("Attic PC", { in_use: true, online: false })] });
    expect(accountsOf([plan(), mine, key()])).toHaveLength(2);
    expect(withoutAccount([plan(), mine]).map((o) => o.name)).toEqual(["Studio PC"]);
    expect(ids(halfOf([mine, key(), plan()], "plan", NOW))).toEqual([plan().id]);
  });

  it("begin with what needs the person, then what is in use, then the most used", () => {
    expect(ids(halfOf([unused, key(), spent, near], "key", NOW))).toEqual(["dev_x/key:openai", "key:openai", "key:anthropic", "key:meta"]);
    const signedOut = other({ id: "plan:claude_code:acc_b", state: "signed_out", room: "unknown", windows: [], first: undefined });
    expect(ids(halfOf([other({ windows: [week({ used_pct: 90 })] }), plan(), signedOut], "plan", NOW))).toEqual([signedOut.id, plan().id, other().id]);
    expect([idle(unused, NOW), idle(key(), NOW), idle(plan(), NOW)]).toEqual([true, false, false]);
  });

  it("come to one sum of money, and to none ahead where one key does not tell", () => {
    expect(billOf([key({}, { forecast_usd: 20 }), unused])).toEqual({ spent: 11.4, ahead: 20 });
    expect(billOf([key({}, { forecast_usd: undefined }), unused]).ahead).toBeNull();
    expect(billOf([])).toEqual({ spent: 0, ahead: 0 });
  });
});

describe("how high a lane is", () => {
  it("shares the room, gives words to what needs them and little to what is not used", () => {
    const [a, b, c] = highsOf(["needs", "calm", "idle"], 260, 1) as [number, number, number];
    expect(a).toBe(b);
    expect(c).toBeCloseTo(a * 0.6);
    const low = highsOf(["needs", "calm", "calm", "calm"], TWO_LINES + 3 * 30, 1);
    expect(low[0]).toBe(TWO_LINES);
    expect(low[1]).toBeCloseTo(30);
  });

  it("lets those wait that have no room, and always shows one", () => {
    expect(highsOf(Array.from({ length: 30 }, () => "calm" as const), LEAST * 10, 1)).toHaveLength(10);
    expect(highsOf(Array.from({ length: 30 }, () => "calm" as const), LEAST * 10, 2)).toHaveLength(5);
    expect(highsOf(["needs", "calm"], 5, 1)).toHaveLength(1);
    expect(highsOf([], 100, 1)).toEqual([]);
    expect(highsOf(["calm"], 4000, 1)[0]).toBeLessThan(200);
  });
});

describe("the one thing that matters", () => {
  const head = (...ways: Parameters<typeof across>[0]) => headOf(across(ways), NOW);
  it("is that we can go on, or that there is nothing to go on with", () => {
    expect(head().kind).toBe("none");
    expect(head(plan({ on: [HERE] }))).toMatchObject({ kind: "idle", act: { do: "engine" } });
    expect(head(plan())).toMatchObject({ kind: "ok" });
    expect(head(plan()).act).toBeUndefined();
    expect(head(local({ on: [{ ...HERE, in_use: true }] }), plan({ on: [HERE] })).kind).toBe("apart");
    expect(head(local({ on: [there()] })).kind).toBe("none");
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
    // without a budget the month stands against a little more than it comes to, so nothing ends it
    const open = key({}, { budget_usd: undefined, forecast_usd: 14.4 });
    expect(wholeOf(open)).toBeCloseTo(20);
    expect(monthSpan(open, null, NOW)).toMatchObject({ full: null, ahead: [{ used: 0.72 }] });
    const over = monthSpan(key({}, { forecast_usd: 30 }), null, NOW)!;
    expect(over.full).toBeGreaterThan(NOW);
    expect(over.full).toBeLessThan(over.to);
  });
});

describe("where it went", () => {
  it("keeps billed, plan and calls apart, and has none that no account paid for", () => {
    const m = { calls: 9, free_calls: 2, cost_usd: 2, plan_usd: 30 };
    expect([amount(m, "billed"), amount(m, "plan"), amount(m, "calls"), amount(undefined, "calls")]).toEqual([2, 30, 7, 0]);
  });

  it("begins with the first month that had a call, and shows a year at least where it is asked to", () => {
    const m = (month: string) => ({ month, calls: 1, cost_usd: 1, cost_estimated: true });
    expect(monthsOf([m("2026-12"), m("2026-09")], NOW, 24).map((x) => [x.month, x.calls])).toEqual([["2026-09", 1], ["2026-10", 0], ["2026-11", 0], ["2026-12", 1]]);
    expect(monthsOf([], NOW, 24, 12)).toHaveLength(12);
    expect(monthsOf([m("2020-01")], NOW, 24)).toHaveLength(24);
  });

  it("keeps the calls of two accounts apart, and guesses none that does not say", () => {
    const rows = [row({ account: "acc_default" }), row({ id: 2, account: "acc_studio" }), row({ id: 3 }), row({ id: 4, engine: "codex" })];
    expect(callsOf(plan(), rows)).toMatchObject({ unsaid: 1, rows: [{ id: 1 }] });
    expect(callsOf(gpt(), rows)).toMatchObject({ unsaid: 0, rows: [{ id: 4 }] });
    expect(callsOf(key({ on: [there()] }), rows)).toEqual({ rows: [], unsaid: 0 });
    expect(tally([row(), row(), row({ space_id: "b" })], (r) => r.space_id).map((x) => [x.key, x.calls])).toEqual([["a", 2], ["b", 1]]);
  });
});

it("steps a setting inside its range", () => {
  const s = { key: "hold_at_pct", label: "", kind: "number", value: 95, min: 50, max: 100, unit: "percent" } as UsageSetting;
  expect(stepped(s, 1)).toBe(100);
  expect(stepped({ ...s, value: 100 }, 1)).toBe(100);
  expect(stepped({ ...s, value: 50 }, -1)).toBe(50);
});

describe("a shape", () => {
  const scale = { x: (at: number) => (at - NOW) / HOUR, y: heightOf("key", 100, 100), floor: 100 };
  it("grows for a key, and sinks for a subscription to what is left", () => {
    expect([0, 0.25, 1].map(heightOf("key", 100, 100))).toEqual([100, 75, 0]);
    expect([0, 0.25, 1].map(heightOf("plan", 100, 100))).toEqual([0, 25, 100]);
    const span = { from: NOW, to: NOW + 100 * HOUR, read: [{ at: NOW + 5 * HOUR, used: 0.5 }], ahead: [], full: null, now: true };
    expect(hillOf(span, { ...scale, y: heightOf("plan", 100, 100) }).body).toBe("M0 0L5 50L5 100L0 100Z");
  });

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
    const short = axisOf("week", NOW, 500, 720, 940);
    const named = namedOf("week", short, 58);
    expect(named.some((at) => at < NOW - DAY) && named.some((at) => at > NOW + DAY)).toBe(true);
    for (let i = 1; i < named.length; i++) expect(short.x(named[i]!) - short.x(named[i - 1]!)).toBeGreaterThan(55);
    expect(namedOf("week", short, 110).length).toBeLessThan(named.length);
    const wide = axisOf("week", NOW, 0, 1000, 2000);
    expect(namedOf("week", wide, 58)).toEqual(marksOf("week", wide));
    expect(namedOf("day", axisOf("day", NOW, 500, 700, 900), 58).every((at) => new Date(at).getHours() % 12 === 0)).toBe(true);
  });

  it("shows the shortest limit over a day and the longest over a week, and one that ran out over both", () => {
    expect([limitFor(plan(), "day")?.id, limitFor(plan(), "week")?.id]).toEqual(["session", "week"]);
    expect(limitFor(plan({ room: "out" }), "day")?.id).toBe("week");
    expect(limitFor(local(), "day")).toBeUndefined();
  });
});
