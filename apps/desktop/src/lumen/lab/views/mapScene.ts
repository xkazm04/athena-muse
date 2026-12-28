// What the map shows, as pure functions: something in the middle, branches around it, and what hangs on them. In
// the whole design the areas are the branches, and a decision hangs on the one it rests on, or on its area; an
// area stepped into is the middle of its own map, with what its decisions are tied to elsewhere at the rim.
// mapPlan.ts gives each a place, and nothing here knows how large anything is.

import type { Lab, LabIdea, LabPoint } from "../../../lib/contract";
import { homeOf, type Marks } from "../model";
import { PEN, SAY } from "./map.words";
import type { Reach } from "./reach";
import type { Would } from "./would";

/** How much stands on a decision, as it is seen: 2 for the few that carry much, 1 for those that carry some. */
export type Tier = 0 | 1 | 2;

/** Something that hangs on a branch: a decision, an idea, a decision of another area it is tied to, or a place
 *  kept for what the question on show may bring. */
export interface Twig {
  /** Unique on the map. What it stands for is `of`: a tie may show the same decision on two branches. */
  id: string;
  of: string;
  name: string;
  text: string;
  /** What it hangs on; null hangs on the branch itself. */
  up: string | null;
  tier: Tier;
  group: string | null;
  draft: boolean;
  idea: boolean;
  /** Something rests on it, though not much: small letters do not say that nothing does. */
  bears?: boolean;
  /** One of the few that carry most: how many rest on it is said under its name. */
  rests?: number;
  /** How it is tied to what it hangs on, at the rim of an area: that rests on it, it rests on that, or a clash. */
  tie?: "on" | "by" | "clash";
  /** Its own colour, when it is not its branch's. */
  hue?: number;
  /** What is shown first where not all have room: more is sooner. */
  want: number;
  /** Names it could get: its place holds each of them. */
  names?: readonly string[];
  /** A place kept free: nothing stands there yet. */
  bud?: boolean;
  /** The first in an area that is not there yet: its line has room whatever is asked. */
  opens?: boolean;
  /** Kept only for the next thoughts of somebody who throws them in one after the other. */
  spare?: boolean;
  /** The person is writing it, or it is on its way to the daemon. */
  mine?: "typed" | "sent";
  /** The person folded what hangs on it: how many those are. */
  folds?: number;
}

export interface Limb {
  id: string;
  name: string;
  /** Read under its name, when it is a decision itself. */
  text: string;
  hue: number | null;
  draft: boolean;
  tier: Tier;
  twigs: Twig[];
  /** How many decisions it holds, those folded away with them. */
  holds: number;
  /** Her question may change something here. */
  asked: boolean;
  /** Folded away by the person: its name and how many. */
  shut: boolean;
  /** A place kept for a branch that is not there yet; and the names it may get. */
  empty?: boolean;
  names?: readonly string[];
  /** Somebody is writing its name. */
  penned?: boolean;
}

export interface Scene {
  /** What is in the middle: "" for the whole design, else an area. */
  at: string;
  limbs: Limb[];
  /** Ties that no hanging shows: from what rests to what it rests on. */
  threads: { from: string; to: string }[];
}

// ---------- how much stands on what ----------

/** The few decisions much stands on, told from the many: at most one in fourteen is set large, one in six a little. */
export function tiersOf(weight: ReadonlyMap<string, number>): Map<string, Tier> {
  const rows = [...weight].sort((a, b) => b[1] - a[1]);
  const most = rows[0]?.[1] ?? 0;
  const big = Math.max(2, Math.round(rows.length / 14));
  const some = big + Math.max(2, Math.round(rows.length / 6));
  return new Map(
    rows.map(([id, w], i): [string, Tier] => {
      if (i < big && w >= Math.max(3, most * 0.38)) return [id, 2];
      return [id, i < some && w >= Math.max(2, most * 0.1) ? 1 : 0];
    }),
  );
}

export interface Leaning {
  /** By area: how many ties of its decisions go to decisions of each other area. */
  rests: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** How many ties run between two areas, both ways. */
  between: (a: string, b: string) => number;
}

