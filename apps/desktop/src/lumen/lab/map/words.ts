// Every word the map itself says. The map says none by its own: its owner gives them, in the language of the page.

export interface MapWords {
  /** Several picked: how many, and what can be done with them. */
  picked: (n: number) => string;
  move: string;
  ask: string;
  out: string;
  /** Writing on the ground: a new thought, or a decision's own words. */
  write: string;
  reword: (name: string) => string;
  name: string;
  text: string;
  /** Where a new thought goes. */
  into: (area: string) => string;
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
  /** No card is on the screen. */
  back: string;
  /** Something was changed outside of what one sees: this after its name when more lie that way. */
  more: (n: number) => string;
}
