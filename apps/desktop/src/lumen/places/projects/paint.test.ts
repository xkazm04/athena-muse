// The painter of the sky draws only while something moves, goes on from where it is when it is asked for another view in
// the middle of a way, and puts every star where the camera sees it. Tried on a canvas that only writes down what is asked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FLY_MS, paceOf, Painter, type PaintPart, type View } from "./paint";
import { camAt, groundOf, type Look, through, WHOLE } from "./sky";

interface Call {
  name: string;
  args: number[];
}
let calls: Call[] = [];
let frames: ((ts: number) => void)[] = [];
let idle: (() => void)[] = [];
let clock = 0;

/** A pen that draws nothing; `kept`: it writes down what it was asked. */
function penOf(canvas: HTMLCanvasElement, kept: boolean): unknown {
  const light = { addColorStop: () => undefined };
  const c: Record<string, unknown> = { canvas, getImageData: () => ({ data: [4, 6, 12, 255] }), createRadialGradient: () => light, createLinearGradient: () => light };
  return new Proxy(c, {
    get: (to, key: string) => (key in to ? to[key] : (...args: number[]) => void (kept && calls.push({ name: key, args }))),
    set: (to, key: string, value) => ((to[key] = value), true),
  });
}
/** The canvas of the sky: it keeps what it was asked. The sheets the painter draws once for itself do not. */
function canvasOf(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.getContext = (() => penOf(canvas, true)) as unknown as HTMLCanvasElement["getContext"];
  return canvas;
}
/** The pictures that are asked for, drawn one after the other at the screen's own beat; how many there were. */
function run(most = 2000): number {
  let n = 0;
  while ((frames.length || idle.length) && n < most) {
    // what waits for a free moment has it between two pictures
    for (const does of idle.splice(0)) does();
    if (!frames.length) continue;
    const next = frames.shift()!;
    clock += 1000 / 60;
    next(clock);
    n++;
  }
  return n;
}
const look = (more: Partial<Look> = {}): Look => ({ tone: "hers", light: 0.8, core: 3, rays: 0, steps: 4, done: 2, now: 2, going: false, ...more });
const part = (name: string, x: number, more: Partial<Look> = {}): PaintPart => ({ name, figure: "house", box: { x, y: 100, w: 120, h: 100 }, tilt: 5, ring: 9, words: [], stars: [{ id: `${name}-a`, x: x + 20, y: 130, look: look(more), lead: null }, { id: `${name}-b`, x: x + 90, y: 180, look: look(), lead: null }] });
const view = (more: Partial<View> = {}): View => ({ cam: WHOLE, near: null, ring: 0, leaders: [], talk: null, ...more });
/** How many lights and rays were laid on the sky since the last look: a star with rays is two or three. The sheet of the
 *  dust is as large as the window and more. */
const laid = () => calls.filter((c) => c.name === "drawImage" && c.args[3]! < 400).length;
const dust = () => calls.filter((c) => c.name === "drawImage" && c.args[3]! > 900).length;
const near = (a: readonly number[], b: readonly number[]) => a.every((v, i) => Math.abs(v - b[i]!) < 1e-6);
const still = (yes: boolean) => document.documentElement.setAttribute("data-motion", yes ? "calm" : "system");

