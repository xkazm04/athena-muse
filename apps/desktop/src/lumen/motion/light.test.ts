// The app in another light, chosen in Settings or in the bar: one picture gives way to another, and nothing on the page
// fades on a clock of its own meanwhile.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const html = document.documentElement;
const page = document as unknown as Record<string, unknown>;
const settled = () => new Promise<void>((done) => setTimeout(done, 0));

/** The browser takes its picture first, and only then lets the page change. */
let over: () => void;
let asked = 0;
async function load() {
  vi.resetModules();
  return (await import("./light")).inOtherLight;
}

beforeEach(() => {
  asked = 0;
  vi.stubGlobal("CSSStyleSheet", class { replaceSync() {} });
  page.adoptedStyleSheets = [];
  (Element.prototype as { animate?: unknown }).animate = vi.fn();
  page.startViewTransition = (change: () => void) => {
    asked++;
    const ready = Promise.resolve().then(change);
    return { ready, finished: new Promise<void>((done) => (over = done)), skipTransition: () => over() };
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete page.startViewTransition;
  delete (Element.prototype as { animate?: unknown }).animate;
  delete html.dataset.motion;
});

describe("another light", () => {
  it("fades as one picture, with the page's own fading held until it is over", async () => {
    const inOtherLight = await load();
    const change = vi.fn(() => "made");
    const answer = inOtherLight(change);
    expect(html.dataset.dawn).toBe("fade");
    expect(await answer).toBe("made");
    await settled();
    expect(html.dataset.dawnNow).toBe("");
    // nothing is written on the root that the whole page would inherit
    expect(html.style.length).toBe(0);
    over();
    await settled();
    expect([html.dataset.dawn, html.dataset.dawnNow]).toEqual([undefined, undefined]);
    expect(change).toHaveBeenCalledOnce();
  });

  it("makes a second change that comes meanwhile at once, and keeps its style sheet for the next time", async () => {
    const inOtherLight = await load();
    await inOtherLight(() => 1);
    expect(await inOtherLight(() => 2)).toBe(2);
    expect(asked).toBe(1);
    over();
    await settled();
    await inOtherLight(() => 3);
    expect(asked).toBe(2);
    expect(page.adoptedStyleSheets).toHaveLength(1);
    over();
    await settled();
  });

  it("hands on what the change was refused with, and can be asked again", async () => {
    const inOtherLight = await load();
    await expect(inOtherLight(() => Promise.reject(new Error("no")))).rejects.toThrow("no");
    over();
    await settled();
    await expect(inOtherLight(() => { throw new Error("never"); })).rejects.toThrow("never");
    over();
    await settled();
    expect(html.dataset.dawn).toBeUndefined();
  });

  it("only changes where nothing moves", async () => {
    html.dataset.motion = "calm";
    const inOtherLight = await load();
    expect(await inOtherLight(() => 5)).toBe(5);
    expect(asked).toBe(0);
  });
});
