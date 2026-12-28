// What the map shows of a design, as a pure function: its areas, what stands in each and what hangs under what. One line
// has one meaning: what a decision rests on. The heaviest thing it rests on in its own area is the one it hangs under;
// every other tie is shown when somebody looks at it.

import type { Lab, LabOrigin, LabState } from "../../../lib/contract";
import { homeOf } from "../model";
import type { Reach } from "../views/reach";

export type Kind = "point" | "idea";
/** 0: the few that much stands on; 1: what carries something; 2: what carries nothing. */
export type Tier = 0 | 1 | 2;

export interface Thing {
  id: string;
  kind: Kind;
  /** Its area; null for an idea, which is in none until it is taken. */
  area: string | null;
  hue: number | null;
  name: string;
  text: string;
  state: LabState;
  origin: LabOrigin;
  /** How many rest on it, directly or through others. */
  weight: number;
  tier: Tier;
  /** What it hangs under in the picture; null: right under its area. */
  under: string | null;
  /** Steps from its area. */
  depth: number;
  group?: string;
  /** Of an idea: what it would touch. It stands outside of all areas, near these. */
  near?: readonly string[];
}

export interface Tie {
  id: string;
  /** `from` rests on `to`. */
  from: string;
  to: string;
  why: string;
  /** It is the branch `from` hangs on, so it is always to be seen. */
  branch: boolean;
  /** Between two areas. */
  cross: boolean;
}

export interface Area {
  id: string;
  name: string;
  about: string;
  hue: number;
  /** What stands in it: each thing after what it hangs under, the heavier branch first. */
  things: readonly string[];
}

export interface Scene {
  name: string;
  sentence: string;
  areas: readonly Area[];
  things: ReadonlyMap<string, Thing>;
  ties: readonly Tie[];
  /** What hangs under a thing, or right under an area, in the order it is drawn. */
  hangs: ReadonlyMap<string, readonly string[]>;
  clashes: readonly { id: string; a: string; b: string; why: string }[];
}

/** From how many on a decision is one of the few much stands on, and how many of those a design has at most. */
const MUCH = 5;
const FEW = 0.12;

/** Those that are large already, and whether others may become large beside them: a large one stays large until the whole is
 *  arranged anew, or a step in one area would change the cards of another. */
export interface Large {
  held: ReadonlySet<string>;
  more: boolean;
}

export function sceneOf(lab: Lab, reach: Reach, large?: Large | null): Scene {
  const weight = (id: string) => reach.weight.get(id) ?? 0;
  const areas = lab.areas.filter((a) => a.state !== "out");
  // what stood in an area that was taken out has no ground any more
  const standing = new Set(areas.map((a) => a.id));
  const points = lab.points.filter((p) => p.state !== "out" && standing.has(p.area));
  const most = Math.max(3, Math.ceil(points.length * FEW));
  const held = points.filter((p) => large?.held.has(p.id)).map((p) => p.id);
  const next = points.filter((p) => weight(p.id) >= MUCH && !large?.held.has(p.id)).sort((a, b) => weight(b.id) - weight(a.id));
  const heavy = new Set([...held, ...(large && !large.more ? [] : next.slice(0, Math.max(0, most - held.length)).map((p) => p.id))]);
  const areaOf = new Map(points.map((p) => [p.id, p.area]));
  const nth = new Map(points.map((p, i) => [p.id, i]));
  const things = new Map<string, Thing>();
  const hangs = new Map<string, string[]>();
  const hue = new Map(lab.areas.map((a) => [a.id, a.hue]));
  const under = new Map<string, string>();
  for (const p of points) {
    // up the ties of its own area; a ring is cut where it would come back to itself
    const holds = (reach.on.get(p.id) ?? []).filter((on) => areaOf.get(on) === p.area).sort((a, b) => weight(b) - weight(a) || nth.get(a)! - nth.get(b)!);
    for (const on of holds) {
      let up: string | undefined = on;
      while (up && up !== p.id) up = under.get(up);
      if (up === p.id) continue;
      under.set(p.id, on);
      break;
    }
  }
  const depth = (id: string): number => (under.has(id) ? 1 + depth(under.get(id)!) : 0);
  for (const p of points)
    things.set(p.id, {
      id: p.id,
      kind: "point",
      area: p.area,
      hue: hue.get(p.area) ?? null,
      name: p.name,
      text: p.text,
      state: p.state,
      origin: p.origin,
      weight: weight(p.id),
      tier: heavy.has(p.id) ? 0 : (reach.by.get(p.id)?.length ?? 0) > 0 ? 1 : 2,
      under: under.get(p.id) ?? null,
      depth: depth(p.id),
      ...(p.group ? { group: p.group } : {}),
    });
  for (const i of lab.ideas) {
    if (i.state !== "open") continue;
    const area = homeOf(i, lab);
    const touched = i.touches.filter((id) => areaOf.has(id));
    things.set(i.id, { id: i.id, kind: "idea", area: null, near: touched.length ? touched : area ? [area] : [], hue: area ? (hue.get(area) ?? null) : null, name: i.name, text: i.text, state: "draft", origin: "athena", weight: 0, tier: 2, under: null, depth: 0 });
  }
  const size = (id: string): number => 1 + (hangs.get(id) ?? []).reduce((n, c) => n + size(c), 0);
  for (const t of things.values()) {
    const at = t.under ?? t.area;
    if (at) hangs.set(at, [...(hangs.get(at) ?? []), t.id]);
  }
  for (const [at, row] of hangs) hangs.set(at, [...row].sort((a, b) => Number(things.get(a)!.kind === "idea") - Number(things.get(b)!.kind === "idea") || weight(b) - weight(a) || size(b) - size(a) || (nth.get(a) ?? 0) - (nth.get(b) ?? 0)));
  const walk = (at: string): string[] => (hangs.get(at) ?? []).flatMap((id) => [id, ...walk(id)]);
  // a tie that was written twice is one line
  const once = new Map(lab.links.map((l) => [`${l.point}>${l.on}`, l]));
  const ties = [...once.values()]
    .filter((l) => things.has(l.point) && things.has(l.on) && l.point !== l.on)
    .map((l) => ({ id: `${l.point}>${l.on}`, from: l.point, to: l.on, why: l.why, branch: things.get(l.point)!.under === l.on, cross: things.get(l.point)!.area !== things.get(l.on)!.area }));
  return {
    name: lab.name,
    sentence: lab.sentence,
    areas: areas.map((a) => ({ id: a.id, name: a.name, about: a.about, hue: a.hue, things: walk(a.id) })),
    things,
    ties,
    hangs,
    clashes: lab.clashes,
  };
}
