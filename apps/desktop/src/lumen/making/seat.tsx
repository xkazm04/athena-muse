// The way in (ADR 0192): the last seat of the row in which an Athena is chosen is nobody's, and a touch on it opens
// the page where one's own is made. Used on her page and in Settings; it knows nothing of the page behind it, so none
// of that is read before somebody goes there. While making is switched off (open.ts) there is no such seat.

import { useMemo } from "react";
import { useMain } from "../../main/store";
import { t, useLocale } from "../locale/t";
import type { MoreSeat } from "../meeting/Seats";
import { useMakingOpen } from "./open";

/** An ember and the place around it that is still empty. */
const Ember = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="2.1" fill="currentColor" />
    <path d="M12 3.4v3M12 17.6v3M3.4 12h3M17.6 12h3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export function useMakeSeat(): readonly MoreSeat[] {
  const locale = useLocale();
  const open = useMakingOpen();
  return useMemo(
    () => (!open ? [] : [{ id: "make", name: t("making.seat"), mark: <Ember />, onOpen: () => useMain.getState().navigate({ view: "making", like: null }) }]),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the name is another one in another language
    [locale, open],
  );
}
