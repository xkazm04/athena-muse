// A page of Think lab: one card, or one point, over the canvas's place. The canvas stays behind it, seen and
// out of reach, and a click beside the page steps out to it. Its letters are as large as fit: the page
// measures itself, richest first, as the canvas does; only a page that says more than any size can hold scrolls.

import { useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import type { Room } from "./room";
import { memberOf } from "./roving";

/** One way to set a page: letters, and how much each point on it says. */
export interface PageStep {
  k: number;
  said: "all" | "first" | "names";
  /** With less air between the points and a smaller head. */
  close?: boolean;
}
const run = (from: number, to: number, said: PageStep["said"], close = false): PageStep[] => Array.from({ length: Math.round((from - to) * 24) + 1 }, (_, i) => ({ k: from - i / 24, said, close }));
/** A card's page: every point with its words, then only their first sentence, then the same closer together, and
 *  only then the names alone. */
export const AREA_STEPS: readonly PageStep[] = [...run(1.75, 13 / 12, "all"), ...run(1.5, 1, "first"), ...run(1.25, 1, "first", true), ...run(1.5, 1, "names"), ...run(1.25, 1, "names", true)];
/** What a page gives up, in this order. */
const WAYS = [["all", false], ["first", false], ["first", true], ["names", false], ["names", true]] as const;
/** A point's page is read, so its letters stop at reading size and a longer one scrolls. */
export const POINT_STEPS: readonly PageStep[] = run(2, 7 / 6, "all");

/** Letters on a line of a page that is read: at least so many, or two columns are one. */
const LINE = 48;
/** Px of `width` around the words, and part of its size a letter takes, in the words of a decision (lab.css: 1.16). */
const [FRAME, LETTER, SAYS] = [58, 0.47, 1.16];
/** How such a page is set in this width, with letters of at least `floor` px: in two columns only where both have a line one
 *  can read, and in letters no larger than leave one. */
export function readingIn(width: number, floor: number): { two: boolean; steps: readonly PageStep[] } {
  const most = (w: number) => w / (floor * SAYS * LETTER * LINE);
  const least = POINT_STEPS[POINT_STEPS.length - 1]!.k;
  const half = (width - FRAME) / 2 - 1.7 * floor * least;
  const two = most(half) >= least;
  const fits = POINT_STEPS.filter((s) => s.k <= most(two ? half : width - FRAME));
  return { two, steps: fits.length ? fits : POINT_STEPS.slice(-1) };
}

/** A list of names is read in one go down its columns: in reading size, and a long one scrolls. */
export const LIST_STEPS: readonly PageStep[] = run(1.3, 13 / 12, "all");

export interface PageProps {
  label: string;
  /** The area's colour; none for an idea of no area. */
  hue?: number;
  kind: "area" | "point" | "idea" | "out" | "looks" | "list" | "sheet";
  steps: readonly PageStep[];
  room: Room | null;
  /** Changes with what the page says and with the letters under it: then it measures itself again. */
  says: string;
  out: string;
  onOut: () => void;
  /** Takes the focus when the page opens (a `data-rove` id); else the page itself. */
  focus?: string;
  /** It opened by itself: the focus stays where the person has it, unless that is under the page now. */
  calm?: boolean;
  onKeyDown?: (e: KeyboardEvent<HTMLElement>) => void;
  /** Beside the way out: what can be done here. */
  acts?: ReactNode;
  children: ReactNode;
}

export function Page({ label, hue, kind, steps, room, says, out, onOut, focus, calm, onKeyDown, acts, children }: PageProps) {
  const ref = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const width = room?.width ?? 0;
  const height = room?.height ?? 0;
  useLayoutEffect(() => {
    const page = ref.current;
    const box = body.current;
    if (!page || !box || !width || !height) return;
    const set = (s: PageStep) => {
      page.style.setProperty("--lm-lab-k", s.k.toFixed(4));
      page.dataset.said = s.said;
      page.toggleAttribute("data-close", !!s.close);
      page.removeAttribute("data-scroll");
      return box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1;
    };
    if (!set(steps[steps.length - 1]!)) {
      page.dataset.scroll = "";
      return;
    }
    // the most said that fits at any size, then the largest letters for it
    const said = WAYS.map(([s, close]) => steps.filter((x) => x.said === s && !!x.close === close)).find((g) => g.length && set(g[g.length - 1]!))!;
    let low = 0;
    let high = said.length - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (set(said[mid]!)) high = mid;
      else low = mid + 1;
    }
    set(said[high]!);
  }, [steps, width, height, says]);

  // the page takes the focus as it opens, on the point the person stepped in at
  useLayoutEffect(() => {
    const page = ref.current;
    const on = document.activeElement;
    if (!page || (calm && on && on !== document.body && !on.closest(".lm-lab-canvas"))) return;
    const at = focus ? memberOf(page, focus) : null;
    (at ?? page).focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);

  // a button that went with what it did ("Keep it") leaves the focus nowhere: the page takes it back
  const held = useRef(!calm);
  useLayoutEffect(() => {
    if (held.current && document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
  }, [says]);

  return (
    <div className="lm-lab-over" onClick={(e) => e.target === e.currentTarget && onOut()}>
      <section
        ref={ref}
        className="lm-lab-page"
        role="region"
        aria-label={label}
        tabIndex={-1}
        data-kind={kind}
        data-hue={hue === undefined ? undefined : ""}
        style={hue === undefined ? undefined : ({ "--lm-hue": hue } as CSSProperties)}
        onKeyDown={onKeyDown}
        onFocus={() => (held.current = true)}
        onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && (held.current = false)}
      >
        <div className="lm-lab-page__bar">
          <button type="button" className="lm-lab-out" onClick={onOut}>
            <i className="lm-lab-out__arrow" aria-hidden="true" />
            <span dir="auto">{out}</span>
          </button>
          {acts ? <div className="lm-lab-acts">{acts}</div> : null}
        </div>
        <div ref={body} className="lm-lab-page__body">
          {children}
        </div>
      </section>
    </div>
  );
}
