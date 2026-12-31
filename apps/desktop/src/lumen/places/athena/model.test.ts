import { describe, expect, it } from "vitest";
import type { AloneItem, Card, MemoryRow } from "../../../lib/contract";
import type { Exchange } from "../../partner/exchanges";
import { beginningOf, came, dayAfter, dayKey, daysBetween, daysOf, groupsOf, isGoing, joined, layRows, matters, needsEye, openingOf, opensOn, PAGE_HOURS, pageDayOf, paragraphsOf, partsOf, spanOf } from "./model";

const TODAY = "2026-12-28";
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour).toISOString();
const item = (over: Partial<AloneItem> = {}): AloneItem => ({ id: "a", kind: "schedule", at: at(28), what: "Looked", outcome: "ok", ...over });
const fact = (over: Partial<MemoryRow> = {}): MemoryRow => ({ id: "m", space_id: "", kind: "fact", line: "You read contracts from the last page.", created: at(27), ...over });
const page = (day: string, words = "A quiet day.") => ({ day, page: words, at: at(27, 19), projects: [] });
const of = (t: number) => pageDayOf(t, PAGE_HOURS);

describe("days", () => {
  it("are those of the person's own calendar, over a change of the clocks too", () => {
    expect(dayKey(new Date(2026, 11, 28, 18).getTime())).toBe(TODAY);
    expect(dayAfter("2026-03-28", 1)).toBe("2026-03-29");
    expect(dayAfter("2026-03-29", 1)).toBe("2026-03-30");
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
  });

  it("hold her page, what she did in numbers, the projects with most first, and what she learned; what holds always is of no day", () => {
    const sums = [{ day: "2026-12-27", projects: [{ ok: 1 }, { space_id: "spc_1", ok: 1, waiting: 1, failed: 1, unknown: 1 }] }];
    const days = daysOf({ pages: [page("2026-12-27")], sums, facts: [fact(), fact({ id: "always", always: true, created: at(20) })] }, TODAY, of);
    expect([...days.keys()].sort()).toEqual(["2026-12-27", TODAY]);
    expect(days.get("2026-12-27")).toMatchObject({ page: { page: "A quiet day." }, did: 5, waiting: 1, failed: 1, unknown: 1, spaces: ["spc_1", ""], learned: [{ id: "m" }] });
  });

  it("keep on today what tomorrow's page will tell", () => {
    const days = daysOf({ pages: [], sums: [{ day: "2026-12-29", projects: [{ ok: 2 }] }], facts: [fact({ created: at(28, 22) })] }, TODAY, of);
    expect([...days.keys()]).toEqual([TODAY]);
    expect(days.get(TODAY)).toMatchObject({ did: 2, learned: [{ id: "m" }] });
  });

  it("open on today, or on yesterday while today has nothing yet", () => {
    const on = (...pages: string[]) => opensOn(daysOf({ pages: pages.map((d) => page(d)), sums: [], facts: [] }, TODAY, of), TODAY);
    expect(on(TODAY, "2026-12-27")).toBe(TODAY);
    expect(on("2026-12-27")).toBe("2026-12-27");
    expect(on("2026-12-20")).toBe(TODAY);
  });

  it("join a newer reading with the older pages, without what is gone from it", () => {
    const row = (day: string) => ({ day });
    const join = (whole: boolean) => joined([row("28"), row("26")], [row("28"), row("27"), row("26"), row("20")], whole).map((r) => r.day);
    expect(join(false)).toEqual(["28", "26", "20"]);
    expect(join(true)).toEqual(["28", "26"]);
  });
});

