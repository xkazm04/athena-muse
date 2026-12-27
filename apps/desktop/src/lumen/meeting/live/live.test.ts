// How her parts are tied together: files to the right worker, one microphone, one state, and nothing left behind.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Live, LiveEvents, Sound } from "../types";
import type { Files, Small } from "./files";
import { createLive } from "./live";
import { herVoice, quietWindow } from "./testing/window";

/** A small file with its own name in it. */
const file = (name: string) => new TextEncoder().encode(name).buffer as ArrayBuffer;
const nameOf = (bytes: unknown) => new TextDecoder().decode(bytes as ArrayBuffer);
const soon = () => vi.advanceTimersByTimeAsync(1);

const EVENTS = ["state", "load", "ready", "no", "mic", "start", "words", "pause", "nod", "lost", "turn", "interrupted", "trouble"] as const;

function meet({ files = async (part, name) => file(`${part}/${name}`), small = async (name) => file(name) }: { files?: Files; small?: Small } = {}) {
  const her = herVoice();
  const w = quietWindow();
  const live = createLive(her as unknown as Sound, { files, small, window: w.window });
  const told: [keyof LiveEvents, ...unknown[]][] = [];
  for (const what of EVENTS) live.on(what, (...how: unknown[]) => void told.push([what, ...how]));
  const of = (what: keyof LiveEvents) => told.filter(([w]) => w === what).map(([, ...how]) => how);
  return { live, her, told, of, ...w };
}
type Meeting = ReturnType<typeof meet>;

/** Her ears get their files and are built. */
async function hearing(m: Meeting) {
  const loaded = m.live.load("ears");
  await soon();
  m.at("ears").say({ t: "ready" });
  m.at("scribe").say({ t: "ready" });
  expect(await loaded).toBe(true);
}
async function speaking(m: Meeting) {
  const loaded = m.live.load("voice");
  await soon();
  m.at("voice").say({ t: "ready", pace: 0.2 });
  expect(await loaded).toBe(true);
}
const wave = () => new Float32Array(64).fill(0.1);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("a window that cannot run her ears", () => {
  const cannot = () => createLive(herVoice() as unknown as Sound, { window: { ...quietWindow().window, can: () => false } });

  it("has all of it, and none of it does anything", async () => {
    const live: Live = cannot();
    expect(live.can).toBe(false);
    expect(await live.load("ears")).toBe(false);
    expect(await live.load("voice")).toBe(false);
    await expect(live.open()).rejects.toMatchObject({ kind: "unavailable" });
    live.expect({ names: ["Claude"], short: ["Yes."], person: true });
    expect(await live.names("Radhik", true)).toEqual([]);
    expect(await live.tell("Hello.")).toBe("none");
    live.close();
    live.deaf(true);
    live.hush();
    live.think(true);
    live.warm("bf_emma");
    live.name("Radek", true);
    expect(live.now()).toEqual({ on: false, level: 0, wave: null });
    live.dispose();
  });

  it("is this one here, by its own judgement", () => {
    expect(createLive(herVoice() as unknown as Sound).can).toBe(false);
  });
});

describe("her ears", () => {
  it("get their files, first the ears and then the scribe, and tell how far they are", async () => {
    const m = meet();
    await hearing(m);
    const ears = m.at("ears").of("load")[0]!.files as Record<string, ArrayBuffer>;
    expect(Object.values(ears).map(nameOf)).toEqual(["ears/ort-wasm-simd-threaded.jspi.wasm", "ears/silero-vad.onnx", "ears/smart-turn-v3.2-cpu.onnx"]);
    const scribe = m.at("scribe").of("load")[0]!.files as Record<string, ArrayBuffer>;
    expect(Object.values(scribe).map(nameOf)).toEqual(["ears/ort-wasm-simd-threaded.jspi.wasm", "ears/moonshine-encoder.onnx", "ears/moonshine-decoder.onnx", "pieces.json"]);
    expect(m.of("ready").flat().sort()).toEqual(["ears", "scribe"]); // in no promised order
    expect(m.of("load").at(-1)).toEqual([{ ears: 1, scribe: 1 }]);
    expect(m.live.hears).toBe(true);
  });

  it("hear from the second of them on, so that the page is told once", async () => {
    const m = meet();
    const hears: boolean[] = [];
    m.live.on("ready", () => hears.push(m.live.hears));
    await hearing(m);
    expect(hears).toEqual([false, true]);
  });

  it("are loaded once, however often it is asked", async () => {
    const m = meet();
    await Promise.all([hearing(m), m.live.load("ears")]);
    await m.live.load("ears");
    expect(m.made).toEqual(["ears", "scribe"]);
  });

  it("can be tried again when a file is missing", async () => {
    let missing = true;
    const m = meet({
      files: async (part, name) => {
        if (missing && name.startsWith("silero")) throw new Error("not there");
        return file(`${part}/${name}`);
      },
    });
    const first = m.live.load("ears");
    await soon();
    m.at("scribe").say({ t: "ready" });
    expect(await first).toBe(false);
    expect(m.of("no")).toEqual([["ears", "not there"]]);
    expect(m.live.hears).toBe(false);
    expect([m.at("ears").ended, m.at("scribe").ended]).toEqual([true, true]);
    missing = false;
    await hearing(m);
    expect(m.live.hears).toBe(true);
  });

  it("say so when they die in the middle of it", async () => {
    const m = meet();
    await hearing(m);
    m.at("scribe").onerror?.({ message: "out of memory" } as ErrorEvent);
    expect(m.of("no")).toEqual([["scribe", "out of memory"]]);
    expect(m.live.hears).toBe(false);
  });
});

