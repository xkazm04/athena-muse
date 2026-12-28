// What is meant right now, as pure functions. Nothing that is in question stands behind a number: what waits for the
// person and what has just come keep their names while nothing is asked about, and what they ask about at this moment
// comes before that. mapCrown.ts lets the others step aside for it.

import type { Lab } from "../../../lib/contract";
import type { Marks } from "../model";
import type { Again } from "./again";
import { WRITES, type Meant } from "./mapCrown";
import type { Ghosts, Lights, Tier } from "./mapScene";
import type { Would } from "./would";

type Level = readonly [Iterable<string>, number];
function over(base: Meant | null, levels: readonly Level[]): Map<string, number> {
  const out = new Map(base?.of);
  for (const [ids, level] of levels) for (const id of ids) if ((out.get(id) ?? 0) < level) out.set(id, level);
  return out;
}

/** What the person said last. */
export function newest({ points }: Pick<Lab, "points">): string[] {
  const own = points.filter((p) => p.origin === "person");
  const last = Math.max(...own.map((p) => p.at_rev));
  return own.filter((p) => p.at_rev === last).map((p) => p.id);
}

/** What waits, and what has just come. `hold`: what is being reworded; `hand`: what they wrote since the map is
 *  open. What the design stands on is not put away for a mark of less. */
export const waitsFor = (lab: Lab, { marks, again, hold, hand, tiers }: { marks: Marks; again: Again; hold: Iterable<string>; hand: Iterable<string>; tiers: ReadonlyMap<string, Tier> }): Meant => ({
  big: new Set([...tiers].filter(([, tier]) => tier === 2).map(([id]) => id)),
  of: over(null, [
    [hold, WRITES],
    [hand, 1.7],
    [newest(lab), 1.6],
    [marks.clash.keys(), 1.5],
    [again.keys(), 1.4],
    [[...tiers].filter(([, tier]) => tier === 2).map(([id]) => id), 1.65],
    [marks.lit, 1.3],
  ]),
});

/** What a choice changes, takes out or does not go with; what it brings; what needs another look for it, and what rests
 *  on that; and what the new would rest on. */
export function chosen(base: Meant, would: Would, ghosts: Ghosts): Meant {
  const come = new Set(would.adds.map((a) => a.id));
  return {
    of: over(base, [
      [[...would.outs, ...would.changes.keys(), ...would.moves.keys(), ...would.clashes.flatMap((c) => [c.a, c.b])], 2.9],
      [ghosts.at.keys(), 2.8],
      [would.again, 2.7],
      [would.further, 2.5],
      [would.links.filter((l) => come.has(l.point) && !come.has(l.on)).map((l) => l.on), 2.3],
      [base.big ?? [], 2.3],
    ]),
    says: new Map([...would.changes, ...[...ghosts.at].map(([id, l]) => [id, l.name] as const)]),
  };
}

/** Everything a number stands for. */
export const counted = (base: Meant, ids: Iterable<string>): Meant => ({ of: over(base, [[ids, 2.5], [base.big ?? [], 2.3]]) });

/** What is read in the middle, with what it is tied to: directly first, then what rests on those. */
export const readWith = (base: Meant, id: string, lit: Lights): Meant => ({
  of: over(base, [[[id], 2.9], [[...lit.ties].filter(([, tie]) => tie.step === 1).map(([x]) => x), 2.7], [lit.ties.keys(), 2.4], [base.big ?? [], 2.45]]),
});
