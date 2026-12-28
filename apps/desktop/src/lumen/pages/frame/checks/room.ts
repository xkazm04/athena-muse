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
}

/** A page has this long to stand. */
const OPENS_MS = 8000;
/** What is asked of it is answered within this, or it hangs. */
const ANSWERS_MS = 5000;

export async function openRoom(eye: Eye, body: Partial<PageShowBody>, size: Size): Promise<Room | null> {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.inert = true;
  const fit = ([w, h]: Size) => Object.assign(frame.style, { inlineSize: `${w}px`, blockSize: `${h}px` });
  Object.assign(frame.style, { position: "absolute", insetBlockStart: "0", insetInlineStart: "0", border: "0", pointerEvents: "none" });
  fit(size);
  const heard: Heard[] = [], waiting = new Map<number, (said: Said) => void>();
  let no = 0, from = 0, up: (ok: boolean) => void = () => {};
  const ready = new Promise<boolean>((done) => (up = done));
  const line = lineTo(frame, (m) => {
    if (m.type === "ready") up(true);
    else if (m.type === "tried") {
      waiting.get(Number(m.said.no))?.(m.said);
      waiting.delete(Number(m.said.no));
    } else if (m.type !== "alive" && m.type !== "press") heard.push(m);
  }, undefined, () => (up(false), end()));
  const end = () => {
    line.end();
    frame.remove();
    for (const w of waiting.values()) w({ hangs: true });
  };
  try {
    frame.src = eye.address(await eye.ticket({ ...eye.show, ...body }));
    eye.at.append(frame);
    if (!(await Promise.race([ready, new Promise<false>((done) => setTimeout(() => done(false), OPENS_MS))]))) return end(), null;
  } catch {
    return end(), null;
  }
  return {
    heard, end, size: fit,
    since: () => heard.slice(from),
    ask: <T,>(what: string, more: Said = {}, ms = ANSWERS_MS) => {
      from = heard.length;
      return new Promise<T | null>((done) => {
        const n = ++no, late = setTimeout(() => (waiting.delete(n), done(null)), ms);
        waiting.set(n, (said) => (clearTimeout(late), done(said.hangs ? null : (said as T))));
        line.send({ type: "try", what, no: n, ...more });
      });
    },
  };
}
