/** Who moves the focus: the keyboard, or a pointer. The browser hands a ring on when a script moves the focus, so
 *  what was pressed with the mouse would keep a thick coloured line. `data-by` on the root says it for all pages, and
 *  `ring.css` draws a ring only for somebody who goes by the keyboard. */

/** Keys that go from one thing to the next. Letters, Enter and Escape are used with the mouse as well. */
const GOES = new Set(["Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown", "F6"]);
const WRITES = "input, textarea, select, [contenteditable]";

export function watchRing(root: HTMLElement = document.documentElement): () => void {
  const by = (who: "keys" | "pointer") => {
    if (root.dataset.by !== who) root.dataset.by = who;
  };
  const down = (e: KeyboardEvent) => {
    if (!GOES.has(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    // in a field an arrow moves within the words; Tab leaves it
    if (e.key !== "Tab" && e.target instanceof Element && e.target.closest(WRITES)) return;
    by("keys");
  };
  const press = () => by("pointer");
  by("pointer");
  window.addEventListener("keydown", down, true);
  window.addEventListener("pointerdown", press, true);
  return () => {
    window.removeEventListener("keydown", down, true);
    window.removeEventListener("pointerdown", press, true);
  };
}
