// How much the window draws (ADR 0120). `full` is the look as designed, `light` the same without blur, blend
// and drift, `plain` one glow and solid panels (lumen/theme/tiers.css). A computer says nothing true about
// what it draws in time, so the window looks at its own pictures: how long the slow ones of a short stretch
// took. This file is the one writer of `data-tier`; a change of it is a change of paint, never a new page.
//
// Down: after one bad stretch. Up: after several good ones in a row, one step, and not back to what was just too
// much. Between good and bad is a band wide enough that a step does not cause the next one. A choice in
// Settings goes before all of it.

import type { Look } from "../lib/contract";

export type Tier = "full" | "light" | "plain";
const TIERS: readonly Tier[] = ["full", "light", "plain"];

/** A stretch: this many pictures, or this long on a computer too slow to draw them. */
export const STRETCH = { frames: 90, ms: 3000 };
/** Milliseconds between two pictures that 95 of 100 stay under. Up to `good` it goes well, over `bad` the
 *  person sees it stand, over `worst` nothing but `plain` will do. */
export const LIMIT = { good: 25, bad: 40, worst: 100 };
/** Good stretches in a row before one step up. */
export const RUN = 4;
/** After it is asked to look, the window looks no longer than this. */
export const LOOK_MS = 30_000;
/** Quiet after the window opened, before the first look. */
export const FIRST_MS = 3000;
/** Away at least this long, the person comes back to a window that looks again. */
const AWAY_MS = 5 * 60_000;
/** What was too much twice is not tried again for this long. */
const HELD_MS = 7 * 24 * 3600_000;
const KEY = "athena.tier";

/** One look: where the window stands, the good stretches in a row, and the most it may try. */
export interface Looking {
  tier: Tier;
  good: number;
  most: Tier;
}

export const slowest = (times: readonly number[]): number => [...times].sort((a, b) => a - b)[Math.max(0, Math.ceil(times.length * 0.95) - 1)] ?? 0;

/** Where a stretch whose slow pictures took `ms` leaves the look. */
export function after(now: Looking, ms: number): Looking {
  const at = TIERS.indexOf(now.tier);
  if (ms > LIMIT.bad) {
    const tier = ms > LIMIT.worst ? "plain" : TIERS[Math.min(at + 1, TIERS.length - 1)]!;
    return { tier, good: 0, most: tier };
  }
  if (ms > LIMIT.good) return { ...now, good: 0 };
  if (now.good + 1 < RUN || now.tier === now.most) return { ...now, good: now.good + 1 };
  return { ...now, tier: TIERS[at - 1]!, good: 0 };
}

/** What this computer came to, for the next time the window opens: how often `full` or `light` was too much. */
interface Known {
  tier: Tier;
  fell: number;
  at: number;
}

function known(): Known | null {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? "null") as Known | null;
    return k && TIERS.includes(k.tier) ? k : null;
  } catch {
    return null;
  }
}

function keep(k: Known | null): void {
  try {
    if (k) localStorage.setItem(KEY, JSON.stringify(k));
    else localStorage.removeItem(KEY);
  } catch {
    // a window that may keep nothing measures each time
  }
}

let choice: Look["effects"] = "auto";
let watching = false;
let shown: Tier = "full";
/** Ends the look under way. */
let stop: () => void = () => undefined;

function paint(tier: Tier): void {
  shown = tier;
  document.documentElement.setAttribute("data-tier", tier);
}

/** The person's choice, from the look the daemon keeps: `auto` goes by what the window sees of itself. */
export function drawAs(effects: Look["effects"] | undefined): void {
  const next = effects ?? "auto";
  if (next === choice && document.documentElement.hasAttribute("data-tier")) return;
  choice = next;
  stop();
  if (next !== "auto") return paint(next);
  paint(known()?.tier ?? "full");
  look(FIRST_MS);
}

/** Looks at the window's own pictures, `wait` from now and once it has nothing else to do. */
function look(wait: number): void {
  stop();
  if (!watching || choice !== "auto") return;
  const k = known();
  let now: Looking = { tier: shown, good: 0, most: k && k.fell > 1 && Date.now() - k.at < HELD_MS ? shown : "full" };
  let ended = false;
  let frame = 0;
  let idle = 0;
  let times: number[] = [];
  let last = 0;
  const begun = setTimeout(() => {
    const until = performance.now() + LOOK_MS;
    const each = (t: number) => {
      if (ended) return;
      // nothing moves in a window the person is not in: that says nothing
      if (document.documentElement.hasAttribute("data-away")) [times, last] = [[], 0];
      else {
        if (last) times.push(t - last);
        last = t;
      }
      if (times.length >= STRETCH.frames || times.reduce((a, b) => a + b, 0) >= STRETCH.ms) {
        const next = after(now, slowest(times));
        if (next.tier !== now.tier) {
          const fell = TIERS.indexOf(next.tier) > TIERS.indexOf(now.tier);
          keep({ tier: next.tier, fell: (known()?.fell ?? 0) + (fell ? 1 : 0), at: Date.now() });
          paint(next.tier);
        }
        now = next;
        [times, last] = [[], 0];
        if (now.tier === now.most && now.good >= RUN) {
          if (now.tier === "full") keep(null);
          return stop();
        }
      }
      if (performance.now() >= until) return stop();
      frame = requestAnimationFrame(each);
    };
    const start = () => void (frame = requestAnimationFrame(each));
    if (typeof requestIdleCallback === "function") idle = requestIdleCallback(start, { timeout: 4000 });
    else start();
  }, wait);
  stop = () => {
    ended = true;
    clearTimeout(begun);
    cancelAnimationFrame(frame);
    if (idle) cancelIdleCallback(idle);
    stop = () => undefined;
  };
}

/** The main window looks at itself: once it is open, when the person comes back after a while, and when it
 *  has grown by a third (another screen). Never in between. */
export function watchTier(): () => void {
  watching = true;
  if (choice === "auto") {
    paint(known()?.tier ?? "full");
    look(FIRST_MS);
  }
  const root = document.documentElement;
  let left = root.hasAttribute("data-away") ? Date.now() : 0;
  const away = new MutationObserver(() => {
    if (root.hasAttribute("data-away")) left ||= Date.now();
    else {
      if (left && Date.now() - left >= AWAY_MS) look(1000);
      left = 0;
    }
  });
  away.observe(root, { attributes: true, attributeFilter: ["data-away"] });
  let area = window.innerWidth * window.innerHeight;
  const size = () => {
    const next = window.innerWidth * window.innerHeight;
    if (next < area * 1.33) return;
    area = next;
    look(1000);
  };
  window.addEventListener("resize", size);
  return () => {
    watching = false;
    stop();
    away.disconnect();
    window.removeEventListener("resize", size);
  };
}
