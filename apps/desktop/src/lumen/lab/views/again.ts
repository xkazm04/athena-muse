// "Look again": what a change reached. When a decision is reworded or taken out, whatever rests directly on it may
// no longer hold; nobody has said so yet, so it keeps a mark until the person says it still holds, or changes it
// too. Only then does the mark go on to what rests on that one: so a change to something much stands on asks for
// three looks, not for thirty-eight. The daemon marks only what rested on something taken out, and for one round.
// Here the marks are read from the rounds each time. That something still holds is a round of the person's too, so
// taking it back brings the mark back. Only other words ask for a look: what was moved to another area says the same.

import { useEffect, useMemo, useState } from "react";
import * as api from "../../../lib/api";
import type { Lab, LabRound, LabWords } from "../../../lib/contract";
import type { Reach } from "./reach";

/** The points that need another look, each with what changed under it: points that stand or were taken out. */
export type Again = ReadonlyMap<string, readonly string[]>;
/** What a point said before its words changed last, or before it was taken out. */
export type Was = ReadonlyMap<string, LabWords>;
/** The marks until the rounds are read: none, and always this same one, so a view can wait for them. */
export const NOT_READ: Again = new Map();

const same = (a: LabWords | undefined, b: LabWords): boolean => !!a && a.name === b.name && a.text === b.text;

/** `rounds`: newest first, as the daemon tells them. */
export function readRounds(lab: Pick<Lab, "points" | "out">, reach: Pick<Reach, "by">, rounds: readonly LabRound[]): { again: Again; was: Was } {
  const here = new Set(lab.points.map((p) => p.id));
  const gone = new Set(lab.out.map((o) => o.id));
  const again = new Map<string, string[]>();
  const was = new Map<string, LabWords>();
  /** What a point said after the round that is being read: from now, one change at a time backwards. */
  const said = new Map<string, LabWords>(lab.points.map((p) => [p.id, p]));
  /** The round a point was last looked at: changed or kept itself, or said to hold. */
  const looked = new Map<string, number>();
  const mark = (id: string, n: number, why: readonly string[]) => {
    if (here.has(id) && why.length && (looked.get(id) ?? 0) < n) again.set(id, [...new Set([...(again.get(id) ?? []), ...why])]);
  };
  for (const r of rounds) {
    if (r.taken_back || r.source === "undo" || r.source === "again") continue;
    const reworded = r.changed.filter((c) => {
      if (c.what !== "changed" || !here.has(c.id)) return false;
      const other = !c.was || !same(said.get(c.id), c.was);
      if (c.was) said.set(c.id, c.was);
      return other;
    });
    for (const c of r.changed) {
      if (c.what === "new" || c.what === "changed" || c.what === "kept") looked.set(c.id, Math.max(looked.get(c.id) ?? 0, r.n));
      if (c.was && !was.has(c.id) && (c.what === "out" || reworded.includes(c))) was.set(c.id, c.was);
    }
    for (const c of reworded) for (const to of reach.by.get(c.id) ?? []) mark(to, r.n, [c.id]);
    // what is out has no links any more: the round itself says what had rested on it
    const left = r.changed.filter((c) => c.what === "out" && gone.has(c.id)).map((c) => c.id);
    for (const c of r.changed) if (c.what === "shaken") mark(c.id, r.n, left);
  }
  return { again, was };
}

export const againOf = (...of: Parameters<typeof readRounds>): Again => readRounds(...of).again;

const NOTHING: { again: Again; was: Was } = { again: NOT_READ, was: new Map() };

/** The marks of a design as it stands, and the words before. `on`: a view shows them; the cards do not, and ask the daemon for nothing. */
export function useAgain(lab: Lab, reach: Reach, on: boolean): { again: Again; was: Was } {
  const [rounds, setRounds] = useState<readonly LabRound[] | null>(null);
  useEffect(() => {
    if (!on) return;
    let here = true;
    // the next change reads them again when they could not be read now
    api.labRounds(lab.space_id).then((all) => here && setRounds(all)).catch(() => here && setRounds((now) => now ?? []));
    return () => void (here = false);
  }, [on, lab.space_id, lab.rounds]);
  return useMemo(() => (rounds ? readRounds(lab, reach, rounds) : NOTHING), [lab, reach, rounds]);
}
