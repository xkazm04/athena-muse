// What Think lab's canvas reads from a lab, as pure functions: the cards in the order the canvas shows them,
// what is marked and why, and what belongs to a point. Nothing here draws or measures (fit.ts does).

import { hasPage } from "./sheet";
import { listKey, type ListOf } from "./views/names";
import type { Lab, LabArea, LabAsk, LabChanged, LabIdea, LabLink, LabOption, LabPoint } from "../../lib/contract";

/** Points under one name inside an area, or its points without one (`name` null), which stand last: a new
 *  point comes without a group and always lands at the bottom. */
export interface Group {
  name: string | null;
  points: LabPoint[];
}

export interface AreaView {
  area: LabArea;
  points: LabPoint[];
  groups: Group[];
  ideas: LabIdea[];
}

/** One part of the sentence and the cards under it. */
export interface Column {
  words: string;
  areas: AreaView[];
}

export interface CanvasView {
  /** Every card once, in the order the canvas reads: as they came, or by the sentence once there is one. */
  areas: AreaView[];
  columns: Column[] | null;
  under: AreaView[];
  /** Ideas that touch no area: a small list of their own. */
  ideas: LabIdea[];
}

function groupsOf(points: LabPoint[]): Group[] {
  const named = new Map<string, LabPoint[]>();
  const bare: LabPoint[] = [];
  for (const p of points) {
    if (!p.group) bare.push(p);
    else if (named.has(p.group)) named.get(p.group)!.push(p);
    else named.set(p.group, [p]);
  }
  const out: Group[] = [...named].map(([name, own]) => ({ name, points: own }));
  if (bare.length) out.push({ name: null, points: bare });
  return out;
}

/** The area an idea stands in: of the first point it would change, else the one it would add a point to. */
export function homeOf(idea: LabIdea, lab: Lab): string | null {
  const here = new Set(lab.areas.map((a) => a.id));
  for (const id of idea.touches) {
    const at = lab.points.find((p) => p.id === id)?.area;
    if (at && here.has(at)) return at;
  }
  for (const c of idea.changes) if (c.do === "point_add" && here.has(c.area)) return c.area;
  return null;
}

export function viewOf(lab: Lab): CanvasView {
  const homes = new Map(lab.ideas.map((i) => [i.id, homeOf(i, lab)]));
  const all = new Map<string, AreaView>(
    lab.areas.map((area) => {
      const points = lab.points.filter((p) => p.area === area.id);
      return [area.id, { area, points, groups: groupsOf(points), ideas: lab.ideas.filter((i) => homes.get(i.id) === area.id) }];
    }),
  );
  const ideas = lab.ideas.filter((i) => homes.get(i.id) === null);
  if (!lab.order) return { areas: [...all.values()], columns: null, under: [], ideas };
  const left = new Map(all);
  const take = (ids: string[]) =>
    ids.flatMap((id) => {
      const one = left.get(id);
      left.delete(id);
      return one ? [one] : [];
    });
  const columns = lab.order.sentence.map((p) => ({ words: p.words, areas: take(p.areas) }));
  const under = take(lab.order.under);
  // an area the order does not name still stands on the canvas: under all of it, never lost
  under.push(...left.values());
  return { areas: [...columns.flatMap((c) => c.areas), ...under], columns, under, ideas };
}

/** What is marked on the canvas, each set of ids by its reason. */
export interface Marks {
  /** The points each clashing point no longer fits. */
  clash: Map<string, string[]>;
  /** What the last round of the person changed. */
  lit: Set<string>;
  /** What the question on show, or the option pointed at, can change. */
  asked: Set<string>;
  drafts: Set<string>;
}

export interface Showing {
  /** What the question on show can change; null while its panel is small. */
  asking: readonly string[] | null;
  /** What the option pointed at would change, in place of the whole question's. */
  offer?: readonly string[] | null;
  /** What the last round changed, while it is news: until the person does something. */
  fresh: readonly LabChanged[] | null;
}

export function marksOf(lab: Lab, showing: Showing): Marks {
  const clash = new Map<string, string[]>();
  for (const c of lab.clashes) {
    clash.set(c.a, [...(clash.get(c.a) ?? []), c.b]);
    clash.set(c.b, [...(clash.get(c.b) ?? []), c.a]);
  }
  const here = new Set([...lab.points.map((p) => p.id), ...lab.areas.map((a) => a.id)]);
  const ideas = new Set(lab.ideas.map((i) => i.id));
  const lit = new Set((showing.fresh ?? []).filter((c) => c.what !== "out" && (here.has(c.id) || ideas.has(c.id))).map((c) => c.id));
  const touched = showing.offer ?? showing.asking ?? [];
  return {
    clash,
    lit,
    asked: new Set(touched.filter((id) => here.has(id))),
    drafts: new Set(lab.points.filter((p) => p.state === "draft").map((p) => p.id)),
  };
}

