// How wide the words of a name are, so that how many lines it takes at any width is counted and not laid
// out: a canvas is tried at dozens of sizes before it is drawn once. Widths are in ems of the text's own
// letters, so one measure holds for every size.

/** A name's pieces between the places a line may break: each its width, and the space before it. */
export type Text = readonly { width: number; space: number }[];
export type Measure = (text: string, weight: number) => number;

/** Pieces a line may break between: after a space, after a hyphen inside a word, and between the signs of a
 *  script that is written without spaces. */
const PIECES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]*?[\p{L}\p{N}][-\u2010\u2013\u2014](?=\p{L})|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu;

const JOINED = /\p{Script=Arabic}/u;
/** Spaced letters are drawn one by one, "ff" and "tt" too: a sign between them keeps them from being measured as one. */
const apart = (text: string): string => text.replace(/[ft](?=[a-z])/g, "$&\u200c");

/** `text` as its pieces. `spacing` is its letter spacing in ems; `after` a mark that stays with its last word. */
export function piecesOf(text: string, weight: number, measure: Measure, spacing = 0, after = 0): Text {
  const space = measure(" ", weight) + spacing;
  const out: { width: number; space: number }[] = [];
  let end = -1;
  for (const m of text.matchAll(PIECES)) {
    // letters that join are never spaced
    out.push({ width: measure(spacing ? apart(m[0]) : m[0], weight) + (JOINED.test(m[0]) ? 0 : spacing * m[0].length), space: m.index === end || !out.length ? 0 : space });
    end = m.index + m[0].length;
  }
  if (out.length) out[out.length - 1]!.width += after;
  return out;
}

/** The lines `text` takes at `width` ems, as a browser fills them: a piece that does not fit goes to the next
 *  line, and one wider than a line is broken. */
export function linesOf(text: Text, width: number): number {
  if (width <= 0) return text.length;
  let lines = 1;
  let used = 0;
  for (const p of text) {
    if (used && used + p.space + p.width > width) {
      lines += 1;
      used = 0;
    } else if (used) used += p.space;
    used += p.width;
    while (used > width) {
      lines += 1;
      used -= width;
    }
  }
  return lines;
}

/** Measures in the page's own face and direction: another one asks for a new measure. Read at 100 px, so no hinting of a small size is taken for its width. */
export function measureIn(family: string): Measure {
  const pen = typeof document === "undefined" ? null : document.createElement("canvas").getContext?.("2d");
  // a full stop after Latin letters stands on their other side in a line from the right, and keeps off them there
  if (pen) pen.direction = document.documentElement.dir === "rtl" ? "rtl" : "ltr";
  const known = new Map<string, number>();
  return (text, weight) => {
    const key = `${weight}:${text}`;
    let width = known.get(key);
    if (width === undefined) {
      if (pen) pen.font = `${weight} 100px ${family}`;
      // without a page to draw on, half an em a letter
      width = pen ? pen.measureText(text).width / 100 : text.length / 2;
      known.set(key, width);
    }
    return width;
  };
}
