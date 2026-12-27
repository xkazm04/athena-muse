// Whose turn it is, played without a window: a clock, a room that sends her ears' messages, and her voice as a
// stand-in. 32 ms go by at a time, as in the real room.

import { describe, expect, it } from "vitest";
import type { Expected, HeardTurn, Interrupted, LiveEvents } from "../types";
import type { FromScribe, ToEars } from "./messages";
import { herVoice } from "./testing/window";
import { Turns } from "./turns";

const STEP = 32;

/** `echo`: whether her voice comes back into the microphone; null while nobody knows. */
function room({ echo = false as boolean | null, expected = {} as Partial<Expected> } = {}) {
  const her = herVoice();
  const told: [keyof LiveEvents, ...unknown[]][] = [];
  const ears: ToEars[] = [];
  let now = 1000;
  let at = 16000;
  let last = 0;
  let id = 0;
  const turns = new Turns({
    clock: () => now,
    her,
    saying: () => null,
    stop: () => her.cut(),
    ears: (m) => void ears.push(m),
    tell: (what, ...how) => void told.push([what, ...how]),
    changed: () => undefined,
  });
  turns.reference = true;
  turns.expected = { names: [], short: [], ...expected };
  if (echo !== null) turns.hear({ t: "room", echo });

  function pass(ms: number, speaking: boolean) {
    for (let gone = 0; gone < ms; gone += STEP) {
      now += STEP;
      at += STEP * 16;
      if (speaking) last = at;
      turns.hear({ t: "sound", loud: 0.05, wave: new Float32Array(64), quiet: (at - last) / 16, at, last });
    }
  }
  const me = {
    her,
    turns,
    ears,
    of: (what: keyof LiveEvents) => told.filter(([w]) => w === what).map(([, ...how]) => how),
    told: () => told.map(([what]) => what),
    begins: () => turns.hear({ t: "start", id: ++id }),
    /** Somebody speaks for so long. */
    speaks: (ms: number) => pass(ms, true),
    quiet: (ms: number) => pass(ms, false),
    /** The scribe has written this down. */
    writes: (text: string, how: Partial<Extract<FromScribe, { t: "words" }>> = {}) =>
      turns.read({ t: "words", id, part: 0, done: false, upto: last, text, sure: 0.9, near: null, seconds: 1, ...how }),
    judged: (whole: number, upto = last) => turns.hear({ t: "whole", id, whole, upto }),
    again: () => turns.hear({ t: "again", id }),
    own: (hers: boolean, from: number | null = null) => turns.hear({ t: "own", id, hers, from }),
    /** A whole sentence: they speak, pause, and it is written down and judged. */
    says(text: string, whole = 0.95, sure = 0.9) {
      me.begins();
      me.speaks(900);
      me.quiet(128);
      me.writes(text, { done: true, sure });
      me.judged(whole);
    },
  };
  return me;
}
const turnOf = (r: ReturnType<typeof room>) => r.of("turn").at(-1) as [string, HeardTurn] | undefined;

