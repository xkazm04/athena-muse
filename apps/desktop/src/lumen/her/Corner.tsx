// Her place on every page but home (ADR 0116): a small round window at the start of the dock, and the line beside
// it, on which her words stand when the person wants them there. It says how she is, in light and in a word, and how
// much waits. A click goes to her, home, where all of that is. Held down, she listens, like the microphone does.

import { useEffect, useRef, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { useMain } from "../../main/store";
import { clockOf } from "../locale/format";
import { t } from "../locale/t";
import { toHer } from "../home/kind";
import { loadHome, useHome } from "../home/store";
import { holdHome } from "../shell/home";
import { usePending } from "../shell/Dock";
import { useComing } from "../shell/turn";
import { beginHold, finishHold, useHear } from "../voice/hold";
import { type Doing, useDoing } from "./doing";
import { Seat } from "./Seat";
import "./her.css";

/** Held for so long it is no click any more. */
const HOLD_MS = 320;

/** What she does, in a word; "" while she rests: then there is nothing to say. */
export function useSaid(doing: Doing): string {
  const spaces = useMain((s) => s.spaces);
  const known = useComing((s) => s.turns);
  const where = Object.keys(known).filter(Boolean);
  const name = where[0] ? spaces.find((s) => s.id === where[0])?.name : undefined;
  if (doing === "resting") return "";
  if (doing === "working" && where.length > 1) return t("her.working.many", { n: where.length });
  if (doing === "working" && name) return t("her.working.in", { name });
  return t(`her.${doing}`);
}

/** At home she is not in the corner, but how she is stands in the same place; and when what is told there cannot be
 *  read again, from when it is. */
export function How() {
  const said = useSaid(useDoing());
  const from = useHome((s) => (s.load === "problem" ? s.view?.at : undefined));
  return (
    <p className="lm-hc__how" data-home="">
      {from ? `${t("home.stale", { time: clockOf(Date.parse(from)) })} ` : said}
      {from ? (
        <button type="button" onClick={() => void loadHome()}>
          {t("home.again")}
        </button>
      ) : null}
    </p>
  );
}

export function Corner({ children }: { children?: ReactNode }) {
  const navigate = useMain((s) => s.navigate);
  const doing = useDoing();
  const said = useSaid(doing);
  // the same number as at home, where a click leads; until it is read, what is known here
  const { count: known } = usePending(null);
  const count = useHome((s) => s.view?.waits_total) ?? known;
  useEffect(() => holdHome(), []);
  const level = useHear((s) => (s.phase === "listening" ? s.level : 0));
  const held = useRef<{ timer: ReturnType<typeof setTimeout>; talks: boolean } | null>(null);
  useEffect(() => () => clearTimeout(held.current?.timer), []);

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button > 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const timer = setTimeout(() => {
      if (!held.current) return;
      held.current.talks = true;
      void beginHold("button");
    }, HOLD_MS);
    held.current = { timer, talks: false };
  };
  const up = () => {
    clearTimeout(held.current?.timer);
    if (held.current?.talks && useHear.getState().via === "button") void finishHold();
  };
  const click = () => {
    const talked = held.current?.talks;
    held.current = null;
    if (talked) return;
    // the page of panels is home already, and she is not on it
    if (useMain.getState().route.view === "home") toHer();
    else navigate({ view: "home" });
  };

  const how = [said || t("her.resting"), count ? t("her.waits", { n: count }) : ""].filter(Boolean).join(". ");
  return (
    <div className="lm-hc" data-doing={doing} style={{ "--lm-hc-level": level.toFixed(2) } as CSSProperties}>
      <button type="button" className="lm-hc__her" aria-label={t("her.home", { how })} title={t("her.home.title")} onPointerDown={down} onPointerUp={up} onPointerCancel={up} onClick={click} onContextMenu={(e) => e.preventDefault()}>
        <span className="lm-hc__glass">
          <Seat id="corner" />
        </span>
        <svg className="lm-hc__ring" viewBox="0 0 72 84" aria-hidden="true">
          <ellipse cx="36" cy="42" rx="35" ry="41" />
          <ellipse className="lm-hc__lit" cx="36" cy="42" rx="35" ry="41" pathLength="1" />
        </svg>
        {count ? (
          <b className="lm-hc__n" aria-hidden="true">
            {count}
          </b>
        ) : null}
      </button>
      <div className="lm-hc__side">
        <div className="lm-hc__words">{children}</div>
        <span className="lm-hc__line" aria-hidden="true" />
        <span className="lm-hc__how">{said}</span>
      </div>
    </div>
  );
}
