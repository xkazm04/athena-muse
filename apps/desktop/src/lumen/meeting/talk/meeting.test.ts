// The whole meeting, walked: its order, what each answer changes, how it is put off, broken off, picked up again
// and brought to its end.

import { describe, expect, it } from "vitest";
import type { LookBody, ToneBody } from "../../../lib/contract";
import { ALL_FORMS } from "../forms";
import { parseKept, type Kept, type StepId } from "../kept";
import { settings, THOUGHT } from "../testing/daemon";
import { begun, saidWish, type Room } from "../testing/room";

const WISH = { text: "I want to sell my car.", short: "sell my car", picture: "own" as const };
const known: Partial<Kept> = { name: "Alex", wish: WISH };
/** Everything up to the short questions is done, and she is awake. */
const awake: Partial<Kept> = { ...known, did: ["engine"], awake: true };
/** Claude is in force already. */
const thinking = (room: Room) => (room.daemon.view = { ...room.daemon.view, engine: "claude_code" });

describe("a whole meeting", () => {
  it("goes from the first touch to the page of what was on their mind", async () => {
    const room = await begun();
    const { daemon, meeting } = room;
    await room.asked("name");
    expect(room.said).toEqual(["hi.e", "n.name"]);
    await room.type("Alex");
    await room.asked("wish");
    expect(room.said).toContain("n.name.a");
    await room.press("wedding");
    await room.asked("engine", "claude");
    // she says herself that she only reads from a script so far, and nobody was asked to think
    expect(room.said).toContain("in.mind");
    expect(daemon.calls.map((c) => c.what)).toEqual(["setPerson"]);
    await room.press("claude");

    await room.sign();
    expect(daemon.told("send")).toEqual([{ engine: "claude_code", text: expect.stringContaining(saidWish("wedding")) }]);
    // her first thought stands there with who wrote it and how long it took
    await room.asked("sign");
    await room.until(() => room.words === THOUGHT);
    expect(room.view.caption!.tag).toBe("Written by Claude just now");
    expect(room.kept.awake).toBe(true);
    expect(daemon.told("choose")).toEqual([{ engine: "claude_code" }]);
    await room.type("The seating plan.");

    await room.asked("pace");
    await room.press("ask");
    await room.asked("voice");
    await room.press("bf_emma");
    expect(room.said.at(-1)).toBe("v.pv");
    meeting.deck({ do: "keep" });
    await room.asked("light");
    await room.press("dusk");
    await room.asked("form");
    expect(room.cards).toEqual([...ALL_FORMS]);
    await room.press("glass");
    await room.until(() => room.said.at(-1) === "form.glass");
    meeting.deck({ do: "keep" });
    await room.asked("manner");
    meeting.deck({ do: "move", at: [2, 0], held: false });
    meeting.deck({ do: "keep" });
    await room.asked("candour");
    await room.press("push");
    await room.asked("hear");
    await room.press("text");

    await room.until(() => room.page.ended !== null, "the end");
    expect(room.page.ended).toEqual({ at: "page", words: `${saidWish("wedding")}\n\nYou asked me: “${THOUGHT}”\nMy answer: The seating plan.`, begun: true });
    expect(room.kept.done).toBe(true);
    const { look, tone, person } = daemon.view;
    expect(person.name).toBe("Alex");
    expect(look).toMatchObject({ palette: "dune", light_by: "hand", form: "glass" });
    expect(tone.talking.voice).toBe("bf_emma");
    expect(tone.writing).toMatchObject({ warmth: 3, brevity: 3, challenge: 3 });
    expect(tone.hearing.mode).toBe("type");
  });

  it("writes a choice down the moment it is made, so nothing is lost when the window closes", async () => {
    const room = await begun({ kept: { ...awake, at: "light" } });
    await room.asked("light");
    await room.press("day");
    await room.pass(800);
    expect(room.daemon.told<LookBody>("setLook")).toEqual([{ light_by: "hand", palette: "pearl" }]);
    expect(room.kept.did).toContain("light");
  });

  it("lets her choose everything, and says so", async () => {
    const room = await begun({ kept: { ...awake, at: "pace" } });
    thinking(room);
    await room.asked("pace");
    await room.type("you choose");
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.said).toContain("g.decide");
    // it is what the app starts with already, so there is nothing to write
    expect([...room.daemon.told("setLook"), ...room.daemon.told("setTone"), ...room.daemon.told("setVoice")]).toEqual([]);
    expect(room.kept.did).toEqual(expect.arrayContaining(["voice", "light", "form", "manner", "candour", "hear"]));
    expect(room.kept.done).toBe(true);
  });

  it("keeps a question open that was put off, and brings it up at the end", async () => {
    const room = await begun({ kept: { ...awake, at: "candour", did: ["engine", "voice", "light", "form", "manner"] } });
    await room.asked("candour");
    await room.type("later");
    await room.asked("hear");
    expect(room.kept.later).toEqual(["candour"]);
    expect(room.daemon.told("setTone")).toEqual([]);
    await room.press("text");
    await room.asked("summary", "now");
    expect(room.said).toContain("z.some");
    expect(room.view.caption!.tag).toBe("Still open: When I disagree");
    const under = () => (room.deck?.kind === "cards" ? room.deck.cards.map((c) => c.sub) : []);
    expect([room.said.at(-1), ...under()]).toEqual(["z.open.1", "It is short", "It stays in Settings"]);
    await room.press("now");
    await room.asked("candour");
    await room.press("along");
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.daemon.told<ToneBody>("setTone")).toContainEqual({ writing: { challenge: 1 } });
    expect(room.kept.later).toEqual([]);
  });

  it("speaks of several things when it is several", async () => {
    const did: StepId[] = ["engine", "voice", "light", "form", "manner"];
    const room = await begun({ kept: { ...awake, at: "summary", did, later: ["candour", "hear"] } });
    await room.asked("summary", "now");
    expect([room.said.at(-1), room.view.caption!.tag]).toEqual(["z.open", "Still open: When I disagree and Conversation"]);
    expect(room.deck?.kind === "cards" && room.deck.cards.map((c) => c.sub)).toEqual(["They are short", "They stay in Settings"]);
  });

  it("goes back one question, and asks it again", async () => {
    const room = await begun({ kept: { ...awake, at: "light", did: ["engine", "voice"], voice: "af_bella" } });
    await room.asked("light");
    await room.type("go back");
    await room.asked("voice");
    expect(room.said).toContain("g.back");
    expect(room.kept.did).not.toContain("voice");
  });

  it("changes one thing that was decided before, and goes on where it was", async () => {
    const room = await begun({ kept: { ...awake, at: "candour", did: ["engine", "voice", "light", "form", "manner"] } });
    await room.asked("candour");
    await room.type("change the light");
    await room.asked("light");
    await room.press("day");
    await room.asked("candour");
    expect(room.daemon.view.look.palette).toBe("pearl");
    // what is asked once more cannot be put off: the old answer holds until there is a new one
    expect(room.kept.did).toEqual(["engine", "voice", "light", "form", "manner"]);
  });

  it("speaks shorter to somebody who answers fast", async () => {
    const room = await begun({ kept: { ...awake, at: "voice" } });
    await room.asked("voice");
    await room.type("I'll take Emma");
    await room.asked("light");
    await room.press("night");
    await room.asked("form");
    room.meeting.deck({ do: "keep" });
    await room.until(() => room.said.includes("g.quick"), "the shorter way");
    await room.asked("manner");
    expect(room.kept.quick).toBe(true);
  });
});

