// From one page to the next. The page that goes is a picture the browser takes of it (a view transition whose
// scope is the stage, so the bar, the dock and all that moves in them go on living); the page that comes is the
// real one, there from its first frame, and it can be used at once. So no stage ever stands there twice, and
// what a stage registers with the shell is always one stage's.
//
// The browser takes its picture just before it draws, so the shell shows the old page for one frame longer:
// `usePassage` answers with the page to show. The last address wins: a third one, given while the first change
// is under way, takes its place, and nothing waits in a line. Where there is no picture to be had (calm, a
// hidden window, a browser that has none, a test), the page changes in the same moment, as it always did.

import { createContext, useContext, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import type { Route } from "../../main/route";
import { useMain } from "../../main/store";
import { arrive, type Coming } from "./arrive";
import { courseOf, offsets, samePage } from "./course";
import { canMove } from "./move";
import { pageComes, pageGoes } from "./turns";
import "./motion.css";

/** A stage that can take a picture of itself (Chromium 147, the window's own engine is newer). */
interface Scope extends HTMLElement {
  startViewTransition?(change: () => void): ViewTransition;
}

/** A browser that is too busy to take its picture is not waited for: the page changes after this (ms). */
const LATEST = 100;

const quiet = () => undefined;

/** Settles when the old page begins to fade, or is not going to. */
const fades = (picture: ViewTransition): Promise<unknown> => Promise.race([picture.ready.catch(quiet), new Promise((r) => setTimeout(r, 3 * LATEST))]);

/** The whole window changes its light, or is a picture itself for another reason: it is left alone. */
const inPicture = (): boolean => !!(document as { activeViewTransition?: unknown }).activeViewTransition;

const canPicture = (stage: Scope | null): boolean => !!stage?.startViewTransition && canMove() && document.visibilityState === "visible" && !inPicture();

let changing = false;

/** One page is just being put in the place of another: what stood open on the old one went with its picture. */
export const pageChanges = (): boolean => changing;

const ShownRoute = createContext<Route | null>(null);
export const ShownRouteProvider = ShownRoute.Provider;

/** The address of the page that is shown: the window's own, but for the frame in which it is left. A stage that
 *  reads its address reads it here, or it would change under the picture that is being taken of it. */
export function useShownRoute(): Route {
  const asked = useMain((s) => s.route);
  return useContext(ShownRoute) ?? asked;
}

/** The page to show, when `asked` is wanted: the one before it until its picture is taken. `seats` says of an address
 *  whether she is large on its page: then she stays, else she is in the old page's picture and goes with it. */
export function usePassage<R extends Route>(asked: R, stage: RefObject<HTMLElement>, seats: (route: R) => boolean = () => true): R {
  const [shown, show] = useState(asked);
  const waits = shown !== asked && !samePage(shown, asked) && canPicture(stage.current);
  if (shown !== asked && !waits) show(asked);

  /** How the page that is being put there comes: under the picture of the one before it, and its stepper stays. */
  const how = useRef<Coming>({});
  useLayoutEffect(() => {
    const el: Scope | null = stage.current;
    if (!waits || !el?.startViewTransition) return;
    let open = true;
    const stays = pageGoes();
    const { to } = offsets(courseOf(shown, asked) ?? "across", getComputedStyle(el).direction === "rtl");
    el.style.setProperty("--lm-away-x", `${to[0]}px`);
    el.style.setProperty("--lm-away-y", `${to[1]}px`);
    el.toggleAttribute("data-her-goes", !seats(asked));
    el.dataset.leaving = "";
    const steps = () => !!el.querySelector(".lm-stepper");
    const change = (over?: Promise<unknown>) => {
      if (!open) return;
      open = false;
      delete el.dataset.leaving;
      const had = steps();
      const [was, held] = [el.getBoundingClientRect(), getComputedStyle(el).position];
      how.current = { over, stepsStay: had };
      changing = true;
      try {
        flushSync(() => show(asked));
      } finally {
        changing = false;
        how.current = {};
      }
      // a page that fills the window has a larger stage: the picture stays where the old page was
      const is = getComputedStyle(el).position === held ? was : el.getBoundingClientRect();
      el.style.setProperty("--lm-was-x", `${was.left - is.left}px`);
      el.style.setProperty("--lm-was-y", `${was.top - is.top}px`);
      el.toggleAttribute("data-steps-stay", had && steps());
      // she sits on the new page already: her picture must not lie over her
      el.toggleAttribute("data-her-stays", !!el.querySelector(".lm-her__stage"));
    };
    const picture = el.startViewTransition(() => change(fades(picture)));
    // each says no when the picture is dropped for another one: the page has changed all the same
    for (const p of [picture.ready, picture.finished, picture.updateCallbackDone]) p.catch(quiet);
    const late = setTimeout(() => {
      if (!open) return;
      change();
      picture.skipTransition();
    }, LATEST);
    return () => {
      clearTimeout(late);
      // another address came before the picture was taken: this one is not shown
      open = false;
      stays();
      delete el.dataset.leaving;
    };
    // `shown` is what stands there while this waits; only a new wish starts another picture
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waits, asked]);

  // The page that came brings its parts in, in the commit that puts it there.
  const last = useRef<Route | null>(null);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = shown;
    const course = before ? courseOf(before, shown) : "across";
    if (course && stage.current) pageComes(arrive(stage.current, course, how.current), how.current.over);
  }, [shown, stage]);

  return waits ? shown : asked;
}
