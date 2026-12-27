// What the ears are told at a question (expected.ts): which names are likely now, which short answers a very short sound
// may be, and whether a text already answers the question. What counts too early cuts somebody off.

import { describe, expect, it } from "vitest";
import { counts, expected } from ".";
import { QUESTIONS, type QuestionId } from "./testing/asked";

describe("what the ears lean towards", () => {
  it("is what stands on the cards", () => {
    const { names, short } = expected(QUESTIONS.form);
    for (const name of ["Flock", "Starlight", "First Athena", "Claude", "Athena"]) expect(names).toContain(name);
    for (const answer of ["Flock.", "First Athena.", "The next one.", "Keep it.", "Yes.", "You choose."]) expect(short).toContain(answer);
  });

  it("has a person's name only where one is asked for", () => {
    expect(expected(QUESTIONS.name).person).toBe(true);
    for (const id of ["ears", "wish", "engine", "voice"] as const) expect(expected(QUESTIONS[id]).person, id).toBeUndefined();
  });

  it("says amounts as people say them", () => {
    const { names, short } = expected(QUESTIONS.cap);
    expect(names).toEqual(expect.arrayContaining(["Five", "Ten", "Twenty", "Fifty"]));
    expect(short).toContain("Twenty dollars.");
    expect([...names, ...short].filter((x) => /\d/.test(x))).toEqual([]);
  });

  it("is a short list without anything twice: a sound is compared with every one of them", () => {
    for (const [id, asked] of Object.entries(QUESTIONS)) {
      const { names, short } = expected(asked);
      expect(short.length, id).toBeLessThanOrEqual(60);
      expect([new Set(short).size, new Set(names).size], id).toEqual([short.length, names.length]);
    }
  });
});

describe("a text that already answers", () => {
  const COUNTS: readonly (readonly [QuestionId, string])[] = [
    ["engine", "Claude | Claude. | yes | no | you choose | make it dark | later"],
    ["form", "the birds | the statue. | next | like this | show me the third one"],
    ["ears", "yes | no"],
    ["cap", "twenty five | twenty dollars | Twenty."],
    ["wish", "sell the flat | our wedding | later"],
    ["between", "be quiet | stop | what does this cost? | who are you?"],
  ];
  it.each(COUNTS)("at %s", (id, texts) => {
    for (const text of texts.split(" | ")) expect(counts(text, QUESTIONS[id]), text).toBe(true);
  });

  const GOES_ON: readonly (readonly [QuestionId, string])[] = [
    // the middle of a sentence
    ["engine", "I'd take | I'd take the | take Claude, but | Claude or | hmm | tell me about Claude"],
    ["form", "show me the | I don't | the one with | I'd like the one with"],
    ["cap", "twenty | a hundred | ten or"],
    // a name, a wish and a question may always go on
    ["name", "Radek | my name is | I'd rather not"],
    ["wish", "my garden | how do I sell my house?"],
    ["ears", "can you hear me?"],
    // at the paper a yes changes nothing
    ["paper", "yes | send it"],
    ["thought", "in April | yes"],
    ["between", "yes | why?"],
  ];
  it.each(GOES_ON)("not yet at %s", (id, texts) => {
    for (const text of texts.split(" | ")) expect(counts(text, QUESTIONS[id]), text).toBe(false);
  });
});
