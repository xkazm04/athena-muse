// Every word the map itself says. The map says none by its own: its owner gives them, in the language of the page.

export interface MapWords {
  /** Several picked: how many, and what can be done with them. */
  picked: (n: number) => string;
  move: string;
  ask: string;
  out: string;
}
