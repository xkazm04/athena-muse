import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { after, drawAs, FIRST_MS, LIMIT, LOOK_MS, RUN, slowest, STRETCH, watchTier, type Looking } from "./tier";

const full: Looking = { tier: "full", good: 0, most: "full" };
const fine = 17;
const times = (now: Looking, ...ms: number[]) => ms.reduce(after, now);

describe("where a stretch of pictures leaves the window", () => {
  it("goes down after one bad stretch, and straight to the floor after one that stands still", () => {
    expect(after(full, LIMIT.bad + 1)).toEqual({ tier: "light", good: 0, most: "light" });
    expect(after(full, LIMIT.worst + 1).tier).toBe("plain");
    expect(after({ ...full, tier: "plain" }, 500).tier).toBe("plain");
  });

  it("goes up one step after a run of good ones, and starts the run again after one in between", () => {
    const light: Looking = { tier: "plain", good: 0, most: "full" };
    expect(times(light, ...Array<number>(RUN - 1).fill(fine)).tier).toBe("plain");
    expect(times(light, ...Array<number>(RUN).fill(fine)).tier).toBe("light");
    expect(times(light, fine, fine, fine, LIMIT.good + 1, fine).tier).toBe("plain");
  });

  it("does not go back to what was just too much", () => {
    expect(times(full, 60, ...Array<number>(RUN * 3).fill(fine))).toMatchObject({ tier: "light", most: "light" });
  });

  it("goes by the slow pictures of a stretch, not by its middle", () => {
    expect(slowest([...Array<number>(80).fill(16), ...Array<number>(10).fill(70)])).toBe(70);
    expect(slowest([...Array<number>(88).fill(16), 300, 300])).toBe(16); // two alone are not the window's drawing
  });
});

describe("the window looks at its own pictures", () => {
  const root = document.documentElement;
  let next: FrameRequestCallback | null = null;
  let clock = 0;
  let end = () => undefined as void;
  const tier = () => root.getAttribute("data-tier");
  /** Draws stretches of pictures that take `ms` each. */
  const draws = (ms: number, stretches: number) => {
    const n = Math.min(STRETCH.frames, Math.ceil(STRETCH.ms / ms)) + 1;
    for (let i = 0; i < n * stretches && next; i++) {
      const f = next;
      next = null;
      clock += ms;
      f(clock);
    }
  };
  const open = () => {
    end = watchTier();
    vi.advanceTimersByTime(FIRST_MS);
  };

  beforeEach(() => {
    localStorage.clear();
    root.removeAttribute("data-tier");
    root.removeAttribute("data-away");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    clock = 0;
    next = null;
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => ((next = f), 1));
    vi.stubGlobal("cancelAnimationFrame", () => (next = null));
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    drawAs("full");
    drawAs("auto");
  });
  afterEach(() => {
    end();
    drawAs("auto");
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("opens as designed, stays so where it goes well, and stops looking", () => {
    open();
    expect(tier()).toBe("full");
    draws(16, RUN + 1);
    expect(tier()).toBe("full");
    expect(next).toBeNull();
  });

  it("draws less where it does not, and the next window opens with that", () => {
    open();
    draws(60, 1);
    expect(tier()).toBe("light");
    end();
    root.removeAttribute("data-tier");
    end = watchTier();
    expect(tier()).toBe("light");
  });

  it("tries the full look again next time, and after a second fall leaves it for a week", () => {
    open();
    draws(60, 1);
    end();
    open();
    draws(16, RUN);
    expect(tier()).toBe("full");
    draws(60, 1);
    expect(tier()).toBe("light");
    end();
    open();
    draws(16, RUN * 2);
    expect(tier()).toBe("light");
    end();
    vi.setSystemTime(Date.now() + 8 * 24 * 3600_000);
    open();
    draws(16, RUN);
    expect(tier()).toBe("full");
  });

  it("stops looking when its time is over, wherever it stands", () => {
    open();
    draws(30, Math.ceil(LOOK_MS / STRETCH.ms) + 2);
    expect(next).toBeNull();
    expect(tier()).toBe("full");
  });

  it("learns nothing from a window the person is not in", () => {
    root.setAttribute("data-away", "");
    open();
    draws(500, 3);
    expect(tier()).toBe("full");
  });

  it("does as the person chose, and does not look", () => {
    drawAs("light");
    open();
    expect(tier()).toBe("light");
    expect(next).toBeNull();
    drawAs("full");
    expect(tier()).toBe("full");
  });
});