export function leaning(lab: Pick<Lab, "points" | "links">): Leaning {
  const area = new Map(lab.points.map((p) => [p.id, p.area]));
  const rests = new Map<string, Map<string, number>>();
  for (const l of lab.links) {
    const [a, b] = [area.get(l.point), area.get(l.on)];
    if (!a || !b || a === b) continue;
    const row = rests.get(a) ?? new Map<string, number>();
    row.set(b, (row.get(b) ?? 0) + 1);
    rests.set(a, row);
  }
  return { rests, between: (a, b) => (rests.get(a)?.get(b) ?? 0) + (rests.get(b)?.get(a) ?? 0) };
}

// ---------- what hangs on what ----------

/** What each of `ids` hangs on among them: the first it rests on, in the order the links came, that does not hang
 *  on it in turn. A decision tied to several hangs on one; the others are said by lines. */
export function hangs(ids: readonly string[], on: ReadonlyMap<string, readonly string[]>): Map<string, string> {
  const here = new Set(ids);
  const up = new Map<string, string>();
  const under = (id: string, top: string): boolean => {
    for (let at: string | undefined = id; at; at = up.get(at)) if (at === top) return true;
    return false;
  };
  for (const id of ids) {
    const to = (on.get(id) ?? []).find((x) => here.has(x) && x !== id && !under(x, id));
    if (to) up.set(id, to);
  }
  return up;
}

/** `ids` so that everything comes right after what it hangs on, else in the order they came. */
export function treeOrder(ids: readonly string[], up: ReadonlyMap<string, string>): string[] {
  const kids = new Map<string | undefined, string[]>();
  for (const id of ids) kids.set(up.get(id), [...(kids.get(up.get(id)) ?? []), id]);
  const out: string[] = [];
  const walk = (id: string) => {
    out.push(id);
    for (const k of kids.get(id) ?? []) walk(k);
  };
  for (const id of kids.get(undefined) ?? []) walk(id);
  return out;
}

// ---------- the room her question needs ----------

/** The place kept for the n-th area an answer would open. */
export const newLimb = (n: number): string => `new:${n}`;
/** The n-th place kept on a branch, behind `up` (or at its end, or at the end of a group). */
export const budOf = (limb: string, up: string | null, group: string | null, n: number): string => `bud:${limb}:${up ?? ""}:${group ?? ""}:${n}`;

/** A decision a list of changes would add: where it would hang. */
export interface Lands {
  id: string;
  name: string;
  text: string;
  limb: string;
  up: string | null;
  group: string | null;
}

/** Where everything lands that a choice would add or move, in the order the map shows it. */
export function landsOf(lab: Lab, would: Would): { lands: Lands[]; areas: Map<string, string> } {
  const areas = new Map(would.areas.map((a, n) => [a.id, newLimb(n)]));
  const points = new Map(lab.points.map((p) => [p.id, p]));
  const here = new Set(lab.areas.map((a) => a.id));
  const to = (area: string) => areas.get(area) ?? (here.has(area) ? area : null);
  const lands: Lands[] = [];
  const own = new Map<string, Lands>();
  const put = (id: string, name: string, text: string, area: string, group: string | null) => {
    const limb = to(area);
    if (!limb) return;
    const one: Lands = { id, name, text, limb, up: null, group };
    lands.push(one);
    own.set(id, one);
  };
  for (const a of would.adds) put(a.id, a.name, a.text, a.area, a.group ?? null);
  for (const [id, area] of would.moves) if (points.has(id)) put(id, points.get(id)!.name, "", area, null);
  for (const l of would.links) {
    const one = own.get(l.point);
    if (!one || one.up) continue;
    const near = own.get(l.on);
    if (near ? near.limb === one.limb && near.up !== one.id : points.get(l.on)?.area === one.limb) one.up = l.on;
  }
  // one that hangs on another new one stands behind it, wherever that one hangs
  const root = (l: Lands): string | null => (l.up && own.has(l.up) ? root(own.get(l.up)!) : l.up);
  for (const l of lands) if (l.up && own.has(l.up)) l.up = root(l);
  return { lands, areas: new Map(would.areas.map((a, n) => [newLimb(n), a.name])) };
}

