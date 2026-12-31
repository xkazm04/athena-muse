// Whether a newer Athena is out (ADR 0184): what the daemon knows of it, read once for its notice and for
// Settings, and again when the window's event stream says it moved. The window asks nobody itself. The version whose
// notice was put away is kept on this computer, so the next one is told again.

import { useEffect } from "react";
import { create } from "zustand";
import * as api from "../../lib/api";
import type { UpdateView } from "../../lib/contract";
import { localKey } from "../../lib/local";
import { createMirror } from "../../lib/mirror";
import { openExternal } from "../../lib/windows";
import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { useNotice } from "../notices/store";
import { reasonOf, type Read } from "../settings/reads";

const AWAY_KEY = "athena.lumen.update.away";

export interface Updates extends Read<UpdateView> {
  /** The version whose notice was put away. */
  away: string | null;
}

function readAway(): string | null {
  try {
    return window.localStorage.getItem(localKey(AWAY_KEY));
  } catch {
    return null;
  }
}

const none = (): Updates => ({ state: "idle", value: null, problem: "", away: readAway() });
export const useUpdates = create<Updates>()(none);

const mirror = createMirror<UpdateView>({
  read: () => api.updates(),
  apply: (value) => useUpdates.setState({ state: "ready", value: value ?? null, problem: "" }),
  onFail: (e) => useUpdates.setState({ state: "error", problem: reasonOf(e) }),
  now: () => Date.now(),
  rereadMinMs: 5000,
  // it moves with `usage` (a look was made, or a setting of it changed) and with `settings` (Local-only)
  follow: () => (moved) => useMain.subscribe((s, was) => s.updatesRev !== was.updatesRev && moved()),
});

/** Holds the reading for as long as something shows it. */
export const followUpdates = (): (() => void) => mirror.hold();
export const readUpdates = (): Promise<void> => mirror.refresh();

/** The person asks now. A refusal is the caller's to show. */
export async function lookNow(): Promise<void> {
  const value = await api.checkUpdates();
  useUpdates.setState({ state: "ready", value, problem: "" });
}

export function putAway(version: string): void {
  useUpdates.setState({ away: version });
  try {
    window.localStorage.setItem(localKey(AWAY_KEY), version);
  } catch {
    // put away until the window closes
  }
}

/** A newer Athena is out: one press opens the release's page in the person's browser, and dismissed it is not told again
 *  for that version. */
export function useUpdateNotice(): void {
  const found = useUpdates((s) => s.value);
  const away = useUpdates((s) => s.away);
  useEffect(followUpdates, []);
  const { latest, url } = found ?? {};
  useNotice(
    found?.state === "newer" && latest && url && latest !== away
      ? {
          id: "update",
          about: latest,
          kind: "news",
          urgency: "soon",
          words: () => t("update.out", { version: latest }),
          acts: [{ label: () => t("update.open"), run: () => openExternal(url), then: "rests" }],
          whenGone: (why) => why === "dismissed" && putAway(latest),
        }
      : null,
  );
}

export function resetUpdates(): void {
  mirror.reset();
  useUpdates.setState(none());
}
