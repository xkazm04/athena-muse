// A box that ends on a whole line (wholeEnd.ts): it hears the card the page's layout resized, even while
// its own cap settles. Geometry stubbed: jsdom lays nothing out.
import { afterEach, describe, expect, it, vi } from "vitest";
import { wholeEnd } from "./wholeEnd";

const real = globalThis.ResizeObserver;

afterEach(() => {
  globalThis.ResizeObserver = real;
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("a box that ends on a whole line", () => {
  it("fits again when its card is given a new height while its own cap settles (UI night, z- pass: the job ad's draft cut through a line above \"Read all\")", () => {
    let heard: (() => void) | null = null;
    globalThis.ResizeObserver = class {
      constructor(cb: () => void) {
        heard = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    const card = document.createElement("section");
    card.className = "lm-panel";
    const el = document.createElement("div");
    el.innerHTML = "<p>one</p><p>two</p><p>three</p>";
    card.append(el);
    document.body.append(card);
    // three paragraphs of 100 px; the box first 250 px tall in a card of 270, then 150 in 170
    let box = 250;
    let tall = 270;
    Object.defineProperty(el, "clientHeight", { get: () => box });
    Object.defineProperty(el, "scrollHeight", { get: () => 300 });
    const ps = [...el.querySelectorAll("p")];
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const n = ps.indexOf(this as HTMLParagraphElement);
      const [top, height] = this === card ? [0, tall] : n >= 0 ? [n * 100, 100] : [0, box];
      return { top, bottom: top + height, left: 0, right: 400, width: 400, height, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });
    wholeEnd(el, "p");
    expect(el.style.maxBlockSize).toBe("200px");
    // its own cap resized it: not heard, the cap stands
    heard!();
    expect(el.style.maxBlockSize).toBe("200px");
    // the layout gave the card a new height in the same frames: heard, it ends on the first paragraph
    box = 150;
    tall = 170;
    heard!();
    expect(el.style.maxBlockSize).toBe("100px");
  });

  it("with a cue, keeps room for it under the last whole part and says more stands below until the end is in view", () => {
    globalThis.ResizeObserver = undefined as unknown as typeof ResizeObserver;
    const card = document.createElement("section");
    card.className = "lm-panel";
    const el = document.createElement("div");
    el.innerHTML = "<p>one</p><p>two</p><p>three</p>";
    card.append(el);
    document.body.append(card);
    Object.defineProperty(el, "clientHeight", { get: () => 250 });
    Object.defineProperty(el, "scrollHeight", { get: () => 300 });
    const ps = [...el.querySelectorAll("p")];
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const n = ps.indexOf(this as HTMLParagraphElement);
      const [top, height] = n >= 0 ? [n * 100 - el.scrollTop, 100] : [0, 250];
      return { top, bottom: top + height, left: 0, right: 400, width: 400, height, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });
    wholeEnd(el, "p", "More below");
    // 250 less the air and the cue's 26: the second paragraph ends at 200, still whole
    expect(el.style.maxBlockSize).toBe("200px");
    expect(el.getAttribute("data-more")).toBe("More below");
    el.scrollTop = 100;
    el.dispatchEvent(new Event("scroll"));
    expect(el.hasAttribute("data-more")).toBe(false);
  });
});
