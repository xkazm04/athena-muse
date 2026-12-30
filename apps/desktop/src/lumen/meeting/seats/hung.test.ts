// The row as a whole (ADR 0109), with films that take their time: whatever a person does while they are still
// on their way, in the end everybody is in her seat, asleep, and nothing moves or is drawn any more.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import films from "../films.json";
import { ALL_FORMS } from "../forms";
import type { AthenaForm, Light } from "../types";
import { type Hanging, HungRow, type RowGoal } from "./hung";
import { KEEPS_MS, shelf } from "./shelf";
import { fakeFilms } from "./testing/films";

const LIGHTS: readonly Light[] = ["night", "dusk", "day"];
const COUNT = ALL_FORMS.length;
const ASLEEP: RowGoal = { forms: ALL_FORMS, light: "night", at: "down", near: -1, away: -1, called: -1, calm: false };

/** The same chance every time. */
function dice(seed: number) {
  let n = seed;
  const next = () => {
    n = (n * 48271) % 2147483647;
    return n / 2147483647;
  };
  return { under: (most: number) => Math.floor(next() * most), oneIn: (n: number) => next() < 1 / n };
}

/** A row in a window, and what was drawn in its last picture: the width of what each picture was cut from. */
function hangUp() {
  const drawn: number[] = [];
  const pen = new Proxy({} as Record<string, unknown>, {
    get: (own, name) => {
      if (name in own) return own[name as string];
      if (name === "clearRect") return () => void (drawn.length = 0);
      if (name === "drawImage") return (from: { width: number }) => void drawn.push(from.width);
      return () => undefined;
    },
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pen as never);
  const root = document.createElement("div");
  Object.defineProperties(root, { clientWidth: { value: 1280 }, clientHeight: { value: 245 } });
  document.body.append(root);
  const told: { hung: readonly Hanging[] } = { hung: [] };
  const row = new HungRow(root, document.createElement("canvas"), () => null, { hang: (all) => (told.hung = all), here: () => undefined });
  return { row, drawn, told };
}

beforeEach(() => void vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("the row as it hangs", () => {
  it("is measured by the browser when its room changes, and not with everything it is told", () => {
    fakeFilms();
    let says = () => {};
    vi.stubGlobal("ResizeObserver", class {
      constructor(told: () => void) {
        says = told;
      }
      observe() {}
      disconnect() {}
    });
    const { row } = hangUp();
    const root = document.body.lastElementChild!;
    const measured = vi.spyOn(root, "getBoundingClientRect");
    row.set(ASLEEP);
    row.set({ ...ASLEEP, near: 2 });
    expect(measured).not.toHaveBeenCalled();
    says();
    expect(measured).toHaveBeenCalledOnce();
    dispatchEvent(new Event("resize"));
    expect(measured).toHaveBeenCalledTimes(2);
    row.dispose();
    dispatchEvent(new Event("resize"));
    expect(measured).toHaveBeenCalledTimes(2);
  });

  it("comes to rest whatever happens while the films are still coming", async () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { under, oneIn } = dice(seed * 7919);
      const { open } = fakeFilms({ late: () => under(900) });
      const { row, drawn, told } = hangUp();
      const one = () => (oneIn(3) ? -1 : under(COUNT));
      row.set({ ...ASLEEP, at: oneIn(2) ? "up" : "down", away: one() });
      for (let i = 0; i < 12; i++) {
        await vi.advanceTimersByTimeAsync(under(500));
        row.set({ ...ASLEEP, light: LIGHTS[oneIn(4) ? under(3) : 0]!, near: one(), away: one(), called: one() });
      }
      row.set(ASLEEP);
      await vi.advanceTimersByTimeAsync(12_000 + KEEPS_MS);
      expect(vi.getTimerCount(), `seed ${seed}`).toBe(0);
      expect(told.hung.map((s) => [s.id, s.near])).toEqual(ALL_FORMS.map((id) => [id, 0]));
      // the moment she rests at, and not one of a film that stopped on its way
      expect(drawn, `seed ${seed}`).toEqual(ALL_FORMS.map(() => films.width));
      expect(open.size, `seed ${seed}`).toBe(COUNT);
      row.dispose();
      shelf.clear();
      expect(open.size, `seed ${seed}`).toBe(0);
    }
  });

  it("lets her go up through the line, and the one before her come back into her seat", async () => {
    fakeFilms();
    const { row, drawn, told } = hangUp();
    row.set({ ...ASLEEP, away: 0 });
    await vi.advanceTimersByTimeAsync(4000);
    expect(drawn).toHaveLength(COUNT - 1);
    row.set({ ...ASLEEP, away: 0, called: 3 });
    await vi.advanceTimersByTimeAsync(1500);
    row.set({ ...ASLEEP, away: 3 });
    await vi.advanceTimersByTimeAsync(300);
    // she is still on her way up, and the seat of the other one is still empty
    expect(drawn).toHaveLength(COUNT - 1);
    expect(told.hung.map((s) => s.id)).not.toContain(ALL_FORMS[0]);
    await vi.advanceTimersByTimeAsync(4000);
    expect(drawn).toHaveLength(COUNT - 1);
    expect(told.hung.map((s) => s.id)).toEqual(ALL_FORMS);
    row.dispose();
  });

  it("keeps whom it has when the list changes", async () => {
    const { asked } = fakeFilms();
    const { row, told } = hangUp();
    row.set(ASLEEP);
    await vi.advanceTimersByTimeAsync(4000);
    const three: AthenaForm[] = ["ink", "flock", "sky"];
    row.set({ ...ASLEEP, forms: three });
    await vi.advanceTimersByTimeAsync(1000);
    expect(told.hung.map((s) => s.id)).toEqual(three);
    expect(asked).toHaveLength(COUNT);
    row.dispose();
  });

  it("has room for thirty and what comes after them: everybody hangs in it, and the hand finds each one", async () => {
    fakeFilms();
    const { row, told } = hangUp();
    const own = Array.from({ length: 19 }, (_, i) => `x-${String(i).padStart(12, "0")}`);
    const forms = [...ALL_FORMS, ...own, "more:shelf", "more:make"];
    const at = { ...ASLEEP, forms, more: 2 };
    row.set(at);
    await vi.advanceTimersByTimeAsync(4000);
    // those out of a package have no files here: only their pictures are missing, and not their seats
    const root = document.body.lastElementChild as HTMLElement;
    expect(root.hasAttribute("data-crowd")).toBe(true);
    const found = new Set<string>();
    for (let x = 0; x <= 1280; x += 4) {
      const who = row.under(x, 60);
      if (who) found.add(who);
    }
    expect([...found]).toEqual(forms);
    // whoever the hand is on stays under it while she grows, and her neighbours make room
    for (const x of [44, 500, 900]) {
      const who = row.under(x, 60)!;
      row.set({ ...at, near: forms.indexOf(who), byHand: true });
      await vi.advanceTimersByTimeAsync(2500);
      expect(row.under(x, 60)).toBe(who);
    }
    expect(told.hung.every((s) => s.x > 0 && s.x < 1280)).toBe(true);
    row.set(at);
    await vi.advanceTimersByTimeAsync(7000 + KEEPS_MS);
    expect(vi.getTimerCount()).toBe(0);
    row.dispose();
  });

  it("lets go of the crowd when the fourteen are alone again", async () => {
    fakeFilms();
    const { row } = hangUp();
    const root = document.body.lastElementChild as HTMLElement;
    row.set({ ...ASLEEP, forms: [...ALL_FORMS, ...Array.from({ length: 12 }, (_, i) => `x-${String(i).padStart(12, "0")}`)] });
    await vi.advanceTimersByTimeAsync(1000);
    expect(root.hasAttribute("data-crowd")).toBe(true);
    row.set(ASLEEP);
    await vi.advanceTimersByTimeAsync(1000);
    expect(root.hasAttribute("data-crowd")).toBe(false);
    expect(row.under(640, 60)).toBeUndefined();
    row.dispose();
  });
});
