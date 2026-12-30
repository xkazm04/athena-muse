// How they talk from tomorrow on, how she puts things, and how a meeting ends that she slept through.

import { describe, expect, it } from "vitest";
import type { VoiceBody } from "../../../lib/contract";
import type { Kept, StepId } from "../kept";
import { candourOf, dialsOf, hearOf, mannerOf, type MannerPick } from "../talk/her";
import { engines, settings, voiceHere } from "../testing/daemon";
import { begun, type How, type Room } from "../testing/room";
import { wordsFor } from "../talk/work";

const ORDER: StepId[] = ["engine", "voice", "light", "form", "manner", "candour", "hear"];
const WISH = { text: "I want to sell my car.", short: "sell my car", picture: "own" as const };
const at = (step: StepId, how: How = {}): How => {
  const kept: Partial<Kept> = { name: "Alex", wish: WISH, awake: true, at: step, did: ORDER.slice(0, ORDER.indexOf(step)) };
  return { ...how, kept: { ...kept, ...how.kept } };
};
const cards = (room: Room) => (room.deck?.kind === "cards" ? Object.fromEntries(room.deck.cards.map((c) => [c.id, c])) : {});

describe("how they talk every day", () => {
  it("states the size before anything is chosen, and downloads only what they chose", async () => {
    const room = await begun(at("hear"));
    await room.asked("hear");
    expect(cards(room).here!.sub).toContain("505");
    expect(cards(room).half!.sub).toContain("356");
    await room.press("half");
    await room.until(() => room.kept.did.includes("hear"), "the answer to be kept");
    expect(room.daemon.told("installVoice")).toEqual([{ side: "speak", size_mb: 356 }]);
    expect(room.daemon.told<VoiceBody>("setVoice")).toEqual([{ hear: "off", speak: "on_device", voice: "af_heart" }]);
    expect(room.daemon.view.tone.talking.mode).toBe("summaries");
  });

  it("is text when she is asked to choose and a download would be needed: that one is theirs to start", async () => {
    const room = await begun(at("hear"));
    await room.asked("hear");
    await room.type("you choose");
    await room.until(() => room.kept.did.includes("hear"), "the answer to be kept");
    expect(room.said).toContain("h.auto");
    expect(room.daemon.told("installVoice")).toEqual([]);
    expect(room.daemon.view.tone).toMatchObject({ hearing: { mode: "type" }, talking: { mode: "text" } });
    expect(room.view.labels.hear.value).toBe("Only text");
  });

  it("is both ways when all of it is here already", async () => {
    const ready = { state: "ready" as const, size_mb: 100 };
    const room = await begun(at("hear", { daemon: { voice_: voiceHere(ready as never, ready as never) } }));
    await room.asked("hear");
    await room.type("you choose");
    await room.until(() => room.kept.did.includes("hear"), "the answer to be kept");
    expect(room.said).toContain("g.decide");
    expect(room.daemon.told("installVoice")).toEqual([]);
    expect(room.daemon.view.tone).toMatchObject({ hearing: { mode: "whisper" }, talking: { mode: "talk" } });
  });

  it("goes on as it was here: who has listened to her will want to hear her, and who turned the sound off will not", async () => {
    const mine = (room: Room) => Object.values(cards(room)).filter((c) => c.suggested).map((c) => c.id);
    const room = await begun(at("hear"));
    await room.asked("hear");
    expect(mine(room)).toEqual(["half"]);
    room.meeting.dispose();
    const quiet = await begun(at("hear"));
    quiet.meeting.sound(false);
    await quiet.asked("hear");
    expect(mine(quiet)).toEqual(["text"]);
  });

  it("is not suggested on this computer where her voice reads another language only, even when all of it is here", async () => {
    const ready = { state: "ready" as const, size_mb: 100 };
    const room = await begun(at("hear", { spoken: false, daemon: { voice_: voiceHere(ready as never, ready as never) } }));
    await room.asked("hear");
    expect(room.deck?.kind === "cards" && room.deck.cards.filter((c) => c.suggested).map((c) => c.id)).toEqual(["text"]);
    room.meeting.act("decide");
    await room.until(() => room.kept.did.includes("hear"), "the answer to be kept");
    expect(room.daemon.view.tone).toMatchObject({ hearing: { mode: "type" }, talking: { mode: "text" } });
  });

  it("offers OpenAI's voice only to somebody who is signed in there, and says where it goes", async () => {
    const without = await begun(at("hear"));
    await without.asked("hear");
    expect(without.cards).toEqual(["here", "half", "text"]);
    without.meeting.dispose();
    const signed = settings(engines({ codex: { readiness: "ready", sign_in: "signed_in" } }));
    const room = await begun(at("hear", { daemon: { view: signed } }));
    await room.asked("hear");
    expect(room.cards).toEqual(["here", "half", "openai", "text"]);
    await room.type("What about OpenAI?");
    await room.pass(100);
    expect(room.said.at(-1)).toBe("h.openai.h");
  });

  it("does not offer it when only this computer may be used", async () => {
    const view = { ...settings(engines({ codex: { readiness: "ready", sign_in: "signed_in" } })), local_only: true };
    const room = await begun(at("hear", { daemon: { view } }));
    await room.asked("hear");
    expect(room.cards).not.toContain("openai");
  });

  it("tells them when the download does not start, at a quiet moment", async () => {
    const room = await begun(at("hear", { daemon: { refuse: { installVoice: "There is no space left." } } }));
    await room.asked("hear");
    await room.press("here");
    await room.until(() => room.view.note?.text === "There is no space left.", "the reason");
    await room.until(() => room.said.includes("h.fail"), "her words for it");
  });

  it("cannot be on this computer where the daemon has nothing for it", async () => {
    const room = await begun(at("hear", { daemon: { voice_: { ...voiceHere(), here: undefined } } }));
    await room.asked("hear");
    expect(cards(room).here).toMatchObject({ closed: true });
    expect(cards(room).half).toMatchObject({ closed: true });
  });
});

