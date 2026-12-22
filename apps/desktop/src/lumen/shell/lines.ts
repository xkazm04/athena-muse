// Whole lines in a box that scrolls: her reply at rest in the dock and the open header island have a
// height from the layout (the dock's, the bar's and the head's), which rarely holds a whole number of
// lines. Floored to whole lines, the last line shown is never cut through; the rest scrolls into view.

/** The tallest height within `room` that shows whole lines of `line` px only, one line at least. */
export function wholeLines(room: number, line: number): number {
  if (!(room > 0) || !(line > 0)) return room;
  // half a pixel of give: a room the layout rounded a hair under a whole line still holds it
  return Math.max(1, Math.floor((room + 0.5) / line)) * line;
}

/** Holds a scrolling text to whole lines: the height its sheet allows, floored to a whole number of its
 *  lines. A sheet that sets no height in px leaves it as it is. Call it after layout, and again when the
 *  room or the text size changes. */
export function fitWholeLines(el: HTMLElement | null | undefined): void {
  if (!el) return;
  el.style.removeProperty("max-block-size");
  const cs = getComputedStyle(el);
  const room = parseFloat(cs.getPropertyValue("max-block-size") || cs.maxHeight);
  const line = parseFloat(cs.lineHeight);
  if (!Number.isFinite(room) || !Number.isFinite(line)) return;
  el.style.setProperty("max-block-size", `${wholeLines(room, line)}px`);
}
