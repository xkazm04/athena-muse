// The pieces every report part is drawn with, at L0 and L1 (DESIGN.md "Layers of detail"): the figure the
// panel stands for, a glance of one figure and one line beside a graphic, and a column's lead, stats and
// rows. parts.tsx and figures.tsx both draw with these.

import type { ReactNode } from "react";
import { t } from "../locale/t";
import { useLayers } from "../shell/state";
import { usePart } from "./context";
import { FitLine, useSize } from "./fit";
import { leftOut } from "./format";
import type { BlockValue } from "../../lib/contract";

export function useFocused(): boolean {
  const { panelId } = usePart();
  return useLayers((s) => s.focused === panelId);
}

/** The figure the panel stands for: large, pointable, and the end of every thread from its records. */
export function Figure({ text, title }: { text: string; title: string }) {
  return (
    <b className="lm-figure lm-u-figure" data-lm-figure="" dir="auto" data-ref={t("use.figure.ref", { name: title, value: text })} title={text}>
      {text}
    </b>
  );
}

/** At L1, each thing the figure does not hold (format.ts `leftOut`). */
export function LeftOut({ value }: { value: BlockValue | undefined }) {
  return (
    <>
      {leftOut(value).map((line) => (
        <p key={line} className="lm-u-quiet">
          {line}
        </p>
      ))}
    </>
  );
}

/** L0: one figure and a line of words beside a graphic that takes the room left. */
export function Glance({ figure: fig, title, line, graphic, wide = false }: { figure: string | null; title: string; line?: string; graphic?: (size: { w: number; h: number }) => ReactNode; wide?: boolean }) {
  const [ref, size] = useSize<HTMLDivElement>({ w: 320, h: 64 });
  return (
    <div className="lm-u-glance" data-wide={wide ? "" : undefined}>
      <div className="lm-u-gl">
        <div className="lm-u-said">
          {fig !== null ? <Figure text={fig} title={title} /> : null}
          {line ? <FitLine text={line} /> : null}
        </div>
        {graphic ? (
          <div ref={ref} className="lm-u-graphic">
            {graphic(size)}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** A column's lead, its stats, its rows and where it came from (DESIGN.md's shared detail vocabulary). */
export function Column({ lead, stats, children, from }: { lead?: string; stats?: [string, string][]; children?: ReactNode; from: string }) {
  return (
    <>
      {lead ? <p className="lm-lead">{lead}</p> : null}
      {stats?.length ? (
        <div className="lm-u-stats">
          {stats.map(([k, v]) => (
            <div key={k} className="lm-u-stat" data-ref={t("use.figure.ref", { name: k, value: v })}>
              <small>{k}</small>
              <b>{v}</b>
            </div>
          ))}
        </div>
      ) : null}
      {children}
      <p className="lm-from">{from}</p>
    </>
  );
}

export const FROM = () => t("use.from.records");
