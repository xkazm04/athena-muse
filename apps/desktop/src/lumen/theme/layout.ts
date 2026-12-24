// The layout constants of a page the model composes (COMPOSING.md "Layout constants"). Each is a design
// rule learnt from a played page, not a person's setting: none changes what is spent or decided, only how
// what is there is laid out, so none is in the settings catalogue. The widths and sizes reach the sheets as
// custom properties set on the frame (LumenShell), so this module is their one home.

import type { CSSProperties } from "react";

/** Fewer listings than this are said in a sentence, not drawn on a range: three to five dots across the
 *  panel is a widget around one line (the flat and the sale). */
export const STRIP_MIN = 6;

/** Beside a question, her words show their first whole sentences up to about this many letters, the rest
 *  on "Read all": four clamped lines ended mid-phrase (the wedding). */
export const LEAD = 220;

/** Beside parts, her words past her note are a piece of writing, and a part of the page, from this many
 *  characters on; shorter, they are a note and stay with the questions (the job ad redrawn). */
export const WRITTEN = 600;

/** Reading widths: how wide a run of words or a row of figures may stand before its eye travel is too far.
 *  An opened list: a step's words and "in 22 days" stood 1,100 px apart (the wedding). A table: "Coffee
 *  (kg)" stood 600 px from its 8 (the café at 1920). An opened board: a line and its price. Her writing and
 *  her plain answer: a line of prose. A range of listings: a scale of a handful, not a rule across the
 *  stage (the flat). */
export const READING = {
  list: "64em",
  table: "72em",
  board: "80em",
  prose: "68ch",
  range: "40em",
} as const;

/** Sizes a part keeps whatever its place: a route's stop has a floor, past which the route wraps onto more
 *  rows (nine 120 px stops wrapped to four lines each, the trip); a collage is as tall as a handful of
 *  figures read, and gives way below it (nine figures took 1190 x 640 px, the wedding at 1920). */
export const SIZES = {
  stop: "13em",
  collage: "18em",
  /** A need page's first two rows are as tall as what stands in them, up to this each, the last taking the
   *  rest: a dashboard's figure is a band, not a third of the page (flat at 1920, mortgage, Spanish). */
  row: "34%",
  /** Measured, a part under the overview with lines to show takes up to this, its lines first, and the
   *  overview the rest (the Spanish plan's practice table, 1 of 5 rows under a board of 14). */
  under: "50%",
} as const;

/** What a card may leave empty of its place before the room goes to a part with more to show: a quarter
 *  (the critic's rule; the trip's map card stood 60% empty beside a checklist hiding a step). */
export const SLACK = 0.25;

/** The widths and sizes as the sheets read them (`var(--lm-read-table)`, `var(--lm-size-stop)`). */
export const LAYOUT_VARS: CSSProperties = Object.fromEntries([
  ...Object.entries(READING).map(([k, v]) => [`--lm-read-${k}`, v]),
  ...Object.entries(SIZES).map(([k, v]) => [`--lm-size-${k}`, v]),
]) as CSSProperties;
