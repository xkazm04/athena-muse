// How a renewal stands, in words. Pure.

import type { RenewalView } from "../../lib/contract";
import { clockOf } from "../locale/format";
import { said } from "../locale/said";
import { t } from "../locale/t";

/** While she waits, with the time by which she starts again when there is one: the whole sentence, or (`short`) what a bar
 *  with less room says of it. */
export const readyWords = (v: RenewalView, short = false): string => {
  const time = v.until ? clockOf(v.until) : "";
  const key = short ? "renewal.ready.short" : "renewal.ready";
  return time ? t(`${key}.until`, { time }) : t(key);
};

const FEW = { trying: ["renewal.says.trying", "renewal.says.trying.some"], failed: ["renewal.says.failed", "renewal.says.failed.some"] } as const;

/** What is so now, in a sentence; "" where the reason says it all, or nobody said yes. */
export function nowWords(v: RenewalView): string {
  switch (v.state) {
    case "off":
    case "cannot":
      return "";
    case "waiting":
      return readyWords(v);
    case "trying":
    case "failed":
      return v.newer ? t(FEW[v.state][0], { version: v.newer }) : t(FEW[v.state][1]);
    default:
      return t(`renewal.says.${v.state}`);
  }
}

/** Whether to say that she comes back by herself after a restart: a problem with that is told while `current`. */
export const startsAlone = (v: RenewalView): boolean =>
  v.on && v.state === "current" && !["renewal.no_start", "renewal.no_start_here"].includes(v.reason_code?.code ?? "");

export const whyWords = (v: RenewalView): string => (v.reason ? said(v.reason, v.reason_code) : "");
