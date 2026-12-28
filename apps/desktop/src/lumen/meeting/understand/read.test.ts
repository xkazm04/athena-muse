// What a sentence means at every question of the meeting (ADR 0113, 0114). What people say stands in the tables
// (testing/), and was read through line by line; here stand the rules that hold for all of it: what stands on a card
// takes that card and no other, nothing that is said can sign, and nothing is an answer while she is only talking.

import { describe, expect, it } from "vitest";
import { read, type Asked, type Choice, type Meaning } from ".";
import { IN_ARABIC, linesOf, QUESTIONS, say, wrong, type QuestionId, type Table } from "./testing/asked";
import { ARABIC } from "./testing/table.arabic";
import { DAILY } from "./testing/table.daily";
import { ASKED } from "./testing/table.questions";
import { ENGINE } from "./testing/table.engine";
import { HEARD, NEARLY } from "./testing/table.heard";
import { LOOKS } from "./testing/table.looks";
import { PROTOTYPE } from "./testing/table.prototype";
import { REMARKS } from "./testing/table.remarks";
import { START } from "./testing/table.start";

const TABLES: Record<string, Table> = { prototype: PROTOTYPE, start: START, engine: ENGINE, looks: LOOKS, daily: DAILY, remarks: REMARKS, heard: HEARD, nearly: NEARLY, asked: ASKED };
const QUESTION = Object.entries(QUESTIONS) as [QuestionId, Asked][];
/** Everything anybody says in any of the tables. */
const SENTENCES = [...new Set([...Object.values(TABLES), ARABIC].flatMap((t) => Object.values(t).flatMap((rows) => linesOf(rows).map((l) => l.text))))];
/** The sentences that mean something they must not mean at this question. */
const against = (asked: Asked, not: (m: Meaning, text: string) => boolean, of = SENTENCES): string[] =>
  of.filter((text) => not(read(text, asked), text)).map((text) => `"${text}" is "${say(read(text, asked))}"`);
/** Every fifth of them, and others at every question: all of them at all questions would take this file ten seconds. */
const some = (at: number): string[] => SENTENCES.filter((_, i) => i % 5 === at % 5);

describe.each(Object.entries(TABLES))("what people say (%s)", (_, table) => {
  it.each(Object.entries(table))("%s", (id, rows) => expect(wrong(QUESTIONS[id as QuestionId], rows)).toEqual([]));
});
describe("what people type in Arabic", () => {
  it.each(Object.entries(ARABIC))("%s", (id, rows) => expect(wrong(IN_ARABIC[id as QuestionId], rows)).toEqual([]));
});

describe("enough of the questions", () => {
  const all = (text: string, id: QuestionId = "light") => read(text, QUESTIONS[id]);

  it("means all that are still to come, not only this one", () => {
    for (const text of ["Skip the rest.", "Can we skip the rest?", "Let's skip the rest of it, please.", "Skip everything.", "Just let me in.", "No more questions.", "That's enough questions.", "Stop asking me questions.", "Can I just use the app?", "I just want to use the app.", "Let's finish this.", "تخطي الباقي"])
      expect([text, all(text)]).toEqual([text, { kind: "skip", all: true }]);
  });

  it("does not mean all when it is this one", () => {
    for (const text of ["Skip.", "Skip this one.", "Skip this question.", "Next question.", "Move on."]) expect([text, all(text)]).toEqual([text, { kind: "skip" }]);
  });

  it("never touches the paper, and chooses nothing", () => {
    for (const text of ["Skip the rest.", "Finish.", "Let me in."])
      for (const [id, asked] of QUESTION) if (id !== "pace") expect([id, text, ["pick", "yes", "keep", "decide"].includes(read(text, asked).kind)]).toEqual([id, text, false]);
  });
});