/** Whether an option's picture is still to come: one that could not be drawn is not waited for. */
/** A question of a design, as another model may be asked about it (docs/features/consult.md). */
export const asksOf = (space: string, ask: string): string => `${space}:${ask}`;

export const drawing = (lab: Lab, option: LabOption): boolean => !option.picture && !!option.draw && lab.tools.pictures.on && lab.trouble?.what !== "picture";

/** The options of a question about looks that have a picture, or will: what its page shows once one is there. */
export function pictured(ask: LabAsk | null): LabOption[] {
  const all = ask?.kind === "look" ? ask.options.filter((o) => o.picture || o.draw) : [];
  return all.some((o) => o.picture) ? all : [];
}

/** What a point rests on, and what rests on it. */
export function tiesOf(lab: Lab, id: string): { on: LabLink[]; by: LabLink[] } {
  return { on: lab.links.filter((l) => l.point === id), by: lab.links.filter((l) => l.on === id) };
}

export const pointOf = (lab: Lab, id: string): LabPoint | undefined => lab.points.find((p) => p.id === id);
export const areaOf = (lab: Lab, id: string): LabArea | undefined => lab.areas.find((a) => a.id === id);
export const ideaOf = (lab: Lab, id: string): LabIdea | undefined => lab.ideas.find((i) => i.id === id);

/** The name of anything on the canvas, or of what was taken out of it. */
export const nameOf = (lab: Lab, id: string): string | undefined => (pointOf(lab, id) ?? areaOf(lab, id) ?? ideaOf(lab, id) ?? lab.out.find((o) => o.id === id))?.name;
/** Its name, and what it is a part of where others share it: four acts have their missions. */
export function calledOf(lab: Pick<Lab, "areas" | "points" | "ideas">, id: string): string | undefined {
  const name = nameOf(lab as Lab, id);
  const up = lab.points.find((p) => p.id === id)?.under;
  const shared = up && lab.points.some((p) => p.id !== id && p.name === name);
  return shared ? `${name} · ${nameOf(lab as Lab, up)}` : name;
}

/** What is lit with `id` while it is pointed at: itself and what belongs to it. An area is its points. */
export function belongs(lab: Lab, id: string): Set<string> {
  const out = new Set([id]);
  const idea = ideaOf(lab, id);
  if (idea) for (const p of idea.touches) out.add(p);
  else if (areaOf(lab, id)) {
    for (const p of lab.points) if (p.area === id) out.add(p.id);
  }
  else {
    const { on, by } = tiesOf(lab, id);
    for (const l of on) out.add(l.on);
    for (const l of by) out.add(l.point);
    for (const c of lab.clashes) {
      if (c.a === id) out.add(c.b);
      if (c.b === id) out.add(c.a);
    }
  }
  return out;
}

/** Where the person stands: the whole canvas, one card, one page, the page she writes, the names behind a number, or the
 *  pictures of a question. */
export type Level = { at: "all" | "out" | "sheet" | "beside" } | { at: "area" | "point" | "idea" | "looks"; id: string } | { at: "list"; of: ListOf };
export const ALL: Level = { at: "all" };
export const OUT: Level = { at: "out" };
export const SHEET: Level = { at: "sheet" };
export const BESIDE: Level = { at: "beside" };
export const levelKey = (l: Level): string => ("id" in l ? `${l.at}:${l.id}` : l.at === "list" ? `list:${listKey(l.of)}` : l.at);

/** The level the lab can still show: one whose thing is gone steps out by itself. */
export function standing(lab: Lab, level: Level): Level {
  if (level.at === "area" && !areaOf(lab, level.id)) return ALL;
  if (level.at === "point" && !pointOf(lab, level.id)) return ALL;
  if (level.at === "idea" && !ideaOf(lab, level.id)) return ALL;
  if (level.at === "looks" && !pictured(lab.asks.find((a) => a.id === level.id) ?? null).length) return ALL;
  if (level.at === "out" && !lab.out.length) return ALL;
  if (level.at === "sheet" && !hasPage(lab)) return ALL;
  return level;
}

/** One step out: a page to its card, a card to the canvas. */
export function outOf(lab: Lab, level: Level): Level {
  const area = level.at === "point" ? pointOf(lab, level.id)?.area : level.at === "idea" ? homeOf(ideaOf(lab, level.id) ?? NO_IDEA, lab) : null;
  return area ? { at: "area", id: area } : ALL;
}
const NO_IDEA: LabIdea = { id: "", name: "", text: "", state: "open", changes: [], touches: [] };

/** One step in towards `id`: from the canvas to its card, from its card to its page. An idea of no card has
 *  its page only. */
export function intoFrom(lab: Lab, level: Level, id: string): Level {
  if (areaOf(lab, id)) return { at: "area", id };
  const point = pointOf(lab, id);
  const idea = point ? undefined : ideaOf(lab, id);
  const home = point?.area ?? (idea ? homeOf(idea, lab) : null);
  if (level.at === "all" && home) return { at: "area", id: home };
  if (point) return { at: "point", id };
  return idea ? { at: "idea", id } : level;
}