export interface Room4Ask {
  /** By branch: the places kept, each with the names every answer would put there. */
  buds: Map<string, Twig[]>;
  /** Areas the answers would open: for each place the names it may get. */
  opens: string[][];
  /** The names each decision may be given. */
  names: Map<string, string[]>;
}

/** What the map keeps free for a question, so that pointing at its answers moves nothing and each lands where it was
 *  shown. */
export function roomFor(lab: Lab, choices: readonly Would[]): Room4Ask {
  const out: Room4Ask = { buds: new Map(), opens: [], names: new Map() };
  for (const would of choices) {
    const { lands, areas } = landsOf(lab, would);
    [...areas.values()].forEach((name, n) => (out.opens[n] ??= []).push(name));
    const count = new Map<string, number>();
    for (const l of lands) {
      const key = `${l.limb}:${l.up ?? ""}:${l.group ?? ""}`;
      const n = count.get(key) ?? 0;
      count.set(key, n + 1);
      const id = budOf(l.limb, l.up, l.group, n);
      const row = out.buds.get(l.limb) ?? [];
      const bud = row.find((b) => b.id === id);
      if (bud) (bud.names as string[]).push(l.name);
      // until an answer is pointed at, it says that this is the place
      else row.push({ id, of: id, name: "", text: "", up: l.up, tier: 0, group: l.group, draft: false, idea: false, want: 0, names: [SAY.mayLand, l.name], bud: true, ...(l.limb.startsWith("new:") && !row.length ? { opens: true } : {}) });
      out.buds.set(l.limb, row);
    }
    for (const [id, name] of would.changes) out.names.set(id, [...(out.names.get(id) ?? []), name]);
  }
  return out;
}

// ---------- the whole design ----------

export interface Seen {
  /** There is height enough to say under the names that carry most how many rest on them. */
  notes?: boolean;
  reach: Reach;
  marks: Marks;
  tiers: ReadonlyMap<string, Tier>;
  /** Areas the person folded away, and decisions with what hangs on them. */
  shut: ReadonlySet<string>;
  /** What the person writes, and what is on its way: each in its place. */
  mine: readonly Mine[];
  /** What is being reworded, with the words as they are now: they need their room while they are written. */
  words?: { id: string; name: string } | null;
  /** What the branch of the ideas that touch nothing is called. */
  loose: string;
  /** Her question, while nothing else is there for it to hang on. */
  first: string | null;
}

/** A thought put in by hand that is not in the design yet. */
export interface Mine {
  id: string;
  name: string;
  /** Its area; "" when it is one itself. */
  area: string;
  up: string | null;
  group: string | null;
  state: "typed" | "sent";
}

/** How soon a decision is shown where not all have room: by how much stands on it. `heads`: more of its area rests on it
 *  than on any other there. What is meant comes before that (mapMeant.ts), and moves nothing else. */
function wantOf(p: LabPoint, i: number, heads: boolean, { tiers, reach }: Seen): number {
  const tier = tiers.get(p.id) ?? 0;
  // the older of two that carry the same: what stood keeps standing
  let want = (reach.weight.get(p.id) ?? 0) + 0.5 / (i + 2) + (p.state === "draft" ? 0 : 0.6);
  if (tier === 2) want += 40000;
  else if (heads) want += 35000;
  else if (tier) want += 1000;
  return want;
}

/** The branch of the ideas that touch no area. */
export const IDEAS = "ideas";
/** The branch that carries her question, while there is no other. */
export const ASK = "ask";
/** The branch of thoughts thrown in without a place, until the daemon has given it an id. */
export const LOOSE = "mine:loose";

