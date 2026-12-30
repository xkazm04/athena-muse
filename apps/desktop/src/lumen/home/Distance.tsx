// The two homes that stand side by side (ADR 0214), chosen in the middle of the bar, or over the panels beside their
// title. The keys 1 and 2 choose too.

import { useEffect } from "react";
import { t } from "../locale/t";
import { HOMES, keepPlace, useHomeKind } from "./kind";

/** The keys by their place, so every keyboard has them. True when it was one of them. */
export function distanceKey(e: KeyboardEvent): boolean {
  const n = /^Digit([1-9])$/.exec(e.code)?.[1] ?? e.key;
  const kind = HOMES[Number(n) - 1];
  if (!kind) return false;
  useHomeKind.getState().choose(kind);
  return true;
}

export function Distance() {
  const kind = useHomeKind((s) => s.kind);
  const choose = useHomeKind((s) => s.choose);
  // the bar has one switch and the panels have another: the keyboard goes along
  useEffect(() => keepPlace(kind === "panels"), [kind]);
  return (
    <div className="lm-dist" role="group" aria-label={t("home.pick")}>
      {HOMES.map((k, i) => (
        <button key={k} type="button" className={k === "panels" ? "lm-dist__was" : undefined} aria-pressed={k === kind} title={`${t(`home.${k}.sub`)} (${i + 1})`} onClick={() => choose(k)}>
          {t(`home.${k}`)}
        </button>
      ))}
    </div>
  );
}
