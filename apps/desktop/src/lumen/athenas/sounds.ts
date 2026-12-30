// The small sound a package comes with, by what she is made of, as each of the fourteen has one (meeting/forms.ts).

import type { Chimes } from "../meeting/forms";
import type { Matter } from "./matters";

const beats = (c: Chimes, at: readonly number[], play: (i: number) => void) => at.forEach((ms, i) => (ms ? c.later(ms, () => play(i)) : play(i)));

const HERALD: Record<Matter, (c: Chimes) => void> = {
  // something cracks in the heat, and then it glows
  embers(c) {
    const hz = [760, 540, 910, 620, 830, 480];
    beats(c, [0, 90, 130, 290, 380, 520], (i) => c.tick(0.55, hz[i]));
    c.chord([110, 164.81, 220], 0.036, 0.9, 3.4);
  },
};

/** While it is not known what she is made of: the light sound of one who simply comes. */
export function heraldOf(matter: Matter | undefined, c: Chimes): void {
  if (matter) HERALD[matter](c);
  else c.chord([293.66, 440, 587.33], 0.024, 0.7, 3.4, 0.12);
}
