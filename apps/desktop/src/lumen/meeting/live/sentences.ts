// A text as the sentences she says one after the other. The first one is made as early as it can be, so a long
// first sentence is cut at a comma: she begins to speak while the rest is still being made.

/** A full stop that does not end a sentence: "Mr.", "e.g.", an initial, a number. */
const GOES_ON = /(?:\b(?:Mr|Mrs|Ms|Dr|St|Prof|vs|e\.g|i\.e|approx|incl|No)|\b\p{L}|\d)\.$/u;
const END = /[.!?…]+["”’')\]]*(?=\s)|\n+/g;
const BREATH = /[,;:–—](?=\s)/g;
/** The voice makes at most 509 sounds at a time, and a long piece keeps the person waiting. */
const LONG = 190;

export function sentences(text: string): string[] {
  const out: string[] = [];
  let rest = text;
  const cut = () => {
    for (;;) {
      const at = cutAt(rest, !out.length);
      if (at <= 0) return;
      const sentence = rest.slice(0, at).trim();
      rest = rest.slice(at);
      if (sentence) out.push(sentence);
    }
  };
  // The end of the text does not count as the end of a sentence at first: a single sentence, too, is cut at an
  // early comma, and she begins that much sooner.
  cut();
  rest += " ";
  cut();
  if (rest.trim()) out.push(rest.trim());
  return out;
}

/** Where the next sentence ends, or a number below 1. */
function cutAt(text: string, first: boolean): number {
  const end = [...text.matchAll(END)].find((m) => /[\n!?…]/.test(m[0]) || !GOES_ON.test(text.slice(0, m.index + 1)));
  let at = end ? end.index + end[0].length : -1;
  const breaths = (upto = text.length) => [...text.slice(0, upto).matchAll(BREATH)].map((m) => m.index);

  if (first && (at < 0 || at > 90)) {
    const early = breaths().find((i) => text.slice(0, i).trim().split(/\s+/).length >= 5);
    if (early !== undefined && (at < 0 || early < at)) at = early + 1;
  }
  if (at < 0 && text.length > LONG) {
    const last = breaths(LONG).at(-1);
    at = last === undefined ? text.lastIndexOf(" ", LONG - 10) : last + 1;
  } else if (at > 230) {
    const last = breaths(200).at(-1);
    if (last !== undefined && last > 40) at = last + 1;
  }
  return at;
}
