import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claim, stopSound } from "../../voice/player";
import type { Piece, Sound } from "../types";
import { createSound } from "./sound";
import { pack, served } from "./testing/pack";

// There is no sound card here, so every line runs in silence, in its own time. The browser check
// (bench/meeting-live) hears the real ones.

let sound: Sound;
beforeEach(async () => {
  vi.useFakeTimers();
  const { store } = served({ af_heart: pack({ af_heart: { a: "One two ^three four.", b: "Later, then." } }) });
  sound = createSound({ recordings: store });
  await sound.load("af_heart");
});
afterEach(() => {
  sound.dispose();
  vi.useRealTimers();
});

/** What was told, each with the time it came. */
function told() {
  const from = performance.now();
  const list: string[] = [];
  const note = (what: string) => (x: unknown) => void list.push(`${Math.round((performance.now() - from) / 50) * 50} ${what} ${String(x)}`);
  return { list, note };
}

const piece = (text: string, ms: number): Piece => ({ text, ms, y: null, ph: "", at: [], w: text.split(" ").map((_, i) => [i * 100 + 60, i * 100 + 150]), c: [] });

describe("a recorded line", () => {
  it("tells each word when it is heard, and ends, though nobody draws and there is no sound card", async () => {
    const { list, note } = told();
    void sound.say("a", { word: note("word"), cue: note("cue") }).then(note("end"));
    expect(sound.busy).toBe(true);
    await vi.advanceTimersByTimeAsync(3000);
    // the first word at 100 ms, told 60 ms early, after 30 ms in which it is handed over
    expect(list).toEqual(["100 word 0", "300 word 1", "500 word 2", "500 cue 0", "700 word 3", "1050 end done"]);
    expect(sound.busy).toBe(false);
  });

  it("waits for its lead", async () => {
    const { list, note } = told();
    void sound.say("b", { lead: 500, word: note("word") });
    await vi.advanceTimersByTimeAsync(560);
    expect(list).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(list).toHaveLength(1);
  });

  it("knows how many of its words were heard", async () => {
    void sound.say("a");
    expect(sound.progress()).toEqual({ id: "a", text: ["One", "two", "three", "four."], heard: 0 });
    await vi.advanceTimersByTimeAsync(400);
    expect(sound.progress()!.heard).toBe(2);
    expect(sound.lately).toEqual(["one", "two", "three", "four"]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(sound.progress()).toBeNull();
  });

  it("gives way to the next one", async () => {
    const { list, note } = told();
    void sound.say("a").then(note("a"));
    await vi.advanceTimersByTimeAsync(200);
    void sound.say("b").then(note("b"));
    await vi.advanceTimersByTimeAsync(3000);
    expect(list.map((l) => l.replace(/^\d+ /, ""))).toEqual(["a cut", "b done"]);
  });

  it("is none where that voice has no recording of it", async () => {
    expect(await sound.say("c")).toBe("none");
    sound.voice = "bm_george";
    expect(sound.has("a")).toBe(false);
    expect(sound.has("a", "af_heart")).toBe(true);
    expect(await sound.say("a")).toBe("none");
  });

  it("stops at once when a word of it makes somebody stop her", async () => {
    const heard: number[] = [];
    const end = sound.say("a", { word: (i) => { heard.push(i); if (i === 1) sound.cut(); } });
    await vi.advanceTimersByTimeAsync(3000);
    expect(await end).toBe("cut");
    expect(heard).toEqual([0, 1]);
  });

  it("holds the one voice of the window: another sound stops her, and she stops another", async () => {
    const other = vi.fn();
    claim(other);
    const end = sound.say("a");
    expect(other).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(100);
    stopSound();
    expect(await end).toBe("cut");
  });
});

describe("sentences made just now", () => {
  it("come one after the other with a breath between them, a short one after a comma", async () => {
    const { list, note } = told();
    const flow = sound.flow({ word: note("word"), part: (k, p, first) => note("part")(`${k} ${p.text} ${first}`), end: note("end") });
    flow.add(piece("Well,", 200));
    flow.add(piece("here it is.", 400));
    flow.add(piece("Bye.", 200));
    flow.end();
    await vi.advanceTimersByTimeAsync(3000);
    expect(list.map((l) => l.replace(/^\d+ /, ""))).toEqual(["part 0 Well, 0", "word 0", "part 1 here it is. 1", "word 1", "word 2", "word 3", "part 2 Bye. 4", "word 4", "end done"]);
    const at = (what: string) => Number(list.find((l) => l.endsWith(what))!.split(" ")[0]);
    // 200 ms of sound and 60 ms of breath, then 400 ms and 240 ms, each seen on the next look
    expect(at("word 1") - at("part 1 here it is. 1")).toBeLessThanOrEqual(100);
    expect(at("word 4") - at("part 2 Bye. 4")).toBeGreaterThanOrEqual(200);
  });

  it("wait for a sentence that is still being made", async () => {
    const { list, note } = told();
    const flow = sound.flow({ word: note("word"), end: note("end") });
    flow.add(piece("One.", 200));
    await vi.advanceTimersByTimeAsync(1000);
    expect(flow.on).toBe(true);
    expect(sound.progress()).toEqual({ id: "live", text: ["One."], heard: 1 });
    flow.add(piece("Two.", 200));
    await vi.advanceTimersByTimeAsync(1000);
    expect(list).toHaveLength(2);
    flow.end();
    expect(list.at(-1)).toMatch(/end done$/);
    expect(sound.busy).toBe(false);
  });

  it("are cut like a line, and what comes later is not said", async () => {
    const end = vi.fn();
    const flow = sound.flow({ end });
    flow.add(piece("One two three.", 900));
    await vi.advanceTimersByTimeAsync(100);
    sound.cut();
    expect(end).toHaveBeenCalledWith("cut");
    flow.add(piece("Four.", 200));
    expect(flow.on).toBe(false);
    expect(sound.busy).toBe(false);
  });
});

it("has a mouth that moves while she speaks, also in silence, and rests after it", async () => {
  void sound.say("a");
  await vi.advanceTimersByTimeAsync(100);
  let loud = 0;
  for (let i = 0; i < 20; i++) {
    await vi.advanceTimersByTimeAsync(16);
    const now = sound.frame();
    expect(now.track).not.toBeNull();
    loud = Math.max(loud, now.loud);
  }
  expect(loud).toBeGreaterThan(0.5);
  sound.cut();
  expect(sound.frame()).toMatchObject({ t: null, loud: 0, talking: false, track: null });
});
