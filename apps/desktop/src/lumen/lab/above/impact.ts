// What something new she offers would touch, as the view from above shows it, and which parts of her offer a choice there
// takes. Pure: the parts are those of any offer (`LabOffer`), so what is taken here is taken like anywhere else.

import type { Lab, LabOfferPart } from "../../../lib/contract";
import { calledOf } from "../model";
import { needing } from "../offers";
import { HEART } from "../mind/tree";
import type { AbovePlace, Impact } from "./design";

/** Characters of what they said that still read as a name. */
const NAME = 48;
const TIES: ReadonlySet<string> = new Set(["link", "clash"]);
/** The part is only the tie or the clash that stands for what is touched. */
export const onlyHits = (part: LabOfferPart): boolean => !!part.hits?.length && part.changes.every((c) => TIES.has(c.do));

/** Null while no offer waits, or she has not gone through what it touches. */
export function impactOf(lab: Lab): Impact | null {
  const { offer } = lab;
  if (!offer?.says) return null;
  const added = offer.parts.flatMap((p) =>
    p.changes.flatMap((c): AbovePlace[] => {
      if (c.do === "area_add") return [{ id: c.id, up: HEART, name: c.name, text: c.about, state: "draft" }];
      return c.do === "point_add" ? [{ id: c.id, up: c.under ?? c.area, name: c.name, text: c.text, state: c.open ? "open" : "draft" }] : [];
    }),
  );
  // a long sentence is no name: then the first new place has one
  const said = offer.said && offer.said.length <= NAME ? offer.said : (added[0]?.name ?? offer.said ?? "");
  return { id: offer.id, said, says: offer.says, ...(offer.ask ? { ask: offer.ask } : {}), hits: offer.parts.flatMap((p) => p.hits ?? []), added };
}

/** The parts to take and to leave when all is taken but these hits and new places. What needs one that is left is left too; a
 *  hit that is told by a new place itself goes only with that place. */
export function partsOf(lab: Lab, without: readonly string[]): { take: string[]; leave: string[] } {
  const parts = lab.offer?.parts ?? [];
  const off = new Set(without);
  const leave = new Set<string>();
  for (const p of parts) {
    const its = onlyHits(p) ? p.hits!.some((h) => off.has(h.id)) : p.changes.some((c) => (c.do === "point_add" || c.do === "area_add") && off.has(c.id));
    if (!its) continue;
    leave.add(p.id);
    for (const after of needing(parts, p.id).after) leave.add(after.id);
  }
  return { take: parts.filter((p) => !leave.has(p.id)).map((p) => p.id), leave: [...leave] };
}

/** What a place is called, with what it is a part of where others share its name; also one that is only offered so far. */
export const calledIn = (lab: Lab, id: string): string | undefined => calledOf(lab, id) ?? impactOf(lab)?.added.find((p) => p.id === id)?.name;
