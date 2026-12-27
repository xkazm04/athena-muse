// A card in the language of the scene. The line stands on it in small, and tells what the words beside it say: what she
// does stands above the line, in her colour, and what you do stands below it, in yours. Speaking is a wave, writing is
// dashes, and what nobody has decided yet is a dashed line (ADR 0113).
//
// Time runs along the line the way the page is read. It is decoration beside words that say the same, so it has no name.

import type { ScoreId } from "../view";

const WIDE = 96;
const HIGH = 36;
const LINE = HIGH / 2;

/** `wave` has a body, `words` are thick and short, as a `mark` is, `dots` are points, `maybe` is dashed. */
interface Stroke {
  who: "hers" | "yours" | "line";
  as?: "wave" | "words" | "mark" | "dots" | "maybe";
  d: string;
}

const n = (x: number): string => String(Math.round(x * 10) / 10);
/** Hills on one side of the line, as a voice makes them: 1 above it, -1 below. */
function wave(side: 1 | -1, heights: readonly number[], from = 4, to = WIDE - 4): string {
  const w = (to - from) / heights.length;
  return heights.reduce((d, h, i) => {
    const [a, b] = [from + i * w, from + (i + 1) * w];
    const [mid, top] = [(a + b) / 2, LINE - side * h];
    return `${d}C${n(a + w * 0.28)} ${LINE} ${n(mid - w * 0.3)} ${n(top)} ${n(mid)} ${n(top)}S${n(b - w * 0.28)} ${LINE} ${n(b)} ${LINE}`;
  }, `M${from} ${LINE}`);
}
/** A row of written words: how long each of them is. */
function words(y: number, lengths: readonly number[], from = 5, gap = 4.6): string {
  let x = from;
  return lengths.map((l) => ((x += l + gap), `M${n(x - l - gap)} ${y}h${l}`)).join("");
}
/** Over the line from here to there in one go. */
const leap = (from: number, to: number, high: number): string =>
  `M${n(from)} ${LINE}C${n(from + (to - from) * 0.2)} ${n(LINE - high * 1.3)} ${n(to - (to - from) * 0.2)} ${n(LINE - high * 1.3)} ${n(to)} ${LINE}`;
const dots = (y: number, at: readonly number[]): string => at.map((x) => `M${n(x)} ${y}h0`).join("");
/** A level line that gives way at some places. */
function bent(y: number, at: readonly number[], deep: number): string {
  const way = at.map((x) => `H${n(x - 10)}C${n(x - 4.5)} ${y} ${n(x - 4.5)} ${y + deep} ${n(x)} ${y + deep}S${n(x + 4.5)} ${y} ${n(x + 10)} ${y}`);
  return `M2 ${y}${way.join("")}H${WIDE - 2}`;
}

const THE_LINE: Stroke = { who: "line", d: `M0 ${LINE}H${WIDE}` };
const HER_VOICE: Stroke = { who: "hers", as: "wave", d: wave(1, [5, 12, 8, 15, 10, 5]) };
const YOUR_VOICE: Stroke = { who: "yours", as: "wave", d: wave(-1, [6, 11, 15, 7, 12, 5]) };
const HER_WORDS: Stroke = { who: "hers", as: "words", d: words(LINE - 8.5, [12, 6, 10, 15, 6, 9]) };
const YOUR_WORDS: Stroke = { who: "yours", as: "words", d: words(LINE + 8.5, [9, 14, 6, 11, 5, 13]) };

/** The rows of three short messages. */
const LETTERS = [
  [5, [8, 11], [13, 5]],
  [37, [12, 7], [6, 12]],
  [69, [6, 13], [10, 6]],
] as const;
const letters = (side: 1 | -1): string => LETTERS.map(([x, first, second]) => words(LINE - side * 6.5, first, x, 3.4) + words(LINE - side * 12, second, x, 3.4)).join("");

const MOST = 6;
const places = (of: number): number[] => Array.from({ length: Math.min(of, MOST) }, (_, i) => 4 + ((i + 0.5) * (WIDE - 8)) / MOST);
const STEP = (WIDE - 8) / MOST;
const PUSHED = [19, 48, 77];
/** So many steps are the whole line. */
export const FAR = 10;