describe("the microphone", () => {
  it("opens, is heard as soon as her ears are ready, and really closes", async () => {
    const m = meet();
    await m.live.open();
    expect([m.live.mic, m.live.state, m.of("mic")]).toEqual([true, "loading", [[true]]]);
    await hearing(m);
    expect(m.at("ears").got.map((x) => x.t)).toEqual(["scribe", "mic", "load", "guard", "open"]);
    expect(m.live.state).toBe("listening");
    m.live.close("you");
    expect([m.mic.open, m.live.mic, m.live.state]).toEqual([0, false, "off"]);
    expect(m.of("mic").at(-1)).toEqual([false, "you"]);
    expect(m.at("ears").got.at(-1)).toEqual({ t: "shut" });
  });

  it("opens again on a way of its own", async () => {
    const m = meet();
    await hearing(m);
    await m.live.open();
    m.live.close();
    await m.live.open();
    expect(m.mic.ports).toBe(2);
    expect(m.at("ears").of("open")).toHaveLength(2);
  });

  it("is asked for once, even when it is touched twice", async () => {
    const m = meet();
    await Promise.all([m.live.open(), m.live.open()]);
    expect(m.mic.open).toBe(1);
    expect(m.of("mic")).toHaveLength(1);
  });

  it("is refused, and then nothing is open", async () => {
    const m = meet();
    m.mic.refuses = new Error("denied");
    await expect(m.live.open()).rejects.toThrow("denied");
    expect([m.live.mic, m.of("mic")]).toEqual([false, []]);
    m.mic.refuses = null;
    await m.live.open();
    expect(m.live.mic).toBe(true);
  });

  it("is taken away", async () => {
    const m = meet();
    await m.live.open();
    m.mic.gone();
    expect(m.of("mic").at(-1)).toEqual([false, "gone"]);
  });

  it("rests for a moment without being given back", async () => {
    const m = meet();
    await hearing(m);
    await m.live.open();
    m.live.deaf(true);
    expect([m.live.state, m.mic.open, m.at("ears").got.at(-1)]).toEqual(["deaf", 1, { t: "shut" }]);
    expect(m.live.now().on).toBe(false);
    m.live.deaf(false);
    expect([m.live.state, m.at("ears").got.at(-1)]).toEqual(["listening", { t: "open" }]);
  });

  it("hears what she plays from the moment she can play", async () => {
    const m = meet();
    const tap = vi.spyOn(m.her, "tap").mockReturnValue(null as unknown as MediaStream);
    await hearing(m);
    await m.live.open();
    expect(m.mic.hers).toBe(0);
    tap.mockRestore();
    for (let i = 1; i < 4; i++) m.at("ears").say({ t: "sound", loud: 0, wave: wave(), quiet: null, at: 512 * i, last: 0 });
    expect(m.mic.hers).toBe(1);
  });
});

