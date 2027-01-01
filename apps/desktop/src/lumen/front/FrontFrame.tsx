// The closed frame around the page of a folder's project (ADR 0240). The walls, the address that opens once, the private line,
// the keyboard and the watch over a page that hangs are those of a page of hers (pages/frame, ADR 0170). What is heard here is
// less: a real press may ask for a run, a goal or the work view, and nothing else a page says does anything.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import * as api from "../../lib/api";
import type { FrontKind, FrontTicket } from "../../lib/contract";
import { isTauri } from "../../lib/windows";
import { motionStilled } from "../../ui/look";
import { refusal } from "../locale/said";
import { t } from "../locale/t";
import { somebodyHere } from "../../lib/present";
import { hangs, pulse, type Pulse } from "../pages/frame/alive";
import { addressOf, scaleNow } from "../pages/frame/door";
import { keepKeyboard, type Keyboard } from "../pages/frame/guard";
import { lineTo, Presses, type Line } from "../pages/frame/line";
import { tryWalls, useWalls } from "../pages/frame/walls";
import "../pages/frame/frame.css";

/** Why a page is not shown. */
export type Failed = { why: "unopened" | "late" | "empty" | "hung" | "flooded" | "walls"; words?: string };

/** From the ticket until something stands on the page. */
const OPEN_MS = 15_000;

/** It comes from outside, so it opens only where the walls were tried and held. No browser but this window's tries them: the
 *  development server alone, which has no shell, goes without. */
const needsWalls = () => isTauri() || !import.meta.env.DEV;

export interface FrontFrameProps {
  space: string;
  n: number;
  title: string;
  look: "dark" | "light";
  /** Something stands on it: what it was given. */
  onReady: (given: FrontTicket) => void;
  /** The person pressed, typed or scrolled in it. */
  onTouched: () => void;
  onAsk: (kind: FrontKind, of: string) => void;
  onFailed: (failed: Failed) => void;
}

export function FrontFrame(props: FrontFrameProps) {
  const { space, n, title, look } = props;
  const at = useRef<HTMLIFrameElement>(null), line = useRef<Line | null>(null), latest = useRef(props);
  latest.current = props;
  const [state, setState] = useState<"opening" | "open" | "gone">("opening"), [round, setRound] = useState(0), [scale, setScale] = useState(scaleNow);
  const walls = useWalls(), mayOpen = !needsWalls() || walls.state === "hold", shut = needsWalls() && (walls.state === "open" || walls.state === "unsure");
  useEffect(() => {
    if (needsWalls()) void tryWalls();
  }, []);
  useEffect(() => {
    if (shut) latest.current.onFailed({ why: "walls" });
  }, [shut]);

  useEffect(() => {
    const frame = at.current;
    if (!frame || !mayOpen) return;
    let over = false, alive: Pulse | null = null, late = 0, keys: Keyboard | null = null, given: FrontTicket | null = null;
    const fail = (failed: Failed) => {
      if (over) return;
      over = true;
      clearTimeout(late);
      alive?.end();
      flushSync(() => setState("gone")); // the frame goes now: a page that is still there goes on calling
      latest.current.onFailed(failed);
    };
    const presses = new Presses(() => (keys?.hers() ?? false) && (navigator.userActivation?.isActive ?? false));
    const mine = lineTo(
      frame,
      (m) => {
        if (over) return;
        alive?.beat();
        if (m.type === "hand") return keys?.pressed();
        if (m.type === "stray") return keys?.stray(m.key);
        if (m.type === "press") return presses.heard(m.n);
        if (m.type === "somebody") return latest.current.onTouched(), somebodyHere();
        if (m.type === "ready" && given) {
          clearTimeout(late);
          if (m.empty) return fail({ why: "empty" });
          alive ??= pulse(() => {
            if (hangs(`front:${space}:${n}`)) return fail({ why: "hung" });
            setState("opening");
            setRound((r) => r + 1); // a frame and an address of its own: the process that loops goes with the old one
          });
          setState("open");
          latest.current.onReady(given);
        }
        if (m.type === "shows") void presses.take(m.press, "wish").then((real) => real && !over && latest.current.onAsk(m.kind, m.of));
      },
      () => undefined,
      () => fail({ why: "flooded" }),
    );
    line.current = mine;
    keys = keepKeyboard(frame, (yours) => mine.send({ type: "yours", yours }));
    void api.showFront(space, { look: latest.current.look, ...(motionStilled() ? { calm: true as const } : {}) }).then(
      (ticket) => {
        if (over) return;
        given = ticket;
        late = window.setTimeout(() => fail({ why: "late" }), OPEN_MS);
        frame.src = addressOf(ticket.ticket);
      },
      (e: unknown) => fail({ why: "unopened", words: refusal(e, t("frame.not_kept.other")) }),
    );
    return () => {
      over = true;
      clearTimeout(late);
      alive?.end();
      keys?.end();
      mine.end();
      line.current = null;
    };
    // a new light is laid in without opening the page again
  }, [space, n, round, mayOpen]);

  useEffect(() => {
    if (state === "open") line.current?.send({ type: "look", look, dress: {} });
  }, [look, state]);
  useLayoutEffect(() => {
    const seen = new MutationObserver(() => setScale(scaleNow()));
    seen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-type-scale"] });
    return () => seen.disconnect();
  }, []);

  if (state === "gone") return null;
  const turned = document.documentElement.dir === "rtl";
  return (
    <div className="lm-page lm-front__page" data-state={state}>
      {mayOpen ? (
        <iframe
          key={round}
          ref={at}
          className="lm-page__in"
          title={title}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          style={scale === 1 ? undefined : { inlineSize: `${100 / scale}%`, blockSize: `${100 / scale}%`, transform: `scale(${scale})`, transformOrigin: turned ? "100% 0" : "0 0" }}
        />
      ) : null}
      {state === "opening" ? <p className="lm-page__opening" role="status">{t("frame.opening")}</p> : null}
    </div>
  );
}
