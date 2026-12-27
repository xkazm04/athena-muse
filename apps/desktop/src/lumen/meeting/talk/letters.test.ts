// Where they hand over messages they wrote to somebody else, what is written at some length is one of them: a real
// reading of it, not a stand-in, decides what she would take for a word to her.
import { describe, expect, it } from "vitest";
import { read } from "../understand";
import { isLetter, lettersIn, pastedLetters } from "./letters";

const asked = { step: "twin", choices: [], can: { back: true, later: true, skip: false, decide: false }, settled: ["engine", "voice", "light", "form", "manner", "candour", "hear"] } as const;
const letter = (text: string) => isLetter(text, read(text, { ...asked, settled: [...asked.settled] }));

describe("a message to somebody else", () => {
  it.each([
    "Can you send me the keys tomorrow?",
    "Running late, start without me, back at three.",
    "I want to sell the car before the summer.",
    "Hi Mira, Thursday works, I'll bring the slides.",
    "Thank you so much for the flowers, they are lovely.",
    "Could you call the plumber about the kitchen again?",
    "Let's go back to the plan we had on Monday, please.",
    "My name is wrong on the invoice, can you change it?",
    "Ahoj, zítra to nestihnu, přijedu až ve čtvrtek.",
    "Bitte schick mir die Unterlagen noch heute zu.",
    "أهلا، سأتأخر عشر دقائق عن الموعد اليوم.",
  ])("is no word to her: %s", (text) => {
    expect(letter(text)).toBe(true);
  });

  it.each(["go back", "back", "not now, maybe later", "skip this", "stop listening", "be quiet please", "yes", "no", "hello", "thank you very much", "say that again please", "what did you say", "Where do my messages go?"])(
    "is not what is said to her: %s",
    (text) => {
      expect(letter(text)).toBe(false);
    },
  );
});

describe("what is pasted", () => {
  it("is as many messages as stand there, two empty lines apart, with their own lines", () => {
    expect(pastedLetters("Hi Tom,\r\n\r\nSunday works.\r\n\r\n\r\nHi Eva,\nthe car is ready.")).toEqual(["Hi Tom,\n\nSunday works.", "Hi Eva,\nthe car is ready."]);
    expect(lettersIn(" \n\n\n ")).toEqual([]);
  });
  it("is no message when it is only a word or two", () => {
    expect(pastedLetters("alex@example.test")).toEqual([]);
  });
});
