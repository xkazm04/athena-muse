// What is told wherever the person is, each by its own feature: her service is away, a newer Athena, and what waits for a
// signature. It draws nothing.

import { useMain } from "../../main/store";
import { t, useLocale } from "../locale/t";
import { useRenewalNotice } from "../renewal/notice";
import { useServiceNotice } from "../service/notice";
import { openSheet } from "../shell/state";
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

/** The dock tells it already, so it stands in the list only: one press opens the card, where it is read and signed. */
function useSignNotice(): void {
  const n = useMain((s) => s.waiting.length);
  const first = useMain((s) => s.waiting[0]?.id);
  useNotice(
    first
      ? { id: "sign", kind: "asks", urgency: "quiet", keeps: true, words: () => t("notices.sign", { n }), acts: [{ label: () => t("notices.read"), run: () => openSheet(first) }] }
      : null,
  );
}
