// A design as a tree: the middle, its areas, under each its first decisions, and under those their parts. A decision that is
// a part of nothing and has none hangs on what it rests on in its own area, of several on the one most rests on directly;
// every other tie is no branch and is shown only for what is open. Pure.

import { LAB_LOOSE, type Lab, type LabArea, type LabAsk } from "../../../lib/contract";
import { homeOf } from "../model";
import { nameOnMap, said } from "../views/hand";
import { pointsApart } from "../beside";
import { reachOf } from "../views/reach";

/** one: right under its area; sub: further out. */
export type TwigKind = "heart" | "area" | "one" | "sub" | "ask" | "idea";
/** What would become of a branch, or what it waits for: said by a word after its name. `past`: its sum is past its limit;
 *  `unknown`: it has a figure nobody knows yet. */
export type How = "comes" | "changes" | "goes" | "moves" | "tied" | "again" | "clash" | "past" | "unknown";
export interface Sign {
  how: How;
  word: string;
  /** The part of what she would change that is answered here. */
  part?: string;
}
export type Side = 1 | -1;
export interface Twig {
  id: string;
  kind: TwigKind;
  name: string;
  /** What an area is about, what a decision says. */
  text: string;
  draft: boolean;
  /** What it hangs on; null for the middle. */
  up: string | null;
  /** What more rests on first, her question before all. */
  kids: readonly string[];
  area: string | null;
  hue: number;
  side: Side;
  /** How many decisions hang on it, all the way out. */
  below: number;
  /** How many decisions rest on it, near and far, wherever they hang. */
  carries: number;
  /** How many of them right on it. */
  near: number;
  /** One of the few most of the design rests on: it says so on the map. */
  most?: boolean;
  /** Not decided, and only the person can. */
  open?: boolean;
  /** Those beside it have one of these and it has not: nobody wrote it. It is no part of the design. */
  empty?: boolean;
  /** The tool its thing is built with says something else: that tool's name. */
  apart?: string;
  sign?: Sign;
}
export interface Tree {
  twigs: ReadonlyMap<string, Twig>;
  /** In the order the sentence tells them, else in the order they came. */
  areas: readonly string[];
  /** What hangs on the middle: the areas, and a question or an idea that is about none. */
  roots: readonly string[];
  /** `from` rests on `to`, and hangs somewhere else. */
  ties: readonly { from: string; to: string; why: string }[];
}

/** How many of the whole design say what rests on them, never two of one area, and how many it takes for that. */
export const MOST = 3;
const MUCH = 3;

/** Whether it stands there however its branch is folded: a question, and what would come. */
export const stays = (t: Twig): boolean => t.kind === "ask" || t.sign?.how === "comes";

export const HEART = "heart";
export const askTwig = (ask: Pick<LabAsk, "id">): string => `ask:${ask.id}`;
/** Decisions the name of an area counts as when the sides are weighed: a small one takes room too. */
const NAMED = 3;
export const emptyTwig = (id: string, name: string): string => `none:${id}:${name}`;
/** What lacks it, and what it would be called; null for all that is there. */
export function emptyOf(id: string): { of: string; name: string } | null {
  const [is, of, ...name] = id.split(":");
  return is === "none" && of ? { of, name: name.join(":") } : null;
}

/** Whose question it is: the area of the first decision it touches; null when it touches none. */
export function areaOfAsk(ask: Pick<LabAsk, "touches">, tree: Pick<Tree, "twigs">): string | null {
  for (const id of ask.touches) {
    const area = tree.twigs.get(id)?.area;
    if (area) return area;
  }
  return null;
}

/** Letters of what an area is about that stand under its name: a longer sentence is whole where it is written and on its page. */
const ABOUT = 90;
const short = (a: Pick<LabArea, "name" | "about">): string => (a.about === a.name ? "" : said(a.about, ABOUT).name);

