// What people say to each kind of question, and what it is taken for. A row that says "loose" matters as much as one
// that finds an answer: there a list of words must not decide.
import { describe, expect, it } from "vitest";
import type { Kind, Step, Value } from "../steps";
import { NO_DRAFT, type Draft } from "../view";
import { numbersIn } from "./amount";
import { dayIn, plusDays, plusMonths } from "./day";
import { readAnswer, type Reading } from ".";

const TODAY = "2026-12-28"; // a Monday
const stepOf = (answer: Kind): Step => ({ id: "q", ask: "?", answer });
const hear = (answer: Kind, text: string, draft: Partial<Draft> = {}, offered: Value | null = null): Reading =>
  readAnswer({ text, step: stepOf(answer), draft: { ...NO_DRAFT, ...draft }, offered, today: TODAY });

const LIMITS = [
  { id: "kiln", title: "The kiln", words: ["oven", "firing"] },
  { id: "hours", title: "My hours", words: ["time"] },
  { id: "glaze", title: "The glaze I forget" },
];
const one: Kind = { as: "one", options: LIMITS, suggest: "kiln" };
const several: Kind = { as: "several", options: LIMITS };
const scale: Kind = { as: "scale", ends: ["Careful", "Bold"], stops: 5 };
const compare: Kind = { as: "compare", options: [{ id: "a", title: "One long page" }, { id: "b", title: "Three short ones" }], same: "No difference" };
const amount: Kind = { as: "amount", unit: "places", from: 1, to: 500 };
const yes: Kind = { as: "yes", reason: "either" };
const day: Kind = { as: "day" };

describe("numbers in words", () => {
  it.each([
    ["40", [40]],
    ["about forty", [40]],
    ["twenty-five hours", [25]],
    ["two and a half", [2.5]],
    ["a hundred and twenty", [120]],
    ["2,500 euros", [2500]],
    ["2.500 €", [2500]],
    ["€12.50", [12.5]],
    ["12k", [12000]],
    ["three thousand", [3000]],
    ["ten to twenty", [10, 20]],
    ["40 places. A mug takes one, a plate two and a half", [40, 1, 2.5]],
    ["٤٠", [40]],
    ["خمسة وعشرون", [25]],
    ["this one", []],
    ["later", []],
  ] as const)("%s", (text, found) => expect(numbersIn(text)).toEqual(found));
});

