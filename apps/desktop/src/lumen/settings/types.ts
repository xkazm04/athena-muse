// What one Settings item hands the page. Each item is a hook (`useEngineItem()`, ...) that reads its part of the daemon
// and answers an ItemDef; the page (settings/ask) takes it apart into single controls. Every string is already in the
// reader's language.

import type { ReactNode } from "react";
import type { PanelState } from "../shell/types";

/** The names `#settings/<item>` is opened by, from everywhere in the app. */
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
  /** loading: not read yet; error: could not be read (with retry); empty: read, nothing there; ready. */
  state: PanelState;
  problem?: string;
  retry?: () => void;
  /** Where it stands; omitted for an item with no standing (the look). */
  standing?: Standing;
  /** What is said of it, when it is not the standing's own word. */
  word?: string;
  /** The whole of its controls, for an item that is one thing to change. */
  detail?: () => ReactNode;
  /** What it does, where it is kept, what follows from it. */
  about?: () => ReactNode;
  // What the panels of the page before were drawn from. Only the items that Devices and Monitoring took over still fill
  // these (devices/item.tsx, spend.tsx, costs.tsx); they go with them.
  sub?: string;
  question?: string;
  span?: number;
  empty?: string;
  glance?: ReactNode;
  tag?: string;
}
