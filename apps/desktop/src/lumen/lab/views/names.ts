// The names behind a number: what waits for another look, her drafts, what is tied to nothing, ideas, what does not go
// together, or any set a view names itself. Whoever says "14" can be asked which.

import type { Lab, LabArea } from "../../../lib/contract";
import { areaOf, homeOf, ideaOf, nameOf, pointOf } from "../model";
import type { Again } from "./again";
import type { Reach } from "./reach";

export type ListOf = "again" | "drafts" | "loose" | "ideas" | "clash" | "open" | { title: string; ids: readonly string[] };
export const listKey = (which: ListOf): string => (typeof which === "string" ? which : `set:${which.title}`);

export interface Row {
  id: string;
  name: string;
  /** Why it is on the list: ids of what it has to do with, for the words to name. */
  about: readonly string[];
  kind: "point" | "idea";
  draft: boolean;
}
export interface Rows {
  area: LabArea | null;
  rows: Row[];
}

/** What is on a list, by area in the order of the design; what is in no area comes last. */
export function rowsOf(lab: Lab, reach: Pick<Reach, "alone">, again: Again, which: ListOf): Rows[] {
  const ids = typeof which === "object" ? which.ids : idsOf(lab, reach, again, which);
  const out = new Map<string | null, Row[]>();
  for (const id of ids) {
    const point = pointOf(lab, id);
    const idea = point ? undefined : ideaOf(lab, id);
    const name = nameOf(lab, id);
    if (!name || (!point && !idea)) continue;
    const area = point?.area ?? (idea ? homeOf(idea, lab) : null);
    const about = which === "again" ? (again.get(id) ?? []) : which === "clash" ? against(lab, id) : which === "open" ? waitsFor(lab, id) : idea ? idea.touches : [];
    out.set(area, [...(out.get(area) ?? []), { id, name, about, kind: point ? "point" : "idea", draft: point?.state === "draft" }]);
  }
  const areas = lab.areas.filter((a) => out.has(a.id)).map((area): Rows => ({ area, rows: out.get(area.id)! }));
  const none = [...out].filter(([key]) => key === null || !areaOf(lab, key)).flatMap(([, rows]) => rows);
  return none.length ? [...areas, { area: null, rows: none }] : areas;
}

/** What only the person can decide, the one most waits for first. */
export function openOnes(lab: Pick<Lab, "points" | "next">): string[] {
  const open = lab.points.filter((p) => p.open).map((p) => p.id);
  const here = new Set(open);
  return [...new Set([...lab.next.map((w) => w.id).filter((id) => here.has(id)), ...open])];
}
export const waitsFor = (lab: Pick<Lab, "next">, id: string): readonly string[] => lab.next.find((w) => w.id === id)?.waits ?? [];

const against = (lab: Lab, id: string): string[] => lab.clashes.flatMap((c) => (c.a === id ? [c.b] : c.b === id ? [c.a] : []));

function idsOf(lab: Lab, reach: Pick<Reach, "alone">, again: Again, which: Exclude<ListOf, object>): string[] {
  switch (which) {
    case "again":
      return lab.points.filter((p) => again.has(p.id)).map((p) => p.id);
    case "drafts":
      return lab.points.filter((p) => p.state === "draft").map((p) => p.id);
    case "loose":
      return lab.points.filter((p) => reach.alone.has(p.id)).map((p) => p.id);
    case "open":
      return openOnes(lab);
    case "ideas":
      return lab.ideas.map((i) => i.id);
    case "clash":
      return [...new Set(lab.clashes.flatMap((c) => [c.a, c.b]))];
  }
}
