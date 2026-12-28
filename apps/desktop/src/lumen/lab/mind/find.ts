// Finding a decision by what it says: all the words one types, anywhere in its name or text, without accents and case. Pure.

import { HEART, type Tree } from "./tree";

/** Letters no mark can be taken from, and those of Arabic that are written in two ways. */
const ALIKE: Readonly<Record<string, string>> = { ł: "l", ø: "o", đ: "d", ß: "ss", æ: "ae", œ: "oe", ı: "i", ى: "ي", ة: "ه", "\u0640": "" };
export const bare = (words: string): string => words.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[łøđßæœıىة\u0640]/g, (c) => ALIKE[c]!);

/** What fits: first the names that have all of the words, then the texts, each in the order the map is read. */
export function findIn(tree: Tree, typed: string): string[] {
  const parts = bare(typed).split(/\s+/).filter(Boolean);
  if (!parts.length) return [];
  const order: string[] = [];
  const go = (id: string): void => {
    order.push(id);
    tree.twigs.get(id)!.kids.forEach(go);
  };
  go(HEART);
  const has = (words: string) => parts.every((p) => bare(words).includes(p));
  const all = order.filter((id) => id !== HEART && tree.twigs.get(id)!.kind !== "ask");
  const named = new Set(all.filter((id) => has(tree.twigs.get(id)!.name)));
  return [...named, ...all.filter((id) => !named.has(id) && has(`${tree.twigs.get(id)!.name} ${tree.twigs.get(id)!.text}`))];
}
