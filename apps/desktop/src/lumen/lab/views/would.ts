// What a list of changes would do to a design, before it is done: an option of a question, an idea or a way out
// of a clash carries such a list, so a view can show where it would land and what it would reach. Pure; the
// daemon still checks every change when it is made (`lab/changes.py`).

import type { Lab, LabArea, LabChange, LabPoint } from "../../../lib/contract";
import { follow, type Reach } from "./reach";

export interface WouldAdd {
  id: string;
  name: string;
  text: string;
  area: string;
  /** The point it would be a part of. */
  under?: string;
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
  /** Why each of those goes. */
  whys: Map<string, string>;
  /** The area each point would move to. */
  moves: Map<string, string>;
  /** What each of those would be a part of there; null: right in the area. */
  unders: Map<string, string | null>;
  links: { point: string; on: string }[];
  unlinks: { point: string; on: string }[];
  /** Two points that would no longer fit each other. */
  clashes: { a: string; b: string; why: string }[];
  /** What rests directly on something it would change or take out: each would need another look. */
  again: string[];
  /** What rests on those in turn: reached only if one of them has to change. */
  further: string[];
  /** What it would do that has no place on the ground: the areas put in order, or told of anew, or how it looks. */
  also: ReadonlySet<"order" | "look" | "about">;
  /** The list is empty: the design stays as it is. */
  none: boolean;
}

/** The names of what a list would add are its own: where the design has something under the same one already, what comes
 *  gets another, in every change after it, as the daemon will do. Several lists that belong together share theirs. */
export function apart(lab: Lab, lists: readonly (readonly LabChange[])[]): LabChange[][] {
  const taken = new Set([...lab.areas, ...lab.points, ...lab.ideas, ...lab.out].map((x) => x.id));
  const own = new Map<string, string>();
  return lists.map((list) =>
    list.map((c) => {
      if ((c.do === "area_add" || c.do === "point_add") && taken.has(c.id)) own.set(c.id, `${c.id}~new`);
      if (!own.size) return c;
      return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, (NAMES as readonly string[]).includes(k) && typeof v === "string" ? (own.get(v) ?? v) : v])) as LabChange;
    }),
  );
}
const NAMES = ["id", "area", "under", "beside", "point", "on", "a", "b"] as const;

export function wouldOf(lab: Lab, reach: Reach, given: readonly LabChange[]): Would {
  const changes = apart(lab, [given])[0]!;
  const out: Would = { areas: [], adds: [], changes: new Map(), texts: new Map(), outs: new Set(), whys: new Map(), moves: new Map(), unders: new Map(), links: [], unlinks: [], clashes: [], again: [], further: [], also: new Set(changes.flatMap((c) => (c.do === "order" || c.do === "look" ? [c.do] : c.do === "area_change" ? ["about" as const] : []))), none: !changes.length };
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
        out.adds.push({ id: c.id, name: c.name, text: c.text, area: c.area, ...(c.under ? { under: c.under } : {}), on: [], ...(c.group ? { group: c.group } : {}) });
        break;
      case "point_change":
        if (!name.has(c.id)) break;
        out.changes.set(c.id, c.name ?? out.changes.get(c.id) ?? name.get(c.id)!);
        if (c.text) out.texts.set(c.id, c.text);
        break;
      case "point_move":
        if (!name.has(c.id)) break;
        out.moves.set(c.id, c.area);
        out.unders.set(c.id, c.under ?? null);
        break;
      case "point_out":
        if (!name.has(c.id)) break;
        out.outs.add(c.id);
        // its parts go with it
        for (const id of out.outs) for (const p of lab.points) if (p.under === id) out.outs.add(p.id);
        if (c.why) out.whys.set(c.id, c.why);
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

/** What would come wears amber, not a colour of its own: it gets one when it is there. */
const NO_HUE = 205;
/** The design as it would be. */
export function wouldBe(lab: Lab, would: Would): Lab {
  const areas: LabArea[] = [...lab.areas, ...would.areas.map((a) => ({ id: a.id, name: a.name, about: "", state: "kept" as const, hue: NO_HUE }))];
  const here = new Set(areas.map((a) => a.id));
  const loose = new Set(would.unlinks.map((l) => `${l.point}>${l.on}`));
  const points: LabPoint[] = [
    ...lab.points.filter((p) => !would.outs.has(p.id)).map((p) => ({ ...p, name: would.changes.get(p.id) ?? p.name, text: would.texts.get(p.id) ?? p.text, area: would.moves.get(p.id) ?? p.area, ...(would.unders.has(p.id) ? { under: would.unders.get(p.id) ?? undefined } : {}) })),
    ...would.adds.filter((a) => here.has(a.area)).map((a) => ({ id: a.id, area: a.area, name: a.name, text: a.text, ...(a.under ? { under: a.under } : {}), state: "kept" as const, origin: "athena" as const, at_rev: lab.rev })),
  ];
  return { ...lab, areas, points, links: [...lab.links.filter((l) => !loose.has(`${l.point}>${l.on}`)), ...would.links.map((l) => ({ ...l, why: "" }))] };
}
