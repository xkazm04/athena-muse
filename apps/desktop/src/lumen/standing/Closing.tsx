// The one question when the window is closed while something runs: what still runs, that it goes on, and whether it
// should. Escape stays. What was chosen is said, and taken back, where the schedules and the night's work are.

import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { andList } from "../locale/format";
import { t } from "../locale/t";
import { useKeepFocus } from "../shell/parts";
import { useClosing } from "./leaving";
import "./standing.css";

export function ClosingAsk() {
  const asks = useClosing((s) => s.asks);
  const asked = useClosing((s) => s.asked);
  const choose = useClosing((s) => s.choose);
  const stay = useClosing((s) => s.stay);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const hear = () => void asked();
    window.addEventListener("athena:closing", hear);
    return () => window.removeEventListener("athena:closing", hear);
  }, [asked]);
  useKeepFocus(box, !!asks);
  if (!asks) return null;
  const runs = [
    ...(asks.schedules ? [t("standing.closing.schedules", { n: asks.schedules })] : []),
    ...(asks.projects ? [t("standing.closing.projects", { n: asks.projects })] : []),
    ...(asks.both ? [t("standing.closing.both", { n: asks.both })] : []),
    ...(asks.renews ? [t("standing.closing.renews")] : []),
  ];
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation(); // no key of the page behind it
    if (e.key === "Escape") stay();
    if (e.key !== "Tab") return;
    const all = [...box.current!.querySelectorAll<HTMLElement>("button")];
    const edge = e.shiftKey ? all[0] : all.at(-1);
    if (document.activeElement !== edge && document.activeElement !== box.current) return;
    e.preventDefault();
    (e.shiftKey ? all.at(-1) : all[0])!.focus();
  };
  return (
    <div className="lm-closing">
      <div ref={box} className="lm-closing__box" role="alertdialog" aria-modal="true" aria-labelledby={`${id}h`} aria-describedby={`${id}p`} tabIndex={-1} onKeyDown={onKeyDown}>
        <h3 id={`${id}h`}>{t("standing.closing.head")}</h3>
        <p id={`${id}p`}>{t("standing.closing.what", { list: andList(runs) })}</p>
        <p className="lm-closing__kept">{t("standing.closing.kept")}</p>
        <div className="lm-closing__acts">
          <button type="button" className="lm-btn" data-primary="" onClick={() => choose("on")}>
            {t("standing.closing.on")}
          </button>
          <button type="button" className="lm-btn" onClick={() => choose("quit")}>
            {t("standing.closing.quit")}
          </button>
          <button type="button" className="lm-btn" onClick={stay}>
            {t("standing.closing.stay")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** What closing the window does, and asking again once that was chosen. */
export function ClosingLine() {
  const choice = useClosing((s) => s.choice);
  const forget = useClosing((s) => s.forget);
  if (!choice) return <p className="lm-pl-meta">{t("standing.tray")}</p>;
  return (
    <div className="lm-sd-backstop">
      <p className="lm-pl-meta">{t(choice === "on" ? "standing.tray" : "standing.closing.quits")}</p>
      <button type="button" className="lm-btn" onClick={forget}>
        {t("standing.closing.again")}
      </button>
    </div>
  );
}
