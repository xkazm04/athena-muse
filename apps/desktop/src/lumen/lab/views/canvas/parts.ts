// The parts of what she would change, on the ground: which of the ghosts are of which part, and where its Take and Leave
// belong. Pure.

import type { Lab, LabOfferPart } from "../../../../lib/contract";
import { around, mid } from "../../../canvas/camera";
import type { Box, Size } from "../../../canvas/types";
import type { Arrangement } from "../../map/look";
import { linesOf, piecesOf, type Measure } from "../../text";
import { needing, partDid, type OfferSign } from "../../offers";
import type { Word } from "./asked";
import { cutTo, type Ghosts } from "./ghosts";

/** Px of a part on the ground: its name, what comes along with it, and two buttons of 32 px. */
export const PART = { wide: 206, pad: 9, name: 13, nameLine: 17, weight: 560, small: 12, smallLine: 16, gap: 7, button: 32, most: 2 };

export interface PartOn extends Word {
  how: "part";
  sign: OfferSign;
  /** The parts that are taken with it, and those that are left with it, by name. */
  along: string[];
  after: string[];
  size: Size;
  least: Size;
  lines: { name: number; small: number };
}

/** What a part is about: the ids its changes name as their own. */
export const idsOf = (part: LabOfferPart): string[] => [...new Set(part.changes.flatMap((c) => ("id" in c ? [c.id] : "point" in c ? [c.point] : "a" in c ? [c.a, c.b] : [])))];

export function partsOn(lab: Lab, ghosts: Ghosts, at: Arrangement, measure: Measure, along: (names: readonly string[]) => string): PartOn[] {
  const parts = lab.offer?.parts ?? [];
  return parts.flatMap((part): PartOn[] => {
    const boxes = idsOf(part).flatMap((id): Box[] => {
      const area = ghosts.areas.find((a) => a.area.id === id)?.whole;
      return [area ?? ghosts.boxes.get(id) ?? at.boxes.get(id) ?? at.areas.get(id)?.box ?? []].flat();
    });
    // how the areas are ordered, or how it looks, has no place on the ground: that is answered in the list
    if (!boxes.length) return [];
    const { sign, name } = partDid(lab, parts, part);
    const { with: also, after } = needing(parts, part.id);
    const named = (of: readonly LabOfferPart[]) => of.map((p) => partDid(lab, parts, p).name);
    const inner = PART.wide - 2 * PART.pad;
    // other words: the ones it would have
    const now = part.changes.flatMap((c) => (c.do === "point_change" && c.name ? [c.name] : []))[0];
    const words = cutTo(sign === "changed" && now ? now : name, PART.most, inner / PART.name, PART.weight, measure);
    const small = also.length ? along(named(also)) : "";
    const lines = { name: Math.max(1, linesOf(piecesOf(words, PART.weight, measure), inner / PART.name)), small: small ? Math.min(3, linesOf(piecesOf(small, 400, measure), inner / PART.small)) : 0 };
    const m = mid(around(boxes));
    const near = sign === "clash" ? { x: m.x, y: m.y, w: 0, h: 0 } : boxes[0]!;
    const h = 2 * PART.pad + PART.smallLine + lines.name * PART.nameLine + lines.small * PART.smallLine + PART.gap + PART.button;
    return [{ id: part.id, how: "part", words, near, sign, along: named(also), after: named(after), lines, size: { w: PART.wide, h }, least: { w: PART.wide, h: 2 * PART.pad + PART.nameLine + PART.gap + PART.button } }];
  });
}
