// Which of her lines answers a question, at the place where it is asked (ADR 0113). What a sentence asks about has
// its own tests (understand/). Here: whatever she claims to have an answer to, she has one, and it fits the place.

import { describe, expect, it } from "vitest";
import { t } from "../../locale/t";
import { ABOUT, type About } from "../understand";
import { begun } from "../testing/room";
import { answerTo } from "./answers";
import type { Meet, Question } from "./meet";
import { lineKey } from "./speak";

const her = (over: { awake?: boolean; ears?: boolean; engine?: string } = {}) =>
  ({ kept: { awake: over.awake ?? false }, ears: { on: over.ears ?? false }, her: { picks: { engine: over.engine } } }) as unknown as Meet;
const at = (step: Question["step"], more: Partial<Question> = {}): Question => ({ step, deck: null, choices: [], ...more });
const PAPER = at("sign", { kind: "sign", line: "s.q", why: "y.s" });

describe("an answer she has ready", () => {
  it("is there for everything that is asked at the paper, before she has a mind", () => {
    const none = ABOUT.filter((a) => answerTo(her(), a, PAPER) === null);
    expect(none).toEqual([]);
  });

  it("is always a line that exists", () => {
    const places: (Question | null)[] = [null, PAPER, at("ears", { line: "m.ear", why: "y.ear" }), at("engine", { line: "e.q", why: "y.e" }), at("hear", { line: "h.q", why: "y.h" }), at("twin", { line: "w.q", why: "y.w" })];
    for (const q of places)
      for (const awake of [false, true])
        for (const about of ABOUT) {
          const id = answerTo(her({ awake }), about, q);
          if (id) expect([about, t(lineKey(id))]).not.toEqual([about, lineKey(id)]);
        }
  });

  it("fits the place where it is asked", () => {
    const said = (about: About, q: Question | null, over = {}) => answerTo(her(over), about, q);
    // what if I don't?
    expect(said("without", PAPER)).toBe("a.unsigned");
    expect(said("without", PAPER, { awake: true })).toBe("s.no");
    expect(said("without", at("engine"))).toBe("e.need");
    expect(said("without", at("twin"))).toBe("w.no.h");
    expect(said("without", at("light"))).toBe("a.long");
    expect(said("without", at("light"), { awake: true })).toBe("a.long.on");
    // what goes out
    expect(said("sent", PAPER)).toBe("a.sent");
    expect(said("sent", at("wish"))).toBe("a.safe");
    // what happens then: the paper's own question says it
    expect(said("then", PAPER)).toBe("s.q");
    expect(said("then", at("engine"))).toBe("a.what");
    // signing is the paper's, and "every time" is about it alone
    expect(said("sign", PAPER)).toBe("s.how");
    expect(said("sign", at("wish"))).toBe("a.trust");
    expect(said("once", PAPER)).toBe("a.once");
    expect(said("once", at("pace"))).toBeNull();
    // what went wrong with the first message is asked at the same step, and nothing lies there to be signed
    expect(said("sign", at("sign"))).toBe("a.trust");
  });

  it("does not speak of a company when her mind is on this computer", () => {
    expect(answerTo(her({ engine: "local" }), "theirs", PAPER)).toBe("e.local.h");
    expect(answerTo(her({ engine: "local" }), "safe", at("voice"))).toBe("e.local.h");
    expect(answerTo(her({ engine: "claude" }), "theirs", PAPER)).toBe("a.theirs");
  });

  it("is about their own messages where she asks for them", () => {
    expect(answerTo(her(), "safe", at("twin", { line: "w.paste.q", why: "y.ws" }))).toBe("y.ws");
    expect(answerTo(her(), "safe", at("twin", { line: "w.q", why: "y.w" }))).toBe("a.safe");
    expect(answerTo(her(), "paste", at("twin", { line: "w.paste.q", why: "y.ws" }))).toBe("w.paste.q");
    expect(answerTo(her(), "paste", at("twin", { line: "w.q", why: "y.w" }))).toBe("w.paste.h");
  });

  it("says about the microphone what is true right now", () => {
    expect(answerTo(her(), "listen", at("wish"))).toBe("a.listen");
    expect(answerTo(her({ ears: true }), "listen", at("wish"))).toBe("a.listen.v");
    // here it is asked about tomorrow
    expect(answerTo(her({ ears: true }), "listen", at("hear"))).toBe("h.here.h");
  });
});

describe("somebody careful at the paper", () => {
  it("gets an answer to everything, and nothing they ask sends the message", async () => {
    const room = await begun({ kept: { name: "Alex", wish: { text: "I want to sell my car.", short: "sell my car", picture: "own" }, at: "engine" }, daemon: {} });
    await room.asked("engine");
    await room.press("claude");
    await room.asked("sign");
    const asks: [string, string][] = [
      ["Who gets to see this?", "a.safe"],
      ["Do they keep it?", "a.theirs"],
      ["Is this a contract?", "a.binding"],
      ["Will you ask me every time?", "a.once"],
      ["What goes with it?", "a.sent"],
      ["What if I don't sign?", "a.unsigned"],
      ["Why do I have to sign?", "y.s"],
      ["How do I sign?", "s.how"],
    ];
    for (const [text, line] of asks) {
      await room.type(text);
      await room.until(() => room.said.at(-1) === line, `${text} gets ${line}, and got ${room.said.at(-1)}`);
    }
    expect(room.daemon.told("send")).toEqual([]);
  });
});
