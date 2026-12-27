import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Daybreak } from "./dawn";

/** The browser's part: it takes the old picture, lets the page change, and says when it is over. */
class Transition {
  static all: Transition[] = [];
  readonly ready = Promise.resolve();
  private over!: () => void;
  readonly finished = new Promise<void>((done) => (this.over = done));
  readonly skipTransition = vi.fn(() => this.over());
  constructor(change: () => void) {
    Transition.all.push(this);
    change();
  }
  async end(): Promise<void> {
    this.over();
    await settled();
  }
}
/** jsdom has no pointer events, and does not take its own window for one. */
class Pointer extends MouseEvent {
  constructor(type: string, init: PointerEventInit) {
    super(type, { ...init, view: null });
  }
}
const settled = () => new Promise<void>((done) => setTimeout(done, 0));
const html = document.documentElement;
const page = document as unknown as Record<string, unknown>;
const from = [400, 500] as const;
let dawn: Daybreak | null = null;

function open(calm = false): Daybreak {
  dawn = new Daybreak(calm);
  return dawn;
}

beforeEach(() => {
  Transition.all = [];
  vi.stubGlobal("CSSStyleSheet", class { replaceSync() {} });
  vi.stubGlobal("PointerEvent", Pointer);
  page.adoptedStyleSheets = [];
  page.startViewTransition = (change: () => void) => new Transition(change);
  page.getAnimations = () => [];
  page.elementFromPoint = () => null;
});
afterEach(() => {
  dawn?.dispose();
  dawn = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete page.startViewTransition;
});

describe("daybreak", () => {
  it("rises out of the line when it gets lighter, and sinks into it when it gets darker", async () => {
    const d = open();
    const change = vi.fn();
    d.turn(change, () => 1, from);
    expect(change).toHaveBeenCalledOnce();
    expect(d.now).toBe(true);
    expect(html.dataset.dawn).toBe("rise");
    expect(html.style.getPropertyValue("--lm-dawn-x")).toBe("400.0px");
    await Transition.all[0]!.end();
    expect(d.now).toBe(false);
    expect(html.dataset.dawn).toBeUndefined();
    d.turn(change, () => -1, from);
    expect(html.dataset.dawn).toBe("set");
  });

  it("only fades for somebody who asked for less movement", () => {
    open(true).turn(() => {}, () => 1, from);
    expect(html.dataset.dawn).toBe("fade");
  });

  it("reaches the last corner of the page before its edge has any shade left", () => {
    open().turn(() => {}, () => 1, from);
    const far = parseFloat(html.style.getPropertyValue("--lm-dawn-far"));
    const [across, up] = [Math.max(400, innerWidth - 400), Math.max(500, innerHeight - 500)];
    const wide = far * 2.4 + Math.min(far * 9, innerWidth * 0.68);
    expect(Math.hypot(across / wide, up / far)).toBeLessThanOrEqual(0.74);
  });

  it("follows the last of several wishes, once the light on its way is there", async () => {
    const d = open();
    const [first, second, third] = [vi.fn(), vi.fn(), vi.fn()];
    d.turn(first, () => 1, from);
    d.turn(second, () => -1, from);
    d.turn(third, () => 1, from);
    expect(second).not.toHaveBeenCalled();
    await Transition.all[0]!.end();
    expect(second).not.toHaveBeenCalled();
    expect(third).toHaveBeenCalledOnce();
    expect(Transition.all).toHaveLength(2);
  });

  it("does nothing when nothing is left to do", async () => {
    const d = open();
    const change = vi.fn();
    d.turn(vi.fn(), () => 1, from);
    d.turn(change, () => 0, from);
    await Transition.all[0]!.end();
    expect(change).not.toHaveBeenCalled();
    expect(d.now).toBe(false);
  });

  it("changes at once where the browser cannot do it, or nobody can see it", () => {
    delete page.startViewTransition;
    const change = vi.fn();
    const d = open();
    d.turn(change, () => 1, from);
    expect(change).toHaveBeenCalledOnce();
    expect(d.now).toBe(false);
  });

  it("leaves nothing behind when the page closes in the middle of it", async () => {
    const d = open();
    const later = vi.fn();
    d.turn(() => {}, () => 1, from);
    d.turn(later, () => -1, from);
    d.dispose();
    await settled();
    expect(Transition.all[0]!.skipTransition).toHaveBeenCalled();
    expect(later).not.toHaveBeenCalled();
    expect(html.dataset.dawn).toBeUndefined();
    expect(html.style.cssText).toBe("");
    expect(document.adoptedStyleSheets).toHaveLength(0);
  });
});

