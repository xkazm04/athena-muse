// A design nothing is drawn of yet.

import { useEffect, type ReactNode } from "react";
import type { Lab } from "../../../lib/contract";
import { t } from "../../locale/t";
import { doingWords } from "../words";
import { useAttention } from "./canvas/attention";
import type { ViewName } from "./types";
import "./canvas/says.css";

/** Letters from which a sentence is written smaller on the canvas: it has to be taken in at one look. */
export const LONG = 110;

/** Nothing is drawn yet: what the person wrote stands where the design will, and what happens next is said.
 *  Before the first question it is already as wide as beside it, so nothing moves as that one comes. */
export function Beginning({ on, lab, width, now, asked }: { on: ViewName; lab: Lab; width?: number; now?: ReactNode; asked: boolean }) {
  const waits = lab.doing.length > 0 && !asked;
  // on the canvas what she draws first grows out of it
  useEffect(() => {
    useAttention.setState({ begun: on === "canvas" ? lab.space_id : null });
    // so that nothing is waited for between the sentence and what grows out of it
    if (on === "canvas") void import("./CanvasView");
  }, [on, lab.space_id]);
  return (
    <div className="lm-lab-begin" data-on={on} data-long={lab.sentence.length > LONG ? "" : undefined} data-waits={waits ? "" : undefined} style={on !== "canvas" && width && width > 0 ? { inlineSize: `${width}px` } : undefined}>
      <h2 className="lm-lab-begin__said" dir="auto">
        {lab.sentence}
      </h2>
      <i className="lm-lab-begin__rule" aria-hidden="true" />
      <div className="lm-lab-begin__under">
        {asked ? null : now !== undefined ? now : waits ? <p className="lm-lab-begin__now">{doingWords(lab, lab.doing[0]!)}</p> : null}
        <p className="lm-lab-begin__next">{t(waits ? "lab.begin.wait" : "lab.empty")}</p>
      </div>
    </div>
  );
}
