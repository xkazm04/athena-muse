// First names, compared by how they sound: "Zdenyak" is how an English ear writes Zdeněk. The list, with the
// sounds of each name, is public/meeting/names.json (Czech and Slovak names first, then from many countries).
// Used for one question only: what should she call you?

import type { Near } from "../types";

/** A name, its sounds, and 1 when it comes from the Czech and Slovak list. Some names stand there twice, with two ways to say them. */
export type NameRow = [name: string, sounds: string, czech: 0 | 1];

export interface Name {
  name: string;
  sounds: readonly string[];
  czech: boolean;
}

export const readNames = (rows: readonly NameRow[]): Name[] => rows.map(([name, sounds, czech]) => ({ name, sounds: [...sounds], czech: !!czech }));

/** Without marks: "Tomáš" is "Tomas". The scribe was taught English, so it gets the names this way. */
export const plainName = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .replace(/ø/g, "o")
    .replace(/Ø/g, "O")
    .replace(/ı/g, "i");

export const spellings = (names: readonly Name[]) => [...new Set(names.map((n) => plainName(n.name)))];

// ---------- how far one sound is from another

/** Where a vowel is made: how open the mouth is, and how far back. */
const VOWELS: Readonly<Record<string, readonly [open: number, back: number]>> = {
  i: [0, 0],
  ɪ: [0.15, 0.1],
  ᵻ: [0.2, 0.3],
  A: [0.3, 0],
  e: [0.35, 0],
  ɛ: [0.5, 0.05],
  æ: [0.8, 0.15],
  a: [1, 0.4],
  ɑ: [1, 0.75],
  ɒ: [0.9, 0.95],
  ʌ: [0.75, 0.6],
  ɐ: [0.8, 0.5],
  ə: [0.5, 0.5],
  ᵊ: [0.5, 0.5],
  ɜ: [0.5, 0.5],
  ɚ: [0.5, 0.5],
  ɔ: [0.6, 1],
  O: [0.35, 0.95],
  Q: [0.35, 0.9],
  o: [0.4, 1],
  ʊ: [0.15, 0.85],
  u: [0, 1],
};
const WEAK = "əᵊᵻɐɜɚ";

/** Consonants an ear confuses, and how little: 0 is the same sound. */
const CLOSE = new Map(
  (
    "s z .2|ʃ ʒ .2|t d .25|k ɡ .25|p b .25|f v .2|ʧ ʤ .2|ʤ ʒ .2|ʧ ʃ .25|ʧ ʒ .35|ʦ s .3|ʦ ʃ .35|ʦ ʧ .3|ʦ t .35|ʤ j .45|ʒ j .5|n ɲ .1|" +
    "ɲ j .4|n m .5|n ŋ .3|l ɹ .5|v w .25|v b .4|w l .6|h x .1|k x .3|ɡ h .4|θ t .4|ð d .3|θ s .4|ð z .4|T t 0|T d .1|T ɹ .4|ɾ t .1|" +
    "ɾ d .1|ɾ ɹ .2|c t .15|c ʧ .3|ɟ d .15|ɟ ʤ .3|s ʃ .35|z ʒ .35|d ʤ .4|t ʧ .4"
  )
    .split("|")
    .flatMap((row): [string, number][] => {
      const [a, b, far] = row.split(" ") as [string, string, string];
      return [
        [a + b, Number(far)],
        [b + a, Number(far)],
      ];
    }),
);

/** What it costs to leave a sound out: little for one that is easily swallowed. */
const DROPPED: Readonly<Record<string, number>> = { h: 0.5, j: 0.45, w: 0.4, ɹ: 0.5, t: 0.7, d: 0.7 };
const dropping = (sound: string) => (VOWELS[sound] ? (WEAK.includes(sound) ? 0.3 : 0.55) : (DROPPED[sound] ?? 0.8));

/** Vowels that a consonant can pass for: "Marya" and "Maria". */
const HALF: Readonly<Record<string, string>> = { j: "iɪA", w: "uʊO", ɹ: "əɚɜ" };

function swapping(a: string, b: string): number {
  if (a === b) return 0;
  const p = VOWELS[a];
  const q = VOWELS[b];
  if (p && q) return Math.min(0.65, 0.06 + 0.55 * Math.hypot(p[0] - q[0], p[1] - q[1]));
  if (p) return HALF[b]?.includes(a) ? 0.4 : 1.1;
  if (q) return HALF[a]?.includes(b) ? 0.4 : 1.1;
  return CLOSE.get(a + b) ?? 0.9;
}

/** Sounds as a list, without stress and length, the double vowels taken apart. */
export function soundsOf(ps: string): string[] {
  const bare = ps
    .normalize("NFC")
    .replace(/[ˈˌːˑ.,!?;:…"“”()\s'‿-]/gu, "")
    .replace(/ts/g, "ʦ")
    .replace(/ɹ(?:\u0329|\u031D)?ʒ/gu, "ʒ")
    .replace(/r/g, "ɹ")
    .replace(/g/g, "ɡ");
  return [...bare].flatMap((c) => {
    if (c === "I") return ["a", "j"];
    if (c === "W") return ["a", "w"];
    if (c === "Y") return ["ɔ", "j"];
    return /\p{M}/u.test(c) ? [] : [c];
  });
}

/** How far two names sound from each other: 0 is the same, above .4 nobody would mix them up. */
export function apart(a: readonly string[], b: readonly string[]): number {
  let row = [0];
  for (const c of b) row.push(row.at(-1)! + dropping(c));
  for (const x of a) {
    const next = [row[0]! + dropping(x)];
    b.forEach((y, j) => next.push(Math.min(row[j]! + swapping(x, y), row[j + 1]! + dropping(x), next[j]! + dropping(y))));
    row = next;
  }
  // Marek and Marka: whether a name ends in a vowel is heard at once
  const ends = (s: readonly string[]) => !!VOWELS[s.at(-1) ?? ""];
  return (row.at(-1)! + (ends(a) !== ends(b) ? 0.3 : 0)) / Math.max(2, a.length, b.length);
}

/**
 * The five names that sound most like what was heard, the nearest first. `home`: the person's computer speaks
 * Czech or Slovak, so a name from there is likelier, and it is written with its marks.
 */
export function nearest(heard: string, sounds: readonly string[], names: readonly Name[], home: boolean): Near[] {
  const spelled = plainName(heard).toLowerCase();
  const seen = new Set<string>();
  return names
    .map(({ name, sounds: s, czech }) => {
      const far = Math.min(apart(sounds, s), plainName(name).toLowerCase() === spelled ? 0.02 : 9);
      return { n: name, d: far - (czech ? (home ? 0.2 : -0.04) : 0) };
    })
    .sort((a, b) => a.d - b.d)
    .filter(({ n }) => !seen.has(plainName(n)) && seen.add(plainName(n)))
    .slice(0, 5);
}
