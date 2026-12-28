import { describe, expect, it } from "vitest";
import type { AloneItem, MemoryRow } from "../../../lib/contract";
import { beginningOf, came, dayAfter, dayKey, daysBetween, daysOf, found, isGoing, joined, lastCame, layRows, leavesOf, lineOf, matters, needsEye, outcomesOf, PAGE_HOURS, pageDayOf, paragraphsOf, spanOf, wholeFrom } from "./model";

const NOW = new Date(2026, 11, 28, 18).getTime();
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour).toISOString();
const item = (over: Partial<AloneItem> = {}): AloneItem => ({ id: "a", kind: "schedule", at: at(28), what: "Looked", outcome: "ok", ...over });
const fact = (over: Partial<MemoryRow> = {}): MemoryRow => ({ id: "m", space_id: "core", kind: "fact", line: "You read contracts from the last page.", created: at(27), ...over }) as MemoryRow;

describe("days", () => {
  it("are those of the person's own calendar, over a change of the clocks too", () => {
    expect(dayKey(NOW)).toBe("2026-12-28");
    expect(dayAfter("2026-03-28", 1)).toBe("2026-03-29");
    expect(dayAfter("2026-03-29", 1)).toBe("2026-03-30");
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
  });

  it("hold the page, what she did and what she learned; what was let go is told on the day it went", () => {
    const days = daysOf(
      {
        pages: [{ day: "2026-12-27", page: "A quiet day.", at: at(27, 19), projects: [] }],
        did: [item({ at: at(27) })],
        facts: [fact(), fact({ id: "always", always: true, created: at(20) })],
        gone: [{ id: "g", line: "Two balconies.", deleted: at(28, 9) } as never],
      },
      NOW,
    );
    expect([...days.keys()].sort()).toEqual(["2026-12-20", "2026-12-27", "2026-12-28"]);
    expect(days.get("2026-12-27")).toMatchObject({ page: { page: "A quiet day." }, did: [{ id: "a" }], learned: [{ how: "kept" }] });
    expect(days.get("2026-12-20")!.learned[0]!.how).toBe("agreed");
    expect(days.get("2026-12-28")!.learned[0]!.how).toBe("gone");
    expect(leavesOf(days, "2026-12-28")).toEqual(["2026-12-27", "2026-12-28"]);
  });

  it("tell a fact she kept once, where it can be put right; one of a project stays with what she did", () => {
    const mine = item({ id: "m", kind: "memory", undo: { space_id: "core", mem_id: "m" } });
    const project = item({ id: "p", kind: "memory", undo: { space_id: "spc_1", mem_id: "p" } });
    const days = daysOf({ pages: [], did: [mine, project], facts: [fact({ created: at(28) })], gone: [] }, NOW);
    expect(days.get("2026-12-28")!.did.map((i) => i.id)).toEqual(["p"]);
    expect(lastCame(days)?.key).toBe("2026-12-28");
    expect(lastCame(daysOf({ pages: [], did: [mine], facts: [fact({ created: at(28) })], gone: [] }, NOW))).toBeNull();
  });
});

describe("what she did", () => {
  const going = item({ id: "going", kind: "run", outcome: "unknown" });
  it("puts what waits first, a night's work before a look, and what found nothing last", () => {
    const all = [item({ id: "nothing", outcome: "nothing" }), item({ id: "look" }), item({ id: "failed", outcome: "failed" }), item({ id: "run", kind: "run" }), item({ id: "waits", outcome: "waiting" })];
    expect(matters(all).map((i) => i.id)).toEqual(["waits", "run", "look", "failed", "nothing"]);
    expect(came(all)).toHaveLength(4);
  });

  it("does not take a night's work that goes on for one nobody knows the end of", () => {
    expect(isGoing(going)).toBe(true);
    expect(needsEye(going)).toBe(false);
    expect(needsEye(item({ kind: "action", outcome: "unknown" }))).toBe(true);
    expect(outcomesOf([going])).toMatchObject({ ok: 1, unknown: 0 });
  });

  it("is known whole only from the day after the oldest that was read, while there is more", () => {
    expect(wholeFrom(null, "2026-12-28")).toBe("2026-12-29");
    expect(wholeFrom({ rows: [item({ at: at(21) })], more: true }, "2026-12-28")).toBe("2026-12-22");
    expect(wholeFrom({ rows: [item({ at: at(21) })], more: false }, "2026-12-28")).toBe("");
  });

  it("joins a newer reading with the older pages, without what is gone from it", () => {
    const row = (id: string, day: number) => ({ id, at: at(day) });
    const join = (whole: boolean) => joined([row("c", 28), row("b", 27)], [row("x", 28), row("b", 27), row("a", 20)], (r) => r.id, (r) => r.at, whole).map((r) => r.id);
    expect(join(false)).toEqual(["c", "b", "a"]);
    expect(join(true)).toEqual(["c", "b"]);
  });
});

