// Athena's attention on the stage: a lens that travels to what she reads, a one-line caption beside it,
// and threads of light from a claim to its evidence. React draws the panels; this moves light over
// them without a render per frame, as the prototype's lumen.js does. Coordinates are the frame's own
// CSS pixels (the stage is laid out, never scaled), measured from the elements, so they are physical
// whatever the reading direction.

import { create } from "zustand";
import { motionStilled } from "../../ui/look";
import type { LookOptions, Side, Target, ThreadOptions } from "./types";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a floating reply aims: the lens and its caption, and the element as a whole when it is small or
 *  named in `clear`; `cx`, `cy` are the lens. Null when she points at nothing. */
export interface Aim extends Box {
  cx: number;
  cy: number;
}

export const useAim = create<{ aim: Aim | null }>()(() => ({ aim: null }));

interface Els {
  frame: HTMLElement;
  lens: HTMLElement;
  caption: HTMLElement;
  threads: SVGSVGElement;
}

const SVG = "http://www.w3.org/2000/svg";
let els: Els | null = null;
let at = { x: 700, y: 420 };
let moving: Animation | null = null;

/** The shell hands over its overlay once it is mounted (LumenShell). */
export function attach(next: Els | null): void {
  els = next;
}

export function rect(el: Element): Box & { cx: number; cy: number } {
  const f = els?.frame.getBoundingClientRect() ?? { left: 0, top: 0 };
  const r = el.getBoundingClientRect();
  const x = r.left - f.left;
  const y = r.top - f.top;
  return { x, y, w: r.width, h: r.height, cx: x + r.width / 2, cy: y + r.height / 2 };
}

function find(target: Element | string): Element | null {
  if (typeof target !== "string") return target;
  return els?.frame.querySelector(target) ?? null;
}

function litPanel(el: Element | null): void {
  els?.frame.querySelectorAll("[data-lm-panel][data-lit]").forEach((p) => p.removeAttribute("data-lit"));
  el?.closest("[data-lm-panel]")?.setAttribute("data-lit", "");
}

/**
 * The lens travels to `target` (an element, a selector inside the frame, or a frame point). `label` is
 * its one-line caption; leave it out where the words she points at already name the thing.
 */
export async function look(target: Target, label?: string, { offset = [0, 0], clear, ms }: LookOptions = {}): Promise<void> {
  if (!els) return;
  let x: number;
  let y: number;
  let r: (Box & { cx: number; cy: number }) | null = null;
  if (Array.isArray(target)) [x, y] = target;
  else {
    const el = find(target);
    if (!el) return;
    r = rect(el);
    x = r.cx + offset[0];
    y = r.cy + offset[1];
    litPanel(el);
  }
  const { lens, caption, frame } = els;
  lens.removeAttribute("data-rest");
  caption.textContent = label ?? "";
  if (label) caption.setAttribute("data-on", "");
  else caption.removeAttribute("data-on");
  // The caption stands after the lens in the reading direction and below it; near the window's edge it
  // turns to the other side, so it is always read whole inside the window.
  const tw = label ? caption.offsetWidth + 16 : 0;
  const side = captionSide({ w: frame.clientWidth, h: frame.clientHeight }, x, y, tw, label ? caption.offsetHeight + 10 : 0, getComputedStyle(frame).direction === "rtl");
  caption.toggleAttribute("data-flip", !!label && side.flip);
  caption.toggleAttribute("data-up", !!label && side.up);
  // What a floating reply keeps clear of: the lens and its caption, a small element as a whole, and any
  // element named in `clear` whatever its size (a panel she presents as a whole).
  const box: Box = { x: side.right ? x - 12 : x - 12 - tw, y: side.up ? y - 38 : y - 14, w: 26 + tw, h: label ? 52 : 28 };
  const whole = clear && clear.isConnected ? rect(clear) : null;
  if (whole) r = whole;
  let aim: Aim;
  if (r && (whole || (r.w <= 560 && r.h <= 340))) {
    const x0 = Math.min(r.x, box.x);
    const y0 = Math.min(r.y, box.y);
    aim = { x: x0, y: y0, w: Math.max(r.x + r.w, box.x + box.w) - x0, h: Math.max(r.y + r.h, box.y + box.h) - y0, cx: x, cy: y };
  } else aim = { ...box, cx: x, cy: y };
  useAim.setState({ aim });
  const to = `translate(${x}px, ${y}px)`;
  const from = `translate(${at.x}px, ${at.y}px)`;
  const d = Math.hypot(x - at.x, y - at.y);
  at = { x, y };
  moving?.cancel();
  const dur = motionStilled() ? 0 : (ms ?? Math.min(1100, 380 + d * 0.7));
  if (!dur || typeof lens.animate !== "function") {
    lens.style.transform = to;
    return;
  }
  const a = lens.animate([{ transform: from }, { transform: to }], { duration: dur, easing: "cubic-bezier(.65,0,.25,1)", fill: "forwards" });
  moving = a;
  await a.finished.catch(() => undefined);
  if (moving === a) {
    lens.style.transform = to;
    a.cancel();
    moving = null;
  }
}

