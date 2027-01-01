// What the table of her memory shows: which facts are asked for, in what order, who finds each, and which page of them.

import type { MemoryRow } from "../../../../lib/contract";

/** A word as it is looked for: without its accents, small. */
export const plain = (words: string): string => words.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
const splits = (words: string): string[] => plain(words).split(/\s+/).filter(Boolean);
/** Every word of what is typed is in its line, or in what it was before. */
export function hasWords(fact: MemoryRow, typed: string): boolean {
  const line = plain(`${fact.line} ${fact.was?.line ?? ""}`);
  return splits(typed).every((w) => line.includes(w));
}

/** Who finds a fact about the person: nobody but the two of them, one project, or all of them. */
export type Reach = "us" | "one" | "all";
export const REACHES: readonly Reach[] = ["us", "one", "all"];
export const reachOf = (fact: MemoryRow): Reach => (fact.personal ? "us" : fact.about !== undefined ? "one" : "all");

export type Which = "" | "always" | "changed";
export interface Sieve {
  /** A project's id. */
  space: string;
  reach: Reach | "";
  by: NonNullable<MemoryRow["by"]> | "";
  which: Which;
}
export const ALL: Sieve = { space: "", reach: "", by: "", which: "" };
export type Column = "line" | "place" | "by" | "created";
export interface Order {
  by: Column;
  up: boolean;
}
export const NEWEST: Order = { by: "created", up: false };

export function sifted(facts: readonly MemoryRow[], sieve: Sieve): MemoryRow[] {
  return facts.filter(
    (f) =>
      (!sieve.space || f.space_id === sieve.space) &&
      (!sieve.reach || reachOf(f) === sieve.reach) &&
      (!sieve.by || f.by === sieve.by) &&
      (sieve.which !== "always" || !!f.always) &&
      (sieve.which !== "changed" || !!f.was),
  );
}
/** `placeOf`: what stands in the column between the words and where they come from. Of equals the newest is first. */
export function ordered(facts: readonly MemoryRow[], order: Order, placeOf: (fact: MemoryRow) => string, byOf: (fact: MemoryRow) => string): MemoryRow[] {
  const word = { line: (f: MemoryRow) => f.line, place: placeOf, by: byOf, created: (f: MemoryRow) => f.created }[order.by];
  const way = order.up ? 1 : -1;
  return [...facts].sort((a, b) => way * word(a).localeCompare(word(b), undefined, { numeric: true }) || b.created.localeCompare(a.created));
}

/** The page `at` of so many, `size` on each: a page that is there no more is the last one. */
export function paged<T>(all: readonly T[], size: number, at: number): { rows: readonly T[]; page: number; pages: number; from: number; to: number } {
  const pages = Math.max(1, Math.ceil(all.length / size));
  const page = Math.min(Math.max(0, at), pages - 1);
  const rows = all.slice(page * size, (page + 1) * size);
  return { rows, page, pages, from: rows.length ? page * size + 1 : 0, to: page * size + rows.length };
}
