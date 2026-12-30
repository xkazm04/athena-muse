// One line, always in the same place (over the suggestions, above the field), while the window is not hearing its background service (round 5,
// direction 60). Gone by itself when the events are back.

import { useEffect, useState, useSyncExternalStore } from "react";
import { getLink, onLink, retryService } from "../../lib/daemon";
import { t, useLocale } from "../locale/t";
import { isRenewing, useRenewal } from "../renewal/read";
import { LastWords } from "./LastWords";
import "./service.css";
import { LINE_AFTER_MS, RENEWING_MAX_MS, whyOf } from "./words";

export function ServiceLine() {
  useLocale();
  const link = useSyncExternalStore(onLink, getLink);
  const since = link?.since;
  const [late, setLate] = useState<number | undefined>(undefined);
  const said = useRenewal(isRenewing);
  const [over, setOver] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (since === undefined) return;
    const timer = setTimeout(() => setLate(since), Math.max(0, since + LINE_AFTER_MS - Date.now()));
    const last = setTimeout(() => setOver(since), Math.max(0, since + RENEWING_MAX_MS - Date.now()));
    return () => {
      clearTimeout(timer);
      clearTimeout(last);
    };
  }, [since]);

  // she ends to start again as a newer version: the shell may call that a service that stopped, and a press on Try again
  // would start the one from before in her way
  const renewing = said && over !== since;
  const down = renewing ? null : (link?.problem ?? null);
  const shown = !!link && (!!down || late === since);
  return (
    <div className="lm-service" aria-live="polite" aria-atomic="true" data-shown={shown || undefined}>
      {shown && down ? (
        <>
          <span>{whyOf(down)}</span>
          <LastWords words={down.words} />
          <button type="button" className="lm-btn" onClick={() => void retryService()}>
            {t("service.retry")}
          </button>
        </>
      ) : shown ? (
        <span>{t(renewing ? "service.renewing" : "service.reconnecting")}</span>
      ) : null}
    </div>
  );
}
