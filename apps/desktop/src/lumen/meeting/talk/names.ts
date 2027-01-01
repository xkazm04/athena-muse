// A person's name, on the line. It is written in the ink of their voice while they say or type it, each letter
// with a sound of its own. A name is heard by its sound and may be written in many ways, so the nearest name
// she knows comes first, and the person has the last word.

import { nameOf } from "../understand";
import type { Near } from "../types";
import type { Meet } from "./meet";

/** Nearer than this, a name that sounds like what was heard is taken for it. Names are written differently
 *  where the person lives than where her ears learned them, so there she goes further. */
const NEAR_HOME = 0.2;
const NEAR = 0.1;
/** So near, and no other one close to it: she does not ask. */
const SURE = 0.03;
const ALONE = 0.04;
/** The second one is worth offering when the first was wrong. */
const SECOND = 0.26;

/** What people say before the name itself: nothing of it is written on the line. */
const LEAD_IN =
  /^(?:hi|hello|hey|oh|um+|uh+|well|my|my name|my name is|my name's|i|i'm|i am|it's|call|call me|you|you can|you can call|you can call me|the|the name|just|just call|just call me|people|people call|people call me|athena)[\s,.!-]*$/i;

/** "Call me boss": what is meant is what comes after it, also where that is no name. */
const CALLED = /^(?:(?:just|please|well|oh|you can|you could|people|they|my friends|everyone|everybody)[\s,]+)*(?:call me|my name is|my name's|i'm|i am|it's|it is)\s+(?=\S)/i;
const bare = (s: string) => s.replace(/[.?!,،؟]+$/, "").trim();
export const capital = (s: string) => (s ? s[0]!.toLocaleUpperCase() + s.slice(1) : s);

/** The name in what somebody said or typed; what they typed otherwise, tidied up. */
export function readName(text: string): string {
  const found = nameOf(text);
  if (found) return bare(found.name);
  return capital(bare(text.replace(/\s+/g, " ").trim().replace(CALLED, "")));
}

/** The letters of a name have their own notes. */
export const pitchOf = (letter: string): number => (((letter.toLowerCase().codePointAt(0) ?? 97) * 7) % 9) / 11 + 0.04;

export function tune(m: Meet, name: string): void {
  [...name.replace(/\s/g, "")].slice(0, 9).forEach((c, i) => setTimeout(() => m.out.sound.pluck(pitchOf(c), 0.42), i * 105));
}

/** Writes a name on the line; her words make room for it. */
export function spell(m: Meet, name: string, caret = false): void {
  const h = m.places.letters;
  m.out.scene.line.word(name, { h, col: "warm", fit: 0.8, ...(caret ? { caret } : {}) });
  m.places.lift(name || caret ? h * 0.5 + 16 : 0);
}
export function unspell(m: Meet): void {
  m.out.scene.line.word("");
  m.places.lift(0);
}

/** While they are still saying it. */
export function nameSoFar(m: Meet, text: string): void {
  if (LEAD_IN.test(text.trim()) || m.out.read(text, m.asks.asked()).kind === "ask") return;
  const name = readName(text);
  if (!name || name.split(" ").length > 2) return;
  m.view.setState({ naming: true });
  spell(m, name);
}

/** What a heard name could be, without the ones that were wrong already. */
export async function sounds(m: Meet, heard: string, wrong: ReadonlySet<string>): Promise<{ name: string; sure: boolean; second: string | null }> {
  const home = m.out.page.home();
  const [one = "", ...rest] = heard.split(" ");
  const all: Near[] = m.out.live.hears ? (await m.run.keep(m.out.live.names(one, home).catch(() => [] as Near[]))).filter((x) => !wrong.has(x.n)) : [];
  const [a, b] = all;
  const near = a && a.d < (home ? NEAR_HOME : NEAR) ? a : null;
  return {
    name: [near ? near.n : one, ...rest].join(" "),
    sure: !!near && near.d < SURE && (!b || b.d - near.d > ALONE),
    second: b && b.d < SECOND ? b.n : null,
  };
}

/** This is their name from now on. */
export function call(m: Meet, name: string): void {
  m.keep({ name });
  m.seal.called();
  m.out.live.name(name, m.out.page.home());
  m.out.daemon.setPerson(name).catch((e: unknown) => {
    m.note({ text: m.out.daemon.why(e) }, 9000);
    m.mind.soon("g.unkept");
  });
}
