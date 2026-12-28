// The colours that have a name, and the one without a choice (ADR 0127): the palette's own, or what her form brings
// (ADR 0131): one radio group, on her page and in Settings.
// Where the page has the line for them, each hangs at its own place on the wheel (`along`). A hand that rests on
// one shows it on the whole window (tried.ts); nothing is kept until it is chosen.

import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import { dirOf, getLocale, t } from "../locale/t";
import type { AthenaForm } from "../meeting/types";
import type { Accent } from "../prefs";
import { lookAt, lookAway } from "./tried";
import { BRINGS, HUES, ownName } from "./wheel";
import "./hues.css";

interface Props {
  accent: Accent;
  form: AthenaForm;
  label: string;
  along?: boolean;
  onChoose(accent: Accent): void;
}

export function Hues({ accent, form, label, along, onChoose }: Props) {
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => lookAway, []);
  const all: { value: Accent; hue?: number; name: string }[] = [{ value: "own", hue: BRINGS[form], name: t(ownName(form)) }, ...HUES.map(({ hue, name }) => ({ value: hue, hue, name: t(name) }))];
  // a hue between two names is on none of them: the keyboard starts at the first
  const on = Math.max(0, all.findIndex((c) => c.value === accent));

  const step = (e: KeyboardEvent) => {
    const back = dirOf(getLocale()) === "rtl" ? "ArrowRight" : "ArrowLeft";
    const next = dirOf(getLocale()) === "rtl" ? "ArrowLeft" : "ArrowRight";
    const by = e.key === next || e.key === "ArrowDown" ? 1 : e.key === back || e.key === "ArrowUp" ? -1 : 0;
    if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const radios = [...group.current!.querySelectorAll<HTMLElement>('[role="radio"]')];
    radios[(radios.indexOf(document.activeElement as HTMLElement) + by + radios.length) % radios.length]?.focus();
  };

  return (
    <div ref={group} className="lm-hues" role="radiogroup" aria-label={label} data-along={along ? "" : undefined} onKeyDown={step}>
      {all.map(({ value, hue, name }, i) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={value === accent}
          tabIndex={i === on ? 0 : -1}
          className="lm-hue"
          data-own={value !== "own" ? undefined : hue === undefined ? "light" : "hers"}
          style={hue === undefined ? undefined : ({ "--lm-hue-at": hue } as CSSProperties)}
          onPointerEnter={() => lookAt(value)}
          onPointerLeave={() => lookAt(null)}
          onFocus={(e) => e.currentTarget.matches(":focus-visible") && lookAt(value)}
          onBlur={() => lookAt(null)}
          onClick={() => {
            lookAway();
            onChoose(value);
          }}
        >
          <i aria-hidden="true" />
          <span>{name}</span>
        </button>
      ))}
    </div>
  );
}
