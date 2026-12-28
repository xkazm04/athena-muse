// Every word the map itself says. The map says none by its own: its owner gives them, in the language of the page.

import type { Kind } from "./scene";
import type { LabState } from "../../../lib/contract";

/** What a thing is, for one who hears it: names, not ids. */
export interface ThingFacts {
  kind: Kind;
  name: string;
  text: string;
  state: LabState;
  /** Something under it changed. */
  again: boolean;
  /** Her question or what an answer to it would do to this one. */
  sign: "asked" | "new" | "changed" | "out" | null;
  /** What it does not fit with. */
  clash: readonly string[];
  /** What it rests on, and what rests on it. */
  on: readonly string[];
  by: readonly string[];
}

export interface MapWords {
  /** Heard, not seen: the canvas with what is really on it, a thing, an area's name. */
  canvas: (name: string, n: { areas: number; decisions: number; ideas: number; ties: number; asked: readonly string[] }) => string;
  thing: (t: ThingFacts) => string;
  area: (name: string, count: number, waits: number) => string;
  /** Beside an area's name from far away, in place of a tab on each: how many there are to be looked at. */
  marked: (n: number) => string;
  /** Said once after it was done: moved, gone to another area, rests on another one now, or back where it was. */
  moved: (n: number) => string;
  went: (name: string, area: string) => string;
  rests: (name: string, on: string) => string;
  put: (name: string) => string;
  /** The design as a list, and what one can do there. */
  list: (name: string) => string;
  open: string;
  rewrite: string;
  addTo: (area: string) => string;
  /** Several picked: how many, and what can be done with them. */
  picked: (n: number) => string;
  /** To another area: a list of them. */
  move: string;
  ask: string;
  out: string;
  /** At the one that is looked at: what can be done with it, and what else. */
  acts: (name: string) => string;
  about: string;
  keepIt: string;
  keepAll: (n: number) => string;
  leaveIt: string;
  /** An idea: taken, or not. */
  take: string;
  refuse: string;
  holds: string;
  others: string;
  /** Writing on the ground: a new thought, or a decision's own words. */
  write: string;
  reword: (name: string) => string;
  name: string;
  text: string;
  /** Where a new thought goes. */
  into: (area: string) => string;
  /** What it would rest on. */
  on: (name: string) => string;
  keep: string;
  /** Asked once before words are thrown away: the question, yes, and no. */
  lose: string;
  drop: string;
  stay: string;
  /** Finding: the field, how many fit (`nth` is 0 before one goes to the first), and its buttons. */
  find: string;
  hits: (nth: number, count: number) => string;
  before: string;
  next: string;
  close: string;
  /** The buttons in the corner: what they are for, further away, how near one is (a press: 100 %), nearer, all of it. */
  zoom: string;
  farther: string;
  percent: (n: number) => string;
  full: string;
  closer: string;
  all: string;
  /** Arranges all of it anew; the newest step back; and there again. */
  tidy: string;
  undo: string;
  redo: string;
  /** No card is on the screen. */
  back: string;
  /** Something was changed outside of what one sees: this after its name when more lie that way. */
  more: (n: number) => string;
}
