// A popover under what opened it. One is open at a time (state.ts); Escape and a click elsewhere close it (keys.ts,
// LumenShell).

import { useRef, type ReactNode } from "react";
import { t } from "../locale/t";
import { Icon, useKeepFocus } from "./parts";
import { closePop, type PopName } from "./state";

export function Pop({ name, label, aside, children }: { name: PopName; label: string; /** Said beside its name. */ aside?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useKeepFocus(ref, true);
  return (
    <div ref={ref} className="lm-pop" role="dialog" aria-label={label} data-lm-pop={name} tabIndex={-1}>
      <div className="lm-pop__head">
        <h4>{label}</h4>
        {aside}
        <button type="button" className="lm-x" aria-label={t("pop.close")} onClick={closePop}>
          {Icon.x}
        </button>
      </div>
      {children}
    </div>
  );
}
