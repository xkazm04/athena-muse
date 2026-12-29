// Old words beside new ones: only the sentences that differ, so that somebody who has to say whether something still
// holds sees at once what became of it.

import type { Lab, LabWords } from "../../../lib/contract";
import { pointOf } from "../model";
import type { Was } from "./again";
import type { Would } from "./would";

/** Sentences, each with its own end. "Dr. Weiss" is no end, and a line break is one. */
export function sentences(text: string): string[] {
  const parts = text.split(/(?<=[.!?…]["”»)]?)\s+(?=[\p{Lu}\p{N}"“«(])|\n+/u).map((s) => s.trim());
  const out: string[] = [];
  for (const s of parts) {
    if (!s) continue;
    if (out.length && /(?:^|\s)(?:Dr|Mr|Mrs|Ms|St|Prof|No|e\.g|i\.e|[A-Z])\.$/.test(out[out.length - 1]!)) out[out.length - 1] += ` ${s}`;
    else out.push(s);
  }
  return out;
}

const plain = (s: string): string => s.toLowerCase().replace(/[\s.,;:!?…"“”]+/g, " ").trim();

/** What `was` said that `now` does not, and the other way round. Null when both say the same. The name comes first
 *  where the name itself changed; `now` is null for what was taken out. */
export function reads(was: LabWords | undefined, now: LabWords | null): { was: string; now: string } | null {
  if (!was) return null;
  if (!now) return { was: was.text || was.name, now: "" };
  const [old, fresh] = [sentences(was.text), sentences(now.text)];
  const [had, has] = [new Set(old.map(plain)), new Set(fresh.map(plain))];
  const [left, came] = [old.filter((s) => !has.has(plain(s))), fresh.filter((s) => !had.has(plain(s)))];
  const named = plain(was.name) !== plain(now.name);
  if (!named && !left.length && !came.length) return null;
  const side = (name: string, own: string[]) => [...(named ? [`${name}${/[.!?…]$/.test(name) ? "" : "."}`] : []), ...own].join(" ");
  return { was: side(was.name, left), now: side(now.name, came) };
}

/** A run of words, and whether only this side has it. */
export interface Piece {
  words: string;
  own: boolean;
}

/** Which words of each side the other does not have, so that the eye need not hunt for them. Where hardly anything is
 *  shared nothing is marked: then the sentence is a new one, and every word of it is to be read. */
export function pieces(was: string, now: string): { was: Piece[]; now: Piece[] } {
  const [a, b] = [was.split(/\s+/).filter(Boolean), now.split(/\s+/).filter(Boolean)];
  const same = (i: number, j: number) => plain(a[i]!) === plain(b[j]!);
  // the longest row of words that stands in both, in its order
  const long = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) long[i]![j] = same(i, j) ? long[i + 1]![j + 1]! + 1 : Math.max(long[i + 1]![j]!, long[i]![j + 1]!);
  const shared = [new Set<number>(), new Set<number>()] as const;
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (same(i, j)) {
      shared[0].add(i++);
      shared[1].add(j++);
    } else if (long[i + 1]![j]! >= long[i]![j + 1]!) i++;
    else j++;
  }
  const mark = long[0]![0]! > 0 && long[0]![0]! * 2 >= Math.min(a.length, b.length);
  const side = (words: string[], both: ReadonlySet<number>): Piece[] => {
    const out: Piece[] = [];
    words.forEach((w, i) => {
      const own = mark && !both.has(i);
      const last = out[out.length - 1];
      if (last && last.own === own) last.words += ` ${w}`;
      else out.push({ words: w, own });
    });
    return out;
  };
  return { was: side(a, shared[0]), now: side(b, shared[1]) };
}

/** One side of what became of something: what it said before and says now, or only one of the two. */
export interface Side {
  of: string;
  is: "before" | "now" | "said" | "fresh";
  words: Piece[];
}
/** The old words beside the new ones of what something rests on. They are long, so of many the first `most`. */
export function besides(lab: Lab, was: Was | undefined, about: readonly string[], most = 2): Side[] {
  return about.slice(0, most).flatMap((of) => {
    const r = reads(was?.get(of), pointOf(lab, of) ?? null);
    if (!r) return [];
    const both = pieces(r.was, r.now);
    return [...(r.was ? [{ of, is: r.now ? ("before" as const) : ("said" as const), words: both.was }] : []), ...(r.now ? [{ of, is: r.was ? ("now" as const) : ("fresh" as const), words: both.now }] : [])];
  });
}

/** What would become of one decision, before it is done: what it says now beside what it would say. */
export interface Turn {
  id: string;
  /** Its name, unless that is among the words that would change. */
  name: string;
  how: "changes" | "comes" | "goes";
  was: Piece[];
  now: Piece[];
}
const whole = (words: string): Piece[] => (words ? [{ words, own: false }] : []);
/** The words an answer would change, bring and take out, and why it takes them out. */
export function turnsOf(lab: Lab, would: Would): Turn[] {
  const changes = [...would.changes].flatMap(([id, name]): Turn[] => {
    const had = pointOf(lab, id);
    const r = had && reads(had, { name, text: would.texts.get(id) ?? had.text });
    if (!r) return [];
    // where one side only has more to say, the other says what it says
    const both = pieces(r.was || had!.text, r.now || (would.texts.get(id) ?? had!.text));
    return [{ id, name: had!.name === name ? name : "", how: "changes", was: both.was, now: both.now }];
  });
  const adds = would.adds.filter((a) => a.text).map((a): Turn => ({ id: a.id, name: a.name, how: "comes", was: [], now: whole(a.text) }));
  const outs = [...would.outs].flatMap((id): Turn[] => {
    const why = would.whys.get(id);
    return why ? [{ id, name: pointOf(lab, id)?.name ?? "", how: "goes", was: [], now: whole(why) }] : [];
  });
  return [...changes, ...outs, ...adds];
}
