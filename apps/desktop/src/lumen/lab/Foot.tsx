// The one line under the canvas: at its start what she is on and how many drafts wait, then what is marked
// right now, each said in its own mark, or what belongs to the point pointed at. Nothing is said when
// nothing is marked. A line too long for its place gives way to a shorter one, never to dots.

import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import type { Lab } from "../../lib/contract";
import { t } from "../locale/t";
import { CutText } from "../shell/parts";
import type { Marks } from "./model";
import { doingWords, tiesWords } from "./words";

interface Mark {
  key: string;
  mark?: "asked" | "lit" | "clash" | "draft" | "idea";
  words: string;
  short?: string;
}

/** What is marked on the canvas now, the most pressing first. */
export function markLine(lab: Lab, marks: Marks, offered: boolean): Mark[] {
  const out: Mark[] = [];
  if (marks.asked.size)
    out.push(
      offered
        ? { key: "asked", mark: "asked", words: t("lab.line.offered"), short: t("lab.line.offered.short") }
        : { key: "asked", mark: "asked", words: t("lab.line.asked"), short: t("lab.line.asked.short") },
    );
  if (marks.clash.size) out.push({ key: "clash", mark: "clash", words: t("lab.line.clash", { n: lab.clashes.length }), short: t("lab.line.clash.short") });
  if (marks.lit.size) out.push({ key: "lit", mark: "lit", words: t("lab.line.lit"), short: t("lab.line.lit.short") });
  if (marks.drafts.size) out.push({ key: "draft", mark: "draft", words: t("lab.line.draft"), short: t("lab.line.draft.short") });
  if (lab.ideas.length) out.push({ key: "idea", mark: "idea", words: t("lab.line.idea"), short: t("lab.line.idea.short") });
  return out;
}

export interface FootProps {
  lab: Lab;
  marks: Marks;
  offered: boolean;
  pointed: string | null;
  /** Nothing is drawn yet: what she is on is said on the page itself. */
  empty: boolean;
  /** A page is open over the canvas: nothing on it is explained. */
  quiet: boolean;
  onDrafts: (on: boolean) => void;
  /** Every draft stays on the canvas until this is pressed again. */
  held: boolean;
  onHold: () => void;
  /** Shows what was taken out. */
  onOut?: () => void;
  /** What she is on, or what the person just did, in place of its bare words; null says nothing. */
  said?: ReactNode;
  /** The question's panel, made small. */
  pill?: ReactNode;
}

export function Foot({ lab, marks, offered, pointed, empty, quiet, onDrafts, held, onHold, onOut, said, pill }: FootProps) {
  const drafts = marks.drafts.size;
  const line = useMemo<Mark[][]>(() => {
    if (quiet) return [];
    if (pointed) {
      const [all, few] = [tiesWords(lab, pointed), tiesWords(lab, pointed, 1)];
      const each = (words: string[]) => words.map((w, i) => ({ key: `${i}`, words: w }));
      if (all.length) return [each(all), each(few), each(few.slice(0, 2)), each(few.slice(0, 1))];
    }
    const now = markLine(lab, marks, offered);
    const short = (all: boolean) => now.map((s) => ({ ...s, words: (all || s.key === "asked") && s.short ? s.short : s.words }));
    // how many drafts wait is said beside this line, so that word goes first when all have no room
    return now.length ? [now, short(false), short(true), short(true).filter((s) => s.key !== "draft")] : [];
  }, [lab, marks, offered, pointed, quiet]);
  return (
    <div className="lm-lab-foot">
      <div className="lm-lab-foot__now">
        {said !== undefined ? said : lab.doing.length && !empty ? <Said text={doingWords(lab, lab.doing[0]!)} /> : null}
        {drafts ? (
          <button type="button" className="lm-lab-foot__drafts" onPointerEnter={() => onDrafts(true)} onPointerLeave={() => onDrafts(false)} onFocus={() => onDrafts(true)} onBlur={() => onDrafts(false)} aria-pressed={held} title={t(held ? "lab.drafts.less" : "lab.drafts.all")} onClick={onHold}>
            {t("lab.drafts", { n: drafts })}
          </button>
        ) : null}
        {lab.out.length && onOut ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={onOut}>
            {t("lab.taken", { n: lab.out.length })}
          </button>
        ) : null}
      </div>
      <Line tries={line} />
      {pill ? <div className="lm-lab-foot__pill">{pill}</div> : null}
    </div>
  );
}

/** A sentence at the line's start, cut where it has no room, then whole in its tooltip. */
export function Said({ text }: { text: string }) {
  return (
    <span className="lm-lab-foot__doing">
      <CutText className="lm-lab-foot__words" text={text} dir="auto" />
    </span>
  );
}

/** Shows the first of `tries` that fits its place whole. */
function Line({ tries }: { tries: Mark[][] }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const all = [...el.children] as HTMLElement[];
    const fit = () => {
      for (const [i, one] of all.entries()) {
        all.forEach((x, j) => (x.hidden = j !== i));
        if (one.scrollWidth <= el.clientWidth + 1) break;
      }
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [tries]);
  return (
    <p ref={ref} className="lm-lab-line">
      {tries.map((marks, i) => (
        <span key={i} className="lm-lab-line__try" hidden={i > 0}>
          {marks.map((s) => (
            <span key={s.key} className="lm-lab-line__said" data-mark={s.mark}>
              {s.mark === "idea" ? <i className="lm-lab-dot" aria-hidden="true" /> : null}
              {s.mark === "clash" ? (
                <b className="lm-lab-bang" aria-hidden="true">
                  !
                </b>
              ) : null}
              <span dir="auto">{s.words}</span>
            </span>
          ))}
        </span>
      ))}
    </p>
  );
}
