// The ways out of the meeting before its end: the button at the top, and "skip the rest". Whatever way they take,
// nothing that was said stays behind.

import { describe, expect, it } from "vitest";
import type { Kept, StepId } from "../kept";
import { begun, type How } from "../testing/room";

const ORDER: StepId[] = ["engine", "voice", "light", "form", "manner", "candour", "hear"];
const at = (step: StepId, kept: Partial<Kept> = {}, how: How = {}): How => ({ ...how, kept: { name: "Alex", awake: true, at: step, did: ORDER.slice(0, ORDER.indexOf(step)), ...kept } });

describe("the button at the top", () => {
  it("leads home once she has a mind, and the meeting is over", async () => {
    const room = await begun(at("light"));
    await room.asked("light");
    room.meeting.leave();
    expect(room.page.ended).toBe("home");
    expect(room.kept.done).toBe(true);
  });

  it("leads to the plain pages as long as she has none", async () => {
    const room = await begun(at("engine", { awake: false, did: [] }));
    await room.asked("engine", "claude");
    room.meeting.leave();
    expect(room.page.ended).toBe("plain");
    expect(room.kept).toMatchObject({ left: true, done: false });
  });
});

describe("skip the rest", () => {
  it.each(["Skip the rest.", "No more questions, please.", "Can you just let me into the app?"])("leaves what is open to her: %s", async (words) => {
    const room = await begun(at("light"));
    await room.asked("light");
    await room.type(words);
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.said).toContain("g.decide");
    expect(room.meanings.at(-1)!.is).toEqual({ kind: "skip", all: true });
    expect(room.kept).toMatchObject({ done: true, later: [] });
    expect(room.kept.did).toEqual(expect.arrayContaining(["light", "form", "manner", "candour", "hear"]));
    expect(room.page.ended).toBe("home");
  });

  it("is not more than this one question while only one is asked again", async () => {
    const room = await begun(at("hear"));
    await room.asked("hear");
    await room.type("change the light");
    await room.asked("light");
    await room.type("skip the rest");
    await room.pass(4000);
    expect(room.page.ended).toBeNull();
    expect(room.said).not.toContain("g.decide");
  });

  it("does not skip what she cannot be without, and signs nothing", async () => {
    const room = await begun(at("engine", { awake: false, did: [] }));
    await room.asked("engine", "claude");
    await room.type("skip the rest");
    await room.pass(200);
    expect(room.said.at(-1)).toBe("e.need");
    await room.pass(6000);
    await room.press("claude");
    await room.hangs("paper");
    await room.type("skip everything");
    await room.pass(8000);
    expect(room.daemon.told("send")).toEqual([]);
    expect(room.deck?.kind).toBe("paper");
  });
});
