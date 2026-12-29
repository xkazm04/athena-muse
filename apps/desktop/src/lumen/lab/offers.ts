// What she would change, as the panel shows it (ADR 0186): one line for each part, with what stood there before
// where words change, what goes with it, and what became of the parts that were just answered. Pure.

import type { Lab, LabChange, LabOffer, LabOfferPart } from "../../lib/contract";
import { andList } from "../locale/format";
import { isolated, t } from "../locale/t";
import { areaOf, nameOf, pointOf } from "./model";

export type OfferSign = "new" | "changed" | "moved" | "tied" | "out" | "clash" | "order" | "look";
export type OfferDone = "took" | "left" | "gone";

/** The offer the person is answering: its parts as they were, what became of each, and the design each was
 *  answered on, which still names what it took away. `at`: the part they pressed last. */
export interface Offered {
  offer: LabOffer;
  done: Readonly<Record<string, { how: OfferDone; lab: Lab }>>;
  at: string | null;
}
export interface OfferLine {
  part: LabOfferPart;
  done?: OfferDone;
  /** The design it is read on. */
  lab: Lab;
  /** What it stands beside: the areas and points it names without changing them. */
  on: readonly string[];
}

const NAMES = ["id", "area", "point", "on", "a", "b"] as const;
const besides = (part: LabOfferPart): string[] => part.changes.flatMap((c) => NAMES.flatMap((k) => (k in c ? [String((c as unknown as Record<string, unknown>)[k])] : [])));

/** The lines of an offer: the parts that wait, among those answered since the last step. */
export function linesOf(lab: Lab, offered: Offered | null): OfferLine[] {
  const waits = lab.offer?.parts ?? [];
  if (!offered) return waits.map((part) => ({ part, lab, on: besides(part) }));
  const now = new Map(waits.map((p) => [p.id, p]));
  const had = new Set(offered.offer.parts.map((p) => p.id));
  return [...offered.offer.parts, ...waits.filter((p) => !had.has(p.id))].flatMap((was): OfferLine[] => {
    const part = now.get(was.id);
    if (part) return [{ part, lab, on: besides(part) }];
    const done = offered.done[was.id];
    return done ? [{ part: was, done: done.how, lab: done.lab, on: [] }] : [];
  });
}

/** The parts taken with this one, and those that are left with it: what it needs and what needs it, all the way. */
export function needing(parts: readonly LabOfferPart[], id: string): { with: LabOfferPart[]; after: LabOfferPart[] } {
  const by = new Map(parts.map((p) => [p.id, p]));
  const all = (from: string, out = new Set<string>()): Set<string> => {
    for (const n of by.get(from)?.needs ?? []) if (by.has(n) && !out.has(n)) all(n, out.add(n));
    return out;
  };
  const needs = all(id);
  return { with: parts.filter((p) => needs.has(p.id)), after: parts.filter((p) => p.id !== id && all(p.id).has(id)) };
}

/** What became of the parts of `before.offer` by this answer: taken or left with all that goes along, or gone
 *  because they no longer fit what was taken. */
export function answered(had: Offered | null, before: Lab, after: Lab, take: readonly string[], leave: readonly string[]): Offered | null {
  const { offer } = before;
  if (!offer) return had;
  const waits = new Set(after.offer?.parts.map((p) => p.id));
  const took = new Set(take.flatMap((id) => [id, ...needing(offer.parts, id).with.map((p) => p.id)]));
  const left = new Set(leave.flatMap((id) => [id, ...needing(offer.parts, id).after.map((p) => p.id)]));
  const same = had && had.offer.id === offer.id ? had : null;
  const done = { ...same?.done };
  for (const p of offer.parts) if (!waits.has(p.id)) done[p.id] = { how: took.has(p.id) ? "took" : left.has(p.id) ? "left" : "gone", lab: before };
  const parts = same ? [...same.offer.parts, ...offer.parts.filter((p) => !same.offer.parts.some((q) => q.id === p.id))] : offer.parts;
  const last = [...take, ...leave];
  return { offer: { ...offer, parts }, done, at: last[last.length - 1] ?? null };
}

