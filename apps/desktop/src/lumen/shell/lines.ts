// Whole lines in a box that scrolls: her reply at rest in the dock and the open header island have a
// height from the layout (the dock's, the bar's and the head's), which rarely holds a whole number of
// lines. Floored to whole lines, the last line shown is never cut through; the rest scrolls into view.

/** The tallest height within `room` that shows whole lines of `line` px only, one line at least. */
export function wholeLines(room: number, line: number): number {
  if (!(room > 0) || !(line > 0)) return room;
  // half a pixel of give: a room the layout rounded a hair under a whole line still holds it
  return Math.max(1, Math.floor((room + 0.5) / line)) * line;
}

/** A line as laid out: its words' top and foot, from the text's top. */
export type LaidLine = { top: number; bottom: number };

/** The tallest height within `room` that ends before the first line it would cut, one line at least.
 *  Measured from the lines themselves, so a smaller line (the island's "You: ...") counts as what it is. */
export function wholeHeight(room: number, lines: readonly LaidLine[]): number {
  const cut = lines.find((l) => l.bottom > room + 0.5);
  if (!cut || !(room > 0)) return room;
  const first = lines[0]!;
  return cut === first ? Math.ceil(first.bottom) : Math.max(Math.ceil(first.bottom), Math.floor(cut.top));
}

/** The text's lines as laid out: its words' boxes (text only, so a block inside counts line by line),
 *  those that share a line merged, from the text's top. Read down to the first words that begin below
 *  `room`, which no fit asks about: a long reply costs what is seen of it, not its length. */
function laidLines(el: HTMLElement, cs: CSSStyleDeclaration, room: number): LaidLine[] {
  const doc = el.ownerDocument;
  const range = doc.createRange();
  if (typeof range.getClientRects !== "function") return [];
  const top = el.getBoundingClientRect().top + el.clientTop + (parseFloat(cs.paddingTop) || 0) - el.scrollTop;
  const boxes: DOMRect[] = [];
  const walk = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    range.selectNodeContents(n);
    let above = false;
    for (const r of range.getClientRects()) {
      if (r.height <= 0) continue;
      boxes.push(r);
      above ||= r.top - top <= room;
    }
    if (boxes.length && !above && boxes[boxes.length - 1]!.top - top > room) break;
  }
  boxes.sort((a, b) => a.top - b.top);
  const lines: LaidLine[] = [];
  for (const r of boxes) {
    const last = lines[lines.length - 1];
    if (last && r.top < last.bottom - 1) last.bottom = Math.max(last.bottom, r.bottom - top);
    else lines.push({ top: r.top - top, bottom: r.bottom - top });
  }
  return lines;
}

/** Holds a scrolling text to whole lines: the height its sheet allows, ending before the first line it
 *  would cut (or floored to a whole number of its line height where lines cannot be measured). A sheet
 *  that sets no height in px leaves it as it is. Call it after layout, and again when the room, the
 *  words or the text size change. */
export function fitWholeLines(el: HTMLElement | null | undefined): void {
  if (!el) return;
  el.style.removeProperty("max-block-size");
  const cs = getComputedStyle(el);
  const room = parseFloat(cs.getPropertyValue("max-block-size") || cs.maxHeight);
  if (!Number.isFinite(room)) return;
  const lines = laidLines(el, cs, room);
  const line = parseFloat(cs.lineHeight);
  if (!lines.length && !Number.isFinite(line)) return;
  el.style.setProperty("max-block-size", `${lines.length ? wholeHeight(room, lines) : wholeLines(room, line)}px`);
}
