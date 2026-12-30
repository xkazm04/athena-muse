// A place of a design as a design of its own: it stands in the middle, what is right under it are the branches, and so on
// down. The map draws it as it draws any design, and what is done there is put back into the words of the whole one. Pure.

import type { Lab, LabArea, LabChange, LabLink, LabPoint } from "../../../lib/contract";
import { treeOf } from "./tree";

export interface Inside {
  id: string;
  /** What the map draws. */
  lab: Lab;
  /** From the area down to it, itself last. */
  way: readonly { id: string; name: string }[];
  /** Tied to something in here, and standing somewhere else. */
  ties: readonly LabLink[];
}

/** The points it is a part of, the nearest first, and its area last. */
export function upOf(lab: Pick<Lab, "points">, id: string): string[] {
  const points = new Map(lab.points.map((p) => [p.id, p]));
  const out: string[] = [];
  for (let at = points.get(id); at; at = at.under ? points.get(at.under) : undefined) {
    const up = at.under ?? at.area;
    if (out.includes(up)) break;
    out.push(up);
  }
  return out;
}

export const kidsOf = (lab: Pick<Lab, "points">, id: string): LabPoint[] => lab.points.filter((p) => (p.under ?? p.area) === id);

/** Null when there is no such place any more, or nothing in it. */
export function insideOf(lab: Lab, id: string): Inside | null {
  const area = lab.areas.find((a) => a.id === id);
  const point = lab.points.find((p) => p.id === id);
  const middle = area ?? point;
  if (!middle) return null;
  const kids = new Map<string, LabPoint[]>();
  for (const p of lab.points) kids.set(p.under ?? p.area, [...(kids.get(p.under ?? p.area) ?? []), p]);
  const hue = area?.hue ?? lab.areas.find((a) => a.id === point!.area)?.hue ?? 0;
  const areas: LabArea[] = [];
  const points: LabPoint[] = [];
  for (const branch of kids.get(id) ?? []) {
    areas.push({ id: branch.id, name: branch.name, about: branch.text, state: branch.state === "draft" ? "draft" : "kept", hue, ...(branch.each ? { each: branch.each } : {}) });
    const go = (up: string): void => {
      for (const p of kids.get(up) ?? []) {
        const { under, ...bare } = p;
        points.push({ ...bare, area: branch.id, ...(under && under !== branch.id ? { under } : {}) });
        go(p.id);
      }
    };
    go(branch.id);
  }
  const here = new Set([...areas, ...points].map((x) => x.id));
  const both = (a: string, b: string) => here.has(a) && here.has(b);
  const way = [...upOf(lab, id).reverse(), id].flatMap((k) => {
    const name = lab.areas.find((a) => a.id === k)?.name ?? lab.points.find((p) => p.id === k)?.name;
    return name ? [{ id: k, name }] : [];
  });
  return {
    id,
    way,
    ties: lab.links.filter((l) => here.has(l.point) !== here.has(l.on)),
    lab: {
      ...lab,
      name: middle.name,
      sentence: area ? area.about : point!.text,
      areas,
      points,
      links: lab.links.filter((l) => both(l.point, l.on)),
      clashes: lab.clashes.filter((c) => both(c.a, c.b)),
      ideas: [],
      next: lab.next.filter((w) => here.has(w.id)),
      lacks: lab.lacks.filter((x) => here.has(x.id)),
      order: undefined,
    },
  };
}

/** Changes of the whole design as they read in here; what is about other places is left out. */
export function inward(inside: Inside, changes: readonly LabChange[]): LabChange[] {
  const branches = new Set(inside.lab.areas.map((a) => a.id));
  const area = new Map(inside.lab.points.map((p) => [p.id, p.area]));
  const branchOf = (id: string) => (branches.has(id) ? id : area.get(id));
  return changes.flatMap((c): LabChange[] => {
    switch (c.do) {
      case "point_add": {
        const up = c.under ?? c.area;
        if (up === inside.id) {
          branches.add(c.id);
          return [{ do: "area_add", id: c.id, name: c.name, about: c.text }];
        }
        const at = branchOf(up);
        if (!at) return [];
        area.set(c.id, at);
        return [{ ...c, area: at, under: branches.has(up) ? undefined : up }];
      }
      case "point_change":
        return !branches.has(c.id) ? (area.has(c.id) ? [c] : []) : [{ do: "area_change", id: c.id, ...(c.name ? { name: c.name } : {}), ...(c.text ? { about: c.text } : {}) }];
      case "point_out":
        return branches.has(c.id) ? [{ do: "area_out", id: c.id, why: c.why }] : area.has(c.id) ? [c] : [];
      case "link":
      case "unlink":
        return area.has(c.point) && area.has(c.on) ? [c] : [];
      case "clash":
        return area.has(c.a) && area.has(c.b) ? [c] : [];
      default:
        return [];
    }
  });
}

/** Steps from what stands in the middle down to it; null when it is not in there. */
function deepIn(lab: Lab, middle: string | null, id: string): number | null {
  if (id === middle) return 0;
  const way = upOf(lab, id);
  if (middle === null) return way.length + 1;
  const n = way.indexOf(middle);
  return n < 0 ? null : n + 1;
}
/** How far from the middle one still reads a place without losing the way to it. */
const NEAR = 3;

/** Which place has to stand in the middle to see all of these; the one that does when they can be seen from there. */
export function seatOf(lab: Lab, ids: readonly string[], now: string | null): string | null {
  const here = ids.filter((id) => lab.points.some((p) => p.id === id) || lab.areas.some((a) => a.id === id));
  // a question or an idea stands on the whole map
  if (!here.length) return ids.length ? null : now;
  const seen = (middle: string | null) => here.every((id) => (deepIn(lab, middle, id) ?? Infinity) <= NEAR);
  if (seen(now)) return now;
  if (seen(null)) return null;
  const ways = here.map((id) => [id, ...upOf(lab, id)]);
  const common = ways[0]!.find((k) => ways.every((w) => w.includes(k)));
  if (!common) return null;
  // with what is around it, but never so far out that it is lost
  const up = [common, ...upOf(lab, common)];
  const fits = up.filter((k) => kidsOf(lab, k).length && seen(k));
  return fits[Math.min(1, fits.length - 1)] ?? up.find((k) => kidsOf(lab, k).length) ?? null;
}

/** What is added under a point keeps the map as it is: where that one hung there only for what it rests on, it is a part of it
 *  from now on, and so on upwards. */
export function standsAt(lab: Lab, id: string): LabChange[] {
  const { twigs } = treeOf(lab);
  const points = new Map(lab.points.map((p) => [p.id, p]));
  const out: LabChange[] = [];
  for (let at = points.get(id); at; at = points.get(twigs.get(at.id)?.up ?? "")) {
    const up = twigs.get(at.id)?.up;
    if (!at.under && up && points.has(up)) out.unshift({ do: "point_move", id: at.id, area: at.area, under: up });
  }
  return out;
}
