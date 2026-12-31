// Athena renews herself (ADR 0212): that a newer one is ready and when she starts again, and once, after it, that she did.
// Both lead to Settings, where the rest stands.

import { useEffect } from "react";
import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { useNotice } from "../notices/store";
import { followRenewal, tellNoMore, useRenewal } from "./read";
import { readyWords } from "./words";

/** So long that she renewed herself stands in a window that is seen. */
export const DONE_MS = 20_000;

const toSettings = () => useMain.getState().navigate({ view: "settings", item: "version" });
const settings = { label: () => t("renewal.open"), run: toSettings };

export function useRenewalNotice(): void {
  const view = useRenewal((s) => s.value);
  const told = useRenewal((s) => s.told);
  useEffect(followRenewal, []);
  const since = view?.since;
  useNotice(
    view?.state === "waiting"
      ? { id: "renewal", about: `ready ${view.newer ?? ""}`, kind: "news", urgency: "soon", words: () => readyWords(view), acts: [{ ...settings, then: "rests" }] }
      : since && since !== told
        ? { id: "renewal", about: since, kind: "news", urgency: "soon", lasts: DONE_MS, words: () => t("renewal.done"), acts: [settings], whenGone: (why) => why !== "withdrawn" && tellNoMore(since) }
        : null,
  );
}
