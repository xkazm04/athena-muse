// A colour that is only looked at (ADR 0127). It goes straight to what wears it and past React: the hand passes over
// ten of them in a second, and not one thing on the page is another one for it. A custom property is all that
// changes, and the browser colours the page anew by itself.

import { useLayoutEffect, type RefObject } from "react";
import { useTrying, type Accent, type LumenPrefs } from "../prefs";
import { wornAccent } from "./wheel";

function wear(page: HTMLElement, accent: Accent): void {
  page.toggleAttribute("data-accent", accent !== "own");
  if (accent === "own") page.style.removeProperty("--lm-own-hue");
  else page.style.setProperty("--lm-own-hue", String(accent));
}

/** What is tried on lies over the kept colour of `page`, which React wrote there (worn.ts), and leaves it as it
 *  was. A page that does not wear the person's colour (`on`) wears none that is tried on either. */
export function useTried(page: RefObject<HTMLElement>, { accent, form }: Pick<LumenPrefs, "accent" | "form">, on = true): void {
  useLayoutEffect(() => {
    const el = page.current;
    if (!el) return;
    if (!on) return wear(el, "own");
    const put = () => wear(el, wornAccent(useTrying.getState().accent ?? accent, form));
    put();
    return useTrying.subscribe(put);
  }, [page, accent, form, on]);
}

/** A hand that only passes shows nothing on the window: it has to stay on a colour for so long. */
const RESTS_MS = 90;

let timer: ReturnType<typeof setTimeout> | undefined;
let next: Accent | null = null;
let following = false;

const show = (accent: Accent | null) => useTrying.setState(accent === null ? {} : { accent }, true);

/** What a hand or the keyboard is on (null: on none any more). From one colour to its neighbour the window does not
 *  go back in between. */
export function lookAt(accent: Accent | null): void {
  clearTimeout(timer);
  timer = setTimeout(show, RESTS_MS, accent);
}

/** What the hand is drawing along the line. The bead is there with every picture; the window follows with every
 *  second one, so there is always one that is free for the bead and for her, however slow the computer is. */
export function follow(accent: Accent): void {
  clearTimeout(timer);
  next = accent;
  if (following) return;
  following = true;
  const put = () => {
    if (next === null) return void (following = false);
    show(next);
    next = null;
    requestAnimationFrame(() => requestAnimationFrame(put));
  };
  put();
}

/** Nothing is tried on any more, from now on. */
export function lookAway(): void {
  clearTimeout(timer);
  next = null;
  show(null);
}
