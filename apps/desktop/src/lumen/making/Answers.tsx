// What hangs from the line while she asks (ADR 0192). Colours hang there as embers of that colour, everything else as
// words. The ground under a hand that rests on a colour glows in it a little, as her own page does with its hues.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { nth } from "../meeting/page/part";
import type { RowAt } from "../meeting/seats/hung";
import type { Answer } from "./fields";

interface Props {
  kind: "colour" | "words" | "more";
  answers: readonly Answer[];
  picked?: string;
  hang: RowAt;
  label: string;
  busy: boolean;
  onPick(value: string): void;
}

/** A hand that only passes lights nothing (ms). */
const RESTS_MS = 90;

/** The colour a hand or the keyboard rests on. */
function useRested(): [glow: string | null, on: (value: string | null) => void] {
  const [glow, setGlow] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const on = (value: string | null) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(setGlow, RESTS_MS, value);
  };
  return [glow, on];
}

/** The arrow keys go along the row. */
export function useRow() {
  const row = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    const mirrored = getComputedStyle(e.currentTarget).direction === "rtl";
    const by = e.key === "ArrowDown" || e.key === (mirrored ? "ArrowLeft" : "ArrowRight") ? 1 : e.key === "ArrowUp" || e.key === (mirrored ? "ArrowRight" : "ArrowLeft") ? -1 : 0;
    if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const all = [...row.current!.querySelectorAll<HTMLElement>("button:not([disabled])")];
    all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]?.focus();
  };
  return { ref: row, onKeyDown };
}

export function Answers({ kind, answers, picked, hang, label, busy, onPick }: Props) {
  const row = useRow();
  const [glow, rest] = useRested();
  /** The last one, so that its light goes out in its own colour. */
  const [lit, setLit] = useState("");
  if (glow && glow !== lit) setLit(glow);
  return (
    <>
    {kind === "colour" ? <span className="lm-mk-ground" data-glow={lit || undefined} data-on={glow && glow !== "any" ? "" : undefined} aria-hidden="true" /> : null}
    <div {...row} className="lm-mt-deck lm-mk-answers" data-deck="cards" data-kind={kind} data-hang={hang} data-stirred="" role="group" aria-label={label}>
      {answers.map(({ value, label, says }, i) =>
        kind === "colour" ? (
          <button key={value} type="button" className="lm-mk-ember" data-glow={value} aria-pressed={value === picked} disabled={busy} style={nth(i)} onPointerEnter={() => rest(value)} onPointerLeave={() => rest(null)} onFocus={(e) => e.currentTarget.matches(":focus-visible") && rest(value)} onBlur={() => rest(null)} onClick={() => onPick(value)}>
            <i aria-hidden="true" />
            <span>{label}</span>
          </button>
        ) : (
          <button key={value} type="button" className="lm-mt-card" data-chip={says ? undefined : ""} data-took={value === picked ? "" : undefined} aria-pressed={picked === undefined ? undefined : value === picked} disabled={busy} style={nth(i)} onClick={() => onPick(value)}>
            <span className="lm-mt-card__title">{label}</span>
            {says ? <span className="lm-mt-card__sub">{says}</span> : null}
          </button>
        ),
      )}
    </div>
    </>
  );
}
