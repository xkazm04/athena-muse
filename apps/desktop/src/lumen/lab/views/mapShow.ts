// What every word on the map says right now, as pure functions: its name and how it is marked, by what is known of the
// design, what is lit, and what a choice would do. mapPlan.ts says where each stands, mapWord.tsx draws one.

import type { Lab } from "../../../lib/contract";
import { comma } from "../../locale/format";
import type { Marks } from "../model";
import { stateWords } from "../words";
import type { Again } from "./again";
import { COUNT, HEARD, SAY, TIES } from "./map.words";
import { groupSize, lineOf, textLineOf, textSize } from "./mapCrown";
import type { Strand } from "./mapLines";
import type { Dress } from "./mapMotion";
import type { Mood } from "./mapPaint";
import type { P, Plan } from "./mapPlan";
import { ASK, type Ghosts, type Leaning, type Lights, type Limb, type Scene, type Twig } from "./mapScene";
import type { Mark, WordProps } from "./mapWord";
import type { Would } from "./would";

export interface Now {
  lab: Lab;
  marks: Marks;
  /** The marks come from the option pointed at, not from the whole question. */
  offered: boolean;
  /** What her question may reword, move or take out, by the changes its answers carry; null when they carry none. */
  may: ReadonlySet<string> | null;
  again: Again;
  would: Would | null;
  ghosts: Ghosts;
  lit: Lights | null;
  /** What is read in the middle, by its place on the map. */
  picked: string | null;
  /** The area looked at: the others say how they lean on it. */
  area: string | null;
  leaning: Leaning;
  /** What the thing carried would land on. */
  over: string | null;
  floor: number;
}

export type Shown = Omit<WordProps, "put" | "tab" | "pen">;

export const moreOf = (limb: string): string => `more:${limb}`;
export const groupOf = (limb: string, name: string): string => `group:${limb}:${name}`;

/** Where each word stands: its inner edge, its top, and the way it runs. */
export function spotsOf(plan: Plan): Map<string, P & { dir: 1 | -1 }> {
  const out = new Map<string, P & { dir: 1 | -1 }>();
  const put = (id: string, { x, y, dir }: P & { dir: 1 | -1 }) => out.set(id, { x, y, dir });
  for (const l of plan.limbs) {
    put(l.id, l.name);
    for (const t of l.twigs) put(t.id, t);
    for (const g of l.groups) put(groupOf(l.id, g.name), g);
    if (l.more) put(moreOf(l.id), l.more);
  }
  return out;
}

/** What is hit by a choice, by its reason; the same for a decision that is folded. */
interface Hit {
  outs: ReadonlySet<string>;
  changes: ReadonlyMap<string, string>;
  moves: ReadonlyMap<string, string>;
  clash: ReadonlySet<string>;
  again: ReadonlySet<string>;
  further: ReadonlySet<string>;
}
const NOBODY: ReadonlySet<string> = new Set();
const hitOf = (w: Would | null): Hit => ({ outs: w?.outs ?? NOBODY, changes: w?.changes ?? new Map(), moves: w?.moves ?? new Map(), clash: w ? new Set(w.clashes.flatMap((c) => [c.a, c.b])) : NOBODY, again: w ? new Set(w.again) : NOBODY, further: w ? new Set(w.further) : NOBODY });

/** The most pressing thing about a decision, as a sign: what a choice would do comes before what is. */
function markOf(id: string, { marks, again }: Pick<Now, "marks" | "again">, hit: Hit): Mark {
  if (hit.outs.has(id)) return null;
  if (hit.changes.has(id)) return "change";
  if (hit.moves.has(id)) return "move";
  if (hit.clash.has(id)) return "clash";
  if (hit.again.has(id)) return "again";
  return marks.clash.has(id) ? "clash" : again.has(id) ? "again" : marks.drafts.has(id) ? "draft" : null;
}
/** While a decision is looked at: how what is tied to it directly is tied. */
const tieMark = (id: string, { lit, would }: Pick<Now, "lit" | "would">): Mark => {
  const tied = would ? undefined : lit?.ties.get(id);
  return tied && tied.step === 1 && tied.how !== "with" ? tied.how : null;
};

/** All of it in words, for whoever does not see the signs. */
function saidOf(id: string, now: Now, hit: Hit): string {
  const { lab, marks, offered, again } = now;
  const name = hit.changes.get(id);
  return [
    ...stateWords(lab, id, marks, offered),
    ...(again.has(id) ? [HEARD.again] : []),
    ...(hit.outs.has(id) ? [HEARD.out] : []),
    ...(name ? [HEARD.changed(name)] : []),
    ...(hit.moves.has(id) ? [HEARD.moved] : []),
    ...(hit.clash.has(id) ? [HEARD.clash] : []),
    ...(hit.again.has(id) || hit.further.has(id) ? [HEARD.shaken] : []),
  ].join(comma());
}

