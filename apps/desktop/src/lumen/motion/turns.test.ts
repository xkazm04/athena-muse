import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterStanding, pageComes, pageGoes, resetTurns } from "./turns";

let done: string[] = [];
const does = (name: string) => afterStanding(() => done.push(name));
/** One picture after the other, 16 ms each. */
const pictures = (n: number) => vi.advanceTimersByTimeAsync(n * 17);

beforeEach(() => {
  vi.useFakeTimers();
  resetTurns();
  done = [];
});
afterEach(() => vi.useRealTimers());

describe("what waits until a page stands", () => {
  it("is done at once when no page is on its way", () => {
    does("read");
    expect(done).toEqual(["read"]);
  });

  it("is done when the last part has come, one a picture, in the order it was asked for", async () => {
    pageGoes();
    pageComes(0.8);
    ["ways", "friends", "devices"].forEach(does);
    await vi.advanceTimersByTimeAsync(799);
    expect(done).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toEqual(["ways"]);
    does("asked while they go");
    await pictures(1);
    expect(done).toEqual(["ways", "friends"]);
    await pictures(3);
    expect(done).toEqual(["ways", "friends", "devices", "asked while they go"]);
  });

  it("counts from when the page before begins to fade", async () => {
    let fades!: () => void;
    pageComes(0.5, new Promise<void>((r) => (fades = r)));
    does("read");
    await vi.advanceTimersByTimeAsync(2000);
    expect(done).toEqual([]);
    fades();
    await vi.advanceTimersByTimeAsync(500);
    expect(done).toEqual(["read"]);
  });

  it("goes on waiting when another page is wanted, and is not done when it was called off", async () => {
    pageComes(0.5);
    const off = does("the page's own");
    does("everybody's");
    await vi.advanceTimersByTimeAsync(300);
    pageGoes();
    off();
    await vi.advanceTimersByTimeAsync(1000);
    pageComes(0.5);
    await vi.advanceTimersByTimeAsync(499);
    expect(done).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toEqual(["everybody's"]);
  });

  it("is done when the page that was wanted was taken back, and not between two that are", async () => {
    const back = pageGoes();
    does("read");
    back();
    const again = pageGoes(); // in the same moment: another address
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toEqual([]);
    again();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toEqual(["read"]);
  });

  it("does not wait where nothing moves, nor for a picture in a window nobody sees", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 0);
    pageGoes();
    ["a", "b"].forEach(does);
    pageComes(0);
    expect(done).toEqual(["a"]);
    await vi.advanceTimersByTimeAsync(120);
    expect(done).toEqual(["a", "b"]);
    vi.unstubAllGlobals();
  });
});
