// Where words stand is told while they move, and nobody measures them while they stand still.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "../meeting/types";
import { follow, written } from "./written";

it("words that are laid out nowhere stand nowhere, and nothing is thrown", () => {
  const el = document.createElement("p");
  el.textContent = "Hello";
  expect(written(el)).toBeNull();
});

describe("whoever follows the words", () => {
  let box: Box;
  const where = vi.fn(() => box);
  const told: (Box | null)[] = [];
  let end = () => {};
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    box = { left: 0, top: 0, right: 10, bottom: 10 };
    told.length = 0;
    where.mockClear();
  });
  afterEach(() => {
    end();
    vi.useRealTimers();
    document.body.replaceChildren();
  });
  const measures = async (ms: number) => {
    where.mockClear();
    await pass(ms);
    return where.mock.calls.length;
  };

  it("is told once, and nothing is measured any more while nothing moves", async () => {
    end = follow(where, (b) => told.push(b));
    await pass(3000);
    expect(told).toEqual([box]);
    expect(await measures(10_000)).toBe(0);
  });

  it.each([
    ["the page changes", () => document.body.append("Yes.")],
    ["the window has another size", () => dispatchEvent(new Event("resize"))],
    ["something scrolls", () => document.body.dispatchEvent(new Event("scroll"))],
    ["something begins to move", () => document.body.dispatchEvent(new Event("transitionrun", { bubbles: true }))],
  ])("is told again when %s, for as long as the words are on their way", async (_, happens) => {
    end = follow(where, (b) => told.push(b));
    await pass(3000);
    happens();
    for (let top = 1; top <= 30; top++) {
      box = { ...box, top };
      await pass(100);
    }
    expect(told.at(-1)).toEqual(box);
    expect(told).toHaveLength(31);
    await pass(3000);
    expect(await measures(10_000)).toBe(0);
  });

  it("measures on where something is drawn that the page does not tell of", async () => {
    end = follow(where, (b) => told.push(b), true);
    await pass(3000);
    box = { ...box, top: 5 };
    await pass(100);
    expect(told.at(-1)).toEqual(box);
  });

  it("measures nothing once it was ended", async () => {
    follow(where, (b) => told.push(b))();
    document.body.append("Yes.");
    dispatchEvent(new Event("resize"));
    await Promise.resolve();
    expect(await measures(1000)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
