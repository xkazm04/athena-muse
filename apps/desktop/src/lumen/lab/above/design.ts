// What the view from above draws: every place of a design at once, what hangs on what, and what one new thing would
// touch. Pure data, made from a lab; a view gets nothing else.

import type { Lab } from "../../../lib/contract";
import { HEART, treeOf } from "../mind/tree";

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

export interface AboveProps {
  design: AboveDesign;
  /** Where the person stands on the map: they came from there and go back there. */
  at: string;
  /** What she found, or null while nothing new is on the table. */
  impact: Impact | null;
  /** Places she speaks of right now, in the order she names them; they change while she speaks. */
  spoken: readonly string[];
  /** Opens the map at this place and leaves the view. */
  onGo: (id: string) => void;
  /** The person says something, about these places when any are given. Her answer comes as `impact` or `spoken`. */
  onSay: (words: string, about: readonly string[]) => void;
  /** Takes the new thing in, whole or without some of its hits and new places; or leaves it. */
  onTake: (without: readonly string[]) => void;
  onLeave: () => void;
  /** Back to the map. */
  onClose: () => void;
}

/** A lab as the view from above sees it. */
export function aboveOf(lab: Lab): AboveDesign {
  const tree = treeOf(lab);
  const places: AbovePlace[] = [];
  const put = (id: string, up: string | null) => {
    const t = tree.twigs.get(id);
    if (!t) return;
    places.push({ id, up, name: t.name, text: t.text, state: t.draft ? "draft" : "kept" });
    for (const k of t.kids) put(k, id);
  };
  put(HEART, null);
  return { id: lab.space_id, places, ties: tree.ties.map(({ from, to, why }) => ({ from, to, why })), hues: Object.fromEntries(tree.areas.map((id) => [id, tree.twigs.get(id)!.hue])) };
}