describe("what somebody says", () => {
  it("goes from her ears through the scribe to the page", async () => {
    const m = meet();
    await hearing(m);
    await m.live.open();
    const ears = m.at("ears");
    ears.say({ t: "start", id: 1 });
    expect([m.live.turn, m.live.state, m.of("start")]).toEqual([true, "hearing", [[]]]);
    ears.say({ t: "sound", loud: 0.05, wave: wave(), quiet: 0, at: 16000, last: 16000 });
    expect(m.live.now().level).toBeGreaterThan(0.2);
    expect(m.live.now().wave).toHaveLength(64);
    ears.say({ t: "sound", loud: 0, wave: wave(), quiet: 160, at: 18560, last: 16000 });
    m.at("scribe").say({ t: "words", id: 1, part: 0, done: true, upto: 16000, text: "Use Claude.", sure: 0.9, near: null, seconds: 1 });
    ears.say({ t: "whole", id: 1, whole: 0.95, upto: 16000 });
    ears.say({ t: "sound", loud: 0, wave: wave(), quiet: 384, at: 22144, last: 16000 });
    expect(m.of("words")).toEqual([["Use Claude.", true, 0.9]]);
    expect(m.of("turn")).toEqual([["Use Claude.", expect.objectContaining({ quiet: 384, p: 0.95, sure: 0.9, near: null, raw: "Use Claude." })]]);
    expect([m.live.turn, m.live.state, ears.got.at(-1)]).toEqual([false, "listening", { t: "close", id: 1 }]);
  });

  it("goes on when the page makes a mistake with it", async () => {
    const m = meet();
    await hearing(m);
    await m.live.open();
    const wrong = vi.spyOn(globalThis, "queueMicrotask").mockImplementation(() => undefined);
    m.live.on("start", () => {
      throw new Error("the page");
    });
    m.at("ears").say({ t: "start", id: 1 });
    expect(m.live.state).toBe("hearing");
    expect(wrong).toHaveBeenCalledOnce();
    wrong.mockRestore();
  });

  it("is expected: the hints reach the scribe, also those from before it was there", async () => {
    const m = meet();
    m.live.expect({ names: ["Claude"], short: ["Yes."] });
    await hearing(m);
    expect(m.at("scribe").of("expect")).toEqual([{ t: "expect", names: ["Claude"], short: ["Yes."], person: false }]);
    m.live.expect({ names: [], short: ["Radek."], person: true });
    await soon();
    expect(m.at("scribe").got.slice(-2).map((x) => x.t)).toEqual(["expect", "names"]);
  });

  it("may be a name: the nearest ones by their sound, or none in time", async () => {
    const m = meet();
    await hearing(m);
    const near = m.live.names("Radhik", true);
    await soon();
    const [{ ask }] = m.at("scribe").of("near") as unknown as [{ ask: number }];
    m.at("scribe").say({ t: "near", ask, list: [{ name: "Radek", far: 0.05 }] });
    expect(await near).toEqual([{ n: "Radek", d: 0.05 }]);
    const late = m.live.names("Zdenyak", true);
    await vi.advanceTimersByTimeAsync(1600);
    expect(await late).toEqual([]);
  });
});

