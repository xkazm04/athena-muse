// The main window's own frame (ADR 0124). The system draws none around it, so the strip at its top moves it, a
// double click there fills the screen, and the three controls stand at its end (WindowControls.tsx). Where the
// system does draw one (macOS), and in a browser tab, nothing of this is there.

import { create } from "zustand";
import { ownFrame, startDrag, type WindowFrame } from "../../lib/windows";

interface Framed {
  /** Null until it is known, and wherever the system draws the frame. */
  frame: WindowFrame | null;
  maximized: boolean;
}
export const useFrame = create<Framed>()(() => ({ frame: null, maximized: false }));

/** How wide the controls are: whatever ends at the window's corner leaves them this much (shell/window.css). */
export const CONTROLS_PX = 132;

/** What a hand uses, reads or selects in the strip is never the window being moved. */
const USED = "a, button, input, textarea, select, label, [role], [contenteditable], [tabindex], [data-pop]";

/** The strip: the bar of the page that shows, whatever its height is. */
function onStrip(e: MouseEvent): boolean {
  const target = e.target as Element | null;
  if (e.button !== 0 || !target?.closest) return false;
  const strip = target.closest("[data-strip]");
  if (!strip) return false;
  const used = target.closest(USED);
  return !used || !strip.contains(used);
}

/** Takes the frame over, once per window. Answers how it is given back. */
export function takeFrame(): () => void {
  let gone = false;
  let undo = () => {};
  const take = async () => {
    const frame = await ownFrame();
    if (!frame || gone) return;
    const read = () => void frame.maximized().then((maximized) => useFrame.setState({ maximized }), () => undefined);
    const down = (e: MouseEvent) => {
      if (!onStrip(e)) return;
      e.preventDefault();
      void (e.detail === 2 ? frame.toggle() : startDrag()).catch(() => undefined);
    };
    document.documentElement.style.setProperty("--lm-win", `${CONTROLS_PX}px`);
    window.addEventListener("mousedown", down);
    useFrame.setState({ frame });
    read();
    const off = await frame.sized(read);
    undo = () => {
      off();
      window.removeEventListener("mousedown", down);
      document.documentElement.style.removeProperty("--lm-win");
      useFrame.setState({ frame: null, maximized: false });
    };
    if (gone) undo();
  };
  void take().catch(() => undefined);
  return () => {
    gone = true;
    undo();
  };
}
