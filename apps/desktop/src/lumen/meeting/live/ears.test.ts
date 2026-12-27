// What her ears make of sound, without the models: here a frame that is loud enough counts as speech. The voices
// are made up; the likeness of her own voice is computed for real.

import { describe, expect, it } from "vitest";
import { Ears } from "./ears";
import type { FromEars, Write } from "./messages";
import { whose } from "./room";
import { babble, frames, together } from "./testing/voices";

function ears(whole = 0.9) {
  const told: FromEars[] = [];
  const written: Write[] = [];
  const me = new Ears({
    speech: async (frame) => (frame.some((x) => Math.abs(x) > 0.02) ? 0.95 : 0.02),
    afresh: () => undefined,
    turn: async () => whole,
    tell: (m) => void told.push(m),
    write: (what) => void written.push(what),
  });
  return {
    me,
    written,
    async hears(sound: Float32Array, own?: Float32Array) {
      for (const frame of frames(sound, own)) await me.hear(frame);
      await Promise.resolve();
    },
    told: (t: FromEars["t"]) => told.filter((m) => m.t === t),
    order: () => told.filter((m) => m.t !== "sound").map((m) => m.t),
  };
}
const quiet = (ms: number) => new Float32Array(ms * 16);

describe("somebody speaks", () => {
  it("begins, is written down while it goes on, and judged when it gets quiet", async () => {
    const e = ears();
    e.me.open();
    await e.hears(quiet(320));
    await e.hears(babble(2, 1600));
    await e.hears(quiet(320));
    expect(e.order()).toEqual(["start", "whole"]);
    expect(e.written.map((w) => w.done)).toEqual([false, false, true]);
    const last = e.written.at(-1)!;
    // from a little before the voice until a little after it
    expect(last.sound.length / 16).toBeGreaterThan(1750);
    expect(last.sound.length / 16).toBeLessThan(2100);
    expect(e.told("whole")).toEqual([{ t: "whole", id: 1, whole: 0.9, upto: last.upto }]);
    expect(e.told("sound").at(-1)).toMatchObject({ quiet: 320 });
  });

  it("goes on after a pause, and that is told", async () => {
    const e = ears(0.1);
    e.me.open();
    await e.hears(babble(2, 640));
    await e.hears(quiet(320));
    await e.hears(babble(3, 640));
    await e.hears(quiet(320));
    expect(e.order()).toEqual(["start", "whole", "again", "whole"]);
    expect(new Set(e.written.map((w) => w.id))).toEqual(new Set([1]));
  });

  it("is over when it was answered: what comes then is a new thought", async () => {
    const e = ears();
    e.me.open();
    await e.hears(babble(2, 640));
    await e.hears(quiet(320));
    e.me.close(1);
    await e.hears(babble(2, 640));
    expect(e.told("start")).toEqual([{ t: "start", id: 1 }, { t: "start", id: 2 }]);
  });

  it("is written in parts when it is long", async () => {
    const e = ears();
    e.me.open();
    await e.hears(babble(2, 4000));
    await e.hears(quiet(160));
    const first = e.written.at(-1)!;
    e.me.cut(1, 1, first.upto);
    expect(e.told("same")).toEqual([{ t: "same", id: 1 }]); // nothing new came after it
    await e.hears(babble(3, 960));
    await e.hears(quiet(160));
    const second = e.written.at(-1)!;
    expect([second.part, second.done]).toEqual([1, true]);
    expect(second.sound.length / 16).toBeLessThan(1400);
  });
});

describe("a closed microphone", () => {
  it("hears nothing, and what was said before it opened is not written down", async () => {
    const e = ears();
    await e.hears(babble(2, 960));
    expect(e.told("sound")).toHaveLength(0);
    e.me.open();
    await e.hears(babble(2, 960));
    await e.hears(quiet(320));
    expect(e.written.at(-1)!.sound.length / 16).toBeLessThan(1200);
    e.me.shut();
    await e.hears(babble(2, 960));
    expect(e.order()).toEqual(["start", "whole"]);
  });
});

const HERS = babble(1, 9000);
const THEIRS = babble(5, 2000);

describe("while she speaks", () => {
  it("learns that nothing of her comes back, and then any voice is somebody's", async () => {
    const e = ears();
    e.me.open();
    e.me.guard(true);
    await e.hears(together(6000, [THEIRS, 1, 4500]), HERS);
    expect(e.told("room")).toEqual([{ t: "room", echo: false }]);
    expect(e.order().slice(0, 3)).toEqual(["room", "start", "own"]);
    expect(e.told("own")[0]).toMatchObject({ hers: false });
    expect(e.written.length).toBeGreaterThan(0);
  });

  it("knows her own voice when it comes back, and writes none of it down", async () => {
    const e = ears();
    e.me.open();
    e.me.guard(true);
    await e.hears(together(4000, [HERS, 0.8, 60]), HERS);
    expect(e.told("own")).toEqual([{ t: "own", id: 1, hers: true, from: null }]);
    expect(e.written.filter((w) => w.upto > 16000)).toEqual([]);
  });

  it("hears somebody who speaks into it, and from where on", async () => {
    const e = ears();
    e.me.open();
    e.me.guard(true);
    await e.hears(together(6500, [HERS, 0.3, 60], [THEIRS, 1.4, 4500]), HERS);
    const [mine, theirs] = e.told("own") as Extract<FromEars, { t: "own" }>[];
    expect([mine!.hers, theirs!.hers]).toEqual([true, false]);
    if (theirs!.from !== null) expect(Math.abs(theirs!.from / 16 - 4500)).toBeLessThan(450);
  });
});

describe("whose voice it is", () => {
  it.each([
    ["nothing is known yet", [], null, null, null],
    ["clearly like hers", [0.75], null, null, true],
    ["clearly like hers, but with headphones", [0.75], null, false, null],
    ["three times fairly like hers", [0.65, 0.66, 0.67], null, false, true],
    ["six times a little like hers", [0.53, 0.55, 0.52, 0.53, 0.54, 0.55], null, true, true],
    ["the same, but it was somebody's", [0.53, 0.55, 0.52, 0.53, 0.54, 0.55], false, true, false],
    ["not like hers", [0.2], true, true, false],
    ["hers until now, and unclear", [0.9, 0.7, 0.62], true, true, true],
  ] as const)("%s", (_, likes, was, echo, whom) => expect(whose(likes, was, echo)).toBe(whom));
});
