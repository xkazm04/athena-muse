// What follows from what somebody says. What a sentence means has its own tests (understand/); here stands what the
// meeting does with it: nothing is written down that was not meant, everything has an answer, and nobody is caught in
// a question because the right words do not come.

import { describe, expect, it } from "vitest";
import type { Kept } from "../kept";
import { engines, settings } from "../testing/daemon";
import { begun, type How, type Room } from "../testing/room";

const known: Partial<Kept> = { name: "Alex", wish: { text: "I want to sell my car.", short: "sell my car", picture: "own" } };
const awake: Partial<Kept> = { ...known, did: ["engine"], awake: true };
/** Claude is in force already. */
const claude = (over: How["daemon"] = {}): How["daemon"] => ({ view: { ...settings(), engine: "claude_code" }, ...over });
const last = (room: Room) => room.said.at(-1);

describe("a name", () => {
  it("is read back when it was heard, and taken as it stands when it was typed", async () => {
    const room = await begun({ ears: "here" });
    await room.asked("ears");
    await room.press("yes");
    await room.asked("name");
    expect(last(room)).toBe("n.name.v");
    room.live.near = { Tomash: [{ n: "Tomáš", d: 0.02 }, { n: "Tamás", d: 0.05 }] };
    await room.say("I'm Tomash.");
    await room.asked("name", "yes");
    expect(room.scene.line.letters).toBe("Tomáš");
    await room.say("No.");
    // the second guess is the next one that sounds like it
    await room.asked("name", "yes");
    await room.until(() => room.scene.line.letters === "Tamás", "the second guess");
    await room.say("No, it's Tomek.");
    await room.until(() => room.scene.line.letters === "Tomek", "their own correction");
    await room.asked("name", "yes");
    await room.say("Yes.");
    await room.asked("wish");
    expect(room.daemon.told("setPerson")).toEqual(["Tomek"]);
  });

  it("is not what somebody says about their day, and nobody has to find the words she waits for", async () => {
    const room = await begun();
    await room.asked("name");
    await room.type("I'm tired");
    expect(last(room)).toBe("n.huh");
    expect(room.daemon.told("setPerson")).toEqual([]);
    // said once more it is meant, and she reads it back
    await room.type("Tired");
    await room.asked("name", "yes");
    expect(room.scene.line.letters).toBe("Tired");
    await room.press("yes");
    await room.asked("wish");
    expect(room.kept.name).toBe("Tired");
  });

  it("can be left out, and can be changed at any time", async () => {
    const room = await begun();
    await room.asked("name");
    await room.type("later");
    await room.asked("wish");
    expect(room.said).toContain("n.name.l");
    await room.type("call me Alex");
    await room.pass(300);
    expect(room.kept.name).toBe("Alex");
    expect(room.daemon.view.person.name).toBe("Alex");
    // the question is still there
    await room.quiet();
    expect(room.words).toContain("What would you like off your mind?");
  });

  it("is hers to say only when the daemon could keep it", async () => {
    const room = await begun({ daemon: { refuse: { setPerson: "The disk is full." } } });
    await room.asked("name");
    await room.type("Alex");
    await room.until(() => room.view.note?.text === "The disk is full.", "the reason");
    await room.until(() => room.said.includes("g.unkept"), "her own words for it");
  });
});

describe("a wish", () => {
  const at = { ...known, wish: null, at: "wish" as const };

  it("is written down in their own words", async () => {
    const room = await begun({ kept: at });
    await room.asked("wish");
    await room.type("i want to sell my car");
    await room.asked("engine", "claude");
    expect(room.kept.wish).toEqual({ text: "I want to sell my car.", short: "Selling my car", picture: "own" });
  });

  it("is one of her cards when they take it, and she remembers that the words were hers", async () => {
    const room = await begun({ kept: at });
    await room.asked("wish");
    await room.type("the trip to Japan");
    await room.asked("engine", "claude");
    expect(room.kept.wish).toMatchObject({ picture: "japan", card: true });
  });

  it("is not a remark about her", async () => {
    const room = await begun({ kept: at });
    await room.asked("wish");
    await room.type("you look like glass");
    expect(last(room)).toBe("g.huh");
    expect(room.kept.wish).toBeNull();
  });

  it("is asked about when it sounds like a question, and can be put right in the same breath", async () => {
    const room = await begun({ kept: at });
    await room.asked("wish");
    await room.type("How do I sell my house?");
    await room.asked("wish", "yes");
    expect(room.view.caption!.tag).toBe("“How do I sell my house?”");
    await room.type("no, I want to sell my car");
    await room.asked("engine", "claude");
    expect(room.kept.wish!.short).toBe("Selling my car");
  });
});