/** How many thoughts thrown in without a place have room from the first one on, so that the map stands still meanwhile. */
const SPARE = 6;
/** As long as a thought usually is: an area that opens with a few letters asks for the width of what will stand in it. */
const THOUGHT = "nnn nnnnn nnnn nnn nnnnnn nn";
/** The first of them goes with each thought that comes, and leaves its place to it. */
const spares = (n: number): Twig[] => Array.from({ length: Math.max(0, SPARE - n) }, (_, i) => ({ id: `spare:${n + i}`, of: `spare:${n + i}`, name: "", text: "", up: null, tier: 0, group: null, draft: false, idea: false, want: -1, bud: true, spare: true, names: [THOUGHT] }));

const ideaTwig = (i: LabIdea): Twig => ({ id: i.id, of: i.id, name: i.name, text: i.text, up: null, tier: 0, group: null, draft: false, idea: true, want: 1.5 });

/** Puts what is added behind what it hangs on: after everything that hangs there already, in its group, or at the end. */
function put(rows: Twig[], more: readonly Twig[]): void {
  for (const m of more) {
    const at = m.up ? rows.findIndex((r) => r.id === m.up) : -1;
    if (at >= 0) {
      const under = new Set([m.up!]);
      let end = at + 1;
      for (; end < rows.length && rows[end]!.up !== null && under.has(rows[end]!.up!); end++) under.add(rows[end]!.id);
      rows.splice(end, 0, { ...m, group: rows[at]!.group });
    } else if (m.group && rows.some((r) => r.group === m.group)) rows.splice(rows.reduce((n, r, i) => (r.group === m.group ? i + 1 : n), 0), 0, { ...m, up: null });
    else {
      const ideas = rows.findIndex((r) => r.idea);
      rows.splice(ideas < 0 ? rows.length : ideas, 0, { ...m, up: null });
    }
  }
}

/** Leaves out what hangs on a decision the person folded, and says there how many. */
function folded(rows: Twig[], shut: ReadonlySet<string>): Twig[] {
  if (!rows.some((t) => shut.has(t.id))) return rows;
  const under = new Map<string, string>();
  const n = new Map<string, number>();
  const out: Twig[] = [];
  for (const t of rows) {
    const at = t.up === null ? undefined : (under.get(t.up) ?? (shut.has(t.up) ? t.up : undefined));
    if (at === undefined) {
      out.push(t);
      continue;
    }
    under.set(t.id, at);
    // a place kept free stays with the one that is folded
    if (t.bud || t.mine) out.push({ ...t, up: at });
    else n.set(at, (n.get(at) ?? 0) + 1);
  }
  return out.map((t) => (n.has(t.id) ? { ...t, folds: n.get(t.id)! } : t));
}

/** The decisions of an area as they hang: its named groups in the order they came, then what has none. */
function rowsOf(own: readonly LabPoint[], seen: Seen): Twig[] {
  const groups: (string | null)[] = [...new Set(own.map((p) => p.group ?? null).filter((g) => g !== null)), null];
  const at = new Map(own.map((p, i) => [p.id, i]));
  const byId = new Map(own.map((p) => [p.id, p]));
  const most = Math.max(1, ...own.map((p) => seen.reach.weight.get(p.id) ?? 0));
  const head = own.find((p) => seen.reach.weight.get(p.id) === most)?.id;
  return groups.flatMap((g) => {
    const ids = own.filter((p) => (p.group ?? null) === g).map((p) => p.id);
    const up = hangs(ids, seen.reach.on);
    return treeOrder(ids, up).map((id): Twig => {
      const p = byId.get(id)!;
      return { id, of: id, name: seen.words?.id === id ? longest([p.name, seen.words.name]) : p.name, text: p.text, up: up.get(id) ?? null, tier: seen.tiers.get(id) ?? 0, ...(seen.reach.weight.get(id) ? { bears: true } : {}), ...(seen.notes && seen.tiers.get(id) === 2 ? { rests: seen.reach.weight.get(id) } : {}), group: g, draft: p.state === "draft", idea: false, want: wantOf(p, at.get(id)!, id === head, seen) };
    });
  });
}

const longest = (names: readonly string[]): string => names.reduce((a, b) => (b.length > a.length ? b : a), "");

/** The whole design: its areas in the order they came, each with its decisions and the ideas that touch it. `choices`:
 *  what the answers to her question would do, or the idea that is picked. */