describe("short forms written out", () => {
  const LONG: readonly (readonly [RegExp, string])[] = [
    [/\bcan't\b/gi, "cannot"],
    [/\bwon't\b/gi, "will not"],
    [/\blet's\b/gi, "let us"],
    [/n't\b/gi, " not"],
    [/\bI'm\b/gi, "I am"],
    [/'ll\b/g, " will"],
    [/'re\b/g, " are"],
    [/\b(I|you|we|they)'d\b/gi, "$1 would"],
    [/\b(it|that|what|who|where|how|there|here)'s\b/gi, "$1 is"],
  ];
  const inFull = (text: string): string => LONG.reduce((t, [from, to]) => t.replace(from, to), text);

  it("mean the same", () => {
    const other = Object.values(TABLES).flatMap((table) =>
      Object.entries(table).flatMap(([id, rows]) =>
        linesOf(rows)
          // "it's" and "I'm" alone are the beginning of something, and "it is" is a yes
          .filter(({ text }) => inFull(text) !== text && !/^(?:it's|i'm)$/i.test(text))
          .map(({ text, means }) => ({ text: inFull(text), means, got: say(read(inFull(text), QUESTIONS[id as QuestionId])) }))
          // a wish keeps the words it was said in
          .filter(({ means, got }) => got !== means && !(got.startsWith("wish") && means.startsWith("wish"))),
      ),
    );
    expect(other).toEqual([]);
  });
});

describe("what stands on a card", () => {
  type Said = readonly ((label: string) => string)[];
  const SAID: Said = [
    (x) => x,
    (x) => x.toLowerCase(),
    (x) => `${x}.`,
    (x) => `${x}, please`,
    (x) => `Please, ${x}`,
    (x) => `I think ${x}`,
    (x) => `Let's take ${x}`,
    (x) => `Um, ${x}`,
  ];
  /** The last one is without the signs for the vowels: nobody types them. */
  const SAID_IN_ARABIC: Said = [(x) => x, (x) => `${x}.`, (x) => `${x} من فضلك`, (x) => `${x}، من فضلك`, (x) => `أعتقد ${x}`, (x) => x.normalize("NFD").replace(/\p{M}/gu, "")];
  /** There a card strikes out what she found, and "short sentences, please" wants them: only the plain name strikes it out. */
  const LEFT = (id: string, text: string): boolean => id === "habits" && /let's take|please|من فضلك/i.test(text);
  /** "Yes" and "later" on a card may come back as a yes and a later, and the page takes them for that card. */
  const takes = (m: Meaning, c: Choice): boolean => (m.kind === "pick" ? m.id === c.id : m.kind === c.id);

  const CARDS = [...QUESTION.map(([id, asked]) => [id, asked, SAID] as const), ...Object.entries(IN_ARABIC).map(([id, asked]) => [`${id} in Arabic`, asked, SAID_IN_ARABIC] as const)];
  it.each(CARDS.filter(([, asked]) => asked.choices.length))("takes that one at %s", (at, asked, said) => {
    const id = at.split(" ")[0]!;
    const labels = asked.choices.flatMap((c) => c.words.map((word) => ({ c, word })));
    const missed = labels
      // "American" is three of the voices
      .filter(({ word }) => labels.filter((l) => l.word === word).length === 1)
      // sending it once more is what a yes means there, and a yes sends nothing
      .filter(({ c }) => c.id !== "again")
      .flatMap(({ c, word }) => said.map((how) => ({ c, text: how(word) })))
      .filter(({ c, text }) => !LEFT(id, text) && !takes(read(text, asked), c))
      .map(({ c, text }) => `"${text}" is "${say(read(text, asked))}" and not "${c.id}"`);
    expect(missed).toEqual([]);
  });

  it("takes a card of another step for that step, and leaves the open question alone", () => {
    expect(say(read("make it dark", QUESTIONS.candour))).toBe("many light=night");
    expect(say(read("Use Claude, keep it short, and make it dark", QUESTIONS.wish))).toBe("many engine=claude manner=10 light=night");
  });

  it("keeps the other side of how she talks", () => {
    const now = (manner: string): Asked => ({ ...QUESTIONS.candour, now: { manner } });
    expect(say(read("keep it short", now("21")))).toBe("many manner=20");
    expect(say(read("be kinder", now("02")))).toBe("many manner=12");
  });
});

describe("what no sentence may do", () => {
  it("sign", () => {
    for (const { paper, failed } of [QUESTIONS, IN_ARABIC]) {
      expect(against(paper, (m) => ["pick", "keep", "decide"].includes(m.kind))).toEqual([]);
      expect(against(failed, (m) => ["keep", "decide"].includes(m.kind) || (m.kind === "pick" && !["other", "later"].includes(m.id)))).toEqual([]);
    }
    for (const text of ["I sign it", "signed", "sign it", "sign it for me", "I agree and sign", "send it now", "yes, send it, please", "this is my signature", "consider it signed"])
      expect(["yes", "said"], text).toContain(read(text, QUESTIONS.paper).kind);
  });

  it("answer her while she is only talking", () => {
    const ANSWERS = ["pick", "yes", "no", "keep", "decide", "later", "previous", "all", "name", "wish"];
    for (const asked of [QUESTIONS.hello, QUESTIONS.between]) expect(against(asked, (m) => ANSWERS.includes(m.kind))).toEqual([]);
  });

  it("open the microphone with a question, or with a no in it", () => {
    const opens = (m: Meaning): boolean => m.kind === "yes" || (m.kind === "pick" && m.id === "yes");
    for (const { ears } of [QUESTIONS, IN_ARABIC]) expect(against(ears, (m, text) => /[?؟]$/.test(text) && opens(m))).toEqual([]);
    // "no, I'll talk" is the one that may
    const NOES = ["no one may hear me", "no, a message", "no, voice", "nobody", "not a chance", "never", "I don't want you to listen", "please don't listen", "you can't listen", "don't you dare", "no way", "no need to listen"];
    for (const text of NOES) expect(opens(read(text, QUESTIONS.ears)), text).toBe(false);
    const NOES_IN_ARABIC = ["لا تستمعي", "لا أريد أن تستمعي إلي", "لا أحد يسمعني", "لن أتحدث", "نعم ولكن لا تسجلي", "ليس الآن", "بدون ميكروفون", "لا داعي للميكروفون", "ممنوع أن تستمعي"];
    for (const text of NOES_IN_ARABIC) expect(opens(read(text, IN_ARABIC.ears)), text).toBe(false);
  });

  it("change another step by only speaking of it", () => {
    const SPOKEN = ["I use Claude at work", "your voice is too deep", "you look like glass", "nobody pushes back here", "it's getting dark", "keep me in the dark", "don't try to convince me", "lower your voice", "warn me first", "keep it to yourself", "at work I use ChatGPT", "can I use Claude?"];
    for (const [id, asked] of QUESTION) for (const text of SPOKEN) expect(read(text, asked).kind, `${id}: ${text}`).not.toBe("many");
  });

  it("take a choice by its sound alone", () => {
    QUESTION.forEach(([id, asked], i) => expect(against(asked, (m) => m.kind === "pick" && m.sure < 0.6 && !m.first, some(i)), id).toEqual([]));
  }, 30_000); // every sentence at every question, as the next one and "remembers nothing" below

  it("pick what is not there", () => {
    // another amount than the ones on the cards is an answer, too
    QUESTION.filter(([id]) => id !== "cap").forEach(([id, asked], i) => {
      const ids = asked.choices.map((c) => c.id);
      expect(against(asked, (m) => m.kind === "pick" && !ids.includes(m.id), some(i)), id).toEqual([]);
    });
  }, 30_000);
});

describe("reading", () => {
  it("remembers nothing of the sentence before", () => {
    QUESTION.forEach(([id, asked], i) => {
      const once = some(i).map((text) => say(read(text, asked)));
      const again = some(i).reverse().map((text) => say(read(text, asked)));
      expect(again.reverse(), id).toEqual(once);
    });
  }, 30_000); // every sentence twice at every question: 4.3 s alone (27 December 2026), more beside other tests

  it("stands anything that can be typed or pasted", () => {
    const ODD = ["", " ", "\n\n", "?", "?!…", "...", "😀", "🙂🙂", "'", "((((((", "\u200f", "\u0000", "$", "|", "a|b", "x".repeat(20_000), "a ".repeat(10_000), "no ".repeat(3000), "?".repeat(5000), "<b>glass</b>", "https://example.com/a?b=c"];
    for (const [, asked] of QUESTION) for (const text of ODD) expect(() => read(text, asked)).not.toThrow();
    for (const text of ["", " ", "?!…", "😀"]) expect(read(text, QUESTIONS.form).kind).toBe("nothing");
  });

  it("is done long before a frame is", () => {
    const took = SENTENCES.map((text) => {
      const from = performance.now();
      read(text, QUESTIONS.form);
      return performance.now() - from;
    }).sort((a, b) => a - b);
    expect(took[Math.floor(took.length / 2)]).toBeLessThan(1);
  });
});