describe("their turn", () => {
  it("ends soon after a whole sentence", () => {
    const r = room();
    r.says("Use Claude for this one, please.");
    r.quiet(224);
    expect(turnOf(r)).toBeUndefined();
    r.quiet(32);
    expect(turnOf(r)).toEqual(["Use Claude for this one, please.", expect.objectContaining({ quiet: 384, p: 0.95, sure: 0.9 })]);
    expect(r.ears.at(-1)).toEqual({ t: "close", id: 1 });
    expect(r.turns.taking).toBe(false);
  });

  it("lasts through a pause to think, in which she nods once", () => {
    const r = room();
    r.says("I'd like to plan a trip to", 0.05);
    r.quiet(700);
    expect(r.of("pause")).toEqual([["I'd like to plan a trip to"]]);
    r.again();
    r.speaks(800);
    r.quiet(128);
    r.writes("I'd like to plan a trip to Japan.", { done: true });
    r.judged(0.97);
    r.quiet(400);
    expect(r.of("turn")).toHaveLength(1);
    expect(turnOf(r)![0]).toBe("I'd like to plan a trip to Japan.");
  });

  it("does not end with what was judged about an earlier pause", () => {
    const r = room();
    r.begins();
    r.speaks(900);
    r.quiet(160);
    const before = 16000 + 912 * 16;
    r.again();
    r.speaks(640);
    r.writes("Two weeks", { done: true, upto: before });
    r.judged(0.98, before);
    r.quiet(600);
    expect(r.told()).not.toContain("turn"); // it waits for the words of the whole sentence
    r.writes("Two weeks in Japan.", { done: true });
    expect(turnOf(r)).toBeUndefined();
    r.judged(0.98);
    expect(turnOf(r)![0]).toBe("Two weeks in Japan.");
  });

  it("is written in parts when it is long, and is still one text", () => {
    const r = room();
    r.begins();
    r.speaks(4000);
    r.quiet(128);
    r.judged(0.3);
    r.writes("My sister is getting married in June.", { done: true, seconds: 4 });
    expect(r.ears.at(-1)).toMatchObject({ t: "cut", id: 1, part: 1 });
    r.again();
    r.speaks(1500);
    r.quiet(128);
    r.writes("And I have no idea where to begin.", { part: 1, done: true, seconds: 1.5 });
    r.judged(0.95);
    r.quiet(700);
    expect(turnOf(r)![0]).toBe("My sister is getting married in June and I have no idea where to begin.");
  });

  it("was nothing, when nothing could be written down", () => {
    const r = room();
    r.says("", 0.9, 0);
    r.quiet(600);
    expect([r.of("lost"), r.of("turn")]).toEqual([[[true]], []]);
  });

  it("ends without the scribe, when that fails", () => {
    const r = room();
    r.begins();
    r.speaks(500);
    r.turns.failed(1);
    r.quiet(620);
    expect(r.of("lost")).toEqual([[true]]);
  });

  it("does not last for ever, when nothing comes back", () => {
    const r = room();
    r.begins();
    r.speaks(500);
    r.quiet(8900);
    expect(r.turns.taking).toBe(true);
    r.quiet(200);
    expect(r.turns.taking).toBe(false);
  });

  it("brings the name that was nearest to it", () => {
    const r = room();
    r.begins();
    r.speaks(400);
    r.quiet(128);
    r.writes("Cloud.", { done: true, near: { name: "Claude.", far: 5 } });
    r.judged(0.9);
    r.quiet(400);
    expect(turnOf(r)![1].near).toEqual([{ n: "Claude.", d: 5 }]);
  });
});

/** She speaks, and somebody begins. */
const SHE = "It costs the same, and it is two minutes further from the station.";
function overHer(echo: boolean | null, expected: Partial<Expected> = {}) {
  const r = room({ echo, expected });
  r.her.says(SHE, 5);
  r.quiet(64);
  r.begins();
  if (echo === false) r.own(false);
  return r;
}

describe("while she speaks, with headphones", () => {
  it("a nod is only a nod: she gets quieter, and goes on", () => {
    const r = overHer(false);
    r.speaks(400);
    r.quiet(128);
    r.writes("Mm-hmm.", { done: true });
    r.quiet(128);
    expect(r.told()).toEqual(["nod"]);
    expect([r.her.dips, r.her.busy]).toEqual([[true, false], true]);
  });

  it("somebody who wants her to stop is heard at once", () => {
    const r = overHer(false);
    r.speaks(320);
    r.writes("Wait, stop.");
    expect(r.told()).toEqual(["interrupted", "start", "words"]);
    const [what] = r.of("interrupted")[0] as [Interrupted];
    expect(what).toMatchObject({ heard: "It costs the same, and", rest: "it is two minutes further from the station.", more: false });
    expect(what.part).toBeCloseTo(5 / 13);
    expect(r.her.cut).toHaveBeenCalledOnce();
    r.quiet(128);
    r.writes("Wait, stop.", { done: true });
    r.judged(0.95);
    r.quiet(400);
    expect(turnOf(r)![0]).toBe("Wait, stop.");
  });

  it("an answer does not have to wait until she is done", () => {
    const r = overHer(false, { counts: (t) => /^later/i.test(t) });
    r.speaks(400);
    r.quiet(128);
    r.writes("Later.", { done: true });
    expect(r.of("interrupted")).toHaveLength(1);
  });

  it("whoever speaks for long means it, whatever was understood", () => {
    const r = overHer(false);
    r.speaks(1280);
    expect(r.of("interrupted")).toHaveLength(0);
    r.speaks(96);
    expect(r.of("interrupted")).toHaveLength(1);
  });

  it("a cough is nothing", () => {
    const r = overHer(false);
    r.speaks(200);
    r.quiet(128);
    r.writes("", { done: true, sure: 0 });
    r.quiet(400);
    expect(r.told()).toEqual([]);
    expect(r.her.dips).toEqual([true, false]);
  });

  it("they may go on when she has come to her end", () => {
    const r = overHer(false);
    r.speaks(200);
    r.writes("I");
    r.her.falls();
    r.speaks(400);
    expect(r.told()).toEqual(["start", "words"]);
    expect(r.turns.hearing).toBe(true);
  });
});

