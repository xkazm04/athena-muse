// How the interview is laid out, and nothing else: her with the talk before her, the page beside it, and the few things
// that can be done at any time above. Another arrangement is another version of this file.

import type { CSSProperties, ReactNode } from "react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Stand } from "../her/scene";
import { Seat } from "../her/Seat";

export interface RoomProps {
  talk: ReactNode;
  /** Null before there is anything to show: the talk then has the whole width. */
  beside: ReactNode;
  /** What can be done at any time. */
  ways: ReactNode;
  /** One thing that takes the room for itself: everything they told, or the paper. */
  whole?: ReactNode;
  /** The height of the line in the talk, as a share of it. */
  line: number;
  /** How high the words over it are, in px. */
  high?: number;
}

/** The page's share of the room, in px; under `SIDE` px it lies above the talk instead. */
const PAGE = { share: 0.31, least: 330, most: 470 };
const SIDE = 860;
/** Her face over the line: as in the first meeting, a little above the middle of what is over it. */
const FACE = { y: 0.5, high: 0.44, half: 0.2 };

/** Where her chin is in the room over the line, as a share of it, and how far the words stay from it and from the line, in px. */
const CHIN = 0.72;
const APART = 38;

export function pageWidth(w: number): number {
  return w < SIDE ? 0 : Math.round(Math.min(PAGE.most, Math.max(PAGE.least, w * PAGE.share)));
}

export function standIn(w: number, h: number, line: number, rtl: boolean, page = pageWidth(w), high = 0): Stand {
  const wide = w - page;
  const middle = (rtl ? page + wide / 2 : wide / 2) / w;
  // the room she has ends at the line, and earlier where the words over it would lie on her face
  const over = Math.min(h * line, (h * line - high - APART) / CHIN);
  const face = Math.min(over * FACE.high, wide * FACE.half);
  return { line, her: { eyeX: middle, eyeY: (over * FACE.y) / h, zoom: Math.min(h, w / 1.12) * (0.4 / Math.max(face, 1)), near: 1, ringA: 0, cutA: line - 0.004, cutB: line - 0.16, turn: 0, rel: 0 } };
}

export function Room({ talk, beside, ways, whole, line, high = 0 }: RoomProps) {
  const root = useRef<HTMLDivElement>(null);
  const talkRef = useRef<HTMLDivElement>(null);
  const besideRef = useRef<HTMLElement>(null);
  const [size, setSize] = useState({ w: 1440, h: 834, rtl: false });
  useLayoutEffect(() => {
    const el = root.current!;
    const measure = () => el.clientWidth && setSize({ w: el.clientWidth, h: el.clientHeight, rtl: getComputedStyle(el).direction === "rtl" });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const covered = !!whole;
  useLayoutEffect(() => {
    // React 18 writes no `inert`: under a whole view nothing of the talk is reached by keys or by a reader
    for (const under of [talkRef, besideRef]) under.current?.toggleAttribute("inert", covered);
  }, [covered]);
  const { w, h, rtl } = size;
  const alone = beside === null;
  const page = alone ? 0 : pageWidth(w);
  const stand = useMemo(() => standIn(w, h, line, rtl, page, high), [w, h, line, rtl, page, high]);
  return (
    <div ref={root} className="lm-iv" data-over={page || alone ? undefined : ""} data-whole={whole ? "" : undefined} style={{ "--lm-iv-page": `${page}px` } as CSSProperties}>
      <Seat id="talk" stand={stand} />
      <div className="lm-iv__talk" ref={talkRef}>
        {talk}
      </div>
      {alone ? null : (
        <aside className="lm-iv__beside" ref={besideRef}>
          {beside}
        </aside>
      )}
      <div className="lm-iv__ways" hidden={!!whole}>
        {ways}
      </div>
      {whole ? <div className="lm-iv__whole">{whole}</div> : null}
    </div>
  );
}