describe("typed words", () => {
  const on = (room: Room) => room.view.heard;

  it("stand on the line for a moment, beside her answer to them", async () => {
    const room = await begun({ kept: { name: "Alex", at: "wish" } });
    await room.asked("wish");
    const { n } = room.view.caption!;
    await room.type("the trip to Japan");
    await room.until(() => room.view.caption!.n > n, "her answer");
    expect(on(room)).toEqual({ text: "the trip to Japan", done: true });
  });

  it("are as many as there is room for", async () => {
    const room = await begun({ kept: { ...awake, at: "light" } });
    await room.asked("light");
    const long = `${"Tell me about the light by the sea in the evening. ".repeat(8)}Why?`;
    await room.type(long);
    expect(on(room)!.text.length).toBeLessThan(145);
    expect(on(room)!.text).toMatch(/ the light by the sea…$|\w…$/);
    expect(long.startsWith(on(room)!.text.slice(0, -1))).toBe(true);
  });

  it("are not shown where they are written anyway, and never when they are a key", async () => {
    const room = await begun({ kept: { at: "name" } });
    await room.asked("name");
    await room.type("Alex");
    expect(on(room)).toBeNull();
    const later = await begun({ kept: { ...awake, at: "light" } });
    await later.asked("light");
    await later.type("sk-synthetic-not-a-real-key-0000");
    expect(on(later)).toBeNull();
  });

  it("leave when only half of them was understood and she goes on", async () => {
    const room = await begun({ kept: { ...awake, at: "light" }, ears: "here" });
    await room.asked("light");
    room.live.emit("words", "I would", false, 0.9);
    expect(on(room)).toEqual({ text: "I would", done: false });
    room.meeting.act("why");
    await room.pass(300);
    expect(on(room)).toBeNull();
  });
});

describe("a yes", () => {
  it("takes the card she just spoke of, not the one she would take", async () => {
    const all = engines({ codex: { readiness: "ready", sign_in: "signed_in" } });
    const room = await begun({ kept: { ...known, at: "engine" }, daemon: { view: settings(all) } });
    await room.asked("engine", "claude");
    await room.type("What about ChatGPT?");
    await room.pass(100);
    expect(last(room)).toBe("e.chatgpt.h");
    await room.type("yes");
    await room.hangs("paper");
    expect(room.said).toContain("e.chatgpt.a");
    expect(room.said).not.toContain("e.claude.a");
  });

  it("is what she waits for after a card she is not sure about: it stands out, and she asks", async () => {
    const room = await begun({ kept: { ...known, awake: true, did: ["engine"], at: "candour" } });
    await room.asked("candour", "once");
    // heard so, for "say it straight"
    await room.say("Say it's straighter.");
    await room.until(() => last(room) === "g.that", "her question");
    expect(room.said.slice(-2)).toEqual(["c.once.h", "g.that"]);
    expect([room.view.hanging?.near, room.kept.did]).toEqual(["once", ["engine"]]);
    // the words that stand there are the ones a yes belongs to
    await room.pass(6000);
    expect(room.view.caption!.words.join(" ")).toBe("That one?");
    expect(room.view.hanging?.near).toBe("once");
    await room.say("Yes.");
    await room.until(() => room.kept.did.includes("candour"), "the choice");
    expect(room.said).toContain("c.once.a");
  });

  it("and a no lets go of that card: she asks which one it is", async () => {
    const room = await begun({ kept: { ...known, awake: true, did: ["engine"], at: "candour" } });
    await room.asked("candour", "once");
    await room.say("Say it's straighter.");
    await room.until(() => last(room) === "g.that", "her question");
    await room.quiet();
    await room.say("No.");
    await room.until(() => last(room) === "g.which", "which one");
    expect(room.view.hanging?.near).toBeNull();
    await room.quiet();
    await room.say("Yes.");
    expect(room.kept.did).toEqual(["engine"]);
    await room.say("Push back.");
    await room.until(() => room.kept.did.includes("candour"), "the choice");
    expect(room.said).toContain("c.push.a");
  });

  it("belongs to no card any more once the hand is on another one", async () => {
    const room = await begun({ kept: { ...known, awake: true, did: ["engine"], at: "candour" } });
    await room.asked("candour", "once");
    await room.type("What about push back?");
    await room.until(() => last(room) === "g.that", "her question");
    expect(room.view.hanging?.near).toBe("push");
    room.meeting.over("along", true);
    expect(room.view.hanging?.near).toBeNull();
    // what she asked about that card is over: her question comes back to the page
    await room.until(() => room.view.caption!.words.join(" ").includes("wrong"), "her question");
    await room.type("yes");
    await room.pass(300);
    expect(room.kept.did).not.toContain("candour");
  });

  it("takes her pick when she has spoken of nothing else", async () => {
    const room = await begun({ kept: { ...known, at: "engine" } });
    await room.asked("engine", "claude");
    await room.type("yes");
    await room.hangs("paper");
    expect(room.said).toContain("e.claude.a");
  });

  it.each(["yes", "this one"])("is no answer to what has no yes: %s", async (text) => {
    const room = await begun({ kept: { ...awake, at: "candour", did: ["engine", "voice", "light", "form", "manner"] } });
    await room.asked("candour");
    await room.type(text);
    expect(last(room)).toBe("g.which");
    expect(room.kept.did).not.toContain("candour");
  });
});

