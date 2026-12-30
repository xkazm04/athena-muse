// Going through what waits for the person, one after the other, on the map: what to look at again, what does not go
// together, her drafts, what is tied to nothing. The line under the design begins it. Here is what comes next and why one is there; what a stop
// looks like is Note.tsx. Everything but the store is pure.

import { create } from "zustand";
import type { Lab } from "../../../lib/contract";
import { andList } from "../../locale/format";
import { isolated, t, type MessageKey } from "../../locale/t";
import { mid } from "../../canvas/camera";
import type { Box, Spot } from "../../canvas/types";
import { calledOf, pointOf } from "../model";
import { NOT_READ, type Again } from "../views/again";
import { openOnes, waitsFor, type ListOf } from "../views/names";
import { reachOf } from "../views/reach";

export type WalkOf = "open" | "again" | "clash" | "drafts" | "loose" | "ideas";
export interface Walking {
  which: WalkOf | null;
  /** Counted up with every beginning: pressing the count again begins anew. */
  nth: number;
  /** Opens the list; set by the canvas that is there. */
  list: ((which: ListOf) => void) | null;
  /** Opens the card of one on the canvas that is there, out of this list, to which Back leads; false where it does not stand. */
  card: ((id: string, out: ListOf) => boolean) | null;
  /** Passes the one that is there and goes on to the next; null while nothing is gone through. */
  pass: (() => void) | null;
  /** Goes to where one stands, and lights it. */
  see: ((id: string) => void) | null;
}
export const useWalking = create<Walking>()(() => ({ which: null, nth: 0, list: null, card: null, pass: null, see: null }));

/** What the line under the design calls on the canvas: a walk, or the list for what has no walk. False when no canvas is
 *  there to walk on. */
export function walk(which: ListOf): void | false {
  const { list, nth } = useWalking.getState();
  if (!list) return false;
  if (typeof which === "string") useWalking.setState({ which, nth: nth + 1 });
  else list(which);
}
export const endWalk = (): void => useWalking.setState({ which: null });

export interface Stop {
  id: string;
  /** The points it is about: one, or both sides of a clash. */
  points: readonly string[];
  /** What it rests on that changed, or why the two do not fit. */
  about: readonly string[];
  why: string;
}

/** Everything that waits, in the order of the design; null while it is not known yet. */
export function stopsOf(which: WalkOf, lab: Lab, again: Again): Stop[] | null {
  switch (which) {
    case "again":
      return again === NOT_READ ? null : lab.points.filter((p) => again.has(p.id)).map((p) => ({ id: p.id, points: [p.id], about: again.get(p.id)!, why: "" }));
    case "clash":
      return lab.clashes.map((c) => ({ id: c.id, points: [c.a, c.b], about: [], why: c.why }));
    case "drafts":
      return lab.points.filter((p) => p.state === "draft").map((p) => ({ id: p.id, points: [p.id], about: [], why: "" }));
    case "open":
      // in this order, wherever they stand: what most waits for comes first
      return openOnes(lab).map((id) => ({ id, points: [id], about: waitsFor(lab, id), why: "" }));
    case "ideas":
      return lab.ideas.filter((i) => i.state === "open").map((i) => ({ id: i.id, points: [i.id], about: [], why: "" }));
    case "loose": {
      const { alone } = reachOf(lab);
      return lab.points.filter((p) => alone.has(p.id)).map((p) => ({ id: p.id, points: [p.id], about: [], why: "" }));
    }
  }
}

/** The next one: first what the person's last step brought about, then the nearest to where one is. `boxOf`: where it
 *  stands, or the last of its branch that is not folded away. */
export function nextOf(stops: readonly Stop[], passed: ReadonlySet<string>, from: Spot, boxOf: (id: string) => Box | undefined, caused: ReadonlySet<string>): Stop | null {
  const far = (s: Stop) => {
    const box = boxOf(s.points[0]!);
    return box ? Math.hypot(mid(box).x - from.x, mid(box).y - from.y) : Infinity;
  };
  const rank = (s: Stop) => ([...s.about, ...s.points].some((id) => caused.has(id)) ? 0 : 1);
  return stops.filter((s) => !passed.has(s.id)).sort((a, b) => rank(a) - rank(b) || far(a) - far(b))[0] ?? null;
}

const names = (lab: Lab, ids: readonly string[]) => ids.flatMap((id) => calledOf(lab, id) ?? []);
const listed = (all: readonly string[]) => andList(all.map((n) => `“${isolated(n)}”`));
/** So many of what waits are named before the rest is counted. */
const NAMED = 3;
/** Why one is here, as sentences. */
export function whyOf(which: WalkOf, stop: Pick<Stop, "about" | "why">, lab: Lab): string[] {
  if (which === "clash") return stop.why ? [stop.why] : [];
  if (which === "drafts" || which === "ideas") return [];
  if (which === "open") {
    const all = names(lab, stop.about);
    return all.length ? [t(all.length > NAMED ? "lab.says.walk.open.many" : "lab.says.walk.open.why", { n: all.length - (all.length > NAMED ? NAMED : 0), names: listed(all.slice(0, NAMED)) })] : [];
  }
  if (which === "loose") return [t("lab.says.walk.loose.why")];
  const gone = names(lab, stop.about.filter((id) => !pointOf(lab, id)));
  const changed = names(lab, stop.about.filter((id) => pointOf(lab, id)));
  return [...(gone.length ? [t("lab.says.walk.gone", { n: gone.length, names: listed(gone) })] : []), ...(changed.length ? [t("lab.says.walk.changed", { n: changed.length, names: listed(changed) })] : [])];
}
export const HEAD: Record<WalkOf, MessageKey> = { open: "lab.says.walk.open", again: "lab.says.walk.again", clash: "lab.says.walk.clash", drafts: "lab.says.walk.draft", loose: "lab.says.walk.loose", ideas: "lab.says.walk.idea" };
export const DONE: Record<WalkOf, MessageKey> = { open: "lab.says.walk.done.open", again: "lab.says.walk.done.again", clash: "lab.says.walk.done.clash", drafts: "lab.says.walk.done.drafts", loose: "lab.says.walk.done.loose", ideas: "lab.says.walk.done.ideas" };
