// What rests on what, from one place or from everything under it: near is one step, far is all after that. And which places
// fit the words one types. Pure.

import { bare } from "../../../mind/find";
import type { AboveTie, ImpactHow } from "../../design";
import type { Shape } from "./shape";

/** The worst first. */
export const HOWS: readonly ImpactHow[] = ["clash", "changes", "again", "helps"];

export interface Ties {
  /** What it rests on, and what rests on it: the other place, and why. */
  on: Map<number, string>;
  by: Map<number, string>;
  /** Further on: what those rest on in turn, and what rests on those. */
  farOn: Set<number>;
  farBy: Set<number>;
}
export interface Links {
  /** By place: what it rests on, and what rests on it. */
  to: ReadonlyMap<number, readonly [number, string][]>;
  from: ReadonlyMap<number, readonly [number, string][]>;
}
export function linksOf(shape: Shape, ties: readonly AboveTie[]): Links {
  const [to, from] = [new Map<number, [number, string][]>(), new Map<number, [number, string][]>()];
  const add = (m: Map<number, [number, string][]>, k: number, v: number, why: string) => {
    const had = m.get(k);
    if (had) had.push([v, why]);
    else m.set(k, [[v, why]]);
  };
  for (const t of ties) {
    const [a, b] = [shape.at.get(t.from), shape.at.get(t.to)];
    if (a === undefined || b === undefined || a === b) continue;
    add(to, a, b, t.why ?? "");
    add(from, b, a, t.why ?? "");
  }
  return { to, from };
}

export function tiesOf(shape: Shape, links: Links, i: number): Ties {
  const n = shape.nodes[i]!;
  const inside = (j: number): boolean => shape.nodes[j]!.nth >= n.nth && shape.nodes[j]!.nth < n.end;
  const near = (m: Links["to"]): Map<number, string> => {
    const out = new Map<number, string>();
    for (let o = n.nth; o < n.end; o++) for (const [j, why] of m.get(shape.order[o]!) ?? []) if (!inside(j) && !out.has(j)) out.set(j, why);
    return out;
  };
  const far = (m: Links["to"], first: Map<number, string>): Set<number> => {
    const seen = new Set<number>();
    const next = [...first.keys()];
    while (next.length)
      for (const [j] of m.get(next.pop()!) ?? []) {
        if (inside(j) || first.has(j) || seen.has(j)) continue;
        seen.add(j);
        next.push(j);
      }
    return seen;
  };
  const [on, by] = [near(links.to), near(links.from)];
  return { on, by, farOn: far(links.to, on), farBy: far(links.from, by) };
}

/** First the names that begin with it, then the names that have it, then the texts. */
export function finder(shape: Shape): (typed: string) => number[] {
  let names: string[] | null = null;
  let texts: string[] = [];
  return (typed) => {
    const parts = bare(typed).split(/\s+/).filter(Boolean);
    if (!parts.length || bare(typed).trim().length < 2) return [];
    if (!names) {
      names = shape.nodes.map((n) => bare(n.place.name));
      texts = shape.nodes.map((n) => bare(n.place.text));
    }
    const all = names;
    const has = (s: string) => parts.every((p) => s.includes(p));
    const [first, named, told]: number[][] = [[], [], []];
    for (const i of shape.order) {
      if (i === 0) continue;
      if (has(all[i]!)) (all[i]!.startsWith(parts[0]!) ? first! : named!).push(i);
      else if (has(`${all[i]} ${texts[i]}`)) told!.push(i);
    }
    return [...first!, ...named!, ...told!];
  };
}

/** The fewest places that say the same: one with everything under it stands for all of that. */
export function gather(shape: Shape, picked: ReadonlySet<number>): number[] {
  const whole = new Set<number>();
  for (let o = shape.order.length - 1; o >= 0; o--) {
    const n = shape.nodes[shape.order[o]!]!;
    if (n.i !== 0 && (n.kids.length ? n.kids.every((j) => whole.has(j)) : picked.has(n.i))) whole.add(n.i);
  }
  return shape.order.filter((i) => (whole.has(i) || picked.has(i)) && !whole.has(shape.nodes[i]!.up));
}
