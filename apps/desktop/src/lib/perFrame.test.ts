import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FRAMELESS_MS, perFrame } from "./perFrame";

let frames: FrameRequestCallback[] = [];
const draw = () => frames.splice(0).forEach((f) => f(0));

beforeEach(() => {
  frames = [];
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", (n: number) => void (frames[n - 1] = () => undefined));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("what gathers in one frame", () => {
  it("shows the first at once and the rest together at the frame's end", () => {
    const apply = vi.fn();
    const one = perFrame(apply);
    for (let n = 0; n < 50; n++) one.ask();
    expect(apply).toHaveBeenCalledTimes(1);
    draw();
    expect(apply).toHaveBeenCalledTimes(2);
    draw();
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it("does not wait for a frame a hidden window never draws", () => {
    const apply = vi.fn();
    const one = perFrame(apply);
    one.ask();
    one.ask();
    vi.advanceTimersByTime(FRAMELESS_MS);
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it("applies what waits when it is flushed, and nothing twice", () => {
    const apply = vi.fn();
    const one = perFrame(apply);
    one.ask();
    one.ask();
    one.flush();
    draw();
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it("leaves what waits to the caller that takes it", () => {
    const apply = vi.fn();
    const one = perFrame(apply);
    one.ask();
    expect(one.take()).toBe(false);
    one.ask();
    one.ask();
    expect(one.take()).toBe(true);
    draw();
    expect(apply).toHaveBeenCalledTimes(2);
  });
});
