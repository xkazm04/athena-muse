// The trusted frame (ADRs 0218, 0237): anything that leaves the computer or changes something outside the conversation waits
// here for a signature. It has the whole window, in the light and the form of the first meeting (Beside.tsx).

import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { t } from "../locale/t";
import { useKeepFocus } from "./parts";
import { Nothing, Shut, useSigning } from "./signing";
import { useSheet } from "./state";
import { Beside } from "./Beside";

/** The layer itself: focus goes into it as it opens, stays on it when a control goes, and goes back as it closes. */
function Layer({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const inside = useRef(false);
  useKeepFocus(ref, true, () => document.querySelector<HTMLElement>(".lm-sigcard"));
  useLayoutEffect(() => {
    if (inside.current && document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
  });
  return (
    <section
      ref={ref}
      className="lm-sheet"
      data-lm-sheet=""
      role="dialog"
      aria-label={t("sheet.label")}
      tabIndex={-1}
      onFocus={() => (inside.current = true)}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) inside.current = false;
      }}
    >
      {children}
    </section>
  );
}

function SheetOpen({ project }: { project: SpaceSummary | null }) {
  const s = useSigning(project);
  return (
    <Layer>
      <Shut />
      {s.item ? <Beside s={s} item={s.item} /> : <Nothing />}
    </Layer>
  );
}

export function Sheet({ project }: { project: SpaceSummary | null }) {
  const open = useSheet((s) => s.open);
  return open ? <SheetOpen key={project?.id ?? ""} project={project} /> : null;
}
