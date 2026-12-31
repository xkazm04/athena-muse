// What her small window asks the main one to open (ADR 0225): something that waits, at its own door, their talk
// outside any project, or an item of Settings. The shell hands it over as an event (`src-tauri/src/small.rs`). It is only an address: nothing is
// answered and nothing is signed by it.

import { useEffect } from "react";
import type { HomeWait } from "../../lib/contract";
import type { OpenInMain } from "../../lib/windows";
import { useMain } from "../../main/store";
import { openPlace, openThing, placesOf, type Thing } from "../home/model";
import { useNeeds } from "../needs/store";
import { type Item, ITEMS } from "../settings/types";
import { openSheet } from "./state";
import { useHere } from "./words";

const EVENT = "athena:open";
const SIGNED: ReadonlySet<string> = new Set(["draft", "card", "unknown"]);

/** What an event names, or null when it is nothing of the kind. */
export function askedIn(detail: unknown): OpenInMain | null {
  try {
    const { thing, talk, settings } = JSON.parse(String(detail)) as { thing?: Record<string, unknown>; talk?: unknown; settings?: unknown };
    if (talk === true) return { talk };
    if (ITEMS.some((item) => item === settings)) return { settings: settings as Item };
    const { kind, space_id, ref } = thing ?? {};
    return typeof kind === "string" && typeof space_id === "string" && typeof ref === "string" ? { thing: { kind, space_id, ref } } : null;
  } catch {
    return null;
  }
}

export function openAsked(what: OpenInMain): void {
  const { navigate, route } = useMain.getState();
  if ("settings" in what) return navigate({ view: "settings", item: what.settings as Item });
  // before the two of them met there is no talk: the meeting stands there already
  if ("talk" in what) return route.view === "meet" ? undefined : openPlace(null, true);
  const { kind, space_id, ref } = what.thing;
  if (SIGNED.has(kind)) return openCard(space_id, ref);
  const where = placesOf(useMain.getState().spaces, useNeeds.getState().needs).get(space_id) ?? null;
  openThing({ kind: kind as HomeWait["kind"], space_id, ref, title: "", key: "", where, from: null, day: null } as Thing);
}

/** Where everything is signed, at this card. On the page of another project it would not be listed, so the way there is
 *  over Home, and the sheet opens once that page stands: leaving a project closes the sheet. */
function openCard(space: string, id: string): void {
  void useMain.getState().loadCards();
  const { id: here } = useHere.getState();
  const { route, navigate } = useMain.getState();
  if (route.view !== "meet" && (here === null || here === space)) return openSheet(id);
  if (here === null) {
    navigate({ view: "home" });
    return openSheet(id);
  }
  const off = useHere.subscribe(() => {
    off();
    setTimeout(() => openSheet(id), 0);
  });
  navigate({ view: "home" });
}

/** What came before there was a page to open it on: the last one. */
let early: OpenInMain | null = null;

/** Listens from the first moment, and opens it once the window is `up`. */
export function useAsked(up: boolean): void {
  useEffect(() => {
    const asked = (e: Event) => {
      const what = askedIn((e as CustomEvent<unknown>).detail);
      if (!what) return;
      if (up) openAsked(what);
      else early = what;
    };
    window.addEventListener(EVENT, asked);
    if (up && early) openAsked(early);
    if (up) early = null;
    return () => window.removeEventListener(EVENT, asked);
  }, [up]);
}
