// What one Settings item hands the stage. Each item is a hook (`useEngineItem()`, ...) that reads its
// part of the daemon and answers an ItemDef; the stage lays them out as panels (L0 a glance, L1 the
// controls with an explanatory column). Every string is already in the reader's language.

import type { ReactNode } from "react";
import type { PanelState } from "../shell/types";

/** The items, in the order a person wants them resolved. The old `#settings/<item>` names are kept. */
export const ITEMS = ["engine", "spend", "look", "manner", "voice", "accounts", "links", "devices", "people", "lab", "costs", "data", "version"] as const;
export type Item = (typeof ITEMS)[number];

export function isItem(name: string | null | undefined): name is Item {
  return typeof name === "string" && (ITEMS as readonly string[]).includes(name);
}

/**
 * Four words for where an item stands. `unknown` is the one a boolean could not say: the daemon has not
 * answered, which is not the same fact as nothing being set.
 */
export type Standing = "done" | "todo" | "missing" | "unknown";

export interface ItemDef {
  id: Item;
  title: string;
  /** One line beside the title at L0; it steps aside when it would be cut. */
  sub?: string;
  /** The head's question while the item has the stage (L1). */
  question: string;
  /** Columns of 12 at L0. */
  span: number;
  /** loading: not read yet; error: could not be read (with retry); empty: read, nothing there; ready. */
  state: PanelState;
  problem?: string;
  retry?: () => void;
  empty?: string;
  /** Where it stands, shown as a small chip at L0; omitted for an item with no standing (the look). */
  standing?: Standing;
  /** The chip's word when it is not the standing's own. */
  word?: string;
  /** L0: one figure and a line. */
  glance: ReactNode;
  /** L1: the controls. */
  detail: () => ReactNode;
  /** L1's column: what it does, where it is kept, what follows from it. */
  about?: () => ReactNode;
  /** A small mono tag on the header's end (a source, "est."). */
  tag?: string;
}
