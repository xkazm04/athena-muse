// A design and the tool its thing is built with: what does not say the same, by what the person can do about it.

import type { Lab, LabBeside, LabFact, LabFactIs } from "../../lib/contract";

/** The two sides do not say the same, or may not since one of them moved. */
const APART: ReadonlySet<LabFactIs> = new Set(["differs", "theirs", "ours", "both"]);
/** Only reading tells whether these fit. */
const UNREAD: ReadonlySet<LabFactIs> = new Set(["new", "theirs", "ours", "both"]);

export interface Sides {
  apart: LabFact[];
  /** Said there and nowhere on the map. */
  missing: LabFact[];
  /** Never compared. */
  fresh: LabFact[];
  /** Both say the same, or the person said it is fine so. */
  same: LabFact[];
  /** Nothing is said there yet. */
  open: LabFact[];
}
export function sidesOf(beside: LabBeside): Sides {
  const of = (is: (f: LabFact) => boolean) => beside.facts.filter(is);
  return {
    apart: of((f) => APART.has(f.stands)),
    missing: of((f) => f.stands === "missing"),
    fresh: of((f) => f.stands === "new"),
    same: of((f) => f.stands === "same" || f.stands === "apart"),
    open: of((f) => f.stands === "open"),
  };
}
export const unread = (beside: LabBeside): number => beside.facts.filter((f) => UNREAD.has(f.stands)).length;
/** How many wait for the person. */
export const apartIn = (beside: LabBeside): number => beside.facts.filter((f) => APART.has(f.stands) || f.stands === "missing").length;

/** The decisions there that stand at a point. */
export const factsAt = (lab: Pick<Lab, "beside">, id: string): LabFact[] => lab.beside?.facts.filter((f) => f.points.includes(id)) ?? [];
/** The points that do not say what the tool says: of the places of a decision the first, where it is at odds. */
export const pointsApart = (lab: Pick<Lab, "beside">): ReadonlySet<string> => new Set(lab.beside?.facts.flatMap((f) => (APART.has(f.stands) ? f.points.slice(0, 1) : [])) ?? []);
