// How Home says things: the day by its name, a number with what it counts, and what holds her in plain words.
import { afterEach, describe, expect, it } from "vitest";
import { clockOf, dateFormat } from "../locale/format";
import { setLocale } from "../locale/t";
import { findsOf, momentsOf, placesOf, thingsOf } from "./model";
import { aHome, at, cafe, find, flat, mark, NOW, wait } from "./testing/homes";
import { allOf, daysApart, dayWord, deedOf, helloOf, leadOf, nameOf, sinceOf, stateOf, titleOf, whenOf } from "./words";

const places = placesOf([cafe, flat], []);
const thing = (over: Parameters<typeof wait>[0]) => thingsOf(aHome({ waits: [wait(over)] }), places)[0]!;
const moment = (over: Parameters<typeof mark>[0]) => momentsOf(aHome({ done: [mark(over)] }), places, null)[0]!;
const time = (iso: string) => clockOf(Date.parse(iso));

afterEach(() => setLocale("en"));

describe("a day", () => {
  it("is counted by the calendar, also over a night and when the clocks change", () => {
    const day = (month: number, d: number, h: number) => new Date(2026, month, d, h, 30).getTime();
    expect(daysApart(day(11, 26, 23), day(11, 27, 0))).toBe(1);
    expect(daysApart(day(11, 27, 0), day(11, 27, 23))).toBe(0);
    expect(daysApart(day(2, 28, 23), day(2, 30, 0))).toBe(2);
    expect(daysApart(day(9, 24, 12), day(9, 26, 12))).toBe(2);
    expect(daysApart(day(11, 28, 1), day(11, 27, 23))).toBe(-1);
  });

  it("has the name people give it", () => {
    const words = [0, 1, -1, 3, -4, 9].map((ago) => dayWord(Date.parse(at(12, ago)), NOW));
    expect(words).toEqual(["today", "yesterday", "tomorrow", "Thursday", "Thursday", dateFormat({ day: "numeric", month: "long" }).format(Date.parse(at(12, 9)))]);
  });
});

describe("what waits", () => {
  it("says since when: the hour today, the day before that; what is overdue says when it was due", () => {
    expect(sinceOf(thing({ since: at(17.5) }), NOW)).toBe(`since ${time(at(17.5))}`);
    expect(sinceOf(thing({ since: at(17.5, 1) }), NOW)).toBe("since yesterday");
    expect(sinceOf(thing({ kind: "overdue", since: at(17.5) }), NOW)).toBe(`was due ${time(at(17.5))}`);
    expect(sinceOf(thing({ kind: "overdue", since: at(0, 3), day: "2026-12-24" }), NOW)).toBe("was due Thursday");
    expect(sinceOf(thing({ since: "" }), NOW)).toBe("");
  });

  it("is led by what she asks, and says how many questions there are and what holds a schedule", () => {
    expect(leadOf(thing({ kind: "draft" }))).toBe("I wrote this. May I send it?");
    expect(leadOf(thing({ kind: "draft", tried: true }))).toBe("This may have happened already. Shall I try it again?");
    expect(leadOf(thing({ kind: "ask" }))).toBe("I have a question.");
    expect(leadOf(thing({ kind: "ask", n: 3 }))).toBe("I have 3 questions. This is the first.");
    expect(leadOf(thing({ kind: "blocked" }))).toBe("I can't go on here without you.");
    expect(leadOf(thing({ kind: "blocked", reason: "signed_out" }))).toBe("I can't go on. The site wants you to sign in again.");
    expect(leadOf(thing({ kind: "blocked", reason: "budget_reached" }))).toBe("I stopped here. This month's budget is used up.");
    expect(leadOf(thing({ kind: "blocked", reason: "paused" }))).toBe("I can't go on here without you.");
  });

  it("goes by its own words; finds are counted", () => {
    expect(nameOf(thing({ title: "Reply to the coffee roaster" }))).toBe("Reply to the coffee roaster");
    const found = findsOf(aHome({ finds: [find({ n: 1 }), find({ at: at(8, 1) })] }), new Map());
    expect(found.map(nameOf)).toEqual(["1 new find", "3 new finds"]);
    expect(found.map((x) => sinceOf(x, NOW))).toEqual([time(at(8)), "yesterday"]);
    expect(leadOf(found[0]!)).toBe("I found something.");
  });
});

describe("what she says first", () => {
  it("greets by the hour, and by the name when she knows it", () => {
    const hello = (h: number, name = "") => helloOf(new Date(2026, 11, 27, h).getTime(), name);
    expect([4, 5, 11, 12, 17, 18, 23].map((h) => hello(h))).toEqual(["Good evening.", "Good morning.", "Good morning.", "Good afternoon.", "Good afternoon.", "Good evening.", "Good evening."]);
    expect(hello(8, "Magda")).toBe("Good morning, Magda.");
  });

  it("says how much is new and how much waits, and says it when nothing does", () => {
    expect([stateOf(0, 0), stateOf(0, 1), stateOf(2, 0), stateOf(1, 5)]).toEqual([
      "Nothing waits on you.",
      "1 thing waits on you.",
      "2 things are new. Nothing waits on you.",
      "1 thing is new. 5 things wait on you.",
    ]);
  });

  it("counts projects and needs apart, and what waits as everywhere", () => {
    expect(allOf(0, 1, 1)).toBe("1 need. 1 thing waits on you.");
    expect(allOf(8, 1, 4)).toBe("8 projects and 1 need. 4 things wait on you.");
    expect(allOf(2, 0, 0)).toBe("2 projects. Nothing waits on you.");
    expect(allOf(0, 0, 2)).toBe("2 things wait on you.");
  });
});

describe("a moment", () => {
  it("says what happened in a word or two; an event is what it is called", () => {
    for (const kind of ["found", "answered", "worked", "sent", "failed", "signed", "looking", "working", "answering", "looks", "night", "due", "forgets"] as const) expect(deedOf(moment({ kind })), kind).toMatch(/\S/);
    expect(deedOf(moment({ kind: "event" }))).toBe("");
    expect(deedOf(moment({ kind: "found", n: 1 }))).toBe("Found 1 new:");
    expect(deedOf(moment({ kind: "night", n: 3 }))).toBe("3 goals for the night:");
    const how = (["done", "review", "failed"] as const).map((of) => deedOf(moment({ kind: "worked", how: of })));
    expect(new Set(how).size).toBe(3);
  });

  it("says when: the hour today, the day with it on another, and the day alone where the hour is not known", () => {
    expect(whenOf(moment({ at: at(8) }), NOW)).toBe(time(at(8)));
    expect(whenOf(moment({ at: at(8, 1) }), NOW)).toBe(`yesterday, ${time(at(8))}`);
    expect(whenOf(moment({ kind: "event", at: at(0, -1), day: "2026-12-28" }), NOW)).toBe("tomorrow");
    expect(whenOf(moment({ kind: "forgets", at: at(18.4, -5) }), NOW)).toBe("Friday");
  });

  it("keeps the person's words as they are, whatever language she speaks", () => {
    setLocale("ar");
    expect(titleOf(moment({ title: "New flats under €320,000" }))).toContain("New flats under €320,000");
    expect(deedOf(moment({ n: 2 }))).not.toMatch(/[a-z]/i);
  });
});