describe("a question to her", () => {
  it.each([
    ["why?", "y.l"],
    ["is my password safe?", "a.access"],
    ["where do my notes go?", "a.safe"],
    ["what can you see?", "a.see"],
    ["do you speak Czech?", "a.language"],
    ["can I change this later?", "a.change"],
    ["are you a real person?", "a.real"],
    ["how long will this take?", "a.long.on"],
    ["why should I trust you?", "a.trust.on"],
    ["hello", "g.hello"],
    ["thank you", "g.thanks"],
  ])("%s is answered from her own lines, and the question stays", async (text, line) => {
    const room = await begun({ kept: { ...awake, at: "light", did: ["engine", "voice"] }, daemon: claude() });
    await room.asked("light");
    await room.type(text);
    expect(last(room)).toBe(line);
    await room.quiet();
    await room.pass(2000);
    expect(room.words).toContain("in what light?");
    expect(room.daemon.told("ask")).toEqual([]);
  });

  it("goes to her mind when she has nothing ready, and says who wrote the answer", async () => {
    const room = await begun({ kept: { ...awake, at: "light", did: ["engine", "voice"] }, daemon: claude({ think: 900, answer: "Paris, as far as I know." }) });
    await room.asked("light");
    await room.type("What is the capital of France?");
    await room.until(() => last(room) === "Paris, as far as I know.", "her answer");
    expect(room.view.caption!.tag).toBe("Written by Claude just now");
    expect(room.daemon.told("ask")).toEqual([{ text: "What is the capital of France?", kind: "question", about: expect.stringContaining("sell my car") }]);
  });

  it("is not answered with what is over: that she needs a mind, that her first message is still to be seen", async () => {
    const before = await begun({ kept: { ...known, wish: null, at: "engine" } });
    await before.asked("engine", "claude");
    await before.type("how long will this take?");
    expect(last(before)).toBe("a.long");
    await before.type("why should I trust you?");
    expect(last(before)).toBe("a.trust");
  });

  it("goes nowhere before she has a mind", async () => {
    const room = await begun({ kept: { ...known, wish: null, at: "engine" } });
    await room.asked("engine", "claude");
    await room.type("What is the capital of France?");
    expect(last(room)).toBe("g.mind");
    expect(room.daemon.told("ask")).toEqual([]);
  });

  it("is answered at the paper, too, with the two ways to sign", async () => {
    const room = await begun({ kept: { ...known, at: "engine" } });
    await room.asked("engine", "claude");
    await room.press("claude");
    await room.hangs("paper");
    await room.type("how do I sign?");
    expect(last(room)).toBe("s.how");
    await room.type("why?");
    expect(last(room)).toBe("y.s");
  });

  it("I can't hear you: she is heard from then on, and says it again", async () => {
    const room = await begun({ kept: { ...awake, at: "light", did: ["engine", "voice"] } });
    await room.asked("light");
    room.meeting.sound(false);
    await room.type("I can't hear you");
    expect(room.view.soundOn).toBe(true);
    expect(room.words).toContain("in what light?");
    // she was on already: then it is the computer
    await room.type("I can't hear you");
    expect(last(room)).toBe("a.loud");
  });
});

