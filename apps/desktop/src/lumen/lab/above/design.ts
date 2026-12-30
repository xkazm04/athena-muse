// What the view from above draws: every place of a design at once, what hangs on what, and what one new thing would
// touch. Pure data, made from a lab; a view gets nothing else.

import type { Lab } from "../../../lib/contract";
import type { ReactNode, Ref } from "react";
import type { Insets } from "../../canvas/types";
import { HEART, treeOf } from "../mind/tree";

/** Something said of a place: what waits for the person, what does not go together, what helps; `soft` is only pointed out. */
export type Tone = "you" | "bad" | "cool" | "soft";
export interface Lit {
  id: string;
  tone?: Tone;
}

/** kept: decided. draft: proposed, nobody confirmed it. open: only the person can decide it. empty: its neighbours
 *  have one of these and it has not, nobody wrote it. */
export type AboveState = "kept" | "draft" | "open" | "empty";

export interface AbovePlace {
  id: string;
  /** What it is a part of; null for the middle. */
  up: string | null;
  name: string;
  text: string;
  state: AboveState;
}
/** `from` rests on `to`: when `to` changes, `from` has to be looked at. */
export interface AboveTie {
  from: string;
  to: string;
  why?: string;
}
export interface AboveDesign {
  id: string;
  /** Every place after the one it is a part of. The first is the middle, those right under it are the areas. */
  places: readonly AbovePlace[];
  ties: readonly AboveTie[];
  /** An area's hue, 0 to 360: it tells areas apart and means nothing. */
  hues: Readonly<Record<string, number>>;
}

/** changes: it has to be made anew or added to. clash: both cannot stand as they are. again: it may still hold,
 *  somebody has to look. helps: the new thing makes it better or cheaper. */
export type ImpactHow = "clash" | "changes" | "again" | "helps";
export interface ImpactHit {
  id: string;
  how: ImpactHow;
  why: string;
}
/** What Athena found when the person brought something new: nothing of it is part of the design yet. */
export interface Impact {
  id: string;
  /** The person's own words. */
  said: string;
  /** What it comes to, in her words. */
  says: string;
  /** What only the person can answer before it is taken in. */
  ask?: string;
  hits: readonly ImpactHit[];
  /** Places that would be new, each under one that stands or under a new one before it. */
  added: readonly AbovePlace[];
}

/** One kind of what something new touches, or what it adds. */
export type Lane = ImpactHow | "new";
/** The view, moved without a hand on it: by Athena while she speaks, or by the person's words. What is reached is named. */
export interface AboveHands {
  /** One is flown to, and read where the new thing touches it; several are seen together; none: all of the tree. */
  show: (ids: readonly string[], near: boolean) => void;
  zoom: (by: number) => void;
  /** Part of the window to a side: -1 is left or up; false while all of it is in sight. */
  move: (x: number, y: number) => boolean;
  /** Where one was before the last of these; false where that was nowhere else. */
  back: () => boolean;
  /** The first of a kind; without one, the first of what matters most. Null where there is none. */
  through: (lane?: Lane) => string | null;
  /** The next one of its kind, or the one before it; null past its end. */
  next: (by: 1 | -1) => string | null;
  /** The one that is read is left out of the new thing, or put back; null while none is read. */
  leaveOut: (out: boolean) => string | null;
  /** Away from the one that is read, to all of the tree; false while none is. */
  away: () => boolean;
  /** What is left out so far. */
  without: () => readonly string[];
}

export interface AboveProps {
  design: AboveDesign;
  /** Where the person stands on the map: they came from there. */
  at: string;
  /** What she found, or null while nothing new is on the table. */
  impact: Impact | null;
  /** Lit without an impact: what she speaks of, or a decision with all that waits for it. */
  lit: readonly Lit[];
  /** Px at each side of the window where something else lies: the lab's line, the field one talks in, her panel. */
  insets: Insets;
  /** Opens the map at this place and leaves the view. */
  onGo: (id: string) => void;
  /** Puts these places into the app's own field, to say something about them. */
  onAbout: (ids: readonly string[]) => void;
  /** Her question is answered in the app's own field. */
  onAnswer: () => void;
  /** Takes the new thing in, whole or without some of its hits and new places; or leaves it. */
  onTake: (without: readonly string[]) => void;
  onLeave: () => void;
  hands?: Ref<AboveHands>;
  /** The person's own hand moved it. */
  onHand?: () => void;
  /** What is said at the corner while nothing new is on the table. */
  children?: ReactNode;
}

/** The design as it would be with the new places, each under the one it would hang on. */
export function withAdded(design: AboveDesign, added: readonly AbovePlace[]): AboveDesign {
  if (!added.length) return design;
  const under = new Map<string, AbovePlace[]>();
  for (const p of added) under.set(p.up!, [...(under.get(p.up!) ?? []), p]);
  const ends = new Map<string, number>();
  // after the last of all that hangs on the same place
  const open: string[] = [];
  const up = new Map(design.places.map((p) => [p.id, p.up]));
  design.places.forEach((p, i) => {
    while (open.length && open[open.length - 1] !== p.up) open.pop();
    open.push(p.id);
    for (const id of open) ends.set(id, i);
  });
  const after = new Map<number, AbovePlace[]>();
  const row = (id: string): AbovePlace[] => (under.get(id) ?? []).flatMap((p) => [p, ...row(p.id)]);
  for (const id of [...under.keys()].filter((id) => up.has(id)).sort((a, b) => ends.get(b)! - ends.get(a)!)) after.set(ends.get(id)!, [...(after.get(ends.get(id)!) ?? []), ...row(id)]);
  return { ...design, places: design.places.flatMap((p, i) => [p, ...(after.get(i) ?? [])]) };
}

/** A lab as the view from above sees it. Each row stands in the order it was written, so that a tie more moves nothing;
 *  things made alike keep the order of their parts, and what nobody wrote stands where it belongs. */
export function aboveOf(lab: Lab): AboveDesign {
  const tree = treeOf(lab);
  const nth = new Map(lab.points.map((p, i) => [p.id, i]));
  const each = new Set([...lab.areas, ...lab.points].filter((x) => x.each?.length).map((x) => x.id));
  const places: AbovePlace[] = [];
  const put = (id: string, up: string | null) => {
    const twig = tree.twigs.get(id);
    // an idea is no part of the design until somebody takes it
    if (!twig || twig.kind === "idea" || twig.kind === "ask") return;
    places.push({ id, up, name: twig.name, text: twig.text, state: twig.empty ? "empty" : twig.open ? "open" : twig.draft ? "draft" : "kept" });
    const alike = up !== null && each.has(up);
    const kids = alike || twig.kind === "heart" ? twig.kids : [...twig.kids].sort((a, b) => (nth.get(a) ?? Infinity) - (nth.get(b) ?? Infinity) || 0);
    for (const k of kids) put(k, id);
  };
  put(HEART, null);
  return { id: lab.space_id, places, ties: tree.ties.map(({ from, to, why }) => ({ from, to, why })), hues: Object.fromEntries(tree.areas.map((id) => [id, tree.twigs.get(id)!.hue])) };
}
