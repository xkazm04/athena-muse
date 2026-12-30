// What Athena would do to a design, drawn on its tree: what would come hangs where it would, and what would change, move or
// go says so after its name. Nothing that stands is hung anywhere else for it. Pure.

import type { LabOfferPart } from "../../../lib/contract";
import type { Again } from "../views/again";
import type { Would } from "../views/would";
import { HEART, wayIn, type How, type Side, type Sign, type Tree, type Twig } from "./tree";

/** What a part is about: the ids its changes name as their own. */
export const idsOf = (part: LabOfferPart): string[] => [...new Set(part.changes.flatMap((c) => ("id" in c ? [c.id] : "point" in c ? [c.point] : "a" in c ? [c.a, c.b] : [])))];

export interface Hers {
  tree: Tree;
  /** What an answer is about and has to be seen for it, wherever it is folded away. */
  touched: readonly string[];
  /** The parts that have a place on the map: the others are answered in the list. */
  parts: number;
}
interface Shown {
  would: Would | null;
  parts: readonly LabOfferPart[];
  /** What waits for another look, and what does not fit something else. */
  again: Again;
  clash: ReadonlyMap<string, readonly string[]>;
  /** What its figures say of it, in their own words. */
  sums?: ReadonlyMap<string, Sign>;
}
/** What is said in the same words of every one. */
export type Said = Exclude<How, "past" | "unknown">;

export function withHers(tree: Tree, { would, parts, again, clash, sums = new Map() }: Shown, say: (how: Said, area?: string) => string): Hers {
  const twigs = new Map(tree.twigs);
  const roots = [...tree.roots];
  const sign = (id: string, how: Said, area?: string): boolean => {
    const t = twigs.get(id);
    if (t) twigs.set(id, { ...t, sign: { how, word: say(how, area) } });
    return !!t;
  };
  // one word for each, the most pressing last: what is not known, another look, a limit passed, what does not fit
  const figures = (how: How) => sums.forEach((s, id) => s.how === how && twigs.has(id) && twigs.set(id, { ...twigs.get(id)!, sign: s }));
  figures("unknown");
  for (const id of again.keys()) sign(id, "again");
  figures("past");
  for (const id of clash.keys()) sign(id, "clash");
  if (!would) return { tree: { ...tree, twigs }, touched: [], parts: 0 };

  const touched = new Set<string>();
  const does = (id: string, how: Said, area?: string) => void (sign(id, how, area) && touched.add(id));
  for (const id of would.again) sign(id, "again");
  for (const l of [...would.links, ...would.unlinks]) does(l.point, "tied");
  for (const c of would.clashes) for (const id of [c.a, c.b]) does(id, "clash");
  const areaName = new Map([...would.areas.map((a) => [a.id, a.name] as const), ...tree.areas.map((id) => [id, tree.twigs.get(id)!.name] as const)]);
  for (const [id, area] of would.moves) does(id, "moves", areaName.get(area));
  for (const [id, name] of would.changes) {
    const t = twigs.get(id);
    if (!t) continue;
    twigs.set(id, { ...t, name });
    does(id, "changes");
  }
  for (const id of would.outs) does(id, "goes");

  const hang = (twig: Omit<Twig, "draft" | "kids" | "below" | "carries" | "near" | "sign">): void => {
    const up = twigs.get(twig.up!)!;
    twigs.set(twig.id, { ...twig, draft: false, kids: [], below: 0, carries: 0, near: 0, sign: { how: "comes", word: say("comes") } });
    twigs.set(up.id, { ...up, kids: [...up.kids, twig.id] });
    touched.add(twig.id);
  };
  for (const a of would.areas) {
    if (twigs.has(a.id)) continue;
    const on = (s: Side) => roots.filter((id) => twigs.get(id)!.side === s).length;
    hang({ id: a.id, kind: "area", name: a.name, text: "", up: HEART, area: a.id, hue: 0, side: on(1) <= on(-1) ? 1 : -1 });
    roots.push(a.id);
  }
  let left = would.adds.filter((a) => twigs.has(a.area) && !twigs.has(a.id));
  while (left.length) {
    const waiting = new Set(left.map((a) => a.id));
    // one that rests on another that comes hangs on that one, so that has to be there first; a ring begins anywhere
    const now = left.filter((a) => ![a.under, ...a.on].some((on) => on && on !== a.id && waiting.has(on)));
    for (const a of now.length ? now : left.slice(0, 1)) {
      const home = twigs.get(a.area)!;
      const on = a.under && twigs.has(a.under) && a.under !== a.area ? a.under : a.on.find((id) => twigs.get(id)?.area === a.area && twigs.get(id)!.kind !== "area");
      hang({ id: a.id, kind: on ? "sub" : "one", name: a.name, text: a.text, up: on ?? a.area, area: a.area, hue: home.hue, side: home.side });
      waiting.delete(a.id);
    }
    left = left.filter((a) => waiting.has(a.id));
  }

  let placed = 0;
  for (const part of parts) {
    const id = idsOf(part).find((id) => twigs.get(id)?.sign && !twigs.get(id)!.sign!.part);
    if (!id) continue;
    const t = twigs.get(id)!;
    twigs.set(id, { ...t, sign: { ...(t.sign as Sign), part: part.id } });
    touched.add(id);
    placed += 1;
  }
  return { tree: { ...tree, twigs, roots }, touched: [...touched], parts: placed };
}

/** The last of its branch that is not folded away. */
export const standsFor = (tree: Tree, at: ReadonlyMap<string, unknown>, id: string): string | undefined => wayIn(tree, id).find((k) => at.has(k));