describe("a meeting that was interrupted", () => {
  const steps: { at: StepId; did: StepId[]; asks: StepId }[] = [
    { at: "name", did: [], asks: "name" },
    { at: "wish", did: [], asks: "wish" },
    { at: "engine", did: [], asks: "engine" },
    { at: "pace", did: ["engine"], asks: "pace" },
    { at: "voice", did: ["engine"], asks: "voice" },
    { at: "light", did: ["engine", "voice"], asks: "light" },
    { at: "form", did: ["engine", "voice", "light"], asks: "form" },
    { at: "manner", did: ["engine", "voice", "light", "form"], asks: "manner" },
    { at: "candour", did: ["engine", "voice", "light", "form", "manner"], asks: "candour" },
    { at: "hear", did: ["engine", "voice", "light", "form", "manner", "candour"], asks: "hear" },
  ];
  it.each(steps)("goes on at $at, without her introduction", async ({ at, did, asks }) => {
    const room = await begun({ kept: { ...known, at, did, awake: did.includes("engine") } });
    await room.asked(asks);
    expect(room.said[0]).toBe("hi.back");
    expect(room.said).not.toContain("hi.e");
  });

  it("goes on after a step there is no longer, and asks nothing twice", async () => {
    // what an earlier Athena kept of somebody who had come as far as her question about a twin
    const did = ["engine", "voice", "light", "form", "manner", "candour", "hear"];
    const kept = parseKept(JSON.stringify({ ...awake, at: "twin", did, later: ["twin"] }));
    expect(kept).toMatchObject({ at: "summary", did, later: [] });
    const room = await begun({ kept });
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.said.slice(0, 2)).toEqual(["hi.back", "z.all"]);
    expect(room.kept.done).toBe(true);
  });

  it("goes back to the engine when there is none that can think", async () => {
    const room = await begun({ kept: { ...known, at: "light", did: ["engine", "voice"], awake: false } });
    await room.asked("engine", "claude");
  });

  it("does not read what was said to her out of the settings: only that a question was answered", async () => {
    const room = await begun({ kept: { ...awake, at: "candour", did: ["engine", "voice", "light", "form", "manner"], later: ["light"] }, daemon: { view: { ...settings(), look: { ...settings().look, form: "ink" }, tone: { ...settings().tone, writing: { warmth: 3, brevity: 3, challenge: 2, initiative: 1 } } } } });
    await room.asked("candour");
    const { labels } = room.view;
    expect(labels.form).toMatchObject({ at: "set", value: "Ink" });
    expect(labels.tone).toMatchObject({ at: "set", value: "Kind and short" });
    expect(labels.light).toMatchObject({ at: "later" });
  });
});

