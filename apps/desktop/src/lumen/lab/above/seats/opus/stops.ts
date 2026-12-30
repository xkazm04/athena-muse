// What one goes through when something new came in: first what cannot stay, one by one, then the new places and the rest by the area
// they stand in, a few at a time. Pure.

import type { Impact, ImpactHow } from "../../design";
import type { Ring } from "../../round";

export type Kind = ImpactHow | "new";
export const KINDS: readonly Kind[] = ["clash", "new", "changes", "again", "helps"];
/** So many reasons are read beside one another at most. */
export const FEW = 3;

export interface Stop {
  kind: Kind;
  ids: readonly string[];
}

/** Where it comes in: the new place with the most under it; with none of these, the first thing it changes. */
export function sourceOf(impact: Impact): string | null {
  const own = new Set(impact.added.map((p) => p.id));
  const size = (id: string): number => impact.added.reduce((n, p) => n + (p.up === id ? size(p.id) : 0), 1);
  const [first] = impact.added.filter((p) => !own.has(p.up ?? "")).sort((a, b) => size(b.id) - size(a.id));
  if (first && size(first.id) > 1) return first.id;
  return (impact.hits.find((h) => h.how === "changes") ?? impact.hits[0])?.id ?? first?.id ?? null;
}

export function stopsOf(impact: Impact, ring: Ring, few = FEW): Stop[] {
  const out: Stop[] = impact.hits.filter((h) => h.how === "clash" && ring.seats.has(h.id)).map((h) => ({ kind: "clash", ids: [h.id] }));
  for (const kind of KINDS.slice(1)) {
    const ids = (kind === "new" ? impact.added : impact.hits.filter((h) => h.how === kind)).map((x) => x.id).filter((id) => ring.seats.has(id));
    const areas = new Map<string, string[]>();
    for (const id of ids) areas.set(ring.areaOf.get(id) ?? id, [...(areas.get(ring.areaOf.get(id) ?? id) ?? []), id]);
    for (const row of areas.values()) {
      // round the tree, and what holds others before them: so the words beside it stand in the order of their places
      row.sort((a, b) => ring.seats.get(a)!.from - ring.seats.get(b)!.from || ring.seats.get(a)!.d - ring.seats.get(b)!.d);
      const parts = Math.ceil(row.length / few);
      for (let i = 0; i < parts; i++) out.push({ kind, ids: row.slice(Math.round((i * row.length) / parts), Math.round(((i + 1) * row.length) / parts)) });
    }
  }
  return out;
}

export function countsOf(impact: Impact): Record<Kind, number> {
  const n: Record<Kind, number> = { clash: 0, new: impact.added.length, changes: 0, again: 0, helps: 0 };
  for (const h of impact.hits) n[h.how] += 1;
  return n;
}

/** The first sentence of hers: at first sight one is enough. */
export function firstOf(says: string, lang = "en"): string {
  const [first] = new Intl.Segmenter(lang, { granularity: "sentence" }).segment(says);
  return first?.segment.trim() ?? says;
}
