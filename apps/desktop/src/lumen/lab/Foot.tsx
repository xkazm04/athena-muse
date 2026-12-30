// The one line under the design: which view is on, what waits by its number, each a way to it, the map's own words, and her
// question made small.

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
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
import { doingWords } from "./words";

export interface FootProps {
  lab: Lab;
  marks: Marks;
  /** Nothing is drawn yet: what she is on is said on the page itself. */
  empty: boolean;
  onDrafts: (on: boolean) => void;
  /** How many should be looked at again. */
  again?: number;
  /** How many are tied to nothing: they rest on nothing, and nothing rests on them. */
  loose?: number;
  /** Goes to them, one after the other. */
  onList: (which: "drafts" | "again" | "clash" | "loose" | "ideas" | "open") => void;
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
}

/** Px between the parts of the line under the map. */
const PARTS = 18;

export function Foot({ lab, marks, empty, onDrafts, again = 0, loose = 0, onList, onOut, onBeside, said, pill, view }: FootProps) {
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
  // what waits, the words of the map and her question on one line where they fit there; else what waits and her question first
  const el = useRef<HTMLDivElement>(null);
  const [two, setTwo] = useState(false);
  useLayoutEffect(() => {
    const foot = el.current;
    if (!foot) return;
    const look = () => {
      const wide = [...foot.children].flatMap((part) => [...part.children]).reduce((sum, e) => sum + e.scrollWidth + 4, 0);
      setTwo(wide + 2 * PARTS > foot.clientWidth);
    };
    look();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(look);
    for (const e of [foot, ...foot.children]) ro?.observe(e);
    return () => ro?.disconnect();
  }, [open, hits, on, differ, near, drafts, again, loose, sorts, ideas, lab.clashes.length, lab.out.length, pill]);
  return (
    <div ref={el} data-two={two || undefined} className="lm-lab-foot lm-mind-words" data-plain="">
      <div className="lm-lab-foot__now">
        {view}
        {/* the map has a place of its own for it, so that neither this line nor what waits is cut for it; from above it stands here */}
        {on === "above" ? null : above ? createPortal(news, above) : news}
        {hits && on !== "above" ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={() => show("above")}>
            <Waits full={t("lab.above.touches", { n: hits })} />
          </button>
        ) : null}
        {open ? (
          <button type="button" className="lm-lab-foot__drafts" title={t("lab.what.title")} onClick={() => onList("open")}>
            <Waits full={t("lab.what.full", { n: open })} short={t("lab.what")} />
          </button>
        ) : null}
        {drafts ? (
          <button type="button" className="lm-lab-foot__drafts" onPointerEnter={() => onDrafts(true)} onPointerLeave={() => onDrafts(false)} onFocus={() => onDrafts(true)} onBlur={() => onDrafts(false)} onClick={() => onList("drafts")}>
            <Waits full={t("lab.drafts", { n: drafts })} short={t("lab.wait.drafts", { n: drafts })} />
          </button>
        ) : null}
        {again ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={() => onList("again")}>
            <Waits full={t("lab.map.again", { n: again })} short={t("lab.wait.again", { n: again })} />
          </button>
        ) : null}
        {lab.clashes.length ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={() => onList("clash")}>
            <Waits full={t("lab.line.clash", { n: lab.clashes.length })} short={t("lab.wait.clash", { n: lab.clashes.length })} />
          </button>
        ) : null}
        {onBeside && lab.beside && differ ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={onBeside}>
            <Waits full={t("lab.beside.wait", { n: differ, tool: lab.beside.tool })} short={`${lab.beside.tool}: ${differ}`} />
          </button>
        ) : onBeside && (lab.beside || near) ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={onBeside}>
            {lab.beside ? t("lab.beside.with", { tool: lab.beside.tool }) : t("lab.beside")}
          </button>
        ) : null}
        {loose ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={() => onList("loose")}>
            <Waits full={t("lab.loose", { n: loose })} />
          </button>
        ) : null}
        {sorts ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={() => useWalking.getState().see?.(LAB_LOOSE)}>
            <Waits full={t("lab.sort.count", { n: sorts })} short={t("lab.wait.sort", { n: sorts })} />
          </button>
        ) : null}
        {ideas ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={() => onList("ideas")}>
            <Waits full={t("lab.ideas.n", { n: ideas })} />
          </button>
        ) : null}
        {lab.out.length && onOut ? (
          <button type="button" className="lm-lab-foot__drafts" onClick={onOut}>
            <Waits full={t("lab.taken", { n: lab.out.length })} />
          </button>
        ) : null}
      </div>
      <div ref={place} className="lm-lab-foot__mind" />
      {on === "above" && news ? <div className="lm-lab-foot__news">{news}</div> : null}
      {pill ? <div className="lm-lab-foot__pill">{pill}</div> : null}
    </div>
  );
}

/** What waits, by its number. Under the map it is short and always whole: who hears it is told the rest. */
function Waits({ full, short = full }: { full: string; short?: string }) {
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