describe("while she speaks, where her voice comes back", () => {
  it("nobody is told anything while it is only her", () => {
    const r = overHer(true);
    r.speaks(160);
    r.own(true);
    r.speaks(900);
    expect([r.turns.taking, r.told(), r.her.dips]).toEqual([false, [], [false]]);
    r.quiet(400);
    expect(r.ears.at(-1)).toEqual({ t: "close", id: 1 });
  });

  it("her own words are hers, also when the sound did not tell", () => {
    const r = overHer(true);
    r.speaks(700);
    r.writes("the same and it is", { done: false });
    r.quiet(128);
    r.writes("the same and it is", { done: true });
    r.quiet(128);
    expect(r.told()).toEqual([]);
    expect(r.ears.map((m) => m.t)).toEqual(["relearn", "close"]);
  });

  it("words that only seem to be understood do not stop her", () => {
    const r = overHer(true);
    r.own(false);
    r.speaks(500);
    r.writes("Right and left.", { sure: 0.4 });
    r.quiet(128);
    r.writes("Right and left.", { done: true, sure: 0.4 });
    r.quiet(400);
    expect(r.of("interrupted")).toEqual([]);
  });

  it("an okay that was written down with some of her words is a nod", () => {
    const r = overHer(true);
    r.own(false);
    r.speaks(400);
    r.quiet(128);
    r.writes("Wrote it. Okay.", { done: true, sure: 0.9 });
    r.quiet(128);
    expect(r.told()).toEqual(["nod"]);
  });

  it("somebody who speaks into her echo stops her, and what was hers is not written as theirs", () => {
    const r = overHer(true);
    r.speaks(320);
    r.own(true);
    r.speaks(600);
    r.own(false, 16000 + 700 * 16);
    r.writes("is two How much does it cost?", { sure: 0.9 });
    r.quiet(128);
    r.writes("is two How much does it cost?", { done: true, sure: 0.9 });
    expect(r.of("interrupted")).toHaveLength(1);
    r.judged(0.95);
    r.quiet(400);
    expect(turnOf(r)![0]).toBe("How much does it cost?");
  });

  it("when she stopped for herself, that is not somebody's turn", () => {
    const r = overHer(true);
    r.own(false);
    r.speaks(1400);
    expect(r.of("interrupted")).toHaveLength(1);
    r.quiet(128);
    r.writes("the same and it's two", { done: true });
    r.judged(0.9);
    r.quiet(500);
    expect([r.of("turn"), r.of("lost")]).toEqual([[], [[false]]]);
  });

  it("an answer to her question is never her echo", () => {
    const r = overHer(false, { counts: (t) => /two minutes/i.test(t) });
    r.speaks(500);
    r.quiet(128);
    r.writes("Two minutes.", { done: true });
    expect(r.of("interrupted")).toHaveLength(1);
  });
});

describe("just after she spoke", () => {
  it("she waits a quarter of a second before she takes it for somebody's", () => {
    const r = room({ echo: null });
    r.her.says(SHE, 13);
    r.quiet(64);
    r.her.falls();
    r.quiet(64);
    r.begins();
    r.speaks(192);
    expect(r.told()).toEqual([]);
    r.speaks(64);
    expect(r.told()).toEqual(["start"]);
  });
});
