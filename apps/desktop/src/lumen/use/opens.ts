// A project opened at one record of its page from outside of it (ADR 0188). The service is asked first whether the page
// still holds it, so that a press on something that is gone says so instead of leading nowhere.

import { create } from "zustand";
import * as api from "../../lib/api";
import { useMain } from "../../main/store";

/** The last press of this kind: each is a new object, and its page goes there once. */
export const useOpens = create<{ space: string; opens?: { to: string } }>()(() => ({ space: "" }));

let asked = 0;

/** `ref`: "kind:key", as the service named it; "" opens the page at its beginning. */
export function openAt(space: string, ref: string): void {
  const mine = ++asked;
  useOpens.setState({ space, opens: undefined });
  useMain.getState().navigate({ view: "lumen", id: space, phase: "use" });
  if (!ref) return;
  // could not be asked: the page is open all the same
  void api.isOnPage(space, ref).then(
    (there) => mine === asked && useOpens.setState({ space, opens: { to: there ? `record:${ref}` : "" } }),
    () => undefined,
  );
}
