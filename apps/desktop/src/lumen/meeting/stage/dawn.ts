// Daybreak (ADR 0113). The line is a horizon, so a change of light is not a fade, which would lead everything
// through the same grey. When it gets lighter the new light rises out of the line and spreads over the page; when it
// gets darker the old light draws back into it, the way she falls asleep.
//
// The browser keeps the old page as a picture for that second (view transitions), so nothing ever stands in two lights
// at once: she, her words and the cards all change exactly when the edge passes them. Asked for less movement, one
// light fades into the other; a browser that cannot do it changes at once.

import type { Point } from "../types";
import { Hand } from "./hand";
import { clamp } from "./springs";

/** Only the living page can wear a mask, the kept picture cannot. So in the morning the new day has this shape, and in
 *  the evening the new night has a hole of this shape, which closes. The edge: how much light is left at which share
 *  of the way out. Up to the first it is all there. */
const FULL = 0.74;
const RIM: readonly (readonly [light: number, share: number])[] = [
  [1, FULL],
  [0.93, 0.79],
  [0.74, 0.84],
  [0.5, 0.885],
  [0.26, 0.925],
  [0.08, 0.965],
  [0, 1],
];
/** First it runs along the line as a thin strip, then it opens: how wide it is when it is this high. */
const STRIP = { wide: 2.4, first: 9, most: 0.68 };
const widthAt = (high: number, page: number): number => high * STRIP.wide + Math.min(high * STRIP.first, page * STRIP.most);

const RISE = "1.4s cubic-bezier(.5,.03,.36,1)";
const SET = "1.2s cubic-bezier(.5,0,.36,1)";
const FADE = ".34s linear";
/** Somebody wants yet another light while this one is on its way. */
const HURRY = 4;
/** A browser that gets stuck in it is told to stop: the light changes in any case, and the page goes on. */
const STUCK_MS = 4000;

function mask(open: boolean): string {
  const size = `calc(var(--lm-dawn)*${STRIP.wide} + min(var(--lm-dawn)*${STRIP.first},${STRIP.most * 100}vw)) var(--lm-dawn)`;
  const stops = RIM.map(([light, share]) => `rgb(0 0 0/${open ? light : +(1 - light).toFixed(2)}) ${share * 100}%`);
  return `mask:radial-gradient(ellipse ${size} at var(--lm-dawn-x) var(--lm-dawn-y),${stops.join(",")}) no-repeat`;
}

const at = (kind: string, part = "new(root)") => `[data-dawn${kind && `=${kind}`}]::view-transition-${part}`;
const SHEET = `
@property --lm-dawn{syntax:"<length>";inherits:true;initial-value:0px}
@keyframes lm-dawn-rise{from{--lm-dawn:0px}to{--lm-dawn:var(--lm-dawn-far)}}
@keyframes lm-dawn-set{from{--lm-dawn:var(--lm-dawn-far)}to{--lm-dawn:0px}}
@keyframes lm-dawn-fade{from{opacity:0}}
[data-dawn]::view-transition{pointer-events:none}
${["group(root)", "image-pair(root)", "old(root)", "new(root)"].map((p) => at("", p)).join(",")}{animation:none;mix-blend-mode:normal}
${at("rise")}{${mask(true)};animation:lm-dawn-rise ${RISE} both}
${at("set")}{${mask(false)};animation:lm-dawn-set ${SET} both}
${at("fade")}{animation:lm-dawn-fade ${FADE} both}
[data-dawn-now],[data-dawn-now] *,[data-dawn-now] *::before,[data-dawn-now] *::after{transition:none!important}`;

interface Wish {
  change: () => void;
  way: () => number;
  from: Point;
}

export class Daybreak {
  private readonly hand = new Hand();
  private readonly sheet: CSSStyleSheet | null;
  private on: ViewTransition | null = null;
  private wish: Wish | null = null;
  private over: Promise<void> = Promise.resolve();

  constructor(private readonly calm: boolean) {
    this.sheet = typeof CSSStyleSheet === "function" && "replaceSync" in CSSStyleSheet.prototype ? new CSSStyleSheet() : null;
    if (!this.sheet) return;
    this.sheet.replaceSync(SHEET);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.sheet];
  }

  /** A light is on its way right now. */
  get now(): boolean {
    return this.on !== null;
  }

  /** The last wish counts: one that comes while a light is still on its way makes it hurry, and follows it. Settles
   *  when the page is itself again. */
  turn(change: () => void, way: () => number, from: Point): Promise<void> {
    this.wish = { change, way, from };
    if (this.on) this.hurry();
    else this.over = this.run(false);
    return this.over;
  }

  private async run(again: boolean): Promise<void> {
    const { wish } = this;
    this.wish = null;
    const way = wish?.way() ?? 0;
    const root = document.documentElement;
    if (!wish || !way || !this.sheet || !document.startViewTransition || document.visibilityState !== "visible") {
      if (again) this.hand.end();
      if (wish && way) this.change(wish);
      return;
    }
    // a fade breaks nowhere, and what is written on the root the browser hands down to the whole page
    if (!this.calm) this.aim(wish.from);
    root.dataset.dawn = this.calm ? "fade" : way > 0 ? "rise" : "set";
    if (!again) this.hand.begin();
    const on = document.startViewTransition(() => this.change(wish));
    this.on = on;
    const net = setTimeout(() => on.skipTransition(), STUCK_MS);
    // both say no when the browser had no time for it: the light has changed all the same
    await on.ready.then(
      () => this.wish && this.hurry(),
      () => {},
    );
    await on.finished.catch(() => {});
    clearTimeout(net);
    this.on = null;
    delete root.dataset.dawn;
    delete root.dataset.dawnNow;
    return this.run(true);
  }

  /** Everything is in the new light at once: nothing fades there on its own. The browser works out the whole page
   *  again when that is over, so a light that only fades keeps it for the third of a second it takes. */
  private change({ change }: Wish): void {
    const root = document.documentElement;
    root.dataset.dawnNow = "";
    try {
      change();
      void root.offsetHeight;
    } finally {
      if (!this.calm || !this.on) requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.dawnNow));
    }
  }

  /** Where it breaks, and how far it has to go for the last corner of the page. */
  private aim([fromX, fromY]: Point): void {
    const [x, y] = [clamp(fromX, 0, innerWidth), clamp(fromY, 0, innerHeight)];
    const across = Math.max(x, innerWidth - x);
    const up = Math.max(y, innerHeight - y);
    let far = up / FULL;
    while (Math.hypot(across / widthAt(far, innerWidth), up / far) > FULL) far *= 1.01;
    for (const [name, value] of Object.entries({ x, y, far })) document.documentElement.style.setProperty(`--lm-dawn-${name}`, `${value.toFixed(1)}px`);
  }

  private hurry(): void {
    for (const a of document.getAnimations()) {
      const part = a.effect instanceof KeyframeEffect ? a.effect.pseudoElement : null;
      if (part?.startsWith("::view-transition")) a.playbackRate = HURRY;
    }
  }

  dispose(): void {
    this.wish = null;
    this.on?.skipTransition();
    this.hand.dispose();
    const root = document.documentElement;
    delete root.dataset.dawn;
    delete root.dataset.dawnNow;
    for (const name of ["x", "y", "far"]) root.style.removeProperty(`--lm-dawn-${name}`);
    if (this.sheet) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== this.sheet);
  }
}
