// The Motion library and the browser's picture of a page, played by the test: nothing here takes time.
// A test puts it in the place of motion/mini with vi.mock, whose factory imports this file.

import { afterEach, beforeEach, vi } from "vitest";
import { act } from "@testing-library/react";

/** One thing on its way. */
export interface Play {
  el: HTMLElement;
  props: Record<string, (string | number)[]>;
  options: { delay: number; duration: number; autoplay: boolean };
  playing: boolean;
  cancelled: boolean;
  /** It got there. */
  end(): Promise<void>;
}

export const plays: Play[] = [];

/** `animate` of motion/mini, as far as it is used: it writes nothing and ends when the test says so. */
export function animate(el: HTMLElement, props: Play["props"], options: Play["options"]) {
  let done!: () => void;
  const finished = new Promise<void>((r) => (done = r));
  const play: Play = {
    el,
    props,
    options,
    playing: options.autoplay,
    cancelled: false,
    end: () =>
      act(async () => {
        done();
        await finished;
      }),
  };
  plays.push(play);
  return { play: () => void (play.playing = true), cancel: () => void (play.cancelled = true), then: (f: () => void) => finished.then(f) };
}

/** What is on its way now, of the things that match. */
export const playsOf = (selector: string): Play[] => plays.filter((p) => !p.cancelled && p.el.matches(selector));

/** Lets everything that was read be written (move.ts `later`). */
export const written = () => act(async () => undefined);

/** A picture the browser was asked for: it is taken when the test says so. */
export interface Picture {
  skipped: boolean;
  take(): Promise<void>;
}

export const pictures: Picture[] = [];

/** For a test file: this page's browser can move things, and with `pictures` it can take one of the stage. */
export function moves({ withPictures = false } = {}): void {
  const proto = Element.prototype as { animate?: unknown; startViewTransition?: unknown };
  beforeEach(() => {
    plays.length = 0;
    pictures.length = 0;
    proto.animate = vi.fn();
    if (!withPictures) return;
    proto.startViewTransition = (change: () => void) => {
      let taken!: () => void;
      const ready = new Promise<void>((r) => (taken = r));
      const picture: Picture = {
        skipped: false,
        take: () =>
          act(async () => {
            change();
            taken();
            await ready;
          }),
      };
      pictures.push(picture);
      return { ready, finished: ready, updateCallbackDone: ready, skipTransition: () => void (picture.skipped = true) };
    };
  });
  afterEach(() => {
    delete proto.animate;
    delete proto.startViewTransition;
  });
}