export function wholeOf(lab: Lab, seen: Seen, choices: readonly Would[] = []): Scene {
  const room = roomFor(lab, choices);
  const homes = new Map(lab.ideas.map((i) => [i.id, homeOf(i, lab)]));
  const mine = (area: string): Twig[] => seen.mine.filter((m) => m.area === area).map((m) => ({ id: m.id, of: m.id, name: m.name, text: "", up: m.up, tier: 0, group: m.group, draft: false, idea: false, want: 95000, mine: m.state }));
  const limbs: Limb[] = lab.areas.map((a) => {
    const rows = rowsOf(lab.points.filter((p) => p.area === a.id), seen).map((t) => (room.names.has(t.id) ? { ...t, names: room.names.get(t.id)! } : t));
    rows.push(...lab.ideas.filter((i) => homes.get(i.id) === a.id).map(ideaTwig));
    put(rows, mine(a.id));
    put(rows, room.buds.get(a.id) ?? []);
    if (a.name === SAY.loose && seen.mine.some((m) => m.area === a.id)) put(rows, spares(rows.length));
    const twigs = folded(rows, seen.shut);
    return { id: a.id, name: seen.words?.id === a.id ? longest([a.name, seen.words.name]) : a.name, text: "", hue: a.hue, draft: a.state === "draft", tier: 0, twigs, holds: rows.filter((r) => !r.bud && !r.idea).length, asked: seen.marks.asked.has(a.id) || room.buds.has(a.id), shut: seen.shut.has(a.id) && !twigs.some((t) => t.mine) };
  });
  const loose = lab.ideas.filter((i) => homes.get(i.id) === null);
  if (loose.length) limbs.push({ id: IDEAS, name: seen.loose, text: "", hue: null, draft: false, tier: 0, twigs: loose.map(ideaTwig), holds: 0, asked: false, shut: seen.shut.has(IDEAS) });
  if (seen.first && !lab.areas.length) limbs.push({ id: ASK, name: seen.first, text: "", hue: null, draft: false, tier: 0, twigs: [], holds: 0, asked: true, shut: false, empty: true });
  room.opens.forEach((names, n) => {
    const id = newLimb(n);
    limbs.push({ id, name: longest([SAY.opens, ...names]), text: "", hue: null, draft: false, tier: 0, twigs: room.buds.get(id) ?? [], holds: 0, asked: true, shut: false, empty: true, names });
  });
  // an area the person opens by hand, and the one for thoughts without a place
  if (seen.mine.some((m) => m.area === LOOSE)) limbs.push({ id: LOOSE, name: SAY.loose, text: "", hue: null, draft: false, tier: 0, twigs: [...mine(LOOSE), ...spares(mine(LOOSE).length)], holds: 0, asked: false, shut: false, empty: true });
  for (const m of seen.mine) if (!m.area) limbs.push({ id: m.id, name: m.state === "typed" ? longest([m.name, PEN.area]) : m.name, text: "", hue: null, draft: false, tier: 0, twigs: mine(m.id), holds: 0, asked: false, shut: false, empty: true, ...(m.state === "typed" ? { penned: true } : {}) });
  const up = new Map(limbs.flatMap((l) => l.twigs.map((t) => [t.id, t.up] as const)));
  return { at: "", limbs, threads: lab.links.filter((l) => up.has(l.point) && up.has(l.on) && up.get(l.point) !== l.on).map((l) => ({ from: l.point, to: l.on })) };
}

// ---------- one area in the middle ----------

/** One area as its own map: what hangs on it directly are the branches, each with its text, what hangs on them comes
 *  after, and at the rim stands what they are tied to in the other areas. */
