// What is on their mind is under way while they talk: when she begins, what stands in the corner meanwhile, and how it
// is shown at the end. Nothing is begun that nobody signed for, and she never says more than she has done.

import { describe, expect, it } from "vitest";
import type { MeetingAskBody } from "../../../lib/contract";
import type { Kept, StepId } from "../kept";
import { THOUGHT } from "../testing/daemon";
import { begun, meet, type How, type Room } from "../testing/room";
import type { PartNow } from "./meet";
import { madeOf, wordsFor } from "./work";

const WISH = { text: "I want to sell my car.", short: "sell my car", picture: "own" as const };
const ORDER: StepId[] = ["engine", "voice", "light", "form", "manner", "candour", "hear", "twin"];
const at = (step: StepId, kept: Partial<Kept> = {}, how: How = {}): How => ({ ...how, kept: { name: "Alex", wish: WISH, awake: true, at: step, did: ORDER.slice(0, ORDER.indexOf(step)), ...kept } });
const part = (id: string, is: PartNow["at"], as: PartNow["as"] = "list"): PartNow => ({ id, title: id, holds: `What ${id} holds`, as, at: is });
/** She is woken by the message they sign, and has said her first thought. */
async function woken(room: Room): Promise<void> {
  room.meeting.hands.down(640, 360);
  await room.asked("engine", "claude");
  await room.press("claude");
  await room.sign();
  await room.until(() => room.words === THOUGHT, "her first thought");
  await room.asked("sign");
}
const ASLEEP = at("engine", { awake: false, did: [] });
/** It stands in the corner of the window the room has. */
const inCorner = (room: Room) => {
  const { corner } = room.view.lay;
  const { rx, ry, rh, rel } = room.scene.stage.goals;
  expect([rx, ry, rh, rel]).toEqual([corner.x / 1280, (corner.top + corner.high / 2) / 720, corner.high / 720, 1]);
};

