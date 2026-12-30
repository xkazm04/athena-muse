// Settings · Version (ADR 0184): what the last look for a newer one said. The version that runs, a look now, the switch
// and how often are controls of the page (ask/controls.tsx). Nothing is downloaded or installed here: a newer version's page opens in the browser.

import { useEffect } from "react";
import type { UpdateState, UpdateView } from "../../lib/contract";
import { t, type MessageKey } from "../locale/t";
import { followUpdates, readUpdates, useUpdates } from "../shell/updates";
import { panelState } from "./reads";
import type { ItemDef } from "./types";

const SAYS: Record<Exclude<UpdateState, "newer">, MessageKey> = {
  development: "settings.version.development",
  off: "settings.version.off",
  local_only: "settings.version.local",
  unread: "settings.version.unread",
  current: "settings.version.current",
  failed: "settings.version.failed",
};
/** The states in which nobody is asked, so there is nothing to press. */
export const QUIET: readonly UpdateState[] = ["development", "off", "local_only"];

/** What the last look for a newer one said. */
export const says = (v: UpdateView) => (v.state === "newer" ? t("update.out", { version: v.latest ?? "" }) : t(SAYS[v.state]));

export function useVersionItem(): ItemDef {
  const read = useUpdates();
  useEffect(followUpdates, []);
  return {
    id: "version",
    title: t("settings.version.title"),
    state: panelState(read),
    problem: read.problem,
    retry: () => void readUpdates(),
    about: () => (
      <>
        <p>{t("settings.version.about")}</p>
      </>
    ),
  };
}

