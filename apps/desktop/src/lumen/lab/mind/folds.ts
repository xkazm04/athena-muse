// What of a design's tree is unfolded. One of three depths holds for all of it, and what somebody pressed holds before it, so
// that a decision that comes later stands as its place is folded. Pure.

import { HEART, stays, wayIn, type Tree, type Twig } from "./tree";

/** What carries it, the main decisions, everything. */
export type Depth = 1 | 2 | 3;
/** Nothing of a branch, the few that carry it, all that hangs right on it. */
export type Shows = 0 | 1 | 2;
export interface Folds {
  depth: Depth;
  own: ReadonlyMap<string, Shows>;
}
/** How many decisions carry an area. */
export const CARRY = 2;

export const atDepth = (depth: Depth): Folds => ({ depth, own: new Map() });
/** Which of the three is worn: after a branch was folded it is not everything any more. */
export const worn = ({ depth, own }: Folds): Depth => (depth === 3 && own.size ? 2 : depth);

const showsOf = ({ depth, own }: Folds, t: Twig): Shows => (t.kind === "heart" ? 2 : (own.get(t.id) ?? (depth === 3 ? 2 : t.kind === "area" ? depth : 0)));

/** What hangs right on it and is there now. Her question is always, and what would come. */
export function shown(tree: Tree, folds: Folds, id: string): readonly string[] {
  const t = tree.twigs.get(id)!;
  const shows = showsOf(folds, t);
  if (shows === 2) return t.kids;
  let n = shows === 1 ? CARRY : 0;
  return t.kids.filter((k) => stays(tree.twigs.get(k)!) || n-- > 0);
}
/** How many decisions one press would bring nearer: all that hang on what is not there. */
export function hidden(tree: Tree, folds: Folds, id: string): number {
  const there = new Set(shown(tree, folds, id));
  return tree.twigs.get(id)!.kids.reduce((n, k) => (there.has(k) ? n : n + 1 + tree.twigs.get(k)!.below), 0);
}
export const canFold = (tree: Tree, id: string): boolean => id !== HEART && tree.twigs.get(id)!.kids.some((k) => !stays(tree.twigs.get(k)!));

/** Everything that is there, from the middle outwards. */
export function there(tree: Tree, folds: Folds): string[] {
  const out: string[] = [];
  const go = (id: string): void => {
    out.push(id);
    shown(tree, folds, id).forEach(go);
  };
  go(HEART);
  return out;
}

/** The number at a branch was pressed: all that hangs on it comes, or it goes back to what carries it, with all further out. */
export function press(tree: Tree, folds: Folds, id: string): Folds {
  const own = new Map(folds.own);
  if (hidden(tree, folds, id)) return { ...folds, own: own.set(id, 2) };
  const shut = (k: string): void => {
    own.set(k, 0);
    tree.twigs.get(k)!.kids.forEach(shut);
  };
  tree.twigs.get(id)!.kids.forEach(shut);
  return { ...folds, own: own.set(id, tree.twigs.get(id)!.kind === "area" ? 1 : 0) };
}

/** Opens the way to these and nothing else; the same folds when they are there. `opened`: which branches it took. */
export function openTo(tree: Tree, folds: Folds, ids: Iterable<string>): { folds: Folds; opened: string[] } {
  let at = folds;
  const opened: string[] = [];
  for (const id of ids) {
    if (!tree.twigs.has(id)) continue;
    const way = wayIn(tree, id).reverse();
    for (let i = 1; i < way.length; i++) {
      if (shown(tree, at, way[i - 1]!).includes(way[i]!)) continue;
      at = { ...at, own: new Map(at.own).set(way[i - 1]!, 2) };
      opened.push(way[i - 1]!);
    }
  }
  return { folds: at, opened };
}

/** The same with these branches open as well: what she unfolded lies over what is kept, and is not kept itself. */
export function withOpen(tree: Tree, folds: Folds, ids: Iterable<string>): Folds {
  const more = [...ids].filter((id) => tree.twigs.has(id) && showsOf(folds, tree.twigs.get(id)!) !== 2);
  return more.length ? { ...folds, own: new Map([...folds.own, ...more.map((id) => [id, 2] as const)]) } : folds;
}
export const sameFolds = (a: Folds, b: Folds): boolean => a === b || (a.depth === b.depth && a.own.size === b.own.size && [...a.own].every(([id, n]) => b.own.get(id) === n));
