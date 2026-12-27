// How she writes, with a stand-in for Moonshine whose scores the test decides.

import { describe, expect, it } from "vitest";
import { looping, once, Pieces } from "./pieces";
import { type Hearing, Scribe } from "./scribe";

/** A small list of pieces: some letters, and every word with all its beginnings, so that it can be put together. */
const WORDS = ["cloud", "Claude", "Yes.", "Yas.", "No.", "Later.", "or", "Zoe"];
const LIST = ["<unk>", "<s>", "</s>", "▁", ...new Set(WORDS.join(""))];
for (const word of WORDS) for (let i = 1; i <= word.length; i++) if (!LIST.includes("▁" + word.slice(0, i))) LIST.push("▁" + word.slice(0, i));
const pieces = new Pieces(LIST);
const piece = (word: string) => LIST.indexOf("▁" + word);
const END = 2;

const scores = (likely: Record<number, number>) => Float32Array.from(LIST, (_, i) => likely[i] ?? 0);

/** One entry for each step; afterwards it ends. `answers`: how likely each expected answer is, per piece. */
function hearing(steps: Record<number, number>[], answers: Record<string, number> = {}): Hearing {
  let at = 0;
  return {
    listen: async () => void (at = 0),
    next: async () => scores(steps[at++] ?? { [END]: 20 }),
    async rows(rows, count) {
      const length = rows.length / count;
      const out = new Float32Array(rows.length * LIST.length);
      for (let i = 0; i < count; i++) {
        const text = pieces.text([Number(rows[i * length + 1])]);
        for (let k = 0; k < length; k++) {
          const wanted = k + 1 < length ? Number(rows[i * length + k + 1]) : END;
          out[(i * length + k) * LIST.length + wanted] = answers[text] ?? 0;
        }
      }
      return { scores: out, pieces: LIST.length };
    },
  };
}
const second = new Float32Array(16000);

describe("what she writes", () => {
  it("is what was likeliest", async () => {
    const written = await new Scribe(hearing([{ [piece("cloud")]: 14, [piece("Claude")]: 10 }]), pieces).write(second, true);
    expect(written).toMatchObject({ text: "cloud", near: null });
    expect(written!.sure).toBeGreaterThan(0.9);
  });

  it("prefers a name that may come, but does not hear it where nobody said it", async () => {
    const close = new Scribe(hearing([{ [piece("cloud")]: 14, [piece("Claude")]: 10 }]), pieces);
    close.expect({ names: ["Claude"], short: [], person: false });
    expect((await close.write(second, true))!.text).toBe("Claude");
    const far = new Scribe(hearing([{ [piece("cloud")]: 14, [piece("Claude")]: 8 }]), pieces);
    far.expect({ names: ["Claude"], short: [], person: false });
    expect((await far.write(second, true))!.text).toBe("cloud");
  });

  it("takes the answer that makes sense when it is nearly as likely", async () => {
    const steps = [{ [piece("Yas.")]: 14, [piece("Yes.")]: 12, [piece("No.")]: 1 }];
    const near = new Scribe(hearing(steps, { "Yes.": 6 }), pieces);
    near.expect({ names: [], short: ["Yes.", "No.", "Later."], person: false });
    expect(await near.write(second, true)).toMatchObject({ text: "Yes.", near: { name: "Yes." } });
    const other = new Scribe(hearing(steps, { "Yes.": -3 }), pieces);
    other.expect({ names: [], short: ["Yes.", "No.", "Later."], person: false });
    const written = (await other.write(second, true))!;
    expect(written.text).toBe("Yas.");
    expect(written.near!.far).toBeGreaterThan(4.5);
  });

  it("is given up when something newer waits, and does not go round in circles", async () => {
    expect(await new Scribe(hearing([]), pieces).write(second, false, () => true)).toBeNull();
    const again = Array.from({ length: 40 }, () => ({ [piece("or")]: 20 }));
    const written = await new Scribe(hearing(again), pieces).write(new Float32Array(16000 * 6), false);
    expect(written!.text).toBe("or");
  });
});

describe("pieces", () => {
  it("put a text together and take it apart", () => {
    expect(pieces.of("Claude")).toEqual([piece("Claude")]);
    expect(pieces.text(pieces.of("Later. Yes."))).toBe("Later. Yes.");
    expect(pieces.of("Quiz")).toContain(-1); // letters it has not
  });
  it("write a letter outside the list as its bytes", () => {
    expect(new Pieces(["▁Zden", "<0xC4>", "<0x9B>", "k"]).text([0, 1, 2, 3])).toBe("Zdeněk");
  });
  it("notice when they go round", () => {
    expect(looping([5, 6, 7, 7, 7, 7, 7, 7, 7])).toBe(true);
    expect(looping([1, 2, 1, 2, 1, 2, 1, 2])).toBe(true);
    expect(looping([1, 2, 3, 4, 5, 6, 7, 8, 9])).toBe(false);
  });
});

describe("the same words twice", () => {
  it("stand there once while somebody still speaks", () => {
    expect(once("I would like I would like", true)).toBe("I would like");
    expect(once("How much is it how much", true)).toBe("How much is it");
  });
  it("may be meant, once they are done", () => {
    expect(once("very very good", false)).toBe("very very good");
    expect(once("I would like it I would like it now", false)).toBe("I would like it now");
  });
});
