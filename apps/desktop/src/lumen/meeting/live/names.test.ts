// @vitest-environment node
// First names by their sound: what an English ear writes down for a name from somewhere else.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { apart, type Name, type NameRow, nearest, plainName, readNames, soundsOf } from "./names";
import { Words } from "./words/words";

const read = (name: string) => {
  const bytes = readFileSync(new URL(`../../../../public/meeting/${name}`, import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
};
let names: Name[];
let words: Words;
beforeAll(async () => {
  names = readNames(JSON.parse(new TextDecoder().decode(read("names.json"))) as NameRow[]);
  words = await Words.open("us", { words: read("words/us.bin"), kinds: read("words/kinds.bin"), letters: read("words/letters.bin") });
});
const near = (heard: string, home: boolean) => nearest(heard, soundsOf(words.say(heard).sounds), names, home);

describe("a name that was written down the English way", () => {
  it.each([
    ["Radhik", "Radek"],
    ["Zdenyak", "Zdeněk"],
    ["Yirzhi", "Jiří"],
    ["Tomash", "Tomáš"],
    ["Tereza", "Tereza"],
    ["Yana", "Jana"],
  ])("%s is %s at home", (heard, name) => {
    const [first, second] = near(heard, true);
    expect(first!.n).toBe(name);
    expect(first!.d).toBeLessThan(second!.d);
  });

  it("stays an English one elsewhere", () => {
    expect(near("Emma", false)[0]!.n).toBe("Emma");
    expect(near("Michael", false)[0]!.n).toBe("Michael");
  });

  it("is much nearer to one than a word that is no name", () => {
    const [radek] = near("Radhik", false);
    expect(radek!.n).toBe("Radek");
    expect(near("guesthouse", false)[0]!.d).toBeGreaterThan(radek!.d + 0.08);
  });
});

describe("two sounds", () => {
  it("are nothing apart when they are the same, and more when one is left out", () => {
    const [radek, marek, marka] = ["ɹˈɑdɛk", "mˈɑɹɛk", "mˈɑɹkɑ"].map(soundsOf) as [string[], string[], string[]];
    expect(apart(radek, radek)).toBe(0);
    expect(apart(radek, soundsOf("ɹˈɑdɪk"))).toBeLessThan(0.1);
    expect(apart(marek, marka)).toBeGreaterThan(0.25);
  });
  it("count without stress, length and marks", () => {
    expect(soundsOf("ˈIvˌoː, tsˈeː")).toEqual(["a", "j", "v", "o", "ʦ", "e"]);
    expect(plainName("Małgorzata Růžena")).toBe("Malgorzata Ruzena");
  });
});
