// What the window keeps of a meeting: whole or not at all, only as long as somebody goes on with it.

import { beforeEach, describe, expect, it } from "vitest";
import { localKey } from "../../lib/local";
import { brokenOff, closeAsleep, closeLeft, FRESH, KEPT_KEY, keptToGoOn, parseKept, readKept, resumeAt, writeKept, type Kept } from "./kept";

const WISH = { text: "I want to sell my car.", short: "sell my car", picture: "own" as const, asked: "Which car?", told: "A blue one." };
const MIDDLE: Kept = { ...FRESH, at: "light", name: "Alex", wish: WISH, did: ["engine", "voice"], awake: true };
const stored = () => localStorage.getItem(localKey(KEPT_KEY)) ?? "";

beforeEach(() => localStorage.clear());

describe("what is kept", () => {
  it("is read back whole", () => {
    const kept: Kept = { ...MIDDLE, voice: "bf_emma", later: ["voice"], quick: true, made: { id: "spc_1", words: WISH.text }, left: true };
    writeKept(kept);
    expect(readKept()).toEqual(kept);
  });

  it("is made whole when storage holds something this version does not know", () => {
    const odd = { at: "nowhere", name: 3, wish: { text: " " }, did: ["voice", "voice", "gone"], voice: "nobody", made: { id: "", words: "x" }, left: "yes" };
    expect(parseKept(JSON.stringify(odd))).toEqual({ ...FRESH, did: ["voice"] });
    for (const raw of [null, "", "{", "3", "null", "[]"]) expect(parseKept(raw)).toEqual(FRESH);
  });

  it("holds nothing that was said once the meeting is over", () => {
    writeKept({ ...MIDDLE, made: { id: "spc_1", words: WISH.text }, done: true });
    for (const word of ["Alex", "car", "blue", "spc_1"]) expect(stored()).not.toContain(word);
    expect(keptToGoOn()).toEqual(FRESH);
  });
});

describe("a meeting that was broken off", () => {
  it("goes on where it was, once something was said in it", () => {
    expect(brokenOff()).toBe(false);
    writeKept({ ...FRESH, at: "name" });
    expect(brokenOff()).toBe(false);
    writeKept(MIDDLE);
    expect(brokenOff()).toBe(true);
    expect(keptToGoOn()).toEqual(MIDDLE);
    writeKept({ ...MIDDLE, at: "summary" });
    expect(brokenOff()).toBe(true);
    writeKept({ ...MIDDLE, done: true });
    expect(brokenOff()).toBe(false);
  });

  it("goes back to the engine when there is none any more, and never past it", () => {
    expect([resumeAt(MIDDLE, true), resumeAt(MIDDLE, false), resumeAt({ ...MIDDLE, at: "wish" }, false)]).toEqual(["light", "engine", "wish"]);
  });
});

describe("a meeting nobody goes on with", () => {
  it("is over when they left it and are at home: their words are handed over once, and nothing stays", () => {
    writeKept({ ...MIDDLE, left: true });
    expect(brokenOff()).toBe(false);
    expect(closeLeft()).toBe("I want to sell my car.");
    expect(stored()).not.toContain("car");
    expect(closeLeft()).toBe("");
  });

  it("goes on when they open it again before they were at home", () => {
    writeKept({ ...MIDDLE, left: true });
    expect(keptToGoOn()).toEqual(MIDDLE);
  });

  it("is not over because they are at home for another reason", () => {
    writeKept(MIDDLE);
    expect([closeLeft(), readKept()]).toEqual(["", MIDDLE]);
  });

  it("waits for its first message when it ended without one, until she has a mind", () => {
    const asleep: Kept = { ...MIDDLE, at: "summary", did: [], awake: false };
    writeKept(asleep);
    expect([brokenOff(), closeLeft(), readKept()]).toEqual([false, "", asleep]);
    closeAsleep();
    expect([readKept().done, stored().includes("car")]).toEqual([true, false]);
    writeKept(MIDDLE);
    closeAsleep();
    expect(readKept()).toEqual(MIDDLE);
  });
});
