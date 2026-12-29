// A page on trial, in a frame of its own behind the one the person sees: opened, asked, and closed again. It stands in
// sight for the browser, which slows down what is not, and for nobody else.

import { lineTo, type Heard } from "../line";
import type { PageShowBody } from "../../../../lib/contract";

/** What the checks need from the window; a test brings its own (tests/pages/checks.test.mjs). */
export interface Eye {
  /** Where the frames stand: a box that hides what is larger than it, under the page that is shown. */
  at: HTMLElement;
  /** The person's light and colours, and the version that is looked at. */
  show: PageShowBody;
  ticket: (body: PageShowBody) => Promise<string>;
  address: (ticket: string) => string;
  signal?: AbortSignal;
  /** How long it waits for a page to come up and for an answer, as a part of what is usual: a test gives it none. */
  patience?: readonly number[];
  /** The first fault this check finds is enough: a test of one check does not wait for the others. */
  until?: string;
}

export type Size = readonly [wide: number, high: number];
/** The room a page has: the window without the bar (64) and the line under it (68), as the frame gives it. */
export const roomOf = (wide: number, high: number, scale = 1): Size => [Math.round(wide / scale), Math.round((high - 132) / scale)];

type Said = Record<string, unknown>;
export interface Room {
  ask: <T = Said>(what: string, more?: Said, ms?: number) => Promise<T | null>;
  size: (s: Size) => void;
  /** What it said by itself, without being asked. */
  heard: Heard[];
  /** What it said since it was last asked this. */
  since: () => Heard[];
  end: () => void;
  /** It said something in the last while: a page that is silent on a question and lives is slow, one that does not hangs. */
  lives: () => boolean;
}
/** Why there is no room: the page stands still, or this computer had no time for it, which says nothing of the page. */
export type Unopened = "hangs" | "late";

/** A page has this long to stand. */
const OPENS_MS = 8000;
/** What is asked of it is answered within this, or it hangs. */
const ANSWERS_MS = 5000;
/** It says that it lives every half second (bridge.js). */
const LIVES_MS = 2000;

export async function openRoom(eye: Eye, body: Partial<PageShowBody>, size: Size): Promise<Room | Unopened> {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.inert = true;
  let now = size;
  const fit = (s: Size) => {
    now = s;
    Object.assign(frame.style, { inlineSize: `${s[0]}px`, blockSize: `${s[1]}px` });
  };
  Object.assign(frame.style, { position: "absolute", insetBlockStart: "0", insetInlineStart: "0", border: "0", pointerEvents: "none" });
  fit(size);
  const heard: Heard[] = [], waiting = new Map<number, (said: Said) => void>();
  const [forUp = 1, forWords = forUp] = eye.patience ?? [];
  let no = 0, from = 0, last = -1e9, opened = false, up: (ok: boolean) => void = () => {};
  const ready = new Promise<boolean>((done) => (up = done));
  const lives = () => performance.now() - last < LIVES_MS;
  const line = lineTo(frame, (m) => {
    last = performance.now();
    if (m.type === "ready") up(true);
    else if (m.type === "tried") {
      waiting.get(Number(m.said.no))?.(m.said);
      waiting.delete(Number(m.said.no));
    } else if (m.type !== "alive" && m.type !== "press") heard.push(m);
  }, () => (opened = true), () => {
    last = -1e9;
    up(false);
    end();
  });
  const end = () => {
    line.end();
    frame.remove();
    for (const w of waiting.values()) w({ hangs: true });
  };
  try {
    frame.src = eye.address(await eye.ticket({ ...eye.show, ...body }));
    eye.at.append(frame);
    if (!(await Promise.race([ready, new Promise<false>((done) => setTimeout(() => done(false), OPENS_MS * forUp))]))) return end(), opened && !lives() ? "hangs" : "late";
  } catch {
    // the service gave no ticket: nothing was seen of the page
    return end(), "late";
  }
  return {
    heard, end, lives, size: fit,
    since: () => heard.slice(from),
    ask: <T,>(what: string, more: Said = {}, ms = ANSWERS_MS) => {
      from = heard.length;
      return new Promise<T | null>((done) => {
        const n = ++no, late = setTimeout(() => (waiting.delete(n), done(null)), ms * forWords);
        waiting.set(n, (said) => (clearTimeout(late), done(said.hangs ? null : (said as T))));
        // the page lives in a process of its own and learns its new size later than it is asked: it waits for this one
        line.send({ type: "try", what, no: n, in_room: now, ...more });
      });
    },
  };
}
