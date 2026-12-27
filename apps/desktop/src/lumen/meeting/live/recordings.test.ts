// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { VoiceId } from "../types";
import { type PackIndex, plainText } from "./recordings";
import { pack, served } from "./testing/pack";

const heart = pack({ af_heart: { "hi.e": "Good evening. I'm ^Athena.", bye: "Later, then." } });

describe("a pack of recordings", () => {
  it("gives a line its own clip, its words and its times", async () => {
    const { store } = served({ af_heart: heart });
    expect(store.get("bye", "af_heart")).toBeNull();
    await store.load("af_heart");
    const line = store.get("bye", "af_heart")!;
    expect(line.text).toEqual(["Later,", "then."]);
    expect([...new Uint8Array(line.mp3())]).toEqual([1]);
    expect(line.w).toHaveLength(2);
    expect(store.get("hi.e", "af_heart")!.c).toEqual([3]);
  });

  it("keeps the words as they were spoken, marks included", async () => {
    const { store } = served({ af_heart: heart });
    expect(store.spoken("hi.e", "af_heart")).toBeNull();
    await store.load("af_heart");
    expect(store.spoken("hi.e", "af_heart")).toBe("Good evening. I'm ^Athena.");
  });

  it("never lends one voice's line to another", async () => {
    const { store } = served({ af_heart: heart });
    await store.load("af_heart");
    expect(store.get("hi.e", "bm_george")).toBeNull();
    expect(store.spoken("hi.e", "bm_george")).toBeNull();
  });

  it("is fetched once, and again only when it did not come", async () => {
    const packs: Parameters<typeof served>[0] = {};
    const { store, asked } = served(packs);
    await expect(store.load("af_bella")).rejects.toThrow("404");
    packs.af_bella = pack({ af_bella: { a: "One." } });
    await Promise.all([store.load("af_bella"), store.load("af_bella")]);
    expect(asked.filter((u) => u.endsWith(".bin"))).toHaveLength(2);
    expect(store.get("a", "af_bella")).not.toBeNull();
  });

  it("is refused when it does not belong to its index", async () => {
    const { store } = served({ af_heart: { index: { ...heart.index, size: 7 }, clips: heart.clips } });
    await expect(store.load("af_heart")).rejects.toThrow("its index says 7");
  });

  it("is gone after it was given back, and can come again", async () => {
    const { store } = served({ af_heart: heart });
    await store.load("af_heart");
    store.drop();
    expect(store.get("bye", "af_heart")).toBeNull();
    await store.load("af_heart");
    expect(store.get("bye", "af_heart")).not.toBeNull();
  });
});

// The packs the app ships: every line can be cut out of them and fits its own words.
describe("the recordings the app ships", () => {
  const VOICES: VoiceId[] = ["af_heart", "af_bella", "bf_emma", "am_michael", "bm_george"];
  const at = (name: string) => new URL(`../../../../public/meeting/voices/${name}`, import.meta.url);
  const index = (name: string) => JSON.parse(readFileSync(at(`${name}.json`), "utf8")) as PackIndex;

  it.each([...VOICES, "previews"])("%s: every clip is where the index says, and has a time for each word and sound", (name) => {
    const { size, voices } = index(name);
    const clips = readFileSync(at(`${name}.bin`));
    expect(clips.length).toBe(size);
    let end = 0;
    for (const entries of Object.values(voices))
      for (const [id, e] of Object.entries(entries)) {
        const words = plainText(e.text).split(" ");
        const marks = e.text.split(" ").flatMap((w, i) => (w.startsWith("^") ? [i] : []));
        expect({ id, at: e.at, words: e.words.length, times: e.times.length, cues: e.cues }).toEqual({ id, at: end, words: words.length, times: [...e.sounds].length + 1, cues: marks });
        expect(clips.readUInt16BE(e.at) >> 5, `${id} begins as an mp3`).toBe(0x7ff);
        // a word begins inside its clip; the last one may end after it, in silence that was trimmed away
        expect(e.words.at(-1)![0]).toBeLessThan(e.ms);
        end += e.size;
      }
    expect(end).toBe(size);
  });

  it("has the two previews of each voice, the same clips as in her pack", () => {
    const { voices } = index("previews");
    for (const v of VOICES) {
      expect(Object.keys(voices[v]!)).toEqual(["v.pv", "v.a"]);
      const own = index(v).voices[v]!;
      for (const id of ["v.pv", "v.a"]) expect({ ...voices[v]![id], at: 0 }).toEqual({ ...own[id], at: 0 });
    }
  });
});
