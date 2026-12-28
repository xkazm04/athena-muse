// What code that lays words out needs of the chosen text size (ADR NEXT-ts): a length that holds letters, at
// that size, and word that the size changed. Both are read off the document, so the scale has one home.

/** `px` as it was drawn for standard letters, at the letters chosen: by the body size (--fs-md, 15 at standard). */
export function inLetters(px: number): number {
  if (typeof document === "undefined") return px; // arithmetic tried without a window
  const md = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--fs-md"));
  return md > 0 ? (px * md) / 15 : px; // nor has a test's document any sheets
}

/** Calls `again` after the text size changes, for a box whose own size does not say so; answers the undoing. */
export function onLetters(again: () => void): () => void {
  if (typeof MutationObserver === "undefined") return () => undefined;
  const seen = new MutationObserver(again);
  seen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-type-scale"] });
  return () => seen.disconnect();
}