describe("days in words", () => {
  it.each([
    ["tomorrow", "2026-12-29", true],
    ["the day after tomorrow", "2026-12-30", true],
    ["on Friday", "2027-01-01", true],
    ["next Friday", "2027-01-01", false],
    ["14 June", "2027-06-14", true],
    ["June 14th, 2028", "2028-06-14", true],
    ["the 14th of June", "2027-06-14", true],
    ["14.6.", "2027-06-14", true],
    ["5/6", "2027-06-05", false],
    ["2027-02-03", "2027-02-03", true],
    ["in two weeks", "2027-01-11", true],
    ["in a month", "2027-01-28", true],
    ["the end of the month", "2026-12-31", true],
    ["on the 3rd", "2027-01-03", true],
    ["sometime in June", "2027-06-01", false],
    ["غدا", "2026-12-29", true],
    ["١٤ يونيو", "2027-06-14", true],
    ["بعد أسبوعين", "2027-01-11", true],
  ] as const)("%s", (text, found, sure) => expect(dayIn(text, TODAY)).toEqual({ day: found, sure }));
  it.each(["whenever", "30 February", "Monday or Tuesday", "it may take a while", "May I ask something"])("%s is none", (text) => expect(dayIn(text, TODAY)).toBeNull());
  it("counts over the ends of months", () => {
    expect(plusDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(plusMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(plusMonths("2027-01-15", -2)).toBe("2026-11-15");
  });
});

describe("one of several cards", () => {
  it.each([
    ["the kiln", "kiln"],
    ["I'd say the oven", "kiln"],
    ["my hours, please", "hours"],
    ["the second one", "hours"],
    ["the last one", "glaze"],
    ["I take the glaze", "glaze"],
  ])("%s", (text, id) => expect(hear(one, text)).toMatchObject({ as: "value", value: { as: "one", id } }));
  it.each(["not the kiln", "what is a kiln?", "it depends on the season", "well it is complicated with my sister"])("%s is not taken for a choice", (text) =>
    expect(hear(one, text)).not.toMatchObject({ as: "value", sure: true }),
  );
  it("takes yes for what was offered, and no for not that", () => {
    expect(hear(one, "yes", {}, { as: "one", id: "kiln" })).toEqual({ as: "take" });
    expect(hear(one, "no", {}, { as: "one", id: "kiln" })).toEqual({ as: "no" });
  });
});

describe("several", () => {
  it.each([
    ["the kiln and my hours", ["kiln", "hours"], [], false],
    ["the kiln", ["kiln"], [], false],
    ["only the kiln", ["kiln"], [], true],
    ["all of them", ["kiln", "hours", "glaze"], [], true],
    ["everything except the glaze", ["kiln", "hours"], ["glaze"], true],
    ["not the glaze", [], ["glaze"], false],
    ["the kiln, but not my hours", ["kiln"], ["hours"], false],
    ["none of them", [], ["kiln", "hours", "glaze"], true],
  ] as const)("%s", (text, ids, out, all) => expect(hear(several, text)).toEqual({ as: "mark", ids, out, all }));
  it.each(["that's all", "done", "nothing else", "هذا كل شيء"])("%s takes what is marked", (text) => expect(hear(several, text, { ids: ["kiln"] })).toEqual({ as: "take" }));
});

describe("a scale", () => {
  it.each([
    ["bold", 4, true],
    ["very careful", 0, true],
    ["in the middle", 2, true],
    ["more towards bold", 3, false],
    ["closer to careful", 1, false],
    ["four", 3, true],
  ] as const)("%s", (text, at, sure) => expect(hear(scale, text)).toEqual({ as: "value", value: { as: "scale", at }, sure }));
  it("moves by a little", () => {
    expect(hear(scale, "a bit more")).toEqual({ as: "move", by: 1 });
    expect(hear(scale, "less")).toEqual({ as: "move", by: -1 });
  });
  it.each(["not bold", "nine", "it depends"])("%s is not a place", (text) => expect(hear(scale, text)).toEqual({ as: "loose" }));
});

describe("two compared", () => {
  it.each([
    ["one long page", "a"],
    ["the second", "b"],
    ["the short ones", "b"],
    ["no difference", null],
    ["they're the same", null],
  ])("%s", (text, id) => expect(hear(compare, text)).toMatchObject({ as: "value", value: { as: "compare", id } }));
});

describe("an amount", () => {
  it.each([
    ["40 places", 40, true],
    ["maybe 40", 40, false],
    ["a hundred and twenty", 120, true],
  ] as const)("%s", (text, n, sure) => expect(hear(amount, text)).toEqual({ as: "value", value: { as: "amount", amount: n }, sure }));
  it.each(["between 20 and 30", "9000", "a lot", "not 40"])("%s is not one number of that kind", (text) => expect(hear(amount, text)).toEqual({ as: "loose" }));
});

describe("yes or no, and why", () => {
  it.each([
    ["yes", true, undefined],
    ["no thanks", false, undefined],
    ["yes, because it saves me an evening", true, "it saves me an evening"],
    ["no, it is too expensive", false, "it is too expensive"],
    ["نعم", true, undefined],
  ])("%s", (text, side, reason) => expect(hear(yes, text)).toEqual({ as: "value", value: { as: "yes", yes: side, ...(reason ? { reason } : {}) }, sure: true }));
  it("takes any words for the reason once she has asked for it", () =>
    expect(hear(yes, "too many people wait for it", { yes: false })).toEqual({ as: "value", value: { as: "yes", yes: false, reason: "too many people wait for it" }, sure: true }));
  it("does not take a question for a yes", () => expect(hear(yes, "what would happen then?")).toEqual({ as: "loose" }));
});

describe("what can be said to every kind", () => {
  const kinds = { one, several, scale, compare, day, amount, yes, words: { as: "words" } satisfies Kind };
  const said = [
    ["you decide", "decide"],
    ["I don't know yet", "unknown"],
    ["not sure", "unknown"],
    ["ask me later", "later"],
    ["go back", "back"],
    ["that's not what I meant", "back"],
    ["why do you ask?", "why"],
    ["لا أعرف", "unknown"],
    ["أنت اختاري", "decide"],
  ] as const;
  it.each(Object.entries(kinds).flatMap(([name, kind]) => said.map(([text, what]) => [name, text, what, kind] as const)))("%s: %s", (_name, text, what, kind) => expect(hear(kind, text)).toEqual({ as: "do", what }));
  it("keeps their own words where nothing else is asked for", () =>
    expect(hear({ as: "words" }, "A page that tells me what to fire this week")).toEqual({ as: "value", value: { as: "words", text: "A page that tells me what to fire this week" }, sure: true }));
});

describe("somebody who tells more than the cards ask", () => {
  const TOLD = "She comes home on Sunday and needs an injection at seven, that is my job, and the kiln must not be on then. The hours are the same as before.";
  it("is read whole where their own words count: no card is marked and nothing is lost", () => {
    expect(readAnswer({ text: TOLD, step: { ...stepOf(several), own: true }, draft: NO_DRAFT, offered: null, today: TODAY })).toEqual({ as: "loose" });
    for (const text of ["the kiln, my hours and the glaze please", "the kiln, but not my hours"]) {
      expect(readAnswer({ text, step: { ...stepOf(several), own: true }, draft: NO_DRAFT, offered: null, today: TODAY })).toMatchObject({ as: "mark" });
    }
  });
});
