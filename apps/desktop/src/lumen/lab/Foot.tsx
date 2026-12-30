// The one line under the canvas: at its start what she is on and how many drafts wait, then what is marked
// right now, each said in its own mark, or what belongs to the point pointed at. Nothing is said when
// nothing is marked. A line too long for its place gives way to a shorter one, never to dots.

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { LAB_LOOSE, type Lab } from "../../lib/contract";
import { t } from "../locale/t";
import { impactOf } from "./above/impact";
import { apartIn } from "./beside";
import { useLab } from "./store";
import { CutText } from "../shell/parts";
import { useWalking } from "./mind/walk";
import type { Marks } from "./model";
import { useAttention } from "./views/attention";
import { show, useView } from "./views/Switch";
import { doingWords, tiesWords } from "./words";

interface Mark {
  key: string;
  mark?: "asked" | "lit" | "clash" | "draft" | "idea";
  words: string;
  short?: string;
}

/** What is marked on the canvas now, the most pressing first. `plain`: what is no decision yet says so by
 *  itself there, with a dashed edge, a word on its card and at the bar what can be done with it. */
export function markLine(lab: Lab, marks: Marks, offered: boolean, plain = false): Mark[] {
  const out: Mark[] = [];
  if (marks.asked.size)
    out.push(
      offered
        ? { key: "asked", mark: "asked", words: t("lab.line.offered"), short: t("lab.line.offered.short") }
        : { key: "asked", mark: "asked", words: t("lab.line.asked"), short: t("lab.line.asked.short") },
    );
  if (marks.clash.size) out.push({ key: "clash", mark: "clash", words: t("lab.line.clash", { n: lab.clashes.length }), short: t("lab.line.clash.short") });
  if (marks.lit.size) out.push({ key: "lit", mark: "lit", words: t("lab.line.lit"), short: t("lab.line.lit.short") });
  if (plain) return out;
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
  /** How many should be looked at again. */
  again?: number;
  /** How many are tied to nothing: they rest on nothing, and nothing rests on them. */
  loose?: number;
  /** Goes to them instead of holding them on the canvas; then what waits otherwise is a button too. */
  onList?: (which: "drafts" | "again" | "clash" | "loose" | "ideas" | "open") => void;
  /** Shows what was taken out. */
  onOut?: () => void;
  /** Opens what the tool the thing is built with says. */
  onBeside?: () => void;
  /** What she is on, or what the person just did, in place of its bare words; null says nothing. */
  said?: ReactNode;
  /** The question's panel, made small. */
  pill?: ReactNode;
  /** Which view of the design is on. */
  view?: ReactNode;
  /** Drafts and ideas need no word here: the view itself says them. */
  plain?: boolean;
}

/** Px between the parts of the line under the map. */
const PARTS = 18;

