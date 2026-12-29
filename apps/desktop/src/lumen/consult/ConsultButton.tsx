// The small button on a question: what would another maker's model choose, and why (ADR 0135, consult.md).
// `<ConsultButton surface about onTake />` stands wherever a question does; `about` is the daemon's `ref` for it
// (React keeps the name `ref` for itself). The question, its answers and what is sent are read by the daemon.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { ConsultSurface, KeyProvider } from "../../lib/contract";
import { useAppEvents } from "../../ui/useAppEvents";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { usePop } from "../shell/state";
import { Consent } from "./Consent";
import { atEdge, besides, UNPLACED } from "./place";
import { asked, latest, onConsultEvent, press, pressAt, standsAt, useConsult, type Ground } from "./store";
import { Reasons } from "./Voices";
import { namesOf } from "./words";
import "./consult.css";

/** Two open rings that touch: two minds on one question. */
const Rings = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9.6 7.6a5 5 0 1 0 0 8.8" />
    <path d="M14.4 7.6a5 5 0 1 1 0 8.8" />
    <path d="M12 9.2v5.6" />
  </svg>
);

interface ConsultButtonProps {
  surface: ConsultSurface;
  about: string;
  /** A maker's own answer goes into the person's own words, to change and send. */
  onTake?: (text: string, from: KeyProvider) => void;
  /** Its panel is drawn by the place itself (Beside.tsx), which then has `onTake`. */
  apart?: boolean;
  /** Where the question can move in the window. */
  ground?: Ground;
}

export function ConsultButton({ surface, about, onTake, apart, ground }: ConsultButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const view = useConsult((s) => s.view);
  const busy = useConsult((s) => s.busy);
  const c = useConsult(latest);
  const open = usePop((s) => s.open === "consult");
  useEffect(() => standsAt({ surface, ref: about }, ref.current!, ground), [surface, about, ground]);
  useAppEvents(onConsultEvent);
  const on = asked(view);
  const cannot = on.find((s) => !s.can);
  const off = view?.off_code ?? (on.length > 0 && !on.some((s) => s.can) ? cannot?.why_code : undefined);
  const name = off && !c ? t("consult.off") : c ? t("consult.see", { names: namesOf(c.said.map((s) => s.seat.maker)) }) : on.length ? t("consult.ask", { names: namesOf(on.map((s) => s.maker)) }) : t("consult.ask.first");
  return (
    <span className="lm-popwrap lm-cs">
      <button
        ref={ref}
        type="button"
        className="lm-cs-btn"
        data-off={off && !c ? "" : undefined}
        aria-label={name}
        title={off && !c ? `${name}. ${said("", off)}` : name}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts="C"
        aria-busy={busy || c?.state === "asking" || undefined}
        onClick={() => {
          pressAt(ref.current!);
          press();
        }}
      >
        <Rings />
      </button>
      {open && !apart ? <Float from={ref} onTake={onTake} /> : null}
    </span>
  );
}

/** The panel, beside the button and always whole in the window: the card it belongs to scrolls and would cut it. */
function Float({ from, onTake }: { from: React.RefObject<HTMLButtonElement>; onTake?: (text: string, from: KeyProvider) => void }) {
  const panel = useConsult((s) => s.panel);
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<CSSProperties>(UNPLACED);
  useLayoutEffect(() => {
    const place = () => {
      const b = from.current?.getBoundingClientRect();
      const p = box.current;
      if (!b || !p) return;
      const side = getComputedStyle(p).direction === "rtl" ? "left" : "right";
      const q = (from.current!.closest("[data-asks]") ?? from.current!).getBoundingClientRect();
      setAt(besides(q, p.offsetHeight, side) ?? atEdge(b, p.offsetHeight, side));
    };
    place();
    const sees = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    if (box.current) sees?.observe(box.current);
    window.addEventListener("resize", place);
    return () => {
      sees?.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [from, panel]);
  const root = from.current?.closest<HTMLElement>("[data-lumen]") ?? document.body;
  return createPortal(
    <div ref={box} className="lm-popwrap lm-cs-float" style={at}>
      {panel === "who" ? <Consent /> : <Reasons onTake={onTake} />}
    </div>,
    root,
  );
}
