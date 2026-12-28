// What waits on the map, by the lists the numbers open, and how two decisions are tied. Pure.

import type { Lab } from "../../../lib/contract";
import type { Again } from "./again";
import { KINDS, type Kind } from "./mapMiddle";
import { rowsOf, type ListOf } from "./names";
import type { Reach } from "./reach";

/** The list behind each number. */
export const LISTS: Record<Kind, Exclude<ListOf, object>> = { clash: "clash", again: "again", draft: "drafts", idea: "ideas", alone: "loose" };

/** What stands behind each number, the same that its list shows; `at`: only what is in that area. */
export function waitingOf(lab: Lab, reach: Reach, again: Again, at = ""): Record<Kind, string[]> {
  const of = (kind: Kind) => rowsOf(lab, reach, again, LISTS[kind]).filter((r) => !at || r.area?.id === at).flatMap((r) => r.rows.map((x) => x.id));
  return Object.fromEntries(KINDS.map((k) => [k, of(k)])) as Record<Kind, string[]>;
}

export const tiesOf = (reach: Reach, id: string) => ({ on: reach.on.get(id) ?? [], by: reach.by.get(id) ?? [] });

/** How two decisions are tied, and why; null when they are not. */
export function tieBetween(lab: Lab, id: string, other: string): { id: string; how: "on" | "by" | "clash"; why: string } | null {
  const clash = lab.clashes.find((c) => (c.a === id && c.b === other) || (c.b === id && c.a === other));
  if (clash) return { id: other, how: "clash", why: clash.why };
  const link = lab.links.find((l) => (l.point === id && l.on === other) || (l.on === id && l.point === other));
  return link ? { id: other, how: link.point === id ? "on" : "by", why: link.why } : null;
}
