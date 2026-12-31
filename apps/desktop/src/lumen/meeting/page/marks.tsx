// The small pictures of the meeting: plain line glyphs, the brands where a brand is meant, and the mark
// itself, an oval with one line through it. Each is decoration beside words that say the same, so none has a
// name of its own.

import type { ReactNode } from "react";
import { Brand, type BrandId } from "../../setup/marks";
import type { MarkId } from "../view";

const line = (paths: string, more?: ReactNode) => (
  <svg viewBox="0 0 26 26" className="lm-mt-ln" aria-hidden="true" focusable="false">
    {paths ? <path d={paths} /> : null}
    {more}
  </svg>
);

/** A small window that stands in one of the three lights, whatever light the page is in. */
const sky = (light: "night" | "dusk" | "day") => (
  <svg viewBox="0 0 40 26" className="lm-mt-sky" data-sky={light} aria-hidden="true" focusable="false">
    <rect x="0.5" y="0.5" width="39" height="25" rx="7" />
    <ellipse cx="20" cy="13" rx="6.2" ry="7.2" />
    <path d="M5 13h30" />
  </svg>
);

const MARKS: Record<Exclude<MarkId, BrandId>, ReactNode> = {
  key: line("M12.2 13.8 22 4M18.2 7.8l3 3M15.2 10.8l2.2 2.2", <circle cx="8.6" cy="17.4" r="5" />),
  local: line("M4 6h18v12H4zM10 22h6M13 18v4"),
  /** Athena's own sign, as at the top of the page. */
  theta: line("M1 13h24", <ellipse cx="13" cy="13" rx="8.5" ry="9.9" />),
  words: line("M4 7h18M4 13h13M4 19h16"),
  tell: line("M4 13h15M14 7l6 6-6 6"),
  ask: line("M9 9.5a4 4 0 1 1 5.6 3.7c-1 .5-1.6 1.2-1.6 2.6M13 20v.1"),
  note: line("M5 4h12l4 4v14H5zM9 12h8M9 17h5"),
  type: line("M3 8h20v11H3zM7 12h.1M11 12h.1M15 12h.1M19 12h.1M8 15.6h10"),
  later: line("M4 13h18"),
  done: line("M5 13.6l5.2 5.2L21 8"),
  all: line("M3 13h20", <ellipse cx="13" cy="13" rx="7.6" ry="8.8" />),
  ear: line("M3 11v4M8 7v12M13 3v20M18 7v12M23 11v4"),
  six: line("", [5, 13, 21].flatMap((x) => [8, 18].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.7" />))),
  night: sky("night"),
  dusk: sky("dusk"),
  day: sky("day"),
  sun: line("M3 18h20M6.5 18a6.5 6.5 0 0 1 13 0M13 5v2.6M4.8 8.8l1.9 1.9M21.2 8.8l-1.9 1.9"),
  brush: line("M22 4C16.500 6.200 12 10.500 9.800 15l2.200 2.200C16.500 15 21 10.500 22 4zM9 15.600c-2.700 0-3.300 2.200-3.300 3.800 0 1.100-.7 1.900-1.600 2.200 3.200.9 7 0 7-3.800"),
  talk: line("M3 12v2M6.5 9v8M10 6v14M13.5 9.5v7M17.5 11h.1M21 7.5a7.8 7.8 0 0 1 0 11M17.8 9.6a4.6 4.6 0 0 1 0 6.8"),
};

const isBrand = (id: MarkId): id is BrandId & MarkId => !(id in MARKS);

export function Mark({ id }: { id: MarkId }) {
  return isBrand(id) ? <Brand id={id} /> : <>{MARKS[id]}</>;
}

/** Her sign, as it stands at the top: the oval is what holds her, the line is yours to touch. */
export const Theta = () => (
  <svg viewBox="0 0 100 100" className="lm-mt-theta" aria-hidden="true" focusable="false">
    <ellipse cx="50" cy="50" rx="32.8" ry="38" />
    <path d="M4 50h92" />
  </svg>
);
