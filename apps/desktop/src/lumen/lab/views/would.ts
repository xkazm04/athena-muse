// What a list of changes would do to a design, before it is done: an option of a question, an idea or a way out
// of a clash carries such a list, so a view can show where it would land and what it would reach. Pure; the
// daemon still checks every change when it is made (`lab/changes.py`).

import type { Lab, LabChange } from "../../../lib/contract";
import { follow, type Reach } from "./reach";

export interface WouldAdd {
  id: string;
  name: string;
  text: string;
  area: string;
  group?: string;
  /** What it would rest on: points of the design, or others the same list adds. */
  on: string[];
}

export interface Would {
  areas: { id: string; name: string }[];
  adds: WouldAdd[];
  /** The new name of a point it would reword, or its old one when only the text changes. */
  changes: Map<string, string>;
  /** The new text of a point it would reword. */
  texts: Map<string, string>;
  outs: Set<string>;
  /** The area each point would move to. */
  moves: Map<string, string>;
  links: { point: string; on: string }[];
  unlinks: { point: string; on: string }[];
  /** Two points that would no longer fit each other. */
  clashes: { a: string; b: string; why: string }[];
  /** What rests directly on something it would change or take out: each would need another look. */
  again: string[];
  /** What rests on those in turn: reached only if one of them has to change. */
  further: string[];
  /** The list is empty: the design stays as it is. */
  none: boolean;
}

export function wouldOf(lab: Lab, reach: Reach, changes: readonly LabChange[]): Would {
  const out: Would = { areas: [], adds: [], changes: new Map(), texts: new Map(), outs: new Set(), moves: new Map(), links: [], unlinks: [], clashes: [], again: [], further: [], none: !changes.length };
  const name = new Map(lab.points.map((p) => [p.id, p.name]));
  for (const c of changes) {
    switch (c.do) {
      case "area_add":
        out.areas.push({ id: c.id, name: c.name });
        break;
      case "area_out":
        for (const p of lab.points) if (p.area === c.id) out.outs.add(p.id);
        break;
      case "point_add":
        out.adds.push({ id: c.id, name: c.name, text: c.text, area: c.area, on: [], ...(c.group ? { group: c.group } : {}) });
        break;
      case "point_change":
        if (!name.has(c.id)) break;
        out.changes.set(c.id, c.name ?? out.changes.get(c.id) ?? name.get(c.id)!);
        if (c.text) out.texts.set(c.id, c.text);
        break;
      case "point_move":
        if (name.has(c.id)) out.moves.set(c.id, c.area);
        break;
      case "point_out":
        if (name.has(c.id)) out.outs.add(c.id);
        break;
      case "link": {
        const added = out.adds.find((a) => a.id === c.point);
        if (added) added.on.push(c.on);
        out.links.push({ point: c.point, on: c.on });
        break;
      }
      case "unlink":
        out.unlinks.push({ point: c.point, on: c.on });
        break;
      case "clash":
        out.clashes.push({ a: c.a, b: c.b, why: c.why });
        break;
    }
  }
  const moved = [...out.changes.keys(), ...out.outs];
  const own = new Set(moved);
  out.again = [...new Set(moved.flatMap((id) => reach.by.get(id) ?? []))].filter((id) => !own.has(id));
  const first = new Set(out.again);
  out.further = follow(moved, reach.by).filter((id) => !own.has(id) && !first.has(id));
  return out;
}
