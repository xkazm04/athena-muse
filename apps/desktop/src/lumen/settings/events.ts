// What Settings follows on `/events` while it is on the stage. The settings view itself is the main store's
// (`settings` and `engine` events reload it); these are the items' own reads. An event that carries the new
// state is put as it is; one that only says something changed reads again.

import type { AppEvent } from "../../lib/contract";
import { useConnections } from "./accounts";
import { useLedger } from "./costs";
import { useLinks } from "./links";
import { reloadPeople } from "./people/item";
import { useSpend } from "./spend";
import { useVoiceStatus } from "./voice";

/** Reads again only what was read before: an item never opened is read when it is. */
function reread(store: { getState: () => { state: string; load: () => Promise<void> } }) {
  if (store.getState().state !== "idle") void store.getState().load();
}

export function onSettingsEvent(e: AppEvent): void {
  switch (e.type) {
    case "voice":
      if (e.voice) useVoiceStatus.getState().put(e.voice);
      else reread(useVoiceStatus);
      return;
    case "links":
      reread(useLinks);
      return;
    case "spend_changed":
      reread(useSpend);
      reread(useLedger);
      return;
    case "turn_done":
      reread(useLedger);
      reread(useSpend);
      return;
    case "settings":
      // A key saved or removed, or local-only switched, changes what an account or a voice can do.
      reread(useConnections);
      reread(useVoiceStatus);
      return;
    case "card_filed":
    case "card_resolved":
      // a person let in, or a link signed, is a card resolved; the people page has no events of its own
      reread(useLinks);
      void reloadPeople();
      return;
    case "resync":
      for (const s of [useVoiceStatus, useLinks, useSpend, useLedger, useConnections]) reread(s);
      void reloadPeople();
      return;
    default:
      return;
  }
}
