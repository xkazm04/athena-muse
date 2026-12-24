/** Ambient motion is for the person looking at the window: while it is hidden, or another window has the
 * keyboard, the root carries `data-away`, and everything that moves by `--ambient` (tokens.css) holds
 * still where it is. What says she works, waits or loads never reads it and keeps moving. */
export function watchAway(): () => void {
  const root = document.documentElement;
  const read = () => root.toggleAttribute("data-away", document.hidden || !document.hasFocus());
  // A frame inside the window that takes the keyboard blurs it too, and the window has it back only after.
  const soon = () => void setTimeout(read, 0);
  read();
  window.addEventListener("focus", read);
  window.addEventListener("blur", soon);
  document.addEventListener("visibilitychange", read);
  return () => {
    window.removeEventListener("focus", read);
    window.removeEventListener("blur", soon);
    document.removeEventListener("visibilitychange", read);
    root.removeAttribute("data-away");
  };
}