/** Every word in reading order: an area, its decisions as they hang, what is folded, then the next one. */
export function shownOf(scene: Scene, plan: Plan, now: Now): Shown[] {
  const { would, ghosts, lit, picked, area, leaning, over, floor, lab } = now;
  const at = new Map(plan.limbs.map((l) => [l.id, l]));
  const hit = hitOf(would);
  // underlined is what may change, and not what an answer only does not go with
  const own = would ? new Set([...hit.outs, ...hit.changes.keys(), ...hit.moves.keys()]) : now.may;
  const areas = new Set(lab.areas.map((a) => a.id));
  const marks: Marks = own ? { ...now.marks, asked: new Set([...own, ...[...now.marks.asked].filter((id) => areas.has(id))]) } : now.marks;
  now = { ...now, marks };
  const here = scene.at !== "";
  const letters = textSize(plan.size, floor);
  const isLit = (id: string) => !!lit && (lit.from.has(id) || lit.ties.has(id));
  /** The step at which the light comes to it, when it falls with what is looked at. */
  const step = (id: string) => {
    const tied = lit?.ties.get(id);
    return tied?.how === "by" ? tied.step : undefined;
  };
  const falls = (t: Twig) => hit.again.has(t.of) || hit.further.has(t.of);
  const buds = budsOf(scene);
  const lands = buds.size > 1 ? SAY.mayLand : SAY.lands;
  const out: Shown[] = [];
  for (const l of scene.limbs) {
    const place = at.get(l.id);
    if (!place) continue;
    const byId = new Map(l.twigs.map((t) => [t.id, t]));
    const own = l.twigs.filter((t) => !t.bud && !t.idea && !t.tie);
    // ---------- its name ----------
    const coming = l.empty ? comingOf(l, ghosts) : undefined;
    const mine = l.id.startsWith("mine:");
    /** A place kept free: nothing comes there while a choice is shown that needs it not. */
    const kept = !!l.empty && !coming && !mine && l.id !== ASK;
    if (l.name && !(kept && (would || (here && !buds.has(l.id))))) {
      const n = l.holds;
      const reached = own.filter(falls).length;
      const leans = !here && area !== null && area !== l.id;
      const [leansOn, carries] = leans ? [leaning.rests.get(l.id)?.get(area) ?? 0, leaning.rests.get(area)?.get(l.id) ?? 0] : [0, 0];
      out.push({
        id: l.id,
        of: l.id,
        kind: here ? "root" : "limb",
        name: coming ?? (kept ? (here ? lands : SAY.opens) : place.lines.length > 1 ? place.lines.join("\n") : l.name),
        now: here ? hit.changes.get(l.id) : undefined,
        dir: place.name.dir,
        size: place.name.size,
        line: lineOf(place.name.size),
        room: place.name.w,
        high: place.name.cut ? place.name.h : undefined,
        tier: here ? l.tier : 0,
        hue: here ? null : l.hue,
        text: place.text ? l.text : null,
        textSize: letters,
        textLine: textLineOf(letters),
        count: here || l.empty || leans ? null : reached ? COUNT.of(reached, n) : ghosts.more.has(l.id) ? COUNT.comes(ghosts.more.get(l.id)!) : String(n || ""),
        leansOn,
        carries,
        mark: here ? (kept ? "ask" : (tieMark(l.id, now) ?? markOf(l.id, now, hit))) : null,
        // it stands in the place of the ring its strands come together in
        signAt: here ? Math.abs(place.name.x - place.hub.x) : undefined,
        said: l.empty ? undefined : here ? saidOf(l.id, now, hit) : [reached ? HEARD.falls(reached, n) : COUNT.points(n), ...stateWords(lab, l.id, marks, now.offered)].join(comma()),
        draft: l.draft,
        fresh: marks.lit.has(l.id),
        asked: marks.asked.has(l.id),
        on: isLit(l.id) || (leans ? leansOn + carries > 0 : own.some((t) => isLit(t.id))),
        step: step(l.id),
        picked: picked === l.id,
        gone: here && hit.outs.has(l.id),
        ghost: !!l.empty && !mine && !kept,
        bud: kept,
        sent: mine,
        over: over === l.id,
      });
    }
    for (const g of place.groups) out.push({ id: groupOf(l.id, g.name), of: l.id, kind: "group", name: g.name, dir: g.dir, size: groupSize(plan.size, floor), line: lineOf(groupSize(plan.size, floor)), room: g.w, on: !!lit && l.twigs.some((t) => t.group === g.name && isLit(t.id)) });
    // ---------- what hangs on it ----------
    for (const p of [...place.twigs].sort((a, b) => order(l, a.id) - order(l, b.id))) {
      const t = byId.get(p.id)!;
      const comes = t.bud ? ghosts.at.get(t.id) : undefined;
      if (t.bud && !comes && (would || !buds.has(t.id))) continue;
      out.push({
        id: t.id,
        of: t.of,
        kind: "twig",
        name: comes?.name ?? (t.bud ? lands : t.name),
        now: hit.changes.get(t.of),
        dir: p.dir,
        size: p.size,
        line: lineOf(p.size),
        room: p.w,
        high: p.cut ? p.h : undefined,
        tier: t.tier,
        bears: t.bears && !t.tier,
        hue: t.hue ?? null,
        note: t.rests ? TIES.all(t.rests) : null,
        text: p.open ? t.text : null,
        textSize: letters,
        textLine: textLineOf(letters),
        count: t.folds ? COUNT.comes(t.folds) : null,
        mark: t.bud ? (comes ? null : "ask") : (t.tie ?? tieMark(t.id, now) ?? (t.idea ? "idea" : markOf(t.of, now, hit))),
        said: t.tie ? HEARD[t.tie === "clash" ? "against" : t.tie] : t.mine ? HEARD.sent : [saidOf(t.of, now, hit), t.folds ? HEARD.folds(t.folds) : ""].filter(Boolean).join(comma()),
        draft: t.draft,
        fresh: marks.lit.has(t.of),
        asked: marks.asked.has(t.of),
        on: isLit(t.id),
        step: step(t.id),
        picked: picked === t.id,
        gone: hit.outs.has(t.of),
        ghost: !!comes,
        bud: !!t.bud && !comes,
        sent: t.mine === "sent",
        over: over === t.id,
      });
    }
    // ---------- what is folded ----------
    if (place.more) {
      const hidden = place.hidden.flatMap((id) => byId.get(id) ?? []).filter((t) => !t.bud);
      const marked = hidden.map((t): Mark => (hit.outs.has(t.of) ? "out" : markOf(t.of, now, hit))).filter((m) => m !== null && m !== "draft");
      const reached = hidden.filter((t) => isLit(t.id));
      const mark: Mark = marked.includes("out") ? "out" : marked.includes("clash") ? "clash" : (marked[0] ?? null);
      const k = lit ? reached.length : marked.length;
      const n = hidden.length;
      const first = Math.min(...reached.map((t) => step(t.id) ?? 99));
      out.push({ id: moreOf(l.id), of: l.id, kind: "more", name: k && k < n ? COUNT.moreOf(n, k) : place.twigs.some((t) => !t.bud) ? COUNT.more(n) : COUNT.points(n), dir: place.more.dir, size: place.more.size, line: lineOf(place.more.size), room: place.more.w, mark, on: reached.length > 0, step: first < 99 ? first : undefined });
    }
  }
  return out;
}

