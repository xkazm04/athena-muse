import { afterEach, describe, expect, it, vi } from "vitest";
import { watchAway } from "./away";

const root = document.documentElement;
let stop = () => {};
afterEach(() => {
  stop();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a window nobody is in", () => {
  it("is marked away while another window has the keyboard, or while it is hidden", () => {
    vi.useFakeTimers();
    let focus = true;
    let hidden = false;
    vi.spyOn(document, "hasFocus").mockImplementation(() => focus);
    vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    stop = watchAway();
    expect(root.hasAttribute("data-away")).toBe(false);

    focus = false;
    window.dispatchEvent(new Event("blur"));
    vi.runAllTimers();
    expect(root.hasAttribute("data-away")).toBe(true);

    focus = true;
    window.dispatchEvent(new Event("focus"));
    expect(root.hasAttribute("data-away")).toBe(false);

    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(root.hasAttribute("data-away")).toBe(true);
    stop();
    expect(root.hasAttribute("data-away")).toBe(false);
  });

  it("is not away while a frame inside it has the keyboard", () => {
    vi.useFakeTimers();
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    stop = watchAway();
    window.dispatchEvent(new Event("blur"));
    vi.runAllTimers();
    expect(root.hasAttribute("data-away")).toBe(false);
  });
});
