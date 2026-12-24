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
 *  her plain answer: a line of prose, about 65 characters (at 68 her rule's card missed half the page at 1366
 *  by 9 px, and its table stood under it, the café). A range of listings: a scale of a handful, not a rule across the
 *  stage (the flat). */
export const READING = {
  list: "64em",
  table: "72em",
  board: "80em",
  prose: "65ch",
  range: "40em",
} as const;

/** Sizes a part keeps whatever its place: a route's stop has a floor, past which the route wraps onto more
 *  rows (nine 120 px stops wrapped to four lines each, the trip); a collage is as tall as a handful of
 *  figures read, and gives way below it (nine figures took 1190 x 640 px, the wedding at 1920). */
export const SIZES = {
  stop: "13em",
  collage: "18em",
} as const;

/** The spans a part may take on a need's page, of its twelve columns (needs/compose.ts): a quarter, a
 *  third, a half, two thirds and the row; each part takes the smallest that holds its content's width. */
export const SPANS = [3, 4, 6, 8, 12] as const;

/** How narrow a part may be drawn to share a row, of its own width, and never under `PART_MIN` px: past
 *  them a table's heads break word by word (the layout weighs what narrowing costs, `NARROW_COST`). */
export const NARROWEST = 0.4;
export const PART_MIN = 320;

/** What the layout weighs, in px of lines hidden: a px of the answer's lines counts this many (it leads);
 *  a px a part is drawn narrower than its width, this much; ground left empty in a row while a part cuts,
 *  this much of the row's height per its share of the width (the director, z- pass: the flat's table at
 *  2 rows beside an empty half of the page). */
export const LEAD_WEIGHT = 2;
export const NARROW_COST = 0.1;
export const EMPTY_COST = 1;

/** Ground beside a row's cards wider than this share of the stage, while a part shows "N more": lines a
 *  layout strands (compose.ts `stranded`, the check of the night's shots). */
export const STRANDED = 0.25;

/** Px a wider card must save to be widened into its row's leftover: about a line; less, it is a wider
 *  card for nothing (the dinners' seven steps across 1318 px for 4 px). */
export const MIN_GAIN = 24;

/** Px of the line under a part's last whole line that says how many stand aside ("N more", "Read all"),
 *  counted in its floor and its least. */
export const MORE_LINE = 28;

/** Px of the cue at an opened part's foot that says more stands below (wholeEnd.ts `cue`, needs.css
 *  `[data-more]`): its line and its padding, kept free under the last whole row. */
export const CUE = 26;

/** Px of an overview's graphic it keeps while it can, under its head: a band of figures, stops or columns
 *  (at 160 the Spanish plan's board was given 200 px and drew 156, the steps under it losing theirs). */
export const GRAPHIC_FLOOR = 116;

/** Px under which an overview is a band and sets its head beside its graphic; given more, its head stands
 *  above it, the graphic across the card: beside, a hero figure owned a full-height empty column (the
 *  trip's ¥1,515,400 over 350 px of nothing, the last critic). */
export const BAND_MAX = 240;

/** Lines past which a collage may fold its smallest into one tile: the wedding's nine lines had folded to
 *  four and "5 smaller lines", the fold outgrowing the lines it stood beside (the last critic). */
export const FOLD_FROM = 8;

/** The widths and sizes as the sheets read them (`var(--lm-read-table)`, `var(--lm-size-stop)`). */
export const LAYOUT_VARS: CSSProperties = Object.fromEntries([
  ...Object.entries(READING).map(([k, v]) => [`--lm-read-${k}`, v]),
  ...Object.entries(SIZES).map(([k, v]) => [`--lm-size-${k}`, v]),
]) as CSSProperties;
