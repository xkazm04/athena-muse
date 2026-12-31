// What the window keeps of a meeting: whole or not at all, only as long as somebody goes on with it.

import { beforeEach, describe, expect, it } from "vitest";
import { localKey } from "../../lib/local";
import { brokenOff, closeAsleep, closeLeft, FRESH, KEPT_KEY, keptToGoOn, parseKept, readKept, resumeAt, writeKept, type Kept } from "./kept";

const MIDDLE: Kept = { ...FRESH, at: "light", name: "Alex", did: ["engine", "voice"], awake: true };
const stored = () => localStorage.getItem(localKey(KEPT_KEY)) ?? "";

beforeEach(() => localStorage.clear());

describe("what is kept", () => {
  it("is read back whole", () => {
    const kept: Kept = { ...MIDDLE, voice: "bf_emma", later: ["voice"], quick: true, left: true };
    writeKept(kept);
    expect(readKept()).toEqual(kept);
  });

  it("is made whole when storage holds something this version does not know", () => {
    const odd = { at: "nowhere", name: 3, wish: { text: "I want to sell my car." }, did: ["voice", "voice", "gone"], voice: "nobody", left: "yes" };
    expect(parseKept(JSON.stringify(odd))).toEqual({ ...FRESH, did: ["voice"] });
    for (const raw of [null, "", "{", "3", "null", "[]"]) expect(parseKept(raw)).toEqual(FRESH);
  });

  it("forgets what an earlier Athena kept of what was on their mind", () => {
    const wish = { text: "I want to sell my car.", short: "sell my car", picture: "own" };
    localStorage.setItem(localKey(KEPT_KEY), JSON.stringify({ ...MIDDLE, at: "wish", wish, made: { id: "spc_1", words: wish.text } }));
    const kept = readKept();
    expect(kept).toEqual({ ...MIDDLE, at: "engine" });
    writeKept(kept);
    for (const word of ["car", "spc_1"]) expect(stored()).not.toContain(word);
  });

  it("holds nothing that was said once the meeting is over", () => {
    writeKept({ ...MIDDLE, done: true });
    expect(stored()).not.toContain("Alex");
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
    expect([resumeAt(MIDDLE, true), resumeAt(MIDDLE, false), resumeAt({ ...MIDDLE, at: "name" }, false)]).toEqual(["light", "engine", "name"]);
  });
});

describe("a meeting nobody goes on with", () => {
  it("is over when they left it and are at home: nothing of it stays", () => {
    writeKept({ ...MIDDLE, left: true });
    expect(brokenOff()).toBe(false);
    closeLeft();
    expect([readKept().done, stored().includes("Alex")]).toEqual([true, false]);
  });

  it("goes on when they open it again before they were at home", () => {
    writeKept({ ...MIDDLE, left: true });
    expect(keptToGoOn()).toEqual(MIDDLE);
  });

  it("is not over because they are at home for another reason", () => {
    writeKept(MIDDLE);
    closeLeft();
    expect(readKept()).toEqual(MIDDLE);
  });

  it("waits for its first message when it ended without one, until she has a mind", () => {
    const asleep: Kept = { ...MIDDLE, at: "summary", did: [], awake: false };
    writeKept(asleep);
    closeLeft();
    expect([brokenOff(), readKept()]).toEqual([false, asleep]);
    closeAsleep();
    expect([readKept().done, stored().includes("Alex")]).toEqual([true, false]);
    writeKept(MIDDLE);
    closeAsleep();
    expect(readKept()).toEqual(MIDDLE);
  });
});