describe("several things in one breath", () => {
  it("are all changed, and none of them is asked about any more", async () => {
    const room = await begun({ kept: { ...awake, at: "light", did: ["engine", "voice"] } });
    await room.asked("light");
    await room.type("day, and I'd like you as glass");
    await room.asked("manner");
    expect(room.daemon.view.look).toMatchObject({ palette: "pearl", form: "glass" });
    expect(room.kept.did).toEqual(expect.arrayContaining(["light", "form"]));
  });
});

describe("a way of talking that needs a download", () => {
  const size = (room: Room, id: string) => (room.deck?.kind === "cards" ? room.deck.cards.find((c) => c.id === id) : undefined);

  it("is not settled in passing: it is asked about in its turn, with its size, and she would take what they named", async () => {
    const room = await begun({ kept: { ...awake, at: "voice" }, daemon: claude() });
    await room.asked("voice");
    await room.type("You talk and I type.");
    await room.quiet();
    expect(last(room)).toBe("n.a");
    expect(room.kept.did).not.toContain("hear");
    expect(room.daemon.told("setVoice")).toEqual([]);
    for (const step of ["voice", "light", "form", "manner", "candour"] as const) {
      await room.asked(step);
      room.meeting.act("later");
    }
    await room.asked("hear", "half");
    expect(size(room, "half")).toMatchObject({ suggested: true, sub: expect.stringMatching(/\d+ MB/) });
    expect(room.daemon.told("installVoice")).toEqual([]);
    await room.press("half");
    await room.until(() => room.daemon.told("installVoice").length === 1, "the download");
  });

  it("is asked about once more when they had chosen another one, and then she goes on where she was", async () => {
    const did: Kept["did"] = ["engine", "voice", "light", "form", "manner", "candour", "hear"];
    const room = await begun({ kept: { ...awake, did, later: ["candour"], at: "summary" }, daemon: claude() });
    await room.asked("summary");
    await room.type("You talk and I type.");
    await room.asked("hear", "half");
    expect(size(room, "half")).toMatchObject({ suggested: true });
    expect(room.daemon.told("installVoice")).toEqual([]);
    await room.press("text");
    await room.asked("summary");
    expect(room.daemon.told("installVoice")).toEqual([]);
  });
});

describe("a key that is held", () => {
  it("is one answer, and takes nothing of what is asked next", async () => {
    const did: Kept["did"] = ["engine", "voice", "light", "form", "manner"];
    for (const key of ["Enter", "1"]) {
      const room = await begun({ kept: { ...awake, did, at: "candour" }, daemon: claude() });
      await room.asked("candour");
      await room.key(key, 12_000, true);
      await room.asked("hear");
      expect(room.kept.did, key).toEqual([...did, "candour"]);
    }
  });
});

describe("while she had asked nothing", () => {
  it("an answer counts for the question she is about to ask", async () => {
    const room = await begun({ kept: { ...awake, at: "pace" } });
    await room.asked("pace");
    await room.press("ask");
    await room.until(() => room.view.foot === null, "a moment between two questions");
    await room.type("I'll take Emma");
    await room.until(() => room.kept.did.includes("voice"), "the voice");
    expect(room.kept.voice).toBe("bf_emma");
  });

  it("a wish to change something is not lost", async () => {
    const room = await begun({ kept: { ...awake, at: "candour", did: ["engine", "voice", "light", "form", "manner"] } });
    await room.asked("candour");
    await room.press("push");
    await room.until(() => room.said.at(-1) === "c.push.a", "her answer");
    await room.type("change the light");
    await room.asked("light");
    await room.press("day");
    await room.asked("hear");
    expect(room.daemon.view.look.palette).toBe("pearl");
  });

  it("she waits while somebody speaks, and goes on when it was nothing", async () => {
    const room = await begun({ ears: "here", kept: { ...known, wish: null, at: "wish" } });
    room.meeting.hands.dot();
    await room.asked("wish");
    await room.press("japan");
    await room.until(() => room.view.foot === null && !room.sound.busy, "a moment between two questions");
    const { length } = room.said;
    room.live.turn = true;
    room.live.emit("start");
    await room.pass(8000);
    expect(room.said.length - length).toBeLessThanOrEqual(1);
    room.live.turn = false;
    room.live.emit("lost", false);
    await room.asked("engine", "claude");
  });
});