describe("what she did", () => {
  const going = item({ id: "going", kind: "run", outcome: "unknown", why: "The gallery" });

  it("puts what waits first, a night's work before a look, and what found nothing last", () => {
    const all = [item({ id: "nothing", outcome: "nothing" }), item({ id: "look" }), item({ id: "failed", outcome: "failed" }), item({ id: "run", kind: "run" }), item({ id: "waits", outcome: "waiting" })];
    expect(matters(all).map((i) => i.id)).toEqual(["waits", "run", "look", "failed", "nothing"]);
    expect(came(all)).toHaveLength(4);
  });

  it("does not take a night's work that goes on for one nobody knows the end of", () => {
    expect(isGoing(going)).toBe(true);
    expect(needsEye(going)).toBe(false);
    expect(needsEye(item({ kind: "action", outcome: "unknown" }))).toBe(true);
  });

  const talk = (space: string): Exchange => ({ key: "p1", num: 1, person: { id: "t", space_id: space, role: "person", text: "?", created: at(28) }, parts: [] }) as unknown as Exchange;
  const card = (space: string) => ({ id: "c", space_id: space }) as Card;

  it("is gathered by project: what waits first, then where something came of it, then where there was only talk", () => {
    const groups = groupsOf({
      did: [item({ space_id: "idle", outcome: "nothing" }), item({ space_id: "good" }), item({ space_id: "bad", outcome: "failed" }), item({ space_id: "waits", outcome: "waiting" })],
      facts: [fact({ space_id: "" })],
      talk: [talk("talked")],
      cards: [card("decided")],
    });
    expect(groups.map((g) => g.space)).toEqual(["waits", "bad", "good", "", "talked", "decided", "idle"]);
  });

  it("tells a fact once, where it can be put right", () => {
    const kept = item({ id: "m", kind: "memory", undo: { space_id: "spc_1", mem_id: "m" }, space_id: "spc_1" });
    const [group] = groupsOf({ did: [kept], facts: [fact({ space_id: "spc_1" })], talk: [], cards: [] });
    expect(group).toMatchObject({ did: [], facts: [{ id: "m" }] });
  });

  it("is counted by what it was, with its name where each has one; idle looks only where there is nothing else", () => {
    const group = { space: "spc_1", did: [item({ why: "Fares" }), item({ why: "Fares" }), item({ why: "Rooms" }), item({ kind: "run", outcome: "waiting" }), going, item({ outcome: "nothing" })], facts: [fact()], talk: [], cards: [] };
    expect(partsOf(group)).toEqual([
      { part: "waiting", n: 1, names: [] },
      { part: "going", n: 1, names: ["The gallery"] },
      { part: "found", n: 3, names: ["Fares", "Rooms"] },
      { part: "kept", n: 1, names: ["You read contracts from the last page."] },
    ]);
    expect(partsOf({ ...group, did: [item({ outcome: "nothing" })], facts: [] })).toEqual([{ part: "looked", n: 1, names: [] }]);
  });
});

describe("words", () => {
  it("are cut into paragraphs, and begin with their first sentence", () => {
    expect(paragraphsOf("One.\n\n\nTwo.\n")).toEqual(["One.", "Two."]);
    expect(beginningOf("It cost 2.5 euros. I said nothing.")).toBe("It cost 2.5 euros.");
    expect(beginningOf("No end")).toBe("No end");
    expect(beginningOf("هل نجح ذلك؟ لا أعرف.")).toBe("هل نجح ذلك؟");
  });

  it("open a day with all before the first empty line, and with one sentence of a page that begins at length", () => {
    expect(openingOf("It snowed. We stayed in.\n\nAnd so on.")).toBe("It snowed. We stayed in.");
    expect(openingOf(`It snowed. ${"More of it came. ".repeat(20)}`)).toBe("It snowed.");
  });
});

describe("the day of a page", () => {
  const local = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

  it("goes from the hour of the page before to its own", () => {
    expect(spanOf("2026-12-27", PAGE_HOURS)).toEqual({ from: local(26, 21), to: local(27, 21) });
    expect(of(local(26, 20, 59))).toBe("2026-12-26");
    expect(of(local(26, 21))).toBe("2026-12-27");
    expect(of(local(27, 2))).toBe("2026-12-27");
  });

  it("follows the hour the person chose, one after midnight too", () => {
    const late = { hour: 1, starts: 8 };
    expect(spanOf("2026-12-27", late)).toEqual({ from: local(27, 1), to: local(28, 1) });
    expect(pageDayOf(local(28, 0, 30), late)).toBe("2026-12-27");
    expect(pageDayOf(local(28, 1), late)).toBe("2026-12-28");
  });
});

describe("places on a line", () => {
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
    expect(laid.map(({ of: name, row }) => [name, row])).toEqual([["today", 0], ["yesterday", 1], ["far", 0]]);
    expect(left).toEqual([{ of: "before", at: -40 }]);
    // it would stand across the thread of the one in the farther row
    expect(layRows([{ of: "a", at: 0, wide: 100 }, { of: "b", at: -20, wide: 100 }, { of: "c", at: -60, wide: 45 }], 3).laid[2]).toEqual({ of: "c", at: -60, row: 2 });
  });
});
