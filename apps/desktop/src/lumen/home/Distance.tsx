// How near she is (ADR 0117): the homes that stand side by side, chosen in the middle of the bar, or over the old
// panels beside their title. Keys 1 to 4 choose too, and between the living ones the wheel goes nearer and further.

import { useEffect, useRef, type WheelEvent } from "react";
import { t } from "../locale/t";
import { type HomeKind, HOMES, keepPlace, type Living, useHomeKind } from "./kind";

/** The keys by their place, so every keyboard has them. True when it was one of them. */
export function distanceKey(e: KeyboardEvent): boolean {
  const n = /^Digit([1-9])$/.exec(e.code)?.[1] ?? e.key;
  const kind = HOMES[Number(n) - 1];
  if (!kind) return false;
  useHomeKind.getState().choose(kind);
  return true;
}

/** The living homes, from near to far: the wheel goes along them. */
const WAY: readonly Living[] = ["near", "day", "far"];
/** So much of the wheel is one step; what was turned before a pause is forgotten; one step is seen before the next. */
const STEP_PX = 140;
const PAUSE_MS = 260;
const REST_MS = 750;
/** A wheel that counts in lines. */
const LINE_PX = 34;

export function useWheel(kind: Living): (e: WheelEvent) => void {
  const turned = useRef({ by: 0, at: 0, rests: 0 });
  return (e) => {
    const now = e.timeStamp;
    const w = turned.current;
    if (now < w.rests) return;
    if (now - w.at > PAUSE_MS) w.by = 0;
    w.at = now;
    w.by += e.deltaMode ? e.deltaY * LINE_PX : e.deltaY;
    if (Math.abs(w.by) < STEP_PX) return;
    const next = WAY[WAY.indexOf(kind) + Math.sign(w.by)];
    turned.current = { by: 0, at: now, rests: now + REST_MS };
    if (next) useHomeKind.getState().choose(next);
  };
}

export function Distance() {
  const kind = useHomeKind((s) => s.kind);
  const choose = useHomeKind((s) => s.choose);
  // the bar has one switch and the panels have another: the keyboard goes along
  useEffect(() => keepPlace(kind === "panels"), [kind]);
  const button = (k: HomeKind, i: number) => (
    <button key={k} type="button" className={k === "panels" ? "lm-dist__was" : undefined} aria-pressed={k === kind} title={`${t(`home.${k}.sub`)} (${i + 1})`} onClick={() => choose(k)}>
      {t(`home.${k}`)}
    </button>
  );
  return (
    <div className="lm-dist" role="group" aria-label={t("home.pick")}>
      {HOMES.map(button)}
    </div>
  );
}