export function insideOf(lab: Lab, area: string, seen: Seen, choices: readonly Would[] = []): Scene {
  const whole = wholeOf(lab, seen, choices);
  const own = whole.limbs.find((l) => l.id === area)?.twigs ?? [];
  const here = new Set(own.map((t) => t.id));
  const hue = new Map(lab.areas.map((a) => [a.id, a.hue]));
  const points = new Map(lab.points.map((p) => [p.id, p]));
  const rim = (t: Twig): Twig[] => {
    const one = (id: string, tie: NonNullable<Twig["tie"]>): Twig[] => {
      const p = points.get(id);
      if (!p || here.has(id)) return [];
      return [{ id: `${t.id}~${id}`, of: id, name: p.name, text: "", up: t.id, tier: 0, group: null, draft: p.state === "draft", idea: false, tie, hue: hue.get(p.area) ?? 0, want: tie === "clash" ? 7000 : 0.4 }];
    };
    return [...(seen.marks.clash.get(t.id) ?? []).flatMap((id) => one(id, "clash")), ...(seen.reach.on.get(t.id) ?? []).flatMap((id) => one(id, "on")), ...(seen.reach.by.get(t.id) ?? []).flatMap((id) => one(id, "by"))];
  };
  const top = new Map<string, string>();
  for (const t of own) top.set(t.id, t.up && top.has(t.up) ? top.get(t.up)! : t.id);
  const limbs = own
    .filter((t) => top.get(t.id) === t.id)
    .map((t): Limb => {
      const under = own.filter((x) => x !== t && top.get(x.id) === t.id);
      return {
        id: t.id,
        // one that is written has its place before its first letter
        name: t.mine === "typed" ? longest([t.name, PEN.holder]) : t.name,
        text: t.text,
        hue: hue.get(area) ?? null,
        draft: t.draft,
        tier: t.tier,
        twigs: [...rim(t).map((r) => ({ ...r, up: null })), ...under.flatMap((x) => [{ ...x, up: x.up === t.id ? null : x.up, group: null }, ...rim(x)])],
        holds: 0,
        asked: seen.marks.asked.has(t.id),
        shut: false,
        ...(t.mine === "typed" ? { penned: true } : {}),
        ...(t.bud ? { empty: true, name: longest(t.names ?? []) } : {}),
      };
    });
  const stands = new Set(limbs.flatMap((l) => [l.id, ...l.twigs.map((t) => t.id)]));
  const hung = new Map(own.map((t) => [t.id, t.up]));
  return { at: area, limbs, threads: lab.links.filter((l) => stands.has(l.point) && stands.has(l.on) && hung.get(l.point) !== l.on).map((l) => ({ from: l.point, to: l.on })) };
}

// ---------- what a choice would do, on the branches ----------

export interface Ghosts {
  /** By the place kept: what would come there. */
  at: Map<string, Lands>;
  /** Names of the areas that would come, by the place kept for each. */
  areas: Map<string, string>;
  /** What finds no place kept for it, by branch: said as a number. */
  more: Map<string, number>;
}

export const NONE: Ghosts = { at: new Map(), areas: new Map(), more: new Map() };

/** Where on `scene` stands what a choice would bring. */
export function ghostsOf(lab: Lab, scene: Scene, would: Would | null): Ghosts {
  if (!would) return NONE;
  const { lands, areas } = landsOf(lab, would);
  const out: Ghosts = { at: new Map(), areas, more: new Map() };
  const kept = new Set(scene.limbs.flatMap((l) => [l.id, ...l.twigs.filter((t) => t.bud).map((t) => t.id)]));
  const count = new Map<string, number>();
  for (const l of lands) {
    const key = `${l.limb}:${l.up ?? ""}:${l.group ?? ""}`;
    const n = count.get(key) ?? 0;
    count.set(key, n + 1);
    const id = budOf(l.limb, l.up, l.group, n);
    if (kept.has(id)) out.at.set(id, l);
    else out.more.set(l.limb, (out.more.get(l.limb) ?? 0) + 1);
  }
  return out;
}

// ---------- what is lit ----------

/** How something lit is tied to what is looked at: that rests on it, it rests on that, they clash, or it only belongs. */
export type TieHow = "on" | "by" | "clash" | "with";
export interface Tied {
  how: TieHow;
  /** 1 for what is tied directly, 2 for what is tied to that, and so on: the light reaches it so much later. */
  step: number;
}
export interface Lights {
  /** What the light goes out from. */
  from: ReadonlySet<string>;
  ties: ReadonlyMap<string, Tied>;
}

