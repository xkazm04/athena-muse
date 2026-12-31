// The button beside a folder's path: the system's own dialog (ADR 0189), which fills the field and starts nothing. In a
// browser there is no such dialog, so there is no button and the path is typed.

import { useState } from "react";
import { isTauri, pickFolder } from "../../lib/windows";
import { t } from "../locale/t";
import "./openwork.css";

/** `ask`: what the dialog asks for, in its title. */
export function ChooseFolder({ ask, disabled, onPick }: { ask: string; disabled?: boolean; onPick: (path: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!isTauri()) return null;
  const choose = async () => {
    setOpen(true);
    try {
      const path = await pickFolder(ask);
      if (path) onPick(path);
    } catch {
      // the dialog did not open: the field is there to type in
    } finally {
      setOpen(false);
    }
  };
  return (
    <button type="button" className="lm-btn" disabled={disabled || open} onClick={() => void choose()}>
      {t("openwork.choose")}
    </button>
  );
}
