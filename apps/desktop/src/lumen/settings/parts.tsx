// The small pieces every Settings item is drawn with: the standing chip and the glance (L0); a section,
// a choice of several, a switch, a field, a meter, a refusal and a copy button (L1). Lumen's own words
// and tokens, in settings.css.

import { useId, useState, type ReactNode } from "react";
import { dateFormat, usdOf } from "../locale/format";
import { t, wordsDir } from "../locale/t";
import type { Standing } from "./types";

const STANDING_WORD = {
  done: "settings.standing.done",
  todo: "settings.standing.todo",
  missing: "settings.standing.missing",
  unknown: "settings.standing.unknown",
} as const;

/** Where an item stands, as a chip with a dot; `word` replaces the standing's own word. */
export function StandingChip({ standing, word }: { standing: Standing; word?: string }) {
  return (
    <span className="lm-st-standing" data-s={standing}>
      <i aria-hidden="true" />
      {word ?? t(STANDING_WORD[standing])}
    </span>
  );
}

/** L0: one figure (or a drawing) and a line of words; anything else waits for L1. */
export function Glance({ figure, line, extra }: { figure: ReactNode; line?: ReactNode; extra?: ReactNode }) {
  return (
    <div className="lm-st-glance">
      <div className="lm-st-figure">{figure}</div>
      {line ? <p className="lm-st-line">{line}</p> : null}
      {extra}
    </div>
  );
}

/** One part of an item's controls (L1), under a mono label. */
export function Section({ title, hint, children, id }: { title: string; hint?: ReactNode; children: ReactNode; id?: string }) {
  const auto = useId();
  const hid = id ?? auto;
  return (
    <section className="lm-st-sec" aria-labelledby={hid}>
      <h3 id={hid}>{title}</h3>
      {hint ? <p className="lm-st-hint">{hint}</p> : null}
      {children}
    </section>
  );
}

export interface Choice<T extends string | number> {
  value: T;
  label: string;
  hint?: string;
  /** Present when it cannot be chosen: shown on the control in the daemon's words, never merely implied. */
  blocked?: string;
  /** A drawing before the words (a swatch, a brand mark). */
  mark?: ReactNode;
  /** A small tag after the name ("est."). */
  tag?: string;
  /** A second line under the hint, for what must be said beside the choice (the Arabic is a draft). */
  note?: string;
  lang?: string;
}

/** One choice of several, as radio buttons the keyboard walks with Tab; the chosen one is marked. */
export function Options<T extends string | number>({
  label,
  value,
  options,
  onChoose,
  busy = false,
  cols,
}: {
  label: string;
  value: T | undefined;
  options: readonly Choice<T>[];
  onChoose: (value: T) => void;
  busy?: boolean;
  /** Columns at full width (default: as many as fit). */
  cols?: number;
}) {
  return (
    <div className="lm-st-opts" role="radiogroup" aria-label={label} aria-busy={busy || undefined} data-cols={cols}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className="lm-st-opt"
          disabled={o.blocked !== undefined || busy}
          data-blocked={o.blocked !== undefined ? "" : undefined}
          onClick={() => {
            if (o.value !== value) onChoose(o.value);
          }}
        >
          {o.mark ? (
            <span className="lm-st-opt__mark" aria-hidden="true">
              {o.mark}
            </span>
          ) : null}
          <span className="lm-st-opt__words">
            <b lang={o.lang}>
              {o.label}
              {o.tag ? <em className="lm-st-tag">{o.tag}</em> : null}
            </b>
            {o.blocked ?? o.hint ? <small dir={wordsDir(o.blocked ?? o.hint)}>{o.blocked ?? o.hint}</small> : null}
            {o.note ? <small className="lm-st-opt__note">{o.note}</small> : null}
          </span>
        </button>
      ))}
    </div>
  );
}

/** On or off, as a switch with its words beside it. */
export function Switch({ on, label, hint, onChange, busy = false }: { on: boolean; label: string; hint?: ReactNode; onChange: (on: boolean) => void; busy?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="lm-st-switch" disabled={busy} onClick={() => onChange(!on)}>
      <i aria-hidden="true" />
      <span>
        <b>{label}</b>
        {hint ? <small>{hint}</small> : null}
      </span>
    </button>
  );
}

/** A refused write, beside the control that made it: the daemon's words, and what is stored is shown again. */
export function Refused({ reason, what }: { reason: string | undefined; what?: string }) {
  if (!reason) return null;
  return (
    <p className="lm-st-refused" role="alert">
      <em>{t("settings.refused.tag")}</em>
      <span dir={what ? undefined : wordsDir(reason)}>{what ? t("settings.refused.what", { what, reason }) : reason}</span>
    </p>
  );
}

/** A labelled text box; the label is read with it, the hint under it. */
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (props: { id: string; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="lm-st-field">
      <label htmlFor={id}>{label}</label>
      {children({ id, ...(hint ? { "aria-describedby": `${id}-h` } : {}) })}
      {hint ? (
        <small id={`${id}-h`} className="lm-st-hint">
          {hint}
        </small>
      ) : null}
    </div>
  );
}

/** A bar from 0 to 1, with its meaning in words for a screen reader. */
export function Meter({ value, label, warn = false }: { value: number; label: string; warn?: boolean }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className="lm-st-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-valuetext={label} data-warn={warn ? "" : undefined}>
      <i style={{ inlineSize: `${(v * 100).toFixed(1)}%` }} />
    </span>
  );
}

/** Copies a block of text (a connected app's config); says so for a moment. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="lm-btn lm-st-mini"
      onClick={() => {
        void navigator.clipboard
          ?.writeText(text)
          .then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1600);
          })
          .catch(() => undefined);
      }}
    >
      {done ? t("settings.copied") : label}
    </button>
  );
}

/** US dollars at list prices, in the reader's locale with Western digits; `est` tags an estimate. */
export function usd(n: number, est = false): string {
  const text = usdOf(n, { minimumFractionDigits: 2, maximumFractionDigits: n !== 0 && Math.abs(n) < 0.01 ? 4 : 2 });
  return est ? t("settings.est", { value: text }) : text;
}

/** A date and time in the reader's locale; an unreadable stamp is shown as it came. */
export function when(stamp: string | undefined | null, withTime = true): string {
  if (!stamp) return "";
  const d = new Date(stamp);
  if (Number.isNaN(d.getTime())) return stamp;
  return dateFormat(withTime ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", year: "numeric" }).format(d);
}

/** Saves text as a file the person keeps (an export, an invitation, a bundle). The shell lets the browser save a blob of this
 *  window and nothing else (`saves` in `src-tauri/src/pages.rs`): any other address would be refused without a word here. */
export function saveFile(name: string, data: BlobPart, type = "application/json"): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