describe("her quick voice", () => {
  it("waits for her ears, so that they are not slower because of it", async () => {
    const m = meet();
    const ears = m.live.load("ears");
    const voice = m.live.load("voice");
    await soon();
    expect(m.made).toEqual(["ears", "scribe"]);
    m.at("ears").say({ t: "ready" });
    m.at("scribe").say({ t: "ready" });
    await ears;
    await soon();
    expect(m.made).toEqual(["ears", "scribe", "voice"]);
    m.at("voice").say({ t: "ready", pace: 0.2 });
    expect(await voice).toBe(true);
    expect(m.live.speaks).toBe(true);
  });

  it("comes with the voice she has, and gets another one when it is chosen", async () => {
    const m = meet();
    m.live.name("Radek", true);
    await speaking(m);
    const load = m.at("voice").of("load")[0]!;
    expect([load.voice, load.accent, nameOf(load.style), nameOf((load.book as { words: ArrayBuffer }).words)]).toEqual(["af_heart", "us", "voice/heart.bin", "words/us.bin"]);
    expect(m.at("voice").of("name")).toEqual([{ t: "name", word: "Radek", home: true }]);
    m.live.warm("bf_emma");
    m.live.warm("bf_emma");
    m.live.warm("af_bella");
    await soon();
    expect(m.at("voice").of("style").map((x) => [x.voice, nameOf(x.style)])).toEqual([
      ["bf_emma", "voice/emma.bin"],
      ["af_bella", "voice/bella.bin"],
    ]);
    expect(m.at("voice").of("book").map((x) => x.accent)).toEqual(["gb"]);
  });

  it("is stopped by somebody who speaks over her, who then hears what was left", async () => {
    const m = meet();
    await hearing(m);
    await speaking(m);
    await m.live.open();
    m.at("ears").say({ t: "room", echo: false });
    const told = m.live.tell("The guesthouse is full. The one next door has a room.");
    await soon();
    expect(m.live.telling).toBe(true);
    const y = new Float32Array(10);
    m.at("voice").say({ t: "said", say: 1, k: 0, empty: false, text: "The guesthouse is full.", y, ms: 900, sounds: "ab", times: [0, 1, 2], words: [[0, 1], [1, 2], [2, 3], [3, 4]] });
    m.her.progress()!.heard = 3;
    m.at("ears").say({ t: "sound", loud: 0.1, wave: wave(), quiet: null, at: 16000, last: 0 });
    expect([m.live.state, m.at("ears").got.at(-1)]).toEqual(["speaking", { t: "guard", on: true }]);
    m.at("ears").say({ t: "start", id: 1 });
    m.at("ears").say({ t: "own", id: 1, hers: false, from: null });
    m.at("ears").say({ t: "sound", loud: 0.1, wave: wave(), quiet: 0, at: 24000, last: 24000 });
    expect(m.her.dips).toEqual([true]);
    m.at("scribe").say({ t: "words", id: 1, part: 0, done: false, upto: 24000, text: "Wait, stop.", sure: 0.9, near: null, seconds: 0.5 });
    expect(m.of("interrupted")).toEqual([[{ id: "live", heard: "The guesthouse is", rest: "full. The one next door has a room.", part: 3 / 11, more: false, ms: expect.any(Number) }]]);
    expect(await told).toBe("cut");
    expect([m.live.telling, m.live.state]).toEqual([false, "hearing"]);
    expect(m.at("voice").of("cut")).toEqual([{ t: "cut", say: 1 }]);
  });

  it("writes instead, when it dies", async () => {
    const m = meet();
    await speaking(m);
    const told = m.live.tell("Good evening.");
    await soon();
    m.at("voice").onerror?.({ message: "the graphics card is gone" } as ErrorEvent);
    expect(await told).toBe("none");
    expect([m.live.speaks, m.of("no")]).toEqual([false, [["voice", "the graphics card is gone"]]]);
  });
});

describe("at the end", () => {
  it("gives everything back, and may begin anew", async () => {
    const m = meet();
    await hearing(m);
    await speaking(m);
    await m.live.open();
    const told = m.live.tell("Good evening.");
    const near = m.live.names("Radhik", false);
    await soon();
    m.live.dispose();
    expect([await told, await near]).toEqual(["cut", []]);
    expect([m.mic.open, m.at("ears").ended, m.at("scribe").ended, m.at("voice").ended]).toEqual([0, true, true, true]);
    expect(await m.live.load("ears")).toBe(false);
    m.live.dispose();
    const again = meet();
    await hearing(again);
    expect(again.live.hears).toBe(true);
  });

  it("starts nothing any more for files that come too late", async () => {
    const files = vi.fn<Files>(async (part, name) => file(`${part}/${name}`));
    const early = meet({ files });
    const all = [early.live.load("ears"), early.live.load("voice")];
    early.live.dispose();
    await soon();
    expect(await Promise.all(all)).toEqual([false, false]);
    expect(files.mock.calls.map(([part]) => part)).toEqual(["ears", "ears", "ears"]); // what was under way, and nothing after it
    expect(early.made).toEqual(["ears", "scribe"]);
    expect([early.at("ears").ended, early.at("scribe").ended]).toEqual([true, true]);

    const later = meet();
    await hearing(later);
    const voice = later.live.load("voice");
    later.live.dispose();
    await soon();
    expect(await voice).toBe(false);
    expect(later.made).toEqual(["ears", "scribe"]);
  });

  it("closes a microphone that only opens afterwards", async () => {
    const m = meet();
    const opened = m.live.open();
    m.live.dispose();
    await opened;
    expect([m.mic.open, m.live.mic]).toEqual([0, false]);
  });

  it("tells nobody who has stopped listening", async () => {
    const m = meet();
    const tell = vi.fn();
    m.live.on("mic", tell)();
    await m.live.open();
    expect(tell).not.toHaveBeenCalled();
  });

  it("says that she thinks, however many thoughts there are", () => {
    const { live } = meet();
    live.think(true);
    live.think(true);
    live.think(false);
    expect(live.state).toBe("thinking");
    live.think(false);
    expect(live.state).toBe("off");
  });
});