describe("how she puts things", () => {
  it("is heard while the point moves, and each of the nine places is a dial of its own", async () => {
    const nine = [0, 1, 2].flatMap((x) => [0, 1, 2].map((y) => `${x}${y}` as MannerPick));
    expect(nine.map((p) => mannerOf({ warmth: dialsOf(p).warmth, brevity: dialsOf(p).brevity, challenge: 2, initiative: 1 }))).toEqual(nine);
    const room = await begun(at("manner"));
    await room.asked("manner");
    room.meeting.deck({ do: "move", at: [1.7, 0.2], held: true });
    room.meeting.deck({ do: "move", at: [1.8, 0.3], held: false });
    await room.until(() => room.said.at(-1) === "o.o.20", "the same news, kind and short");
    expect(room.deck).toMatchObject({ kind: "manner", at: [2, 0], on: "20", held: false });
    await room.key("ArrowLeft");
    await room.key("ArrowDown");
    await room.until(() => room.said.at(-1) === "o.o.11", "even and balanced");
    await room.key("ArrowUp");
    await room.key("Enter");
    await room.asked("candour");
    expect(room.daemon.told("setTone")).toEqual([{ writing: { warmth: 2, brevity: 3 } }]);
  });

  it("begins short for somebody who answers fast, and says why", async () => {
    const room = await begun(at("manner", { kept: { quick: true } }));
    await room.asked("manner");
    expect(room.said.at(-1)).toBe("o.q.b");
    expect(room.deck).toMatchObject({ on: "10" });
  });

  it("reads back what the settings say", () => {
    const w = { warmth: 4, brevity: 0, challenge: 4, initiative: 1 };
    expect([mannerOf(w), candourOf(w), candourOf({ ...w, challenge: 0 }), candourOf({ ...w, challenge: 2 })]).toEqual(["22", "push", "along", "once"]);
    const tone = settings().tone;
    expect(hearOf(tone)).toBe("text");
    expect(hearOf({ ...tone, talking: { ...tone.talking, mode: "summaries" } })).toBe("half");
    expect(hearOf({ ...tone, hearing: { ...tone.hearing, mode: "whisper" }, talking: { ...tone.talking, mode: "summaries" } })).toBe("here");
    expect(hearOf({ ...tone, hearing: { ...tone.hearing, mode: "whisper" } })).toBe("ear");
    expect(hearOf({ ...tone, hearing: { ...tone.hearing, mode: "system" } })).toBe("openai");
  });
});

describe("a meeting without the first message", () => {
  /** They chose an engine, did not sign, and let her choose the rest. */
  async function asleep(how: How = {}): Promise<Room> {
    const room = await begun(at("engine", { ...how, kept: { awake: false, did: [], ...how.kept } }));
    await room.asked("engine", "claude");
    await room.press("claude");
    await room.hangs("paper");
    room.meeting.deck({ do: "other" });
    await room.asked("pace");
    await room.press("auto");
    await room.asked("summary", "yes");
    return room;
  }

  it("offers it once more at the end, and she wakes up when it is signed", async () => {
    const room = await asleep();
    expect(room.said.at(-1)).toBe("z.wake");
    await room.type("yes");
    await room.sign();
    await room.until(() => room.kept.awake, "her eyes");
    await room.asked("sign");
    await room.type("The papers.");
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.page.ended).toEqual({ at: "page", words: expect.stringContaining("My answer: The papers."), begun: true });
    expect(room.kept.done).toBe(true);
  });

  it.each([
    ["the day it is, where her voice has it", [], "t.0.e"],
    ["something else, where it has not", ["t.0.e"], "t.woke"],
  ] as const)("and nothing was on their mind: she wakes up with %s", async (_, stale, line) => {
    const room = await asleep({ stale, kept: { wish: null } });
    await room.type("yes");
    await room.sign();
    await room.until(() => room.kept.awake, "her eyes");
    await room.until(() => room.said.includes(line), "her first words");
    expect(room.said.filter((x) => x === "t.0.e" || x === "t.woke")).toEqual([line]);
  });

  it("is not over when they say no: the words wait at home, and nothing has gone out", async () => {
    const room = await asleep();
    await room.press("no");
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.said).toContain("f.wait");
    expect(room.said).not.toContain("f.go");
    expect(room.page.ended).toEqual({ at: "home", words: WISH.text });
    expect(room.kept).toMatchObject({ done: false, at: "summary", wish: WISH });
    expect(room.daemon.told("send")).toEqual([]);
  });
});

describe("what the wish's own page begins with", () => {
  it("is only what they wrote, and her question when they answered it", () => {
    expect(wordsFor(WISH)).toBe(WISH.text);
    expect(wordsFor({ ...WISH, asked: "Which part?" })).toBe(WISH.text);
    expect(wordsFor({ ...WISH, asked: "Which part?", told: "The papers." })).toBe("I want to sell my car.\n\nYou asked me: “Which part?”\nMy answer: The papers.");
  });
});