/**
 * Where the caption stands beside a lens at (x, y): after it in the reading direction unless that would
 * leave the frame (`flip`), below it unless that would (`up`). `right` is the physical side it takes.
 */
export function captionSide(frame: { w: number; h: number }, x: number, y: number, w: number, h: number, rtl: boolean): { flip: boolean; up: boolean; right: boolean } {
  const edge = 8;
  const fitsRight = x + w <= frame.w - edge;
  const fitsLeft = x - w >= edge;
  const flip = rtl ? !fitsLeft && fitsRight : !fitsRight && fitsLeft;
  const up = y + h > frame.h - edge && y - h >= edge;
  return { flip, up, right: rtl ? flip : !flip };
}

/** The lens fades; a floating reply stays where it is while it is read, then folds (Voice.tsx). */
export function rest(): void {
  useAim.setState({ aim: null });
  litPanel(null);
  if (!els) return;
  els.lens.setAttribute("data-rest", "");
  els.caption.removeAttribute("data-on");
}

function anchor(el: Element, side: Side | "c"): [number, number] {
  const r = rect(el);
  if (side === "l") return [r.x, r.cy];
  if (side === "r") return [r.x + r.w, r.cy];
  if (side === "t") return [r.cx, r.y];
  if (side === "b") return [r.cx, r.y + r.h];
  return [r.cx, r.cy];
}

/** A thread of light from a claim (`a`) to its evidence (`b`). */
export function thread(a: Element | string, b: Element | string, { from, to, flow = false, dot = true, keep = false }: ThreadOptions = {}): SVGGElement | null {
  if (!els) return null;
  const ea = find(a);
  const eb = find(b);
  if (!ea || !eb) return null;
  const ra = rect(ea);
  const rb = rect(eb);
  const horiz = Math.abs(rb.cx - ra.cx) > Math.abs(rb.cy - ra.cy) * 0.6;
  const fa: Side = from ?? (horiz ? (rb.cx > ra.cx ? "r" : "l") : rb.cy > ra.cy ? "b" : "t");
  const fb: Side = to ?? (horiz ? (rb.cx > ra.cx ? "l" : "r") : rb.cy > ra.cy ? "t" : "b");
  const [x1, y1] = anchor(ea, fa);
  const [x2, y2] = anchor(eb, fb);
  const k = horiz ? Math.max(40, Math.abs(x2 - x1) * 0.45) : Math.max(40, Math.abs(y2 - y1) * 0.45);
  const c1 = horiz ? [x1 + (fa === "r" ? k : -k), y1] : [x1, y1 + (fa === "b" ? k : -k)];
  const c2 = horiz ? [x2 + (fb === "l" ? -k : k), y2] : [x2, y2 + (fb === "t" ? -k : k)];
  const d = `M${x1},${y1} C${c1.join(",")} ${c2.join(",")} ${x2},${y2}`;
  const g = document.createElementNS(SVG, "g");
  if (keep) g.setAttribute("data-keep", "");
  const p = document.createElementNS(SVG, "path");
  p.setAttribute("d", d);
  p.setAttribute("data-kind", flow ? "flow" : motionStilled() ? "still" : "draw");
  g.append(p);
  els.threads.append(g);
  const len = typeof p.getTotalLength === "function" ? p.getTotalLength() : 0;
  p.style.setProperty("--lm-len", String(len));
  if (dot) {
    for (const [cx, cy] of [
      [x1, y1],
      [x2, y2],
    ]) {
      const c = document.createElementNS(SVG, "circle");
      c.setAttribute("cx", String(cx));
      c.setAttribute("cy", String(cy));
      c.setAttribute("r", "2.5");
      g.append(c);
    }
    if (!motionStilled()) {
      const run = document.createElementNS(SVG, "circle");
      run.setAttribute("r", "3");
      const motion = document.createElementNS(SVG, "animateMotion");
      motion.setAttribute("dur", `${Math.max(1.2, len / 260).toFixed(2)}s`);
      motion.setAttribute("repeatCount", "indefinite");
      motion.setAttribute("path", d);
      run.append(motion);
      g.append(run);
    }
  }
  return g;
}

/** Clears the threads; `all` clears the kept ones too. */
export function clearThreads(all = false): void {
  els?.threads.querySelectorAll(all ? "g" : "g:not([data-keep])").forEach((g) => g.remove());
}

export function resetAttention(): void {
  moving?.cancel();
  moving = null;
  at = { x: 700, y: 420 };
  useAim.setState({ aim: null });
}
