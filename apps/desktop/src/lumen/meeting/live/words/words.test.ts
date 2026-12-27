// @vitest-environment node
// How text sounds. The expected sounds of the forty sentences are what the prototype of round 2 made of them,
// which was compared with misaki itself; Athena's recorded lines are made with the same rules.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { Accent, BookFiles } from "../messages";
import { Words } from "./words";

const read = (path: string) => {
  const bytes = readFileSync(new URL(path, import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
};
const PUBLIC = "../../../../../public/meeting/words/";
const book = (accent: Accent): BookFiles => ({ words: read(`${PUBLIC}${accent}.bin`), kinds: read(`${PUBLIC}kinds.bin`), letters: read(`${PUBLIC}letters.bin`) });

type Row = [text: string, us: string, gb: string, usSpans: string, gbSpans: string];
const spoken = JSON.parse(new TextDecoder().decode(read("../testing/spoken.json"))) as { sentences: Row[]; home: [string, string][] };

let us: Words;
let gb: Words;
beforeAll(async () => {
  [us, gb] = await Promise.all([Words.open("us", book("us")), Words.open("gb", book("gb"))]);
});

describe("forty sentences", () => {
  it.each(spoken.sentences)("%s", (text, usSounds, gbSounds, usSpans, gbSpans) => {
    const flat = (spans: [number, number][]) => spans.map((s) => s.join("-")).join(" ");
    const [a, b] = [us.say(text), gb.say(text)];
    expect(a.sounds).toBe(usSounds);
    expect(b.sounds).toBe(gbSounds);
    expect(flat(a.spans)).toBe(usSpans);
    expect(flat(b.spans)).toBe(gbSpans);
    expect(a.words).toHaveLength(a.spans.length);
  });
});

describe("a name", () => {
  it.each(spoken.home)("%s sounds as it does at home", async (name, sounds) => {
    const mine = await Words.open("us", book("us"));
    mine.name(name, true);
    expect(mine.say(`Hello, ${name}.`).sounds).toBe(sounds);
  });

  it("is said the English way where nobody speaks Czech", () => {
    us.name("Tomáš", false);
    expect(us.say("Hello, Radek.").sounds).not.toBe(spoken.home[0]![1]);
  });

  it("may be a word that every object has", () => {
    expect(us.say("The constructor and the prototype.").sounds).toMatch(/^ðə \S+ ænd ðə \S+\.$/);
  });
});

describe("a text", () => {
  it("without anything to say is silent", () => {
    for (const text of ["", "  ", "***", "👍"]) expect(us.say(text).sounds).toBe("");
  });

  it("is read without its markup, and every written word knows its sounds", () => {
    const { words, sounds, spans } = us.say("**Bold** and `code`, see [the page](https://example.com).");
    expect(words.join(" ")).toBe("Bold and code, see the page.");
    expect(spans.every(([from, to]) => to > from && to <= sounds.length)).toBe(true);
  });
});
