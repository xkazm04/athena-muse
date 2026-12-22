// The tray's words in the person's language: the desktop shell draws the menu, so the window hands it
// the words, at start and when the language changes. In a plain browser it does nothing.

import { useEffect } from "react";
import { isTauri } from "../../lib/windows";
import { t, useLocale } from "../locale/t";

export function ShellWords() {
  const locale = useLocale();
  useEffect(() => {
    if (!isTauri()) return;
    const words = { open: t("standing.tray.open"), quit: t("standing.tray.quit"), tip: t("standing.tray.tip") };
    void import("@tauri-apps/api/core").then(({ invoke }) => invoke("tray_words", words)).catch(() => undefined);
  }, [locale]);
  return null;
}