/** `was`: the sides the areas stood on. One that stands stays on its side, or a decision more would send others across. */
export function treeOf(lab: Lab, ask: LabAsk | null = null, was?: ReadonlyMap<string, Side>): Tree {
  const alive = new Map(lab.areas.filter((a) => a.state !== "out").map((a) => [a.id, a]));
  const told = (lab.order?.sentence ?? []).flatMap((p) => p.areas);
  // what belongs nowhere yet stands after all that does
  const areas = [...new Set([...told, ...alive.keys()])].filter((id) => alive.has(id)).sort((a, b) => +(a === LAB_LOOSE) - +(b === LAB_LOOSE));
  const points = new Map(lab.points.filter((p) => p.state !== "out" && alive.has(p.area)).map((p) => [p.id, p]));
  const nth = new Map([...points.keys()].map((id, i) => [id, i]));
  // a tie that was written twice is one
  const links = [...new Map(lab.links.filter((l) => l.point !== l.on && points.has(l.point) && points.has(l.on)).map((l) => [`${l.point}>${l.on}`, l])).values()];
  const weight = new Map<string, number>();
  const rests = new Map<string, string[]>();
  for (const { point, on } of links) {
    weight.set(on, (weight.get(on) ?? 0) + 1);
    rests.set(point, [...(rests.get(point) ?? []), on]);
  }
  const heavy = (id: string) => weight.get(id) ?? 0;
  const carries = reachOf({ points: [...points.values()], links }).weight;

  const apart = pointsApart(lab);
  const up = new Map<string, string>();
  const parted = new Set<string>();
  for (const p of points.values()) {
    if (!p.under || !points.has(p.under)) continue;
    up.set(p.id, p.under);
    parted.add(p.under);
  }
  const part = new Set(up.keys());
  for (const p of points.values()) {
    // a thing with parts of its own, or a part of another, is hung nowhere else for what it rests on
    if (part.has(p.id) || parted.has(p.id)) continue;
    const own = (rests.get(p.id) ?? []).filter((on) => points.get(on)!.area === p.area && !part.has(on)).sort((a, b) => heavy(b) - heavy(a) || nth.get(a)! - nth.get(b)!);
    for (const on of own) {
      // a ring is cut where it would come back to itself
      let at: string | undefined = on;
      while (at && at !== p.id) at = up.get(at);
      if (at) continue;
      up.set(p.id, on);
      break;
    }
  }
  const kids = new Map<string, string[]>();
  for (const p of points.values()) {
    const at = up.get(p.id) ?? p.area;
    kids.set(at, [...(kids.get(at) ?? []), p.id]);
  }
  // where all that stands somewhere should have the same, one that lacks it says so
  const none = new Map<string, { name: string; up: string }>();
  for (const { id, names } of lab.lacks) {
    if (!points.has(id) && !alive.has(id)) continue;
    const all = names.map((name) => [emptyTwig(id, name), { name, up: id }] as const);
    for (const [key, x] of all) none.set(key, x);
    kids.set(id, [...(kids.get(id) ?? []), ...all.map(([key]) => key)]);
  }
  const below = new Map<string, number>();
  const count = (id: string): void => {
    let n = 0;
    for (const k of kids.get(id) ?? []) {
      count(k);
      n += 1 + below.get(k)!;
    }
    below.set(id, n);
  };
  areas.forEach(count);
  // what rests on a decision counts wherever it hangs: the heaviest of an area is never what is folded away
  const last = (id: string) => nth.get(id) ?? Infinity;
  const heavier = (a: string, b: string) => +none.has(a) - +none.has(b) || (carries.get(b) ?? 0) - (carries.get(a) ?? 0) || heavy(b) - heavy(a) || (last(a) === last(b) ? 0 : last(a) - last(b));
  const eachOf = (id: string) => points.get(id)?.each ?? alive.get(id)?.each;
  for (const [id, row] of kids) {
    // things that are made alike are read alike: their parts stand in one order
    const home = points.get(id)?.under ?? points.get(id)?.area;
    const each = (home ? eachOf(home) : undefined)?.map((n) => n.toLowerCase()) ?? [];
    const nthIn = (k: string) => (each.indexOf((none.get(k)?.name ?? points.get(k)!.name).toLowerCase()) + each.length + 1) % (each.length + 1);
    row.sort((a, b) => nthIn(a) - nthIn(b) || heavier(a, b));
  }
  const most = new Set(
    areas
      .flatMap((id) => (kids.get(id) ?? []).slice(0, 1))
      .filter((id) => (carries.get(id) ?? 0) >= MUCH)
      .sort(heavier)
      .slice(0, MOST),
  );

  const side = sidesOf(areas, below, was);
  const twigs = new Map<string, Twig>();
  twigs.set(HEART, { id: HEART, kind: "heart", name: lab.name, text: lab.sentence, draft: false, up: null, kids: areas, area: null, hue: 0, side: 1, below: points.size, carries: 0, near: 0 });
  for (const id of areas) {
    const a = alive.get(id)!;
    twigs.set(id, { id, kind: "area", name: a.name, text: short(a), draft: a.state === "draft", up: HEART, kids: kids.get(id) ?? [], area: id, hue: a.hue, side: side.get(id)!, below: below.get(id)!, carries: 0, near: 0 });
  }
  for (const p of points.values()) {
    const on = up.get(p.id);
    twigs.set(p.id, { id: p.id, kind: on ? "sub" : "one", name: nameOnMap(p), text: p.text === nameOnMap(p) ? "" : p.text, draft: p.state === "draft", up: on ?? p.area, kids: kids.get(p.id) ?? [], area: p.area, hue: alive.get(p.area)!.hue, side: side.get(p.area)!, below: below.get(p.id)!, carries: carries.get(p.id)!, near: heavy(p.id), most: most.has(p.id), ...(p.open ? { open: true } : {}), ...(apart.has(p.id) ? { apart: lab.beside!.tool } : {}) });
  }
  for (const [id, { name, up }] of none) {
    const home = twigs.get(up)!;
    twigs.set(id, { id, kind: "sub", name, text: "", draft: false, up, kids: [], area: home.area, hue: home.hue, side: home.side, below: 0, carries: 0, near: 0, empty: true });
  }
  const roots = [...areas];
  const tree = { twigs, areas, roots, ties: links.filter((l) => up.get(l.point) !== l.on).map((l) => ({ from: l.point, to: l.on, why: l.why })) };
  /** On its area, or on the middle where it is about none: at the side that carries less. */
  const hang = (twig: Pick<Twig, "id" | "kind" | "name" | "text">, area: string | null, first: boolean): void => {
    const home = twigs.get(area ?? HEART)!;
    const all = (s: Side) => areas.reduce((n, id) => n + (side.get(id) === s ? below.get(id)! + NAMED : 0), 0);
    twigs.set(twig.id, { ...twig, draft: false, up: home.id, kids: [], area, hue: home.hue, side: area ? home.side : all(1) <= all(-1) ? 1 : -1, below: 0, carries: 0, near: 0 });
    twigs.set(home.id, { ...home, kids: first ? [twig.id, ...home.kids] : [...home.kids, twig.id] });
    if (!area) roots.push(twig.id);
  };
  // no part of the design until somebody takes it: at the end of what is
  for (const i of lab.ideas) {
    const home = homeOf(i, lab);
    if (i.state === "open") hang({ id: i.id, kind: "idea", name: i.name, text: i.text }, home && alive.has(home) ? home : null, false);
  }
  if (ask) hang({ id: askTwig(ask), kind: "ask", name: ask.ask, text: ask.why }, areaOfAsk(ask, tree), true);
  return tree;
}