describe("the buttons at the foot", () => {
  it("mean the same as the words", async () => {
    const room = await begun({ kept: { ...awake, at: "light", did: ["engine", "voice"], voice: "af_bella" } });
    await room.asked("light");
    room.meeting.act("why");
    await room.pass(50);
    expect(last(room)).toBe("y.l");
    room.meeting.act("decide");
    await room.asked("form");
    expect(room.said).toContain("g.decide");
    room.meeting.act("later");
    await room.asked("manner");
    expect(room.kept.later).toEqual(["form"]);
    room.meeting.act("back");
    await room.asked("form");
  });

  it("do not put off what she cannot be without, and say why", async () => {
    const room = await begun({ kept: { ...known, at: "engine" } });
    await room.asked("engine", "claude");
    expect(room.view.foot).toMatchObject({ later: false });
    await room.type("later");
    expect(last(room)).toBe("e.need");
  });

  it("offer help only twice, and never at a signature", async () => {
    const room = await begun({ kept: { ...awake, at: "light", did: ["engine", "voice"] } });
    await room.asked("light");
    await room.pass(170_000);
    expect(room.said.filter((x) => x === "g.idle").length).toBe(1);
    await room.press("night");
    await room.asked("form");
    await room.pass(170_000);
    room.meeting.deck({ do: "keep" });
    await room.asked("manner");
    await room.pass(170_000);
    expect(room.said.filter((x) => x === "g.idle").length).toBe(2);
  });
});

describe("a long silence", () => {
  const all: Kept["did"] = ["voice", "light", "form", "manner", "candour", "hear"];
  const silences: [string, Kept["at"], Partial<Kept>, string][] = [
    ["can be ended by her", "light", { ...awake, did: ["engine", "voice"] }, "g.idle"],
    ["can wait for another day", "wish", { name: "Alex", wish: null }, "n.idle"],
    ["can be ended by her in all of them", "pace", awake, "g.idle"],
    ["can be ended by her with what is still open", "summary", { ...awake, did: ["engine", ...all], later: ["hear"] }, "g.idle"],
  ];
  it.each(silences)("%s, where the question allows it", async (_, step, kept, line) => {
    const room = await begun({ kept: { ...kept, at: step } });
    await room.asked(step);
    await room.pass(40_000);
    expect(["g.idle", "n.idle", "g.wait"].filter((x) => room.said.includes(x))).toEqual([line]);
  });

  it("is only given time where neither can be offered: they sign in somewhere else meanwhile", async () => {
    const room = await begun({ kept: { ...known, at: "engine" }, daemon: { view: settings(engines({ claude_code: { sign_in: "signed_out" } })) } });
    await room.asked("engine", "claude");
    await room.press("claude");
    await room.until(() => room.said.at(-1) === "e.signin", "the way in");
    await room.pass(40_000);
    expect(["g.idle", "n.idle", "g.wait"].filter((x) => room.said.includes(x))).toEqual(["g.wait"]);
  });
});

describe("the place among the short questions", () => {
  it("counts what is asked, and says nothing when there is only one", async () => {
    const all = await begun({ kept: { ...awake, at: "voice" } });
    await all.asked("voice");
    expect(all.view.foot!.place).toEqual({ step: "voice", n: 1, of: 6 });
    await all.press("af_heart");
    all.meeting.deck({ do: "keep" });
    await all.asked("light");
    expect(all.view.foot!.place).toEqual({ step: "light", n: 2, of: 6 });
  });
  it("is not there for a single one", async () => {
    const one = await begun({ kept: { ...awake, at: "hear", did: ["engine", "voice", "light", "form", "manner", "candour"] } });
    await one.asked("hear");
    expect(one.view.foot!.place).toBeNull();
  });
});
