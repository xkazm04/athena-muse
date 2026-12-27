// The colours that have a name, and the palette's own (ADR 0115): one radio group, on her page and in Settings.
// Where the page has the line for them, each hangs at its own place on the wheel (`along`). A hand that rests on
// one shows it on the whole window (tried.ts); nothing is kept until it is chosen.

import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import { dirOf, getLocale, t } from "../locale/t";
import type { Accent } from "../prefs";
import { lookAt, lookAway } from "./tried";
import { HUES } from "./wheel";
import "./hues.css";

interface Props {
  accent: Accent;
  label: string;
  along?: boolean;
  onChoose(accent: Accent): void;
}

export function Hues({ accent, label, along, onChoose }: Props) {
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => lookAway, []);
  const all: { value: Accent; name: string }[] = [{ value: "own", name: t("avatar.hue.own") }, ...HUES.map(({ hue, name }) => ({ value: hue, name: t(name) }))];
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
      {all.map(({ value, name }, i) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={value === accent}
          tabIndex={i === on ? 0 : -1}
          className="lm-hue"
          data-own={value === "own" ? "" : undefined}
          style={value === "own" ? undefined : ({ "--lm-hue-at": value } as CSSProperties)}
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
