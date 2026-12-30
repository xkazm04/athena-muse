// The bar's one quiet line about Athena renewing herself: that a newer one is ready and when she starts again, and once,
// after it, that she did. It announces nothing and never takes the focus; its words open Settings, where the rest stands.

import { useEffect } from "react";
import { useMain } from "../../main/store";
import { t, useLocale } from "../locale/t";
import { Icon } from "../shell/parts";
import { followRenewal, tellNoMore, useRenewal } from "./read";
import { readyWords } from "./words";
import "./renewal.css";

/** So long the line that she renewed herself stands in a window that is seen. */
export const TOLD_MS = 20_000;

export function RenewalLine() {
  useLocale();
  const view = useRenewal((s) => s.value);
  const told = useRenewal((s) => s.told);
  useEffect(followRenewal, []);
  if (view?.state === "waiting") {
    const words = readyWords(view);
    return (
      <span className="lm-chip lm-renewal">
        <button type="button" title={words} aria-label={words} onClick={toSettings}>
          <span className="lm-renewal__whole">{words}</span>
          <span className="lm-renewal__short">{readyWords(view, true)}</span>
        </button>
      </span>
    );
  }
  return view?.since && view.since !== told ? <Done key={view.since} since={view.since} /> : null;
}

const toSettings = () => useMain.getState().navigate({ view: "settings", item: "version" });

function Done({ since }: { since: string }) {
  useEffect(() => {
    // a window nobody sees has told nobody
    let timer = 0;
    const look = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(() => tellNoMore(since), TOLD_MS);
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [since]);
  return (
    <span className="lm-chip lm-update lm-renewal">
      <button type="button" title={t("renewal.open")} onClick={toSettings}>
        {t("renewal.done")}
      </button>
      <button type="button" className="lm-x" aria-label={t("renewal.away")} title={t("renewal.away")} onClick={() => tellNoMore(since)}>
        {Icon.x}
      </button>
    </span>
  );
}
