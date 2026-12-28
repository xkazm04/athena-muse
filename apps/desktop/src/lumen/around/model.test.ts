// Which ways stand in the bar, what a line shows, and who is there.
import { describe, expect, it } from "vitest";
import { NOW } from "../home/testing/homes";
import { budgetOf, isOn, lineOf, oldestOf, othersOf, reachable, shareOf, toSee, unusedOf, usedOn } from "./model";
import { devices, gpt, HERE, inHours, key, local, pc, phone, plan, session, there, week } from "./testing/around";

const ids = (ways: { id: string }[]) => ways.map((w) => w.id);
const claude = plan();
const spare = plan({ id: "plan:claude_code:acc_2", on: [HERE], name: "Studio" });
const away = plan({ id: "dev_attic/plan", on: [there("Attic PC", { online: false })] });

describe("the ways in the bar", () => {
  it("are those she can go now", () => {
    expect(ids(reachable([claude, away, local()]))).toEqual([claude.id, "dev_studio/local"]);
  });

  it("are, with less room, the one she goes here, what runs out, and what she goes elsewhere; each at its place", () => {
    const all = [spare, claude, key(), gpt({ on: [HERE] }), local()];
    expect(ids(toSee(all, 1))).toEqual([claude.id]);
    expect(ids(toSee(all, 2))).toEqual([claude.id, "plan:codex"]);
    expect(ids(toSee(all, 3))).toEqual([claude.id, "plan:codex", "dev_studio/local"]);
    expect(ids(toSee(all, 4))).toEqual([spare.id, claude.id, "plan:codex", "dev_studio/local"]);
    expect(toSee(all, Infinity)).toEqual(all);
  });

  it("leave named what nobody goes", () => {
    expect(unusedOf([])).toHaveLength(7);
    expect(unusedOf([claude, key(), local()])).toEqual(["openai.plan", "openai.key", "meta.plan", "meta.key"]);
  });
});

describe("a line", () => {
  it("is what is used, with the time that is gone", () => {
    expect(shareOf(week())).toEqual({ used: 0.62, gone: 0.74, ends: null });
    expect(shareOf(week({ used_pct: 130, elapsed_pct: undefined }))).toEqual({ used: 1, gone: null, ends: null });
  });

  it("has a second notch where she runs out before it starts again, and only then", () => {
    const [limit] = gpt().windows; // two days before the end of seven
    expect(shareOf(limit!)?.ends).toBeCloseTo(5 / 7, 4);
    expect(shareOf(week({ run_out_at: inHours(400) }))?.ends).toBeNull();
    expect(shareOf(week({ run_out_at: inHours(4), length_s: undefined }))?.ends).toBeNull();
  });

  it("is none where nothing is known: no figure, or one from before it started again", () => {
    expect(shareOf(week({ used_pct: undefined }))).toBeNull();
    expect(shareOf(week({ state: "rolled" }))).toBeNull();
    expect(lineOf(plan({ first: undefined }), NOW)).toBeNull();
  });

  it("of a key is its budget, against the month as it is counted, in UTC", () => {
    expect(budgetOf(key(), Date.UTC(2026, 11, 16, 12))).toEqual({ used: 0.57, gone: 0.5, ends: null });
    expect(lineOf(key({}, { budget_usd: undefined, used_pct: undefined }), NOW)).toBeNull();
    expect(budgetOf(key(), Date.UTC(2027, 0, 9))?.gone).toBe(1);
  });

  it("of a way is the limit that ends her work first", () => {
    expect(lineOf(plan({ first: "session" }), NOW)?.used).toBe(0.21);
    expect(lineOf(local(), NOW)).toBeNull();
  });
});

it("all figures together are as old as the oldest that stands", () => {
  const old = gpt({ windows: [week({ read_at: inHours(-3) })] });
  expect(oldestOf([plan(), old, key()])).toBe(NOW - 3 * 3_600_000);
  expect(oldestOf([plan(), { ...old, state: "stale" }])).toBe(Date.parse(week().read_at));
  expect(oldestOf([plan({ windows: [session({ read_at: inHours(-2) }), week()] })])).toBe(Date.parse(week().read_at));
  expect(oldestOf([key()])).toBeNull();
});

describe("a device", () => {
  it("is on: a computer that answered, a phone whose page was open a moment ago", () => {
    expect(isOn(pc("Laptop"), NOW)).toBe(true);
    expect(isOn(pc("Laptop", { presence: "asleep" }), NOW)).toBe(false);
    expect(isOn(pc("Laptop", { link: { state: "stale", since: null, evidence: {} } }), NOW)).toBe(false);
    expect(isOn(phone("Phone"), NOW)).toBe(true);
    expect(isOn(phone("Phone"), NOW + 2 * 60_000)).toBe(false);
    expect(isOn(phone("Phone", { last_seen: null }), NOW)).toBe(false);
  });

  it("stands before those that are off, else by its name", () => {
    const view = devices(phone("Tablet", { last_seen: null }), pc("Studio PC"), pc("Attic PC", { presence: "unreachable" }), pc("Laptop"));
    expect(othersOf(view, NOW).map((p) => p.name)).toEqual(["Laptop", "Studio PC", "Attic PC", "Tablet"]);
    expect(othersOf(null, NOW)).toEqual([]);
  });

  it("has the ways its Athena goes", () => {
    const all = [plan(), gpt(), key(), local()];
    expect(ids(usedOn(all, undefined))).toEqual([plan().id]);
    expect(ids(usedOn(all, "dev_laptop"))).toEqual(["plan:codex"]);
  });
});