/** Every place on the map where a thing stands: itself, and as a tie at the rim. */
export function placesOf(scene: Scene): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (of: string, id: string) => {
    const row = out.get(of);
    if (row) row.push(id);
    else out.set(of, [id]);
  };
  for (const l of scene.limbs) {
    add(l.id, l.id);
    for (const t of l.twigs) add(t.of, t.id);
  }
  return out;
}

class Lamp {
  readonly from = new Set<string>();
  readonly ties = new Map<string, Tied>();
  constructor(private places: ReadonlyMap<string, readonly string[]>) {}
  start(of: string): void {
    for (const p of this.places.get(of) ?? []) {
      this.from.add(p);
      this.ties.delete(p);
    }
  }
  light(of: string, how: TieHow, step = 1): void {
    for (const p of this.places.get(of) ?? []) {
      const had = this.ties.get(p);
      if (!this.from.has(p) && (!had || had.step > step)) this.ties.set(p, { how, step });
    }
  }
  /** What rests on any of `ids`, what rests on that, and so on, each a step later. */
  fall(ids: Iterable<string>, by: Reach["by"], from = 1): void {
    let edge = [...ids];
    const met = new Set(edge);
    for (let step = from; edge.length; step++) {
      const next: string[] = [];
      for (const id of edge)
        for (const to of by.get(id) ?? []) {
          if (met.has(to)) continue;
          met.add(to);
          next.push(to);
          this.light(to, "by", step);
        }
      edge = next;
    }
  }
}

/** What is lit while `id` is looked at: a decision with what it rests on and everything that rests on it, however far;
 *  an area with what is in it and what that is tied to in the others; an idea with what it would change. */
export function lightsOf(lab: Lab, reach: Reach, scene: Scene, id: string): Lights | null {
  const lamp = new Lamp(placesOf(scene));
  const limb = scene.limbs.find((l) => l.id === id);
  if (scene.at === "" && limb) {
    lamp.start(id);
    for (const t of limb.twigs) lamp.ties.set(t.id, { how: "with", step: 1 });
    const own = new Set(lab.points.filter((p) => p.area === id).map((p) => p.id));
    for (const l of lab.links) {
      if (own.has(l.point) === own.has(l.on)) continue;
      if (own.has(l.point)) lamp.light(l.on, "on");
      else lamp.light(l.point, "by");
    }
    return lamp;
  }
  const idea = lab.ideas.find((i) => i.id === id);
  if (idea) {
    lamp.start(id);
    for (const p of idea.touches) lamp.light(p, "with");
    return lamp;
  }
  if (!reach.weight.has(id)) return null;
  lamp.start(id);
  for (const p of reach.on.get(id) ?? []) lamp.light(p, "on");
  for (const c of lab.clashes) if (c.a === id || c.b === id) lamp.light(c.a === id ? c.b : c.a, "clash");
  lamp.fall([id], reach.by);
  return lamp;
}

/** What a choice would reach: from what it takes out, rewords or moves, out to what rests on that, and on; with it what
 *  the new would rest on. */
export function wouldLight(scene: Scene, would: Would, reach: Reach): Lights {
  const lamp = new Lamp(placesOf(scene));
  const own = [...would.outs, ...would.changes.keys(), ...would.moves.keys()];
  for (const id of own) lamp.start(id);
  const come = new Set(would.adds.map((a) => a.id));
  for (const l of would.links) if (come.has(l.point) && !come.has(l.on)) lamp.light(l.on, "on");
  for (const c of would.clashes) for (const id of [c.a, c.b]) lamp.light(id, "clash");
  lamp.fall([...would.outs, ...would.changes.keys()], reach.by);
  return lamp;
}

/** Everything of one kind, lit together. */
export function allLight(scene: Scene, ids: Iterable<string>): Lights {
  const lamp = new Lamp(placesOf(scene));
  for (const id of ids) lamp.light(id, "with");
  return lamp;
}
