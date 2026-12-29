// What Settings follows on `/events` while it is on the stage. The settings view itself is the main store's
// (`settings` and `engine` events reload it); these are the items' own reads. An event that carries the new
// state is put as it is; one that only says something changed reads again.

import type { AppEvent } from "../../lib/contract";
import { useConnections } from "./accounts";
import { useLedger } from "./costs";
import { forgetEchoes, isEcho, useLabSettings } from "./lab";
import { useLinks } from "./links";
import { reloadPeople } from "./people/item";
import { useSpend } from "./spend";
import { loadVoice, takeStatus, useVoiceStatus } from "../voice/status";

/** Reads again only what was read before: an item never opened is read when it is. */
function reread(store: { getState: () => { state: string; load: () => Promise<void> } }) {
  if (store.getState().state !== "idle") void store.getState().load();
}

/** The voice is the window's one read (lumen/voice/status.ts), shared with the dock and the setup. */
function rereadVoice() {
  if (useVoiceStatus.getState().loaded) void loadVoice();
}

export function onSettingsEvent(e: AppEvent): void {
  switch (e.type) {
    case "voice":
      if (e.voice) takeStatus(e.voice);
      else rereadVoice();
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
      reread(useLabSettings); // she may have changed one of them (`usage_set`)
      return;
    case "usage":
      // she changed one of these in a chat, or another window did; what was changed here is known here
      if (e.notice || !isEcho()) reread(useLabSettings);
      return;
    case "settings":
      // A key saved or removed, or local-only switched, changes what an account or a voice can do.
      reread(useConnections);
      rereadVoice();
      return;
    case "card_filed":
    case "card_resolved":
      // a person let in, or a link signed, is a card resolved; the people page has no events of its own
      reread(useLinks);
      void reloadPeople();
      return;
    case "resync":
      forgetEchoes();
      for (const s of [useLinks, useSpend, useLedger, useConnections, useLabSettings]) reread(s);
      rereadVoice();
      void reloadPeople();
      return;
    default:
      return;
  }
}
