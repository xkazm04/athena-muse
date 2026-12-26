// What gives way in the panel so that every answer stands in sight (gives.ts, ADR NEXT-a), over a body whose
// height is counted by hand: each part so many lines, fewer with what is given up. How it stands in a real
// panel is seen in the window.
import { afterEach, describe, expect, it, vi } from "vitest";
import { giveWay, STEPS, type Given } from "./gives";

/** Lines each part takes whole, and whether it is there once `less` is given up. */
interface Parts {
  did: number;
  reply: number;
  what: number;
  why: number;
  because: number;
  note: number;
}
const OF: Record<string, keyof Parts> = { "lm-lab-told__did": "did", "lm-lab-told__reply": "reply", "lm-lab-told__what": "what", "lm-dc-q__why": "why", "lm-lab-opt__why": "because", "lm-dc-opt__note": "note" };

/** A panel's body of `room` lines around a question, its three answers and the last round. With `bar`, a try that
 *  is too long brings a scroll bar, which costs a line for as long as what stands beside it does not fit. */
function body(room: number, parts: Parts, opened?: "told" | "ask", bar = false): HTMLElement {
  const el = document.createElement("div");
  let barred = false;
  if (opened) el.dataset.opened = opened;
  el.innerHTML = `<p class="lm-lab-told__did"></p><button data-more-of="told"></button><p class="lm-lab-told__reply"></p><p class="lm-lab-told__what"></p><h3></h3><p class="lm-dc-q__why"></p><button data-more-of="ask"></button>${'<div class="lm-lab-opt"><span class="lm-dc-opt__note"></span></div>'.repeat(3)}<span class="lm-lab-opt__why"></span>`;
  const has = (g: Given) => (el.dataset.less ?? "").split(" ").includes(g);
  const cap = (g: Given) => (has(g) ? Number(el.style.getPropertyValue(`--lm-lab-${g}`)) : Infinity);
  const lines = (p: Element): number => {
    const k = OF[p.className];
    if (k === "did") return Math.min(parts.did, has("did") ? 1 : Infinity);
    if (k === "what") return has("nowhat") ? 0 : Math.min(parts.what, has("what") ? 1 : Infinity);
    if (k === "reply") return has("noreply") ? 0 : Math.min(parts.reply, cap("reply"));
    if (k === "why") return Math.min(parts.why, cap("why"));
    if (k === "because") return Math.min(parts.because, cap("because"));
    return k === "note" ? Math.min(parts.note, cap("notes")) : 0;
  };
  // the question and the three labels take 5 lines, the air between the parts 2, or 1 when it is close
  const all = () => [...el.querySelectorAll("*")].reduce((a, p) => a + lines(p), 5 + (has("close") ? 1 : 2));
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
    return 20 * (this === el ? room : lines(this));
  });
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
    if (this === el && bar) {
      barred = el.style.overflowY !== "hidden" && all() + (barred ? 1 : 0) > room;
      return 20 * (all() + (barred ? 1 : 0));
    }
    return 20 * (this === el ? all() : OF[this.className] ? (lines(this) ? parts[OF[this.className]!] : 0) : 0);
  });
  giveWay(el);
  return Object.assign(el, { all });
}
const less = (el: HTMLElement) => el.dataset.less?.split(" ") ?? [];
const line = (el: HTMLElement, of: string) => Number(el.style.getPropertyValue(`--lm-lab-${of}`));
const mores = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>("[data-more-of]")].filter((b) => !b.hidden).map((b) => b.dataset.moreOf);
const parts: Parts = { did: 3, reply: 6, what: 3, why: 2, because: 3, note: 3 };

afterEach(() => vi.restoreAllMocks());

describe("the words about the last round", () => {
  it("stand whole while there is room, and nothing offers more", () => {
    const el = body(40, parts);
    expect(less(el)).toEqual([]);
    expect(mores(el)).toEqual([]);
  });
  it("give way for a single pixel: it would bring a scroll bar beside every line", () => {
    expect(less(body(33, parts))).toEqual([]);
    expect(less(body(33 - 1 / 20, parts))).toEqual(["did"]);
  });
  it("give way first: the person's words, then what changed, then her reply, the question untouched", () => {
    // whole it takes 33 lines
    const at = [33, 31, 29, 27].map((room) => less(body(room, parts)));
    expect(at).toEqual([[], ["did"], ["did", "what"], ["did", "what", "reply"]]);
    expect(mores(body(27, parts))).toEqual(["told"]);
  });
  it("leave as much of her reply as there is room for, never less than two lines of it", () => {
    expect(line(body(28, parts), "reply")).toBe(5);
    expect(line(body(25, parts), "reply")).toBe(2);
    for (const step of STEPS) if (step.includes("reply")) expect(step).not.toContain("noreply");
  });
  it("are measured without a scroll bar, which would stay for what fits without it", () => {
    // at 28 lines five of her reply fit; a sixth, tried, brings the bar
    const el = body(28, parts, undefined, true);
    expect(line(el, "reply")).toBe(5);
    expect(el.scrollHeight).toBeLessThanOrEqual(el.clientHeight);
    expect(el.style.overflowY).toBe("");
  });
  it("are one line when only the question and its answers have room", () => {
    const el = body(21, parts);
    expect(less(el)).toEqual(["did", "nowhat", "noreply", "close"]);
    expect(mores(el)).toEqual(["told"]);
  });
});

describe("the question", () => {
  it("shortens only what explains it, after all of that, and says so beside it", () => {
    const el = body(16, parts);
    expect(less(el)).toEqual(["did", "nowhat", "noreply", "close", "why", "because", "notes"]);
    expect(mores(el)).toEqual(["told", "ask"]);
    // no answer loses more than the end of its note
    expect(line(el, "notes")).toBeGreaterThanOrEqual(2);
  });
  it("opened, stands whole, and the last round stays one line", () => {
    const el = body(14, parts, "ask");
    expect(less(el)).toEqual(["did", "nowhat", "noreply"]);
    expect(mores(el)).toContain("ask");
  });
  it("gives way to the last round once that is opened: then the panel scrolls", () => {
    const el = body(14, parts, "told");
    expect(less(el)).toEqual([]);
    expect(mores(el)).toEqual(["told"]);
  });
});