describe("the hand while the light changes", () => {
  /** What the page hears of its two buttons, `at` px from the left. */
  function buttons() {
    vi.spyOn(window, "addEventListener");
    document.body.innerHTML = '<div id="a"><button id="one"></button></div><button id="two"></button>';
    const heard: string[] = [];
    const [one, two] = ["one", "two"].map((id) => document.getElementById(id)!) as [HTMLElement, HTMLElement];
    [one, two].forEach((el, i) => {
      el.getBoundingClientRect = () => new DOMRect(i * 100, 0, 90, 40);
      el.checkVisibility = () => true;
      for (const type of ["pointerover", "pointerout", "pointerenter", "pointerleave", "pointerdown", "pointerup", "click"]) {
        el.addEventListener(type, () => heard.push(`${el.id} ${type}`));
      }
    });
    return { one, two, heard, told: () => heard.splice(0) };
  }
  /** The browser's own events, which during the change arrive at the page as a whole. No page can make one that
   *  passes for real: whoever listens is asked first, and what nobody holds back goes on its way. */
  const real = (type: string, target: EventTarget, x: number, more: MouseEventInit = {}) => {
    const held = vi.fn();
    const e = { type, target, clientX: x, clientY: 20, isTrusted: true, stopImmediatePropagation: held, ...more } as unknown as Event;
    for (const [t, hear] of vi.mocked(window.addEventListener).mock.calls) if (t === type) (hear as (e: Event) => void)(e);
    if (!held.mock.calls.length) target.dispatchEvent(new PointerEvent(type, { bubbles: true, ...more }));
  };
  const next = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

  it("is felt by where things lie, and told in both ways", () => {
    const { one, two, told } = buttons();
    open().turn(() => {}, () => 1, from);
    real("pointermove", html, 20);
    expect(told()).toEqual(["one pointerover", "one pointerenter"]);
    expect(one.hasAttribute("data-felt")).toBe(true);
    real("pointermove", html, 120);
    expect(told()).toEqual(["one pointerout", "one pointerleave", "two pointerover", "two pointerenter"]);
    expect([one, two].map((el) => el.hasAttribute("data-felt"))).toEqual([false, true]);
  });

  it("does not lose a touch, nor what is typed after it", () => {
    const { two, told } = buttons();
    open().turn(() => {}, () => 1, from);
    real("pointerdown", html, 120, { button: 0 });
    real("pointerup", html, 130, { button: 0 });
    real("click", html, 130, { detail: 1 });
    expect(told()).toEqual(["two pointerdown", "two pointerup", "two click"]);
    expect(document.activeElement).toBe(two);
  });

  it("makes no click of a touch that went somewhere else", () => {
    const { told } = buttons();
    open().turn(() => {}, () => 1, from);
    real("pointerdown", html, 20, { button: 0 });
    real("pointerup", html, 120, { button: 0 });
    real("click", html, 120, { detail: 1 });
    expect(told()).not.toContain("two click");
    expect(told()).not.toContain("one click");
  });

  it("is not told twice of what it is on when the browser feels the page again", async () => {
    const { one, told } = buttons();
    open().turn(() => {}, () => 1, from);
    real("pointermove", html, 20);
    told();
    page.elementFromPoint = () => one;
    await Transition.all[0]!.end();
    real("pointerover", one, 20);
    expect(told()).toEqual([]);
    for (let i = 0; i < 4; i++) await next();
    expect(one.hasAttribute("data-felt")).toBe(false);
    expect(told()).toEqual([]);
    // and from then on it is the browser's again
    real("pointerout", one, 20);
    expect(told()).toEqual(["one pointerout"]);
  });

  it("hears of what it has left in the meantime", async () => {
    const { told } = buttons();
    open().turn(() => {}, () => 1, from);
    real("pointermove", html, 20);
    told();
    page.elementFromPoint = () => null;
    await Transition.all[0]!.end();
    for (let i = 0; i < 4; i++) await next();
    expect(told()).toEqual(["one pointerout", "one pointerleave"]);
  });
});