describe("how it ends", () => {
  const last: Partial<Kept> = { ...awake, at: "summary", did: ["engine", "voice", "light", "form", "manner", "candour", "hear"] };

  it("says what she is by now, and nothing she is not", async () => {
    const room = await begun({ kept: last });
    room.daemon.view = { ...room.daemon.view, engine: "claude_code" };
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.said).toEqual(["hi.back", "z.all", "z.o.11", "z.c.once", "z.any", "f.on"]);
  });

  it("leaves the words at home when their page cannot be made, and gives the reason", async () => {
    const room = await begun({ kept: last });
    room.page.refuse = new Error("three projects are open");
    await room.until(() => room.said.includes("f.page"), "the reason");
    expect(room.view.note!.text).toBe("Something went wrong here.");
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.page.ended).toEqual({ at: "home", words: WISH.text });
    expect(room.said).not.toContain("f.go");
  });

  it("asks once more for a wish that was put off", async () => {
    const room = await begun({ kept: { ...last, at: "next", wish: null } });
    await room.asked("wish");
    expect(room.said).toContain("f.q");
    await room.type("I want to sell my car");
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.page.ended).toEqual({ at: "page", words: "I want to sell my car." });
  });

  it("goes home when there is still nothing on their mind", async () => {
    const room = await begun({ kept: { ...last, at: "next", wish: null } });
    await room.asked("wish");
    await room.type("later");
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.page.ended).toEqual({ at: "home" });
    expect(room.said.slice(-2)).toEqual(["f.none", "f.bye"]);
  });
});
