// While the window is not hearing its background service (round 5, direction 60): one notice that stays until the events
// are back and then goes by itself.

import { createElement, useEffect, useState, useSyncExternalStore } from "react";
import { getLink, onLink, retryService } from "../../lib/daemon";
import { t } from "../locale/t";
import { useNotice } from "../notices/store";
import { isRenewing, useRenewal } from "../renewal/read";
import { LastWords } from "./LastWords";
import { LINE_AFTER_MS, RENEWING_MAX_MS, whyOf } from "./words";

export function useServiceNotice(): void {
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
  useNotice(
    !shown
      ? null
      : {
          id: "service",
          about: down ? `${down.why} ${down.words}` : renewing ? "renewing" : "away",
          kind: renewing ? "work" : "trouble",
          urgency: "stays",
          keeps: true,
          words: () => (down ? whyOf(down) : t(renewing ? "service.renewing" : "service.reconnecting")),
          ...(down?.words ? { detail: () => createElement(LastWords, { words: down.words }) } : {}),
          ...(down ? { acts: [{ label: () => t("service.retry"), run: () => void retryService(), then: "stays" }] } : {}),
        },
  );
}
