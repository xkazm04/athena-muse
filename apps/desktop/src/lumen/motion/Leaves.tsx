// What goes from a page that stays: a panel that gives the stage back, a question that was answered. React takes
// a thing away in the moment it is no longer wanted, so a copy of it stays for as long as it takes to go. The
// copy is dead: it takes no click, no key and no word of a screen reader, and it is gone within a third of a
// second. Why this is no picture like the one between two pages: that one comes a frame later, and what is
// open on a page is known at once by everything that asks (shell/state.ts).

import { Component } from "react";
import { canMove, isMoving, later } from "./move";
import { pageChanges } from "./passage";
import { tempoOf } from "./tokens";

/** What stood there, read in the moment before the change. */
export interface Left {
  rect: DOMRect;
  /** How round its corners were (px). */
  radius: number;
  tempo: number;
  /** The page reads from the right. */
  rtl: boolean;
  /** How much of it was seen: less than 1 while it was still coming in. */
  seen: number;
  /** A copy of it, which is put beside what it was, at the same place; null when only its place was wanted, or
   *  when nobody has seen it yet. */
  copy: HTMLElement | null;
  /** What it stood in, when that shows only a part of what it holds: the copy is outside of it. */
  window: Element | null;
}

interface Props {
  /** What stands there: when it changes, what stood there before goes. */
  now: string;
  /** The thing itself, asked before the change. */
  of: () => HTMLElement | null;
  /** Only the place it had is wanted, and no copy. */
  bare?: boolean;
  onLeft: (left: Left) => void;
}

/** Stands in what stays, beside the thing or in it. Draws nothing. */
export class Leaves extends Component<Props> {
  /** Runs before React touches the page: the last moment in which the old one stands there whole. */
  override getSnapshotBeforeUpdate(before: Props): Left | null {
    const el = before.now !== this.props.now && canMove() && !pageChanges() ? before.of() : null;
    return el ? leftOf(el, this.props.bare) : null;
  }

  override componentDidUpdate(_before: Props, _state: unknown, left: Left | null): void {
    if (!left) return;
    if (left.copy && left.window) seenThrough(left.window, left.copy, left.rect);
    this.props.onLeft(left);
  }

  override render(): null {
    return null;
  }
}

/** What is seen less than this has not been seen. */
export const HARDLY = 0.1;

/** What runs, sounds or asks the network by itself: its place is kept, empty. */
const ALIVE = "iframe, video, audio, object, embed";

function leftOf(el: HTMLElement, bare = false): Left {
  const style = getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  const left = { rect, radius: parseFloat(style.borderStartStartRadius) || 0, tempo: tempoOf(el), rtl: style.direction === "rtl" };
  const seen = style.opacity === "" ? 1 : Number(style.opacity);
  const only = bare || seen < HARDLY;
  const apart = style.position === "absolute";
  const parent = el.parentElement;
  const window = !apart && !only && parent && getComputedStyle(parent).overflowY !== "visible" ? parent : null;
  return { ...left, seen, copy: only ? null : copyOf(el, rect, apart), window };
}

/** Cuts off what the window it stood in does not show. */
function seenThrough(window: Element, copy: HTMLElement, rect: DOMRect): void {
  const w = window.getBoundingClientRect();
  const side = (n: number) => `${Math.max(0, Math.round(n))}px`;
  copy.style.clipPath = `inset(${side(w.top - rect.top)} ${side(rect.right - w.right)} ${side(rect.bottom - w.bottom)} ${side(w.left - rect.left)})`;
}

function copyOf(el: HTMLElement, rect: DOMRect, apart: boolean): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  const from = [el, ...el.querySelectorAll<HTMLElement>("*")];
  const to = [copy, ...copy.querySelectorAll<HTMLElement>("*")];
  const scrolled: [HTMLElement, number, number][] = [];
  from.forEach((a, i) => {
    const b = to[i]!;
    if (a.scrollTop || a.scrollLeft) scrolled.push([b, a.scrollLeft, a.scrollTop]);
    // a copied radio button of the same name would take the choice away from the real one
    b.removeAttribute("name");
    if (a instanceof HTMLCanvasElement && a.width && a.height) (b as HTMLCanvasElement).getContext("2d")?.drawImage(a, 0, 0);
    if (a.matches(ALIVE)) {
      const { width, height } = a.getBoundingClientRect();
      const empty = document.createElement("div");
      empty.style.cssText = `inline-size:${width}px;block-size:${height}px`;
      b.replaceWith(empty);
    }
  });
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.dataset.left = "";
  // one that the page's flow laid out is taken out of it, and stands where it stood; its grid cell would count
  // from the holder's grid
  const holder = apart ? null : (el.offsetParent as HTMLElement | null);
  if (holder) {
    const o = holder.getBoundingClientRect();
    const [x, y] = [rect.left - o.left - holder.clientLeft + holder.scrollLeft, rect.top - o.top - holder.clientTop + holder.scrollTop];
    Object.assign(copy.style, { position: "absolute", gridArea: "auto", margin: "0", left: `${x}px`, top: `${y}px`, inlineSize: `${rect.width}px`, blockSize: `${rect.height}px` });
  }
  const parent = el.parentElement;
  later(() => {
    // cut off in the same moment, or nobody moves it: it would stay
    if (!parent?.isConnected || !isMoving(copy)) return;
    parent.append(copy);
    for (const [b, x, y] of scrolled) [b.scrollLeft, b.scrollTop] = [x, y];
  });
  return copy;
}