describe("words", () => {
  it("are cut into paragraphs, and begin with their first sentence", () => {
    expect(paragraphsOf("One.\n\n\nTwo.\n")).toEqual(["One.", "Two."]);
    expect(beginningOf("It cost 2.5 euros. I said nothing.")).toBe("It cost 2.5 euros.");
    expect(beginningOf("No end")).toBe("No end");
    expect(beginningOf("هل نجح ذلك؟ لا أعرف.")).toBe("هل نجح ذلك؟");
  });

  it("are found by every word of a search, among those there were before too", () => {
    const all = [fact(), fact({ id: "n", line: "Petr eats no fish.", was: { line: "Petr eats everything." } as never })];
    expect(found(all, "petr every").map((f) => f.id)).toEqual(["n"]);
    expect(found(all, "  ")).toHaveLength(2);
  });
});

describe("the day of a page", () => {
  const local = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

  it("goes from the hour of the page before to its own", () => {
    expect(spanOf("2026-12-27", PAGE_HOURS)).toEqual({ from: local(26, 21), to: local(27, 21) });
    expect(pageDayOf(local(26, 20, 59), PAGE_HOURS)).toBe("2026-12-26");
    expect(pageDayOf(local(26, 21), PAGE_HOURS)).toBe("2026-12-27");
    expect(pageDayOf(local(27, 2), PAGE_HOURS)).toBe("2026-12-27");
  });

  it("follows the hour the person chose, one after midnight too", () => {
    const late = { hour: 1, starts: 8 };
    expect(spanOf("2026-12-27", late)).toEqual({ from: local(27, 1), to: local(28, 1) });
    expect(pageDayOf(local(28, 0, 30), late)).toBe("2026-12-27");
    expect(pageDayOf(local(28, 1), late)).toBe("2026-12-28");
  });

  it("holds what it tells, and keeps for tomorrow what came after today's hour", () => {
    const told = { pages: [], did: [item({ id: "late", at: at(28, 22) }), item({ id: "eve", at: at(27, 22) }), item({ id: "noon", at: at(27, 12) })], facts: [fact({ created: at(28, 22) })], gone: [] };
    const now = local(28, 23);
    const of = (t: number) => pageDayOf(t, PAGE_HOURS);
    const days = daysOf(told, now, of);
    expect(days.get("2026-12-27")!.did.map((i) => i.id)).toEqual(["noon"]);
    expect(days.get("2026-12-28")!.did.map((i) => i.id)).toEqual(["eve"]);
    expect(days.get("2026-12-28")!.later).toMatchObject({ did: [{ id: "late" }], learned: [{ how: "kept" }] });
    expect([...days.keys()].some((k) => k > "2026-12-28")).toBe(false);
    expect(daysOf(told, now).get("2026-12-27")!.did.map((i) => i.id)).toEqual(["eve", "noon"]);
    // the evening before was not read to its end yet
    expect(wholeFrom({ rows: [item({ at: at(27, 22) })], more: true }, "2026-12-28", of)).toBe("2026-12-29");
  });
});

describe("places on a line", () => {
  it("show today while it is near, and else a little of what came after the open day", () => {
    expect(lineOf("2026-12-20", "2026-12-28", 64)).toEqual({ from: "2026-10-26", to: "2026-12-28" });
    expect(lineOf("2026-06-01", "2026-12-28", 64).to).toBe("2026-06-17");
  });

  it("lay words into rows, none over another and none in the way of a thread", () => {
    const { laid, left } = layRows(
      [
        { of: "today", at: 0, wide: 100 },
        { of: "yesterday", at: -20, wide: 100 },
        { of: "before", at: -40, wide: 100 },
        { of: "far", at: -300, wide: 100 },
      ],
      2,
    );
    expect(laid.map(({ of, row }) => [of, row])).toEqual([["today", 0], ["yesterday", 1], ["far", 0]]);
    expect(left).toEqual([{ of: "before", at: -40 }]);
    // it would stand across the thread of the one in the farther row
    expect(layRows([{ of: "a", at: 0, wide: 100 }, { of: "b", at: -20, wide: 100 }, { of: "c", at: -60, wide: 45 }], 3).laid[2]).toEqual({ of: "c", at: -60, row: 2 });
  });
});