/** What was left by the answer given on this design, by name. */
export const leftNames = (offered: Offered | null, on: Lab): string[] =>
  offered ? offered.offer.parts.filter((p) => offered.done[p.id]?.how === "left" && offered.done[p.id]!.lab === on).map((p) => partDid(on, offered.offer.parts, p).name) : [];

/** One thing said of a part; with `was`, the words that stood there before. */
export interface Says {
  was?: string;
  now: string;
}

const SIGNS: Record<LabChange["do"], OfferSign> = {
  point_add: "new",
  area_add: "new",
  point_change: "changed",
  area_change: "changed",
  point_move: "moved",
  hold: "changed",
  point_out: "out",
  area_out: "out",
  link: "tied",
  unlink: "tied",
  clash: "clash",
  clash_over: "changed",
  order: "order",
  look: "look",
};

/** What taking a part does: a sign, what it is about by name, and what is said of that. `parts`: all of the
 *  offer, since one may name what another brings. */
export function partDid(lab: Lab, parts: readonly LabOfferPart[], part: LabOfferPart): { sign: OfferSign; name: string; says: Says[] } {
  const brought = new Map(parts.flatMap((p) => p.changes.flatMap((c): [string, string][] => (c.do === "point_add" || c.do === "area_add" ? [[c.id, c.name]] : []))));
  const name = (id: string) => nameOf(lab, id) ?? brought.get(id) ?? "";
  const says: Says[] = [];
  const ties: string[] = [];
  const loose: string[] = [];
  const [first] = part.changes;
  const about = first && ("id" in first ? first.id : "point" in first ? first.point : null);
  for (const c of part.changes) {
    // an idea is one part and may be about several things: each is said by its name then
    const of = "id" in c && c.id !== about ? `${isolated(name(c.id))}: ` : "";
    switch (c.do) {
      case "point_add":
        says.push({ now: of + c.text }, { now: t("lab.offer.in", { area: name(c.area) }) });
        break;
      case "area_add":
        says.push({ now: of + c.about });
        break;
      case "point_change":
      case "area_change": {
        const row = pointOf(lab, c.id) ?? areaOf(lab, c.id);
        const was = row as unknown as Record<string, string> | undefined;
        for (const k of ["name", "text", "about"] as const) {
          const now = (c as unknown as Record<string, string | undefined>)[k];
          if (now && now !== was?.[k]) says.push(was?.[k] ? { was: was[k], now: of + now } : { now: of + now });
        }
        break;
      }
      case "point_move":
        says.push({ now: of + t("lab.offer.to", { area: name(c.area) }) });
        break;
      case "point_out":
      case "area_out":
        says.push({ now: of + c.why });
        break;
      case "link":
        ties.push(name(c.on));
        break;
      case "unlink":
        loose.push(name(c.on));
        break;
      case "clash":
      case "clash_over":
        says.push({ now: c.why });
        break;
      case "order":
        says.push({ now: c.sentence.map((p) => p.words).join(" ") });
        break;
      case "look":
        says.push({ now: c.words });
        break;
    }
  }
  if (ties.length) says.push({ now: t("lab.offer.on", { names: andList(ties.map(isolated)) }) });
  if (loose.length) says.push({ now: t("lab.offer.off", { names: andList(loose.map(isolated)) }) });
  const sign = first ? SIGNS[first.do] : "changed";
  const title = part.idea
    ? name(part.idea)
    : first?.do === "clash"
      ? andList([name(first.a), name(first.b)].map(isolated))
      : first?.do === "order"
        ? t("lab.offer.order.name")
        : first?.do === "look"
          ? t("lab.offer.look.name")
          : name(about ?? "");
  return { sign, name: title, says: says.filter((s) => s.now) };
}