export function Foot({ lab, marks, offered, pointed, empty, quiet, onDrafts, held, onHold, again = 0, loose = 0, onList, onOut, onBeside, said, pill, view, plain }: FootProps) {
  const drafts = marks.drafts.size;
  const sorts = lab.points.filter((p) => p.area === LAB_LOOSE).length;
  const open = lab.points.filter((p) => p.open).length;
  const differ = lab.beside ? apartIn(lab.beside) : 0;
  const hits = impactOf(lab)?.hits.length ?? 0;
  const on = useView((s) => s.view);
  const near = useLab((s) => s.near);
  const ideas = lab.ideas.filter((i) => i.state === "open").length;
  const above = useAttention((s) => s.news);
  const news = said !== undefined ? said : lab.doing.length && !empty ? <Said text={doingWords(lab, lab.doing[0]!)} /> : null;
  const place = useCallback((foot: HTMLElement | null) => useAttention.setState({ foot }), []);
  const line = useMemo<Mark[][]>(() => {
    // the map says all of it itself, where it is
    if (quiet || plain) return [];
    if (pointed) {
      const [all, few] = [tiesWords(lab, pointed), tiesWords(lab, pointed, 1)];
      const each = (words: string[]) => words.map((w, i) => ({ key: `${i}`, words: w }));
      if (all.length) return [each(all), each(few), each(few.slice(0, 2)), each(few.slice(0, 1))];
    }
    // what is a button of its own beside this line is not said twice
    const now = markLine(lab, marks, offered, plain).filter((s) => !(onList && s.key === "clash"));
    const short = (all: boolean) => now.map((s) => ({ ...s, words: (all || s.key === "asked") && s.short ? s.short : s.words }));
    // how many drafts wait is said beside this line, so that word goes first when all have no room, then the last ones
    const few = short(true).filter((s) => s.key !== "draft");
    return now.length ? [now, short(false), short(true), ...few.map((_, i) => few.slice(0, few.length - i)), []] : [];
  }, [lab, marks, offered, pointed, quiet, plain, onList]);
  // what waits, the words of the map and her question on one line where they fit there; else what waits and her question first
  const el = useRef<HTMLDivElement>(null);
  const [two, setTwo] = useState(false);
  useLayoutEffect(() => {
    const foot = plain ? el.current : null;
    if (!foot) return;
    const look = () => {
      const wide = [...foot.children].flatMap((part) => [...part.children]).reduce((sum, e) => sum + e.scrollWidth + 4, 0);
      setTwo(wide + 2 * PARTS > foot.clientWidth);
    };
    look();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(look);
    for (const e of [foot, ...foot.children]) ro?.observe(e);
    return () => ro?.disconnect();
  }, [plain, open, hits, on, differ, near, drafts, again, loose, sorts, ideas, lab.clashes.length, lab.out.length, pill, onList]);
  return (
    <div ref={el} data-two={two || undefined} className={`lm-lab-foot${plain ? " lm-mind-words" : ""}`} data-plain={plain || undefined}>
      <div className="lm-lab-foot__now">
        {view}
        {/* the map has a place of its own for it, so that neither this line nor what waits is cut for it */}
        {plain && above ? createPortal(news, above) : news}
        {hits && plain && on !== "above" ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={() => show("above")}>
            <Waits plain={plain} full={t("lab.above.touches", { n: hits })} />
          </button>
        ) : null}
        {onList && open ? (
          <button type="button" className="lm-lab-foot__drafts" title={t("lab.what.title")} onClick={() => onList("open")}>
            <Waits plain={plain} full={t("lab.what.full", { n: open })} short={t("lab.what")} />
          </button>
        ) : null}
        {drafts ? (
          <button type="button" className="lm-lab-foot__drafts" onPointerEnter={() => onDrafts(true)} onPointerLeave={() => onDrafts(false)} onFocus={() => onDrafts(true)} onBlur={() => onDrafts(false)} aria-pressed={onList ? undefined : held} title={onList ? undefined : t(held ? "lab.drafts.less" : "lab.drafts.all")} onClick={onList ? () => onList("drafts") : onHold}>
            <Waits plain={plain} full={t("lab.drafts", { n: drafts })} short={t("lab.wait.drafts", { n: drafts })} />
          </button>
        ) : null}
        {onList && again ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={() => onList("again")}>
            <Waits plain={plain} full={t("lab.map.again", { n: again })} short={t("lab.wait.again", { n: again })} />
          </button>
        ) : null}
        {onList && lab.clashes.length ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={() => onList("clash")}>
            <Waits plain={plain} full={t("lab.line.clash", { n: lab.clashes.length })} short={t("lab.wait.clash", { n: lab.clashes.length })} />
          </button>
        ) : null}
        {onBeside && lab.beside && differ ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={onBeside}>
            <Waits plain={plain} full={t("lab.beside.wait", { n: differ, tool: lab.beside.tool })} short={`${lab.beside.tool}: ${differ}`} />
          </button>
        ) : onBeside && (lab.beside || near) ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={onBeside}>
            {lab.beside ? t("lab.beside.with", { tool: lab.beside.tool }) : t("lab.beside")}
          </button>
        ) : null}
        {onList && loose ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={() => onList("loose")}>
            <Waits plain={plain} full={t("lab.loose", { n: loose })} />
          </button>
        ) : null}
        {onList && sorts ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={() => useWalking.getState().see?.(LAB_LOOSE)}>
            <Waits plain={plain} full={t("lab.sort.count", { n: sorts })} short={t("lab.wait.sort", { n: sorts })} />
          </button>
        ) : null}
        {onList && ideas ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={() => onList("ideas")}>
            <Waits plain={plain} full={t("lab.ideas.n", { n: ideas })} />
          </button>
        ) : null}
        {lab.out.length && onOut ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={onOut}>
            <Waits plain={plain} full={t("lab.taken", { n: lab.out.length })} />
          </button>
        ) : null}
      </div>
      {plain ? <div ref={place} className="lm-lab-foot__mind" /> : <Line tries={line} />}
      {pill ? <div className="lm-lab-foot__pill">{pill}</div> : null}
    </div>
  );
}

/** What waits, by its number. Under the map it is short and always whole: who hears it is told the rest. */
function Waits({ plain, full, short = full }: { plain?: boolean; full: string; short?: string }) {
  if (!plain) return <CutText className="lm-lab-foot__cut" text={full} />;
  return short === full ? (
    <>{full}</>
  ) : (
    <>
      <span aria-hidden="true">{short}</span>
      <span className="lm-lab-sr">{full}</span>
    </>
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
      // widths are read by plain styles and said once: each `hidden` changed makes the whole page match its rules anew
      let i = 0;
      for (; i < all.length - 1; i++) {
        all.forEach((x, j) => x.style.setProperty("display", j === i ? "inline-flex" : "none", "important"));
        if (all[i]!.scrollWidth <= el.clientWidth + 1) break;
      }
      all.forEach((x, j) => {
        x.style.removeProperty("display");
        if (x.hidden !== (j !== i)) x.hidden = j !== i;
      });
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