beforeEach(() => {
  calls = [];
  frames = [];
  idle = [];
  clock = 1000;
  vi.stubGlobal("requestIdleCallback", (does: () => void) => idle.push(does));
  vi.stubGlobal("cancelIdleCallback", () => (idle = []));
  vi.stubGlobal("CanvasRenderingContext2D", class {});
  vi.stubGlobal("Path2D", class {});
  vi.stubGlobal("requestAnimationFrame", (f: (ts: number) => void) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    return penOf(this, false) as CanvasRenderingContext2D;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-motion");
});

function sky(parts = [part("Home", 200), part("Work", 600)]): Painter {
  const painter = new Painter(canvasOf());
  painter.size(1440, 900, 785, groundOf(1440, 900));
  painter.scene(parts);
  painter.view(view());
  return painter;
}

describe("the painter of the sky", () => {
  it("draws nothing at rest: one picture when nothing comes in, and none for what does not change", () => {
    still(true);
    const painter = sky();
    expect(run()).toBe(1);
    painter.hand(null, null);
    painter.find(null);
    painter.view(view());
    painter.scene([part("Home", 200), part("Work", 600)]);
    expect(run()).toBeLessThanOrEqual(1);
    expect(frames).toHaveLength(0);
  });

  it("lets the stars come in when the page opens, what waits first, and then rests", () => {
    still(false);
    sky([part("Home", 200, { tone: "you", rays: 8 }), part("Work", 600)]);
    frames.shift()!((clock += 16));
    // with the first picture only what waits is there: its light, and its rays twice
    expect(laid()).toBe(3);
    const n = run();
    expect(n).toBeGreaterThan(10);
    expect(n).toBeLessThan(90);
    expect(frames).toHaveLength(0);
    calls = [];
    // and all of them in the end
    const painter = sky([part("Home", 200, { tone: "you", rays: 8 }), part("Work", 600)]);
    run();
    calls = [];
    painter.press("Work-a");
    run(1);
    expect(laid()).toBe(6);
    expect(dust()).toBe(1);
  });

  it("strews the dust of the milky way after the first picture, once: the next visit has it at once", () => {
    still(true);
    // another window than the other tests have: nothing is kept for it
    const first = new Painter(canvasOf());
    first.size(1000, 700, 610, groundOf(1000, 700));
    frames.shift()!((clock += 16));
    expect(dust()).toBe(0);
    expect(idle).toHaveLength(1);
    run();
    expect(dust()).toBeGreaterThan(0);
    first.end();
    calls = [];
    const next = new Painter(canvasOf());
    next.size(1000, 700, 610, groundOf(1000, 700));
    expect(idle).toHaveLength(0);
    frames.shift()!((clock += 16));
    expect(dust()).toBe(1);
    next.end();
  });

  it("goes to a constellation in its time and stops there", () => {
    still(false);
    const painter = sky();
    run();
    expect(near(painter.seen(), WHOLE)).toBe(true);
    const cam = camAt(260, 150, 720, 400, 3, -0.08);
    painter.view(view({ cam, near: "Home", ring: 20 }));
    const n = run();
    expect(n).toBeGreaterThanOrEqual(Math.floor((FLY_MS / 1000) * 60));
    expect(n).toBeLessThan((FLY_MS / 1000) * 60 + 30);
    expect(near(painter.seen(), cam)).toBe(true);
    // the other constellation is not drawn any more: only the lights of the two stars that are near
    calls = [];
    painter.press("Home-a");
    run(1);
    expect(laid()).toBe(2);
  });

  it("goes on from where it is when it is asked for another view in the middle of a way", () => {
    still(false);
    const painter = sky();
    run();
    const cam = camAt(260, 150, 720, 400, 3);
    painter.view(view({ cam, near: "Home", ring: 20 }));
    run(12);
    const [x] = through(painter.seen(), 220, 130);
    expect(x).toBeGreaterThan(230);
    expect(x).toBeLessThan(through(cam, 220, 130)[0] - 5);
    painter.view(view());
    run(1);
    // not back at the start, and not at the end: a step on from where it was
    expect(through(painter.seen(), 220, 130)[0]).toBeGreaterThan(225);
    expect(through(painter.seen(), 220, 130)[0]).toBeLessThanOrEqual(x);
    run();
    expect(near(painter.seen(), WHOLE)).toBe(true);
  });

  it("stands still where motion is not wanted: the next view is there with the next picture", () => {
    still(true);
    const painter = sky();
    run();
    const cam = camAt(260, 150, 720, 400, 3);
    painter.view(view({ cam, near: "Home", ring: 20 }));
    expect(near(painter.seen(), cam)).toBe(true);
    expect(run()).toBe(1);
  });

  it("takes the other inks when she or the person's colour changes, without a new page, and draws nothing for a change that is none", async () => {
    still(true);
    const frame = document.createElement("div");
    frame.setAttribute("data-lumen", "");
    document.body.append(frame);
    const quiet: Record<string, string> = { night: "rgb(90, 111, 176)", "--lm-quiet-line": "rgb(170, 196, 255)" };
    vi.spyOn(window, "getComputedStyle").mockImplementation(() => ({ color: quiet.night, getPropertyValue: (name: string) => quiet[name] ?? "" }) as unknown as CSSStyleDeclaration);
    const canvas = canvasOf();
    frame.append(canvas);
    const painter = new Painter(canvas);
    painter.size(1100, 720, 620, groundOf(1100, 720));
    run();
    calls = [];
    const told = () => new Promise((done) => setTimeout(done));

    frame.style.setProperty("--lm-elsewhere", "1");
    await told();
    expect(frames).toHaveLength(0);

    quiet["--lm-quiet-line"] = "rgb(255, 180, 200)";
    frame.style.setProperty("--lm-own-hue", "12");
    await told();
    expect(idle).toHaveLength(1); // the dust is strewn anew, in that colour
    run();
    expect(dust()).toBeGreaterThan(0);
    // and it is kept: another picture of the same sky strews nothing
    painter.colours();
    expect(idle).toHaveLength(0);
    run();

    painter.end();
    quiet.night = "rgb(1, 2, 3)";
    frame.setAttribute("data-her", "ink");
    await told();
    expect([frames.length, idle.length]).toEqual([0, 0]);
    frame.remove();
  });

  it("draws no picture after the page is gone", () => {
    still(false);
    const painter = sky();
    run(3);
    painter.end();
    painter.view(view({ cam: camAt(260, 150, 720, 400, 3), near: "Home", ring: 20 }));
    expect(frames).toHaveLength(0);
  });
});

it("keeps the pace of the page's sheets: it sets out, and arrives softly", () => {
  const pace = paceOf([0.3, 0.2, 0.1, 1]);
  expect(pace(0)).toBe(0);
  expect(pace(1)).toBe(1);
  expect(pace(0.1)).toBeGreaterThan(0.08);
  expect(pace(0.5)).toBeGreaterThan(0.8);
  for (let t = 0.05; t < 1; t += 0.05) expect(pace(t)).toBeGreaterThan(pace(t - 0.05));
  // a pace that is even is even
  expect(paceOf([0.25, 0.25, 0.75, 0.75])(0.4)).toBeCloseTo(0.4, 3);
});