/** `count`: how many questions there are, or how far she may go (1 to FAR). */
const SCORES: Record<ScoreId, (count: number) => readonly Stroke[]> = {
  // how you talk to her
  speak: () => [THE_LINE, YOUR_VOICE],
  write: () => [THE_LINE, YOUR_WORDS],
  // how the two of you talk
  talk: () => [THE_LINE, HER_VOICE, YOUR_VOICE],
  half: () => [THE_LINE, HER_VOICE, YOUR_WORDS],
  text: () => [THE_LINE, HER_WORDS, YOUR_WORDS],
  // she asks and you answer, one after the other; or she takes it all in one go
  asks: (count) => [
    THE_LINE,
    { who: "hers", d: places(count).map((x) => leap(x - STEP / 2 + 1.2, x + STEP / 2 - 1.2, 9)).join("") },
    { who: "yours", as: "dots", d: dots(LINE + 8, places(count)) },
  ],
  // she goes on until she comes to your mark
  stops: (count) => {
    const wide = (WIDE - 8) / FAR;
    const steps = Array.from({ length: Math.min(count, FAR) }, (_, i) => leap(2 + i * wide + 0.9, 2 + (i + 1) * wide - 0.9, 8));
    const end = 2 + steps.length * wide + 2.4;
    return [THE_LINE, { who: "hers", d: steps.join("") }, { who: "yours", as: "mark", d: `M${n(end)} ${LINE - 10}V${LINE + 10}` }];
  },
  takes: (count) => [THE_LINE, { who: "hers", d: leap(4, WIDE - 4, 14) }, { who: "hers", as: "dots", d: dots(LINE, places(count)) }],
  // the line is what you want, and this is what she does to it
  push: () => [
    { who: "yours", d: bent(LINE, PUSHED, 10) },
    { who: "hers", d: PUSHED.map((x) => bentOnly(x)).join("") },
  ],
  once: () => [
    { who: "yours", d: bent(LINE, [PUSHED[0]!], 10) },
    { who: "hers", d: bentOnly(PUSHED[0]!) },
  ],
  along: () => [
    { who: "yours", d: `M2 ${LINE}H${WIDE - 2}` },
    { who: "hers", d: `M2 ${LINE - 6}H${WIDE - 2}` },
  ],
  // what you wrote, and hers after it; or only her own even hand
  copy: () => [THE_LINE, { who: "yours", as: "words", d: letters(-1) }, { who: "hers", as: "words", d: letters(1) }],
  own: () => [THE_LINE, { who: "hers", as: "words", d: words(LINE - 6.5, [18, 18, 18]) + words(LINE - 12, [18, 18, 18]) }],
  // your words go up to her, and hers come back; it is still to come; once more; from another place; not now
  send: () => [THE_LINE, { who: "yours", as: "words", d: words(LINE + 8.5, [9, 13]) }, { who: "yours", d: `M40 ${LINE + 8.5}C52 ${LINE + 8.5} 50 ${LINE - 8} 62 ${LINE - 8}` }, { who: "hers", as: "dots", d: dots(LINE - 8, [71, 80, 89]) }],
  awaits: () => [THE_LINE, { who: "yours", as: "words", d: words(LINE + 8.5, [9, 13]) }, { who: "hers", as: "maybe", d: leap(42, WIDE - 4, 13) }],
  again: () => [THE_LINE, { who: "hers", as: "maybe", d: leap(6, 44, 11) }, { who: "hers", d: leap(52, 90, 11) }],
  other: () => [
    { who: "line", as: "maybe", d: `M0 ${LINE + 7}H${WIDE}` },
    { who: "hers", d: `M2 ${LINE + 7}H34C46 ${LINE + 7} 44 ${LINE - 7} 56 ${LINE - 7}H${WIDE - 2}` },
  ],
  rest: () => [{ who: "line", as: "maybe", d: `M0 ${LINE}H${WIDE}` }],
  // she asks, and there is a place for what you say
  asked: () => [THE_LINE, { who: "hers", d: leap(6, 40, 12) }, { who: "yours", as: "maybe", d: `M48 ${LINE + 9}H${WIDE - 4}` }],
};

/** Her line where it presses on yours, a little above it. */
function bentOnly(x: number): string {
  const y = LINE - 6;
  return `M${n(x - 12)} ${y}C${n(x - 5)} ${y} ${n(x - 5)} ${LINE + 4} ${n(x)} ${LINE + 4}S${n(x + 5)} ${y} ${n(x + 12)} ${y}`;
}

export function Score({ id, count = MOST }: { id: ScoreId; count?: number }) {
  return (
    <svg viewBox={`0 0 ${WIDE} ${HIGH}`} className="lm-mt-score" data-score={id} aria-hidden="true" focusable="false">
      {SCORES[id](count).map((s, i) => (
        <path key={i} data-who={s.who} data-as={s.as} d={s.d} />
      ))}
    </svg>
  );
}
