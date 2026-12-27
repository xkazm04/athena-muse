// Her thoughts: what goes to the engine, when an answer is brought, and what she says when none comes.

import { describe, expect, it } from "vitest";
import type { MeetingAskBody } from "../../../lib/contract";
import type { Kept } from "../kept";
import { settings, type SmallDaemon } from "../testing/daemon";
import { begun, type Room } from "../testing/room";
import { engineName, wroteTag } from "./mind";

const known: Partial<Kept> = { name: "Alex", wish: { text: "I want to sell my car.", short: "sell my car", picture: "own", asked: "Which part?", told: "The papers." }, awake: true, did: ["engine", "voice"], at: "light" };
const ask = async (over: Partial<SmallDaemon> = {}): Promise<Room> => {
  const room = await begun({ kept: known, daemon: { view: { ...settings(), engine: "claude_code" }, ...over } });
  await room.asked("light");
  await room.quiet();
  return room;
};
const QUESTION = "What is the capital of France?";

describe("a question for her mind", () => {
  it("is answered at once when the answer is quick", async () => {
    const room = await ask({ think: 800, answer: "Paris." });
    await room.type(QUESTION);
    await room.until(() => room.said.at(-1) === "Paris.", "the answer");
    expect(room.said).not.toContain("g.think");
    // and then the question she had asked is there again
    await room.until(() => room.words.includes("in what light?"), "her own question");
  });

  it("is thought about while the meeting goes on, and brought at a quiet moment", async () => {
    const room = await ask({ think: 9000, answer: "Paris." });
    await room.type(QUESTION);
    await room.until(() => room.said.at(-1) === "g.think", "her word for it");
    expect(room.view.labels.mind.busy).toMatch(/^Thinking/);
    await room.press("night");
    await room.asked("form");
    await room.until(() => room.said.at(-1) === "Paris.", "the answer");
    expect(room.said.at(-2)).toBe("g.about");
    expect(room.view.caption!.tag).toBe("Written by Claude just now");
    expect(room.view.labels.mind.busy).toBe("");
  });

  it("knows what the meeting is about, and never more than it was told", async () => {
    const room = await ask();
    await room.type(QUESTION);
    await room.pass(100);
    const [body] = room.daemon.told<MeetingAskBody>("ask");
    expect(body).toMatchObject({ text: QUESTION, kind: "question" });
    expect(body!.about!.split("\n")).toEqual([
      "You are asking short questions about how you should be.",
      'First on your list for them: "I want to sell my car."',
      "You are working on it right now, while you talk. They see it when the setup is done.",
      'You asked them about it: "Which part?" They answered: "The papers."',
      `They said: "${QUESTION}"`,
    ]);
    // the daemon adds the name by itself, so it is not sent twice
    expect(body!.about).not.toContain("Alex");
  });

  it("makes room for a newer one", async () => {
    const room = await ask({ think: 9000 });
    await room.type(QUESTION);
    await room.pass(2500);
    room.daemon.answer = "Rome.";
    await room.type("And the capital of Italy?");
    await room.until(() => room.said.at(-1) === "Rome.", "the newer answer");
    expect(room.said.filter((x) => x === "Rome.")).toHaveLength(1);
  });

  it("goes on with the sentence she was in when somebody made her wait", async () => {
    const answer = "Start with the guest list. It decides the room. Then the food.";
    const room = await ask({ think: 200, answer });
    room.live.speaks = true;
    await room.type(QUESTION);
    await room.until(() => room.said.at(-1) === answer && room.view.caption!.lit > 6, "her second sentence");
    room.live.emit("start");
    room.live.emit("interrupted", { id: "", heard: "Start with the guest list. It decides", rest: "the room. Then the food.", part: 0.54, more: false, ms: 300 });
    room.sound.cut();
    await room.say("Hold on a second.");
    await room.pass(3000);
    await room.say("Go on.");
    expect(room.said.slice(-2)).toEqual(["g.wait", "It decides the room. Then the food."]);
    expect(room.view.caption!.tag).toMatch(/^Written by Claude/);
    await room.quiet();
    expect(room.words).toContain("in what light?");
  });

  it("makes way for what they ask into the middle of it", async () => {
    const answer = "Start with the guest list. It decides the room. Then the food.";
    const room = await ask({ think: 200, answer });
    room.live.speaks = true;
    await room.type(QUESTION);
    await room.until(() => room.said.at(-1) === answer && room.view.caption!.lit > 6, "her second sentence");
    room.live.emit("start");
    room.live.emit("interrupted", { id: "", heard: "", rest: answer, part: 0.5, more: false, ms: 300 });
    room.sound.cut();
    await room.say("Why?");
    expect(room.said.at(-1)).toBe("y.l");
    // her reason stands there until she has said it, and only then her question
    await room.pass(1100);
    expect(room.sound.busy).toBe(true);
    expect(room.said.at(-1)).toBe("y.l");
    expect(room.words).toContain("easy on your eyes");
    await room.quiet();
    expect(room.words).toContain("in what light?");
  });

  it("has an honest end when nothing comes back", async () => {
    const room = await ask({ refuse: { ask: "The network is down." }, think: 200 });
    await room.type(QUESTION);
    await room.until(() => room.said.at(-1) === "g.nomind", "her words for it");
    expect(room.view.note!.text).toBe("The network is down.");
    room.daemon.refuse.ask = "You have hit your session limit.";
    await room.type(QUESTION);
    await room.until(() => room.said.at(-1) === "g.limit", "her words for the limit");
    expect(room.view.note!.text).toBe("You have hit your session limit.");
  });
});

describe("who wrote it", () => {
  it("stands there, or that it was simulated", () => {
    expect(wroteTag({ engine: "codex", simulated: false })).toBe("Written by ChatGPT just now");
    expect(wroteTag({ engine: "scripted", simulated: true })).toBe("Simulated, no model wrote this");
    expect(engineName("claude_api")).toBe("Claude");
    expect(engineName("openai_api")).toBe("OpenAI");
    expect(engineName("local")).toBe("the model on this computer");
  });
});