describe("what is on their mind", () => {
  it("is begun when her first question is answered, with the answer, and goes into the corner", async () => {
    const room = await meet(ASLEEP);
    await woken(room);
    expect([room.page.made, room.view.work]).toEqual([[], null]);
    expect(room.scene.stage.goals).toMatchObject({ rel: 1, made: 1, rh: 0.6 });
    await room.type("The papers.");
    await room.asked("pace");
    const words = `I want to sell my car.\n\nYou asked me: “${THOUGHT}”\nMy answer: The papers.`;
    expect(room.page.made).toEqual([words]);
    expect(room.page.works).toEqual([{ id: "spc_0", words, tell: expect.any(Function) }]);
    expect(room.kept.made).toEqual({ id: "spc_0", words, begun: true });
    expect(room.said).toEqual(expect.arrayContaining(["n.go", "m.q.w.v"]));
    expect(room.said).not.toContain("n.a");
    // their part of the picture is lit, and the rest waits for her
    expect(room.scene.stage.goals).toMatchObject({ sun: 1, made: 0 });
    expect(room.view.work).toEqual({ title: "Sell my car", at: "on", says: "I'm on it", shown: true });
    inCorner(room);
  });

  it("is begun with what she knows when they would rather not say", async () => {
    const room = await meet(ASLEEP);
    await woken(room);
    await room.type("later");
    await room.asked("pace");
    expect(room.page.made).toEqual([WISH.text]);
    expect(room.said).toContain("n.go.l");
    expect(room.scene.stage.goals).toMatchObject({ sun: 0, rel: 1 });
  });

  it("is not begun before the first message is signed, nor when there is nothing", async () => {
    const asleep = await begun(ASLEEP);
    await asleep.asked("engine", "claude");
    await asleep.pass(8000);
    expect([asleep.page.made, asleep.view.work]).toEqual([[], null]);
    asleep.meeting.dispose();
    const none = await begun(at("pace", { wish: null, did: ["engine"] }));
    await none.asked("pace");
    expect([none.page.made, none.view.work]).toEqual([[], null]);
    expect(none.said).toContain("m.q.l.v");
  });

  it("is not something she claims to work on once it went wrong", async () => {
    const room = await meet(ASLEEP);
    await woken(room);
    await room.type("The papers.");
    await room.asked("pace");
    await room.works({ at: "failed" });
    await room.press("ask");
    await room.asked("voice");
    const before = room.said.length;
    await room.type("back");
    await room.asked("pace");
    expect(room.said.slice(before)).toContain("m.q.v");
    expect(room.said.slice(before)).not.toContain("m.q.w.v");
    expect(room.view.work).toMatchObject({ at: "failed" });
  });

  it.each([
    ["is ready", []],
    ["waits for an answer", [{ id: "when", ask: "When?", options: [] }]],
  ])("is not something she works on any more when it %s", async (_, asks) => {
    const room = await meet(ASLEEP);
    await woken(room);
    await room.type("The papers.");
    await room.asked("pace");
    await room.works({ at: "done", asks });
    await room.press("ask");
    await room.asked("voice");
    const before = room.said.length;
    await room.type("back");
    await room.asked("pace");
    expect(room.said.slice(before)).toContain("m.q.l.v");
    expect(room.said.slice(before)).not.toContain("m.q.w.v");
  });

  it("is said as it is when no page can be made for it: nothing was begun", async () => {
    const room = await meet(ASLEEP);
    room.page.refuse = new Error("three projects are open");
    await woken(room);
    await room.type("The papers.");
    await room.asked("pace");
    expect(room.said).toEqual(expect.arrayContaining(["n.a", "m.q.v"]));
    expect(room.said).not.toContain("n.go");
    expect([room.view.work, room.scene.stage.goals.rel]).toEqual([null, 0]);
  });

  it("shows how far she is, and what is ready", async () => {
    const room = await begun(at("light"));
    await room.asked("light");
    const says = () => [room.view.work!.at, room.view.work!.says, room.scene.stage.goals.made];
    await room.works({ parts: [part("Costs", "on"), part("Papers", "waits")] });
    expect(says()).toEqual(["on", "I'm on it", 0.1]);
    await room.works({ parts: [part("Costs", "done"), part("Papers", "on")] });
    expect(says()).toEqual(["on", "Ready: Costs", 0.55]);
    await room.works({ at: "done", parts: [part("Costs", "done"), part("Papers", "failed")] });
    expect(says()).toEqual(["done", "Ready", 1]);
    // she does not stop the conversation for it
    expect(room.said.at(-1)).toMatch(/^l\.q/);
  });

  it("waits for answers when she cannot go on without them", async () => {
    const room = await begun(at("light"));
    await room.asked("light");
    const ask = (id: string) => ({ id, ask: `${id}?`, options: ["One", "Two"] });
    await room.works({ at: "done", parts: [part("Costs", "waits")], asks: [ask("When"), ask("Where")] });
    expect(room.view.work).toMatchObject({ at: "asks", says: "2 questions for you" });
    expect(room.scene.stage.goals.made).toBe(0.3);
    await room.works({ at: "done", asks: [ask("When")] });
    expect(room.view.work!.says).toBe("1 question for you");
  });

  it("makes room in the whole blueprint, and for what is larger than it", async () => {
    const room = await begun(at("light"));
    await room.asked("light");
    const { x } = room.view.lay.corner;
    room.meeting.blueprint();
    await room.pass(50);
    expect(room.view.lay.corner.x).toBeGreaterThan(x);
    inCorner(room);
    // it stands there itself, so the blueprint has no note about it
    expect(room.view.note).toBeNull();
    room.meeting.blueprint();
    await room.pass(50);
    expect(room.view.lay.corner.x).toBe(x);
    await room.type("skip the rest");
    await room.until(() => room.view.mode === "sum", "the summary");
    expect([room.view.work!.shown, room.scene.stage.goals.rel]).toEqual([false, 0]);
  });

  it("is a note in the whole blueprint as long as she sleeps", async () => {
    const room = await begun(ASLEEP);
    await room.asked("engine", "claude");
    room.meeting.blueprint();
    await room.until(() => room.view.note !== null, "the note");
    expect(room.view.note!.text).toContain("sell my car");
  });

  it("is thrown away when they want something else, and that is begun", async () => {
    const room = await begun(at("light"));
    await room.asked("light");
    const { tell } = room.page.works[0]!;
    expect(tell).not.toBeNull();
    await room.type("Change my project to: I want to plan two weeks in Japan.");
    await room.until(() => room.page.made.length > 1, "the other page");
    await room.pass(3000);
    expect(room.page.undone).toEqual(["spc_0"]);
    expect(room.page.works.map((w) => [w.id, w.tell !== null])).toEqual([["spc_0", false], ["spc_1", true]]);
    expect(room.said).toContain("n.go.l");
    expect(room.kept.made).toMatchObject({ id: "spc_1", begun: true });
    expect(room.scene.stage.pictured!.of).toBe("japan");
  });

  it("went on while the window was closed, and is not begun twice", async () => {
    const room = await meet(at("light", { made: { id: "spc_7", words: WISH.text, begun: true } }));
    expect(room.page.works).toEqual([{ id: "spc_7", words: WISH.text, begun: true, tell: expect.any(Function) }]);
    // nothing of it is on the page before she is
    expect(room.view.work!.shown).toBe(false);
    room.meeting.hands.down(640, 360);
    await room.asked("light");
    expect(room.page.made).toEqual([]);
    expect(room.view.work!.shown).toBe(true);
    inCorner(room);
  });

  it("is told to her mind as it is, and no more", async () => {
    const room = await begun(at("light"));
    await room.asked("light");
    const told = async () => {
      await room.type("What is the capital of France?");
      await room.pass(200);
      return room.daemon.told<MeetingAskBody>("ask").at(-1)!.about!.split("\n")[2];
    };
    await room.works({ parts: [part("Costs", "done"), part("Papers", "on")] });
    expect(await told()).toBe('You are working on it right now, while you talk; ready so far: "Costs". They see it when the setup is done.');
    await room.works({ at: "done", parts: [part("Costs", "done"), part("Papers", "done")] });
    expect(await told()).toBe('You have finished a first version of it: "Costs" "Papers". They see it when the setup is done.');
    await room.works({ at: "done", asks: [{ id: "when", ask: "When?", options: [] }] });
    expect(await told()).toBe('You have made a start on it. Before you go on you need to ask them: "When?" You ask them when the setup is done.');
    await room.works({ at: "failed" });
    expect(await told()).toBe("You began to work on it, and it did not go through. You try it again when the setup is done.");
  });
});

