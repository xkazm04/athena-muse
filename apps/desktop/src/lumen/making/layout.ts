// How the pictures of a round stand on the line (ADR 0192): side by side and as large as the page lets them, or one
// large in the middle and the others small beside it, in the same order. All of it in px, from the beginning of the
// line; a picture is as large as the largest would be, and made smaller, so that nothing is laid out while it moves.

export interface Room {
  width: number;
  /** The height of the line: the pictures stand on it. */
  line: number;
  /** Where they may begin: under her words, or under the bar when nothing is said. */
  words: number;
  top: number;
  /** Where whoever asks ends, and where the page does. */
  from: number;
  to: number;
}

export interface Spot {
  /** Its middle. */
  x: number;
  /** How much of the largest it is. */
  k: number;
}

/** A drawn picture is two wide and three high (`shape: "tall"` in athena.pictures). */
const WIDE = 2 / 3;
const GAP = 10;
/** The small ones beside a large one, as far as there is room for that. */
const SMALL = 0.36;
/** So much of the page the large one may take. */
const MOST = 0.42;

/** The picture that is looked at alone. */
export function largestIn({ width, line, top }: Room): { w: number; h: number } {
  const w = Math.max(1, Math.min((line - top) * WIDE, width * MOST));
  return { w, h: w / WIDE };
}

export function standingIn(room: Room, n: number, large: number | null): Spot[] {
  const { w, h } = largestIn(room);
  const { from, to, width, line, words } = room;
  if (large === null) {
    const each = (to - from) / Math.max(1, n);
    const k = Math.min(1, (line - words) / h, (each - GAP) / w);
    // few of them stand together, not each alone in a wide place
    const step = Math.min(each, w * k + 5 * GAP);
    const middle = (from + to) / 2;
    return Array.from({ length: n }, (_, i) => ({ x: middle + (i - (n - 1) / 2) * step, k }));
  }
  const middle = width / 2;
  const beside = (many: number, space: number) => Math.min(SMALL, ((space - GAP) / Math.max(1, many) - GAP) / w);
  const before = beside(large, middle - w / 2 - from);
  const after = beside(n - 1 - large, to - middle - w / 2);
  return Array.from({ length: n }, (_, i) => {
    if (i === large) return { x: middle, k: 1 };
    const [k, by] = i < large ? [before, i - large] : [after, i - large];
    const step = w * k + GAP;
    return { x: middle + Math.sign(by) * (w / 2 + GAP + (Math.abs(by) - 0.5) * step), k };
  });
}