/** What a choice would bring to a place kept for a whole branch. */
const comingOf = (l: Limb, ghosts: Ghosts): string | undefined => ghosts.areas.get(l.id) ?? ghosts.at.get(l.id)?.name;
/** Of the places kept for her question's answers, the one on each branch that says so. */
export function budsOf(scene: Scene): ReadonlySet<string> {
  const out = new Set<string>();
  for (const l of scene.limbs) {
    const first = l.id.startsWith("bud:") ? l : l.twigs.find((t) => t.bud && !t.spare);
    if (first) out.add(first.id);
  }
  return out;
}

const order = (l: Limb, id: string): number => l.twigs.findIndex((t) => t.id === id);

/** The branches whose sign stands where their strands come together, and those that say nothing now. */
export function signed(scene: Scene, shown: readonly Shown[]): ReadonlyMap<string, "sign" | "none"> {
  const names = new Map(shown.map((s) => [s.id, s]));
  return new Map(
    scene.limbs.flatMap((l): [string, "sign" | "none"][] => {
      const s = names.get(l.id);
      if (l.empty && !s) return [[l.id, "none"]];
      return s?.kind === "root" && s.mark ? [[l.id, "sign"]] : [];
    }),
  );
}

/** How every strand is drawn. `tint`: an area's colour by its hue. */
export function dressOf(scene: Scene, strands: readonly Strand[], now: Pick<Now, "would" | "ghosts" | "marks" | "again" | "lit">, tint: (hue: number | null) => string): Map<string, Dress> {
  const { would, ghosts } = now;
  const hit = hitOf(would);
  const buds = budsOf(scene);
  const limbs = new Map(scene.limbs.map((l) => [l.id, l]));
  const twigs = new Map<string, Twig>(scene.limbs.flatMap((l) => l.twigs.map((t) => [t.id, t] as const)));
  return new Map(
    strands.map((s) => {
      const l = limbs.get(s.limb)!;
      const t = twigs.get(s.id);
      const kept = t ? t.bud : l.empty;
      const comes = t ? ghosts.at.has(t.id) : l.id === ASK || comingOf(l, ghosts) !== undefined;
      const mood: Mood = kept ? (comes ? "ghost" : !would && !s.folded && buds.has(t?.id ?? l.id) ? "bud" : "none") : hit.outs.has(t?.of ?? l.id) ? "gone" : "plain";
      const sign = !!t && !s.folded && !comes && mood !== "none" && (!!t.tie || t.idea || !!t.bud || tieMark(t.id, now) !== null || markOf(t.of, now, hit) !== null);
      return [s.id, { tint: tint(t?.hue ?? l.hue), tier: t ? t.tier : l.tier, draft: t ? t.draft : l.draft, mood, sign }];
    }),
  );
}