/** The place for what belongs nowhere yet says how much stands there, and what can be done about it. */
export function sorted(tree: Tree, name: (n: number) => string, places: string): Tree {
  const twig = tree.twigs.get(LAB_LOOSE);
  return twig ? { ...tree, twigs: new Map(tree.twigs).set(LAB_LOOSE, { ...twig, name: name(twig.kids.length), text: places }) } : tree;
}
/** Written on empty ground, it stands where it was written, whatever else comes to stand on the map; while she offers it a
 *  place it stands in the row with the others, where there is room for what she says of it. */
export const isFree = (tree: Pick<Tree, "twigs">, offs: ReadonlyMap<string, unknown>, id: string): boolean => tree.twigs.get(id)?.up === LAB_LOOSE && !tree.twigs.get(id)!.sign && offs.has(id);

/** Right down one side and up the other, the sentence goes round: the first half of what there is stands at the right. */
function sidesOf(areas: readonly string[], below: ReadonlyMap<string, number>, was?: ReadonlyMap<string, Side>): Map<string, Side> {
  const size = (id: string) => below.get(id)! + NAMED;
  const out = new Map<string, Side>();
  if (was && areas.some((id) => was.has(id))) {
    const taken = { 1: 0, [-1]: 0 };
    for (const id of areas) if (was.has(id)) taken[was.get(id)!] += size(id);
    for (const id of areas) {
      const s = was.get(id) ?? (taken[1] <= taken[-1] ? 1 : -1);
      if (!was.has(id)) taken[s] += size(id);
      out.set(id, s);
    }
    return out;
  }
  const all = areas.reduce((n, id) => n + size(id), 0);
  let run = 0;
  for (const id of areas) {
    out.set(id, run + size(id) / 2 < all / 2 ? 1 : -1);
    run += size(id);
  }
  return out;
}
export const sidesIn = (tree: Tree): Map<string, Side> => new Map(tree.areas.map((id) => [id, tree.twigs.get(id)!.side]));

/** From it to the middle, itself first. */
export function wayIn(tree: Tree, id: string): string[] {
  const out: string[] = [];
  for (let at: string | null = id; at; at = tree.twigs.get(at)?.up ?? null) out.push(at);
  return out;
}
