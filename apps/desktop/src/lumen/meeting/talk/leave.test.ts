// The ways out of the meeting before its end: the button at the top, and "skip the rest". Whatever way they take,
// what was on their mind goes with them, and nothing that was said stays behind.

import { describe, expect, it } from "vitest";
import type { Kept, StepId } from "../kept";
import { begun, meet, type How } from "../testing/room";

const WISH = { text: "I want to sell my car.", short: "sell my car", picture: "own" as const };
const ORDER: StepId[] = ["engine", "voice", "light", "form", "manner", "candour", "hear", "twin"];
const at = (step: StepId, kept: Partial<Kept> = {}, how: How = {}): How => ({ ...how, kept: { name: "Alex", wish: WISH, awake: true, at: step, did: ORDER.slice(0, ORDER.indexOf(step)), ...kept } });

describe("the button at the top", () => {
  it("leads to what she works on once she has a mind, and the meeting is over", async () => {
    const room = await begun(at("light"));
    await room.asked("light");
    expect(room.view.works).toBe(true);
    room.meeting.leave();
    expect(room.page.ended).toEqual({ at: "page", words: WISH.text, begun: true });
    expect(room.kept.done).toBe(true);
  });

  it("leads home with their words when there is no page for them", async () => {
    const room = await meet(at("light"));
    room.page.refuse = new Error("three projects are open");
    room.meeting.hands.down(640, 360);
    await room.asked("light");
    room.meeting.leave();
    expect(room.page.ended).toEqual({ at: "home", words: WISH.text });
    expect(room.kept.done).toBe(true);
  });

  it("leads to the plain pages as long as she has none, and their words are kept for the way home", async () => {
    const room = await begun(at("engine", { awake: false, did: [] }));
    await room.asked("engine", "claude");
    expect(room.view.works).toBe(false);
    room.meeting.leave();
    expect(room.page.ended).toEqual({ at: "plain" });
    expect(room.kept).toMatchObject({ left: true, done: false, wish: WISH });
  });

  it("leads to the page of the wish when that one is made already", async () => {
    const room = await meet(at("summary", { did: ORDER, made: { id: "spc_0", words: WISH.text } }));
    room.meeting.leave();
    expect(room.page.ended).toEqual({ at: "page", words: WISH.text });
  });

  it("has nothing to take along when nothing was said", async () => {
    const room = await begun(at("light", { wish: null }));
    await room.asked("light");
    room.meeting.leave();
    expect(room.page.ended).toEqual({ at: "home" });
  });
});

describe("skip the rest", () => {
  it.each(["Skip the rest.", "No more questions, please.", "Can you just let me into the app?"])("leaves what is open to her: %s", async (words) => {
    const room = await begun(at("light"));
    await room.asked("light");
    await room.type(words);
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.said).toContain("g.decide");
    expect(room.said).not.toContain("f.q");
    expect(room.meanings.at(-1)!.is).toEqual({ kind: "skip", all: true });
    expect(room.kept).toMatchObject({ done: true, later: ["twin"] });
    expect(room.kept.did).toEqual(expect.arrayContaining(["light", "form", "manner", "candour", "hear"]));
    expect(room.page.ended).toEqual({ at: "page", words: WISH.text, begun: true });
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

describe("the page of the wish", () => {
  it("is remembered the moment it is made, so a window that is closed now opens the same one", async () => {
    const room = await begun(at("next", { did: ORDER }));
    await room.until(() => room.page.made.length > 0, "the page");
    await room.pass(50);
    expect(room.page.ended).toBeNull();
    expect(room.kept.made).toEqual({ id: "spc_0", words: WISH.text, begun: true });
  });

  it("is not made twice", async () => {
    const room = await meet(at("next", { did: ORDER, made: { id: "spc_0", words: WISH.text } }));
    room.page.made.push(WISH.text);
    room.meeting.hands.down(640, 360);
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.page.made).toHaveLength(1);
    expect(room.page.ended).toEqual({ at: "page", words: WISH.text, begun: true });
  });

  it("is made anew when it is gone, or when they want something else by now", async () => {
    const gone = await begun(at("next", { did: ORDER, made: { id: "spc_4", words: WISH.text } }));
    await gone.until(() => gone.page.ended !== null, "the end");
    expect(gone.page.made).toEqual([WISH.text]);
    gone.meeting.dispose();
    const other = await meet(at("next", { did: ORDER, made: { id: "spc_0", words: "I want to move." } }));
    other.page.made.push("I want to move.");
    other.meeting.hands.down(640, 360);
    await other.until(() => other.page.ended !== null, "the end");
    expect(other.page.made).toEqual(["I want to move.", WISH.text]);
    expect(other.page.ended).toEqual({ at: "page", words: WISH.text, begun: true });
  });

  it("is made at the end when it could not be made before, and asks the words itself", async () => {
    const room = await meet(at("summary", { did: ORDER }));
    room.page.refuse = new Error("three projects are open");
    room.meeting.hands.down(640, 360);
    await room.until(() => room.said.includes("z.all"), "the summary");
    room.page.refuse = null;
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.said).toContain("f.go");
    expect(room.page.works).toEqual([]);
    expect(room.page.ended).toEqual({ at: "page", words: WISH.text });
  });
});
