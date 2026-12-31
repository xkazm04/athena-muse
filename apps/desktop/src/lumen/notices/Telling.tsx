// What is told wherever the person is, each by its own feature: her service is away, a newer Athena, and what waits for a
// signature. It draws nothing.

import { t, useLocale } from "../locale/t";
import { useRenewalNotice } from "../renewal/notice";
import { useServiceNotice } from "../service/notice";
import { usePending } from "../shell/Dock";
import { Signs } from "../shell/Signs";
import { useSheet } from "../shell/state";
import { useUpdateNotice } from "../shell/updates";
import { useNotice } from "./store";

export function Telling() {
  useLocale();
  useServiceNotice();
  useUpdateNotice();
  useRenewalNotice();
  useSignNotice();
  return null;
}

/** The dock tells it already, so it stands in the list only, where one after the other is read and signed. */
function useSignNotice(): void {
  const { count } = usePending(null);
  // the last one was signed there: what came of it is read before it goes
  const said = useSheet((s) => s.beside && Object.keys(s.runs).length > 0);
  useNotice(count || said ? { id: "sign", kind: "asks", urgency: "quiet", keeps: true, words: () => t("notices.sign", { n: count }), Answer: Signs } : null);
}
