// The one thing on the page that is held to sign, whatever it looks like. A click on it signs nothing. How full it is
// goes to the stylesheet with every picture (--lm-mt-p, 0 to 1), past React.

import { type PointerEvent, type ReactNode, useEffect, useRef } from "react";
import { t } from "../../../locale/t";
import type { Face } from "./registry";

interface Held extends Pick<Face, "deck" | "meeting"> {
  className: string;
  label: string;
  /** Whoever else moves with it is told, too. */
  told?: (share: number) => void;
  children: ReactNode;
}

export function Hold({ deck, meeting, className, label, told, children }: Held) {
  const at = useRef<HTMLButtonElement>(null);
  const telling = useRef(told);
  telling.current = told;
  const seal = meeting?.seal;
  useEffect(
    () =>
      seal?.watch((share) => {
        const el = at.current;
        if (!el) return;
        el.style.setProperty("--lm-mt-p", share.toFixed(4));
        el.toggleAttribute("data-held", share > 0);
        telling.current?.(share);
      }),
    [seal],
  );
  const up = (e: PointerEvent<HTMLButtonElement>, lost?: boolean) => {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    seal?.press(false, lost);
  };
  return (
    <button
      ref={at}
      type="button"
      className={`lm-mt-hold ${className}`}
      data-hold=""
      aria-label={label}
      aria-describedby="lm-mt-hold-says"
      aria-disabled={deck.busy || undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // the hand keeps it until it lets go, wherever it goes
        e.currentTarget.setPointerCapture?.(e.pointerId);
        seal?.press(true);
      }}
      onPointerUp={(e) => up(e)}
      onPointerCancel={(e) => up(e, true)}
      onBlur={() => seal?.press(false, true)}
      // a finger that rests on it would ask for a menu
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

/** A pill that fills from its beginning. Its words are there twice: on its ground, and on what has filled it. */
export function Pill({ children, ...held }: Omit<Held, "className">) {
  return (
    <Hold {...held} className="lm-mt-hold--pill">
      <span>{children}</span>
      <span aria-hidden="true" data-full="">
        {children}
      </span>
    </Hold>
  );
}

/** What stands under it, quiet: what it is in plain words, the way to all of it, and the way out. */
export function Under({ deck, meeting }: Pick<Face, "deck" | "meeting">) {
  return (
    <div className="lm-mt-sign__under">
      {deck.problem ? null : (
        <p id="lm-mt-hold-says" dir="auto">
          {deck.busy ? t("meet.paper.busy") : [t("meet.paper.one"), ...deck.says].map((x) => <span key={x}>{x}</span>)}
        </p>
      )}
      <nav>
        {deck.rows.length ? (
          <button type="button" className="lm-mt-link" onClick={() => meeting?.deck({ do: "read", on: true })}>
            {t("meet.paper.all")}
          </button>
        ) : null}
        <button type="button" className="lm-mt-link" onClick={() => meeting?.deck({ do: "other" })}>
          {t("meet.paper.no")}
        </button>
      </nav>
    </div>
  );
}
