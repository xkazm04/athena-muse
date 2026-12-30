import { afterEach, describe, expect, it } from "vitest";
import type { LabSheet } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { figuresIn, hasPage, markdownOf, stepOf } from "./sheet";
import { LABS } from "./testing/variants";

afterEach(() => setLocale("en"));

describe("a step", () => {
  it("is its day and what is done, however the day is written", () => {
    expect(stepOf("4 January 2027: You ask the building office.")).toEqual({ day: "4 January 2027", does: "You ask the building office." });
    expect(stepOf("By 4 January, you ask the office.")).toEqual({ day: "By 4 January", does: "You ask the office." });
    expect(stepOf("January 4, 2027 you ask")).toEqual({ day: "January 4, 2027", does: "You ask" });
    expect(stepOf("4. 1. 2027 you ask")).toEqual({ day: "4. 1. 2027", does: "You ask" });
    expect(stepOf("Tomorrow: ask the office.")).toEqual({ day: "Tomorrow", does: "ask the office." });
  });
  it("in a language the window does not speak the year tells the month", () => {
    expect(stepOf("4 ledna 2027 zavolejte na úřad.")).toEqual({ day: "4 ledna 2027", does: "Zavolejte na úřad." });
    setLocale("ar");
    expect(stepOf("4 يناير 2027: اسأل المكتب.")).toEqual({ day: "4 يناير 2027", does: "اسأل المكتب." });
    expect(stepOf("4 يناير، اسأل المكتب.").day).toBe("4 يناير");
  });
  it("without a day stays whole", () => {
    for (const line of ["You ask the building office.", "3 people sign the lease.", "Ask two things: the use and the yard.", "May the office agree, you sign."]) expect(stepOf(line)).toEqual({ day: "", does: line });
  });
});

describe("the figures of a sum", () => {
  it("stand apart with their unit, and the line stays what it was", () => {
    const line = "In all 15,810 EUR. You have €18,000, so 12.5% is left.";
    const parts = figuresIn(line);
    expect(parts.map((p) => p.words).join("").replace(/[\u00a0\u2060]/g, " ")).toBe(line);
    expect(parts.filter((p) => p.figure).map((p) => p.words.replace(/\u00a0/g, " "))).toEqual(["15,810 EUR", "€18,000", "12.5%"]);
  });
});

it("is plain Markdown on the clipboard, the steps in their order", () => {
  const sheet = { at: "2026-12-29T10:00:00Z", first: "You move.", parts: [{ kind: "decided", name: "What holds", lines: ["The hall.", "The day."] }, { kind: "steps", name: "Next", lines: ["4 January: Ask.", "5 January: Sign."] }] } as LabSheet;
  expect(markdownOf("Move", sheet)).toBe("# Move\n\nYou move.\n\n## What holds\n\n- The hall.\n- The day.\n\n## Next\n\n1. 4 January: Ask.\n2. 5 January: Sign.\n");
});

it("can be asked for once the design has something in it", () => {
  expect([hasPage(LABS.first), hasPage({ ...LABS.first, areas: [], points: [], sheet: undefined })]).toEqual([true, false]);
});
