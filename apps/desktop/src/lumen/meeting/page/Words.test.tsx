// Her words above the line and the person's on it: each of hers is lit when it is heard, a reader of the screen
// gets the whole sentence once, and the stage always knows where words are.
import { act, cleanup, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "../../locale/t";
import { quietMeeting } from "../testing/hands";
import { quietScene } from "../testing/quiet";
import type { Box } from "../types";
import type { Caption, View } from "../view";
import { Words } from "./Words";

const say = (text: string, lit: number, more: Partial<Caption> = {}): Caption => ({ n: 1, words: text.split(" "), lit, off: false, ...more });

function show(caption: Caption | null) {
  const { view, meeting } = quietMeeting({ caption });
  const scene = quietScene("night");
  const told: (Box | null)[] = [];
  Object.assign(scene.stage, { words: (box: Box | null) => void told.push(box) });
  const root = createRef<HTMLElement>();
  render(
    <main ref={root}>
      <Words view={view} meeting={meeting} scene={scene} root={root} />
    </main>,
  );
  return { told, set: (next: Partial<View>) => act(() => view.setState(next)) };
}
const words = (what: string) => [...document.querySelectorAll(`[data-word]${what}`)].map((w) => w.textContent);
const read = () => document.querySelector(".lm-mt-sr")!.textContent;
const you = () => document.querySelector<HTMLElement>(".lm-mt-you")!;

/** jsdom draws nothing: where words are written stands here. */
let places: (el: HTMLElement) => Box | null = () => null;
beforeEach(() => {
  vi.useFakeTimers();
  places = () => null;
  vi.spyOn(document, "createRange").mockImplementation(() => {
    let of: HTMLElement;
    const at = () => places(of) ?? { left: 0, top: 0, right: 0, bottom: 0 };
    return { selectNodeContents: (el: HTMLElement) => void (of = el), getBoundingClientRect: at } as unknown as Range;
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  setLocale("en");
});

describe("her words", () => {
  it("are lit one by one, and what is not said yet is on the page already, so that nothing moves", () => {
    const { set } = show(say("Hello. I am Athena.", 0));
    expect(words("")).toEqual(["Hello.", "I", "am", "Athena."]);
    expect(words("[data-on]")).toEqual([]);
    set({ caption: say("Hello. I am Athena.", 2) });
    expect(words("[data-on]")).toEqual(["Hello.", "I"]);
  });

  it("reach a reader of the screen as one sentence, not word by word", () => {
    const { set } = show(say("Hello. I am Athena.", 0));
    expect(read()).toBe("Hello. I am Athena.");
    set({ caption: say("Hello. I am Athena.", 3) });
    expect(read()).toBe("Hello. I am Athena.");
    expect(document.querySelector(".lm-mt-say")!.getAttribute("aria-hidden")).toBe("true");
  });

  it("that stood there before are not read out again", () => {
    show(say("Shall we keep it?", 4));
    expect(read()).toBe("");
  });

  it("step back sentence by sentence in a long text, and never in a short one", () => {
    const long = "I can hear you now. Everything you say stays on this computer.";
    const { set } = show(say(long, 0));
    set({ caption: say(long, 6) });
    expect(words("[data-old]")).toEqual(["I", "can", "hear", "you", "now."]);
    set({ caption: say("Good. Next one.", 0, { n: 2 }) });
    set({ caption: say("Good. Next one.", 3, { n: 2 }) });
    expect(words("[data-old]")).toEqual([]);
  });

  it("say who wrote them once the first is there", () => {
    const { set } = show(say("The papers.", 0, { tag: "Written by Claude just now, in 3 s" }));
    const tag = document.querySelector<HTMLElement>(".lm-mt-say small")!;
    expect([tag.textContent, tag.dataset.on]).toEqual(["Written by Claude just now, in 3 s", undefined]);
    set({ caption: say("The papers.", 1, { tag: "Written by Claude just now, in 3 s" }) });
    expect(document.querySelector<HTMLElement>(".lm-mt-say small")!.dataset.on).toBe("");
  });

  it("break between two sentences where they do not fit on one line", () => {
    // every word is as wide as 10 pixels a letter, and the page is 200 wide
    const at = (el: HTMLElement) => [...document.querySelectorAll<HTMLElement>("[data-word]")].slice(0, [...document.querySelectorAll("[data-word]")].indexOf(el)).reduce((x, w) => x + (w.textContent!.length + 1) * 10, 0);
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
      return at(this);
    });
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.textContent!.length * 10;
    });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    show(say("I heard Alex. Is that right?", 0));
    const p = document.querySelector(".lm-mt-say")!;
    expect(p.querySelectorAll("br")).toHaveLength(1);
    expect(p.querySelector("br")!.nextElementSibling!.textContent).toBe("Is");
    cleanup();
    show(say("Is that right?", 0));
    expect(document.querySelector("br")).toBeNull();
  });
});

describe("yours", () => {
  it("stand on the line while you say them, and a moment longer", () => {
    const { set } = show(null);
    set({ heard: { text: "I want to", done: false } });
    expect([you().textContent, you().dataset.on, you().dataset.done]).toEqual(["I want to", "", undefined]);
    set({ heard: { text: "I want to sell my car.", done: true } });
    expect([you().textContent, you().dataset.done]).toEqual(["I want to sell my car.", ""]);
    act(() => void vi.advanceTimersByTime(2500));
    expect(you().dataset.on).toBe("");
    act(() => void vi.advanceTimersByTime(200));
    expect(you().dataset.on).toBeUndefined();
    // they fade with their letters in them
    expect(you().textContent).toBe("I want to sell my car.");
  });

  it("read in their own direction on a page that reads from the right", () => {
    setLocale("ar");
    const { set } = show(null);
    set({ heard: { text: "Tom", done: true } });
    expect(you().getAttribute("dir")).toBe("auto");
    set({ heard: { text: "Tom اسمي", done: true } });
    expect(you().getAttribute("dir")).toBeNull();
  });
});

describe("the stage", () => {
  it("is told where the words are, only when that changes, and that there are none", () => {
    places = (el) => (el.className === "lm-mt-you" ? { left: 300, top: 420, right: 500, bottom: 450 } : { left: 200, top: 300, right: 600, bottom: 340 });
    const { set, told } = show(say("Hello there.", 2));
    const pass = () => act(() => void vi.advanceTimersByTime(300));
    pass();
    expect(told).toEqual([{ left: 200, top: 300, right: 600, bottom: 340 }]);
    set({ heard: { text: "Hello", done: false } });
    pass();
    expect(told.at(-1)).toEqual({ left: 200, top: 300, right: 600, bottom: 450 });
    set({ heard: null, caption: say("Hello there.", 2, { off: true }) });
    pass();
    expect(told.slice(2)).toEqual([null]);
  });
});
