// @vitest-environment jsdom
// A whole talk by keys alone, one test for each kind of question, and what happens around a question: words that are
// understood, words that are not, going back, and a question that comes late.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "../../locale/t";
import { quietLive, quietSound } from "../../meeting/testing/quiet";
import type { Course, Voice } from "../play";
import type { Kind, Step, Turn, Value } from "../steps";
import { STEPS } from "../testing/steps";
import Talk from "./Talk";

const EN = STEPS.en;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 28, 10) });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});
afterEach(() => {
  cleanup();
  setLocale("en");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** In small steps: what React does after a drawing has its turn in between, as in a window. */
async function pass(ms: number): Promise<void> {
  for (let left = ms; left > 0; left -= 100) await act(() => vi.advanceTimersByTimeAsync(Math.min(100, left)));
}
/** One key where the keyboard stands, as the browser would treat it on a button. */
async function key(k: string, times = 1): Promise<void> {
  for (let i = 0; i < times; i++) {
    const at = document.activeElement!;
    const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true });
    act(() => void at.dispatchEvent(e));
    if (!e.defaultPrevented && (k === "Enter" || k === " ") && at instanceof HTMLButtonElement) act(() => at.click());
    if (!e.defaultPrevented && k === "Enter" && at instanceof HTMLInputElement) act(() => at.form!.requestSubmit());
    await pass(30);
  }
}
/** Letters, wherever the first of them takes the keyboard. */
async function type(text: string): Promise<void> {
  await key(text[0]!);
  const at = document.activeElement as HTMLInputElement | HTMLTextAreaElement;
  const write = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(at), "value")!.set!;
  act(() => {
    write.call(at, text);
    at.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await key("Enter");
}

interface Shown {
  turns: Turn[];
  over: boolean;
}
async function talk(steps: readonly Step[], how: Partial<Course> & { voice?: Voice; turns?: readonly Turn[] } = {}): Promise<Shown> {
  const seen: Shown = { turns: [], over: false };
  const { voice, turns, ...course } = how;
  render(
    <div data-lumen="">
      <Talk light="night" voice={voice} turns={turns} next={(t) => steps[t.length] ?? null} onTurns={(t) => void (seen.turns = [...t])} onOver={() => void (seen.over = true)} {...course} />
    </div>,
  );
  await pass(6000);
  return seen;
}
const last = (s: Shown): Value | undefined => s.turns.at(-1)?.given.value;
const said = () => document.querySelector(".lm-tl-say")?.textContent?.trim().replace(/\s+/g, " ");
const understood = () => document.querySelector(".lm-tl-understood")?.textContent;

describe("each kind of question by keys alone", () => {
  it("one: a number takes it, and Enter takes her pick", async () => {
    const a = await talk([EN.one]);
    await key("2");
    await pass(3000);
    expect(last(a)).toEqual({ as: "one", id: "money" });
    expect(a.over).toBe(true);
    cleanup();
    const b = await talk([EN.one]);
    await key("Enter");
    await pass(5000);
    expect(last(b)).toEqual({ as: "one", id: "week" });
  });
  it("one: arrows go from card to card, and one that is closed says why", async () => {
    const s = await talk([EN.one]);
    await key("ArrowRight", 4);
    expect(document.activeElement?.textContent).toContain("Reading my mail");
    await key("Enter");
    await pass(700);
    expect(s.turns).toEqual([]);
    expect(said()).toBe("Your mail is not connected yet.");
  });
  it("several: numbers mark and take back, and Enter says that that is all", async () => {
    const s = await talk([EN.several]);
    await key("Enter");
    await pass(800);
    expect(said()).toContain("Nothing is marked yet");
    await key("1");
    await key("3");
    await key("4");
    await key("3");
    expect([...document.querySelectorAll("[data-marked]")].map((c) => c.getAttribute("data-card"))).toEqual(["kiln", "stock"]);
    await key("Enter");
    await pass(2000);
    expect(last(s)).toEqual({ as: "several", ids: ["kiln", "stock"] });
  });
  it("scale: arrows move the mark, and only Enter counts", async () => {
    const s = await talk([EN.scale]);
    await key("ArrowLeft", 2);
    expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toBe("Closer to Ask me first");
    await key("5");
    expect(s.turns).toEqual([]);
    await key("Enter");
    await pass(2000);
    expect(last(s)).toEqual({ as: "scale", at: 4 });
  });
  it("compare: a number for each, and one for no difference", async () => {
    const a = await talk([EN.compare]);
    await key("2");
    await pass(2000);
    expect(last(a)).toEqual({ as: "compare", id: "three" });
    cleanup();
    const b = await talk([EN.compare]);
    await key("3");
    await pass(2000);
    expect(last(b)).toEqual({ as: "compare", id: null });
  });
  it("day: arrows go by days and weeks, and never before the first one", async () => {
    const s = await talk([EN.day]);
    await key("ArrowRight");
    await key("ArrowDown", 2);
    await key("ArrowLeft");
    await key("Enter");
    await pass(2000);
    expect(last(s)).toEqual({ as: "day", day: "2027-01-11" });
    cleanup();
    const b = await talk([EN.day]);
    await key("ArrowUp");
    await key("Enter");
    await pass(2000);
    expect(last(b)).toEqual({ as: "day", day: "2026-12-28" });
  });
  it("amount: arrows by one, a page by ten, and a number that is typed", async () => {
    const a = await talk([EN.amount]);
    await key("ArrowRight", 2);
    await key("PageUp");
    await key("Enter");
    await pass(2000);
    expect(last(a)).toEqual({ as: "amount", amount: 52 });
    cleanup();
    const b = await talk([EN.amount]);
    await type("64");
    await pass(2000);
    expect(b.turns[0]!.given).toEqual({ value: { as: "amount", amount: 64 }, by: "words", text: "64" });
  });
  it("yes or no: she asks why where she wants to know it", async () => {
    const s = await talk([EN.yes]);
    await key("2");
    await pass(1500);
    expect(said()).toBe("And why? A few words are enough.");
    expect(s.turns).toEqual([]);
    await type("I like to write them myself");
    await pass(2000);
    expect(last(s)).toEqual({ as: "yes", yes: false, reason: "I like to write them myself" });
    cleanup();
    const b = await talk([EN.yes]);
    await key("1");
    await pass(2000);
    expect(last(b)).toEqual({ as: "yes", yes: true });
  });
  it("their own words, and nothing else", async () => {
    const s = await talk([EN.words]);
    expect(document.activeElement?.tagName).toBe("TEXTAREA");
    await type("The studio is closed on Mondays");
    await pass(2000);
    expect(last(s)).toEqual({ as: "words", text: "The studio is closed on Mondays" });
  });
  it.each(["You decide", "I don't know yet", "Later"])("%s can be reached and pressed", async (name) => {
    const s = await talk([EN.amount]);
    screen.getByRole("button", { name }).focus();
    await key("Enter");
    await pass(2000);
    expect(s.turns[0]!.given).toEqual({ "You decide": { value: { as: "amount", amount: 40 }, by: "her" }, "I don't know yet": { value: { as: "open", how: "unknown" }, by: "words" }, Later: { value: { as: "open", how: "later" }, by: "words" } }[name]);
  });
});

describe("their own words", () => {
  it("are understood without a model, said back, and can be taken back", async () => {
    const s = await talk([EN.several, EN.amount]);
    await type("the kiln and my hours");
    await pass(3000);
    expect(said()).toBe("The kiln and My hours. Is that all?");
    await type("yes");
    await pass(5000);
    expect(last(s)).toEqual({ as: "several", ids: ["kiln", "hours"] });
    expect(understood()).toContain("I understood: The kiln and My hours");
    act(() => screen.getByRole("button", { name: "Not what I meant" }).click());
    await pass(4000);
    expect(s.turns).toEqual([]);
    expect(document.querySelectorAll("[data-marked]")).toHaveLength(2);
  });
  it("are only offered where they are not sure, and a yes takes them", async () => {
    const s = await talk([EN.day]);
    await type("next Friday");
    await pass(1500);
    expect(said()).toMatch(/^You mean Friday/);
    expect(s.turns).toEqual([]);
    await type("yes");
    await pass(2000);
    expect(last(s)).toEqual({ as: "day", day: "2027-01-01" });
  });
  it("go to whoever put the talk up where a list of words is not enough", async () => {
    const read = vi.fn(async (): Promise<{ as: "answer"; value: Value; sure: boolean }> => ({ as: "answer", value: { as: "one", id: "glaze" }, sure: false }));
    const s = await talk([EN.one], { read });
    await type("something with those bottles my sister always knocks over");
    await pass(1500);
    expect(read).toHaveBeenCalledWith("something with those bottles my sister always knocks over", expect.objectContaining({ step: EN.one, turns: [] }));
    expect(said()).toBe("You mean Never running out of glaze?");
    await key("Enter");
    await pass(2000);
    expect(s.turns[0]!.given).toMatchObject({ value: { as: "one", id: "glaze" }, by: "words" });
  });
  it("an answer from outside that does not fit is not taken", async () => {
    const s = await talk([EN.one], { read: async () => ({ as: "answer", value: { as: "one", id: "nowhere" } }) });
    await type("something with those bottles my sister knocks over");
    await pass(1500);
    expect(s.turns).toEqual([]);
    expect(said()).toContain("I don't know which one you mean");
  });
  it("a hand that answers meanwhile wins over the reading", async () => {
    let signal: AbortSignal | null = null;
    const s = await talk([EN.one], {
      read: (_text, around) => {
        signal = around.signal;
        return new Promise((r) => setTimeout(() => r({ as: "answer", value: { as: "one", id: "glaze" } }), 5000));
      },
    });
    await type("something with those bottles my sister knocks over");
    await key("2");
    await pass(9000);
    expect(signal!.aborted).toBe(true);
    expect(s.turns.map((t) => t.given.value)).toEqual([{ as: "one", id: "money" }]);
  });
  it("are an answer by themselves where a step welcomes them", async () => {
    const s = await talk([{ ...EN.one, own: true }]);
    await type("helping my sister with the shop");
    await pass(3000);
    expect(last(s)).toEqual({ as: "words", text: "helping my sister with the shop" });
  });
  it("work in Arabic", async () => {
    setLocale("ar");
    const s = await talk([STEPS.ar.several]);
    await type("الفرن وساعاتي");
    await pass(4000);
    await type("هذا كل شيء");
    await pass(2000);
    expect(last(s)).toEqual({ as: "several", ids: ["kiln", "hours"] });
  });
});

describe("a question that comes late", () => {
  const late = (ms: number, said: string[] = []): Course["next"] => (turns, how) =>
    turns.length === 1 ? new Promise((r) => setTimeout(() => (said.push(...how.said), r(EN.amount)), ms)) : turns.length ? null : EN.one;

  it("something stands there meanwhile, and what they say is kept and offered", async () => {
    const heard: string[] = [];
    const s = await talk([], { next: late(12_000, heard) });
    await key("2");
    await pass(3500);
    expect(document.querySelector(".lm-tl")?.getAttribute("data-at")).toBe("thinks");
    expect(said()).toBe("Let me think about the next question.");
    await type("it has forty places");
    await pass(1500);
    expect(said()).toBe("I'll keep that in mind.");
    await pass(12_000);
    expect(heard).toEqual(["it has forty places"]);
    expect(said()).toBe("You mean 40 places?");
    await key("Enter");
    await pass(2000);
    expect(s.turns.map((t) => t.given.value)).toEqual([{ as: "one", id: "money" }, { as: "amount", amount: 40 }]);
  });
  it("they can go back instead of waiting", async () => {
    const s = await talk([], { next: late(60_000) });
    await key("2");
    await pass(3000);
    act(() => screen.getByRole("button", { name: "Back" }).click());
    await pass(4000);
    expect(s.turns).toEqual([]);
    expect(said()).toBe(EN.one.ask);
    expect(document.querySelector('[data-card="money"]')?.textContent).toContain("Your answer before");
  });
  it("one that does not come is asked for again, and nothing is lost", async () => {
    let tries = 0;
    const s = await talk([], { next: (turns) => (turns.length === 1 && ++tries < 2 ? Promise.reject(new Error("gone")) : ([EN.one, EN.amount][turns.length] ?? null)) });
    await key("2");
    await pass(6000);
    expect(said()).toBe("The next question did not come. Your answers are still here.");
    await key("Enter");
    await pass(5000);
    expect(said()).toBe(EN.amount.ask);
    expect(s.turns).toHaveLength(1);
  });
});

describe("around a question", () => {
  it("goes on after the answers there are", async () => {
    await talk([EN.one, EN.amount], { turns: [{ step: EN.one, given: { value: { as: "one", id: "week" }, by: "hand" } }] });
    expect(said()).toBe(EN.amount.ask);
  });
  it("says why she asks, and her question stands there again", async () => {
    await talk([EN.amount]);
    act(() => screen.getByRole("button", { name: "Why?" }).click());
    await pass(600);
    expect(said()).toBe(EN.amount.why);
    await pass(8000);
    expect(said()).toBe(EN.amount.ask);
  });
  it("a voice asks, and a spoken answer counts like a written one", async () => {
    const sound = quietSound(false);
    const live = quietLive(sound, { can: true, speaks: true });
    const s = await talk([EN.scale], { voice: { sound, live } });
    act(() => live.emit("turn", "more towards go ahead", { quiet: 0, p: 1, raw: "", sure: 1, near: null, ms: 0 }));
    await pass(2500);
    act(() => live.emit("turn", "yes", { quiet: 0, p: 1, raw: "", sure: 1, near: null, ms: 0 }));
    await pass(2500);
    expect(s.turns[0]?.given).toMatchObject({ value: { as: "scale" }, by: "words" });
  });
  it("leaves the keys of the page beside it alone", async () => {
    const s = await talk([EN.one]);
    act(() => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true })));
    await pass(1500);
    expect(s.turns).toEqual([]);
  });
});

it("knows a value of every kind", () => {
  // a kind that is added has to be asked in a test as well
  const kinds: Record<Kind["as"], Step> = EN;
  expect(Object.values(kinds).every((s) => s.answer.as in kinds)).toBe(true);
});