describe("how much of its picture is light", () => {
  const now = { at: "on", parts: [], asks: [], answer: "" } as const;
  it.each([
    ["nothing before she knows what she will make", now, 0],
    ["a little from then on", { ...now, parts: [part("a", "on"), part("b", "waits")] }, 0.1],
    ["as much as is ready", { ...now, parts: [part("a", "done"), part("b", "on")] }, 0.55],
    ["all of it at the end, also of an answer without parts", { ...now, at: "done" }, 1],
    ["a third while her questions wait", { ...now, at: "done", asks: [{ id: "a", ask: "When?", options: [] }] }, 0.3],
    ["what was ready when it went wrong", { ...now, at: "failed", parts: [part("a", "done"), part("b", "failed")] }, 0.55],
  ] as const)("%s", (_, is, share) => {
    expect(madeOf(is)).toBeCloseTo(share, 5);
  });
});

describe("what she has made", () => {
  const LAST = at("next", { did: ORDER, made: { id: "spc_0", words: WISH.text, begun: true } });
  /** The last step of a meeting in which she got so far. */
  async function shown(now: Parameters<Room["works"]>[0]): Promise<Room> {
    const room = await meet(LAST);
    await room.works(now);
    room.meeting.hands.down(640, 360);
    return room;
  }
  const PARTS = { at: "done", parts: [part("Costs", "done"), part("Papers", "done", "check"), part("overview", "done", "whole"), part("Dates", "done", "time")] } as const;

  it("is large beside her and hangs from the line, and a card leads to its page", async () => {
    const room = await shown(PARTS);
    await room.asked("next");
    expect(room.said.at(-1)).toBe("f.done");
    expect(room.view).toMatchObject({ mode: "show", work: null });
    expect(room.scene.stage.goals).toMatchObject({ rel: 1, made: 1, rh: 0.5 });
    expect(room.deck?.kind === "cards" && room.deck.cards).toEqual([
      { id: "Costs", title: "Costs", sub: "What Costs holds", mark: "list", hers: true },
      { id: "Papers", title: "Papers", sub: "What Papers holds", mark: "check", hers: true },
      { id: "Dates", title: "Dates", sub: "What Dates holds", mark: "time", hers: true },
    ]);
    await room.press("Papers");
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.page.ended).toEqual({ at: "page", words: WISH.text, begun: true });
    expect(room.kept.done).toBe(true);
  });

  it.each(["yes", "go on", "you choose", "Enter"])("is opened with: %s", async (words) => {
    const room = await shown(PARTS);
    await room.asked("next");
    if (words === "Enter") await room.key("Enter");
    else await room.type(words);
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.page.ended).toEqual({ at: "page", words: WISH.text, begun: true });
  });

  it("waits at home when they say later, or no", async () => {
    const room = await shown(PARTS);
    await room.asked("next");
    await room.type("not now");
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.said.at(-1)).toBe("f.bye");
    expect(room.page.ended).toEqual({ at: "home" });
    expect(room.kept.done).toBe(true);
  });

  it("begins with what they say to it: those words are the next thing on its page", async () => {
    const room = await shown(PARTS);
    await room.asked("next");
    await room.type("The clutch was replaced last year.");
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.page.ended).toEqual({ at: "page", words: "The clutch was replaced last year." });
    expect(room.daemon.told("ask")).toEqual([]);
  });

  it("has time, and she does not offer to choose: there is nothing to choose for them", async () => {
    const room = await shown(PARTS);
    await room.asked("next");
    await room.pass(40_000);
    expect(room.said).toContain("n.idle");
    expect(room.said).not.toContain("g.idle");
    expect(room.page.ended).toBeNull();
  });

  it("can wait while they go back once more", async () => {
    const room = await shown(PARTS);
    await room.asked("next");
    room.meeting.act("back");
    await room.until(() => room.view.mode === "sum" || room.view.mode === "talk", "the step before");
    expect(room.page.ended).toBeNull();
    expect(room.kept.done).toBe(false);
  });

  it("is her questions, with what they can answer, when she needs them first", async () => {
    const room = await shown({ at: "done", parts: [part("Costs", "waits")], asks: [{ id: "when", ask: "When do you want to sell?", options: ["Now", "In spring"] }] });
    await room.asked("next");
    expect(room.said.at(-1)).toBe("f.asks");
    expect(room.deck?.kind === "cards" && room.deck.cards).toEqual([{ id: "when", title: "When do you want to sell?", sub: "Now · In spring", score: "asked", hers: true }]);
    await room.type("In spring, I think.");
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.page.ended).toEqual({ at: "page", words: "In spring, I think." });
  });

  it("is her answer when that was all it needed", async () => {
    const room = await shown({ at: "done", answer: "Sell it in spring." });
    await room.asked("next");
    expect(room.deck?.kind === "cards" && room.deck.cards).toEqual([{ id: "answer", title: "My answer so far", sub: "Sell it in spring.", mark: "note", hers: true }]);
  });

  it("is looked at together while she is still on it", async () => {
    const room = await shown({ parts: [part("Costs", "done"), part("Papers", "on")] });
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.said.at(-1)).toBe("f.on");
    expect(room.page.ended).toEqual({ at: "page", words: WISH.text, begun: true });
  });

  it("is tried once more on its page when it went wrong", async () => {
    const room = await shown({ at: "failed" });
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.said).toContain("f.go");
    expect(room.page.ended).toEqual({ at: "page", words: WISH.text });
  });
});

describe("the first words of the page", () => {
  it("are only theirs, and her question that some of them answer", () => {
    expect(wordsFor(WISH)).toBe(WISH.text);
    expect(wordsFor({ ...WISH, asked: "Which part?" })).toBe(WISH.text);
    expect(wordsFor({ ...WISH, asked: "Which part?", told: "The papers." })).toBe("I want to sell my car.\n\nYou asked me: “Which part?”\nMy answer: The papers.");
  });
});
