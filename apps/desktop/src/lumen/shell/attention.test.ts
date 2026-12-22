import { describe, expect, it } from "vitest";
import { captionSide } from "./attention";

const frame = { w: 1366, h: 768 };

describe("the lens's caption", () => {
  it("stands after the lens and below it where it fits", () => {
    expect(captionSide(frame, 600, 300, 144, 34, false)).toEqual({ flip: false, up: false, right: true });
    expect(captionSide(frame, 600, 300, 144, 34, true)).toEqual({ flip: false, up: false, right: false });
  });

  it("turns to the lens's other side at the window's end edge, in either reading direction", () => {
    // the build-up's Ready card, its last path near the window's end edge
    expect(captionSide(frame, 1336, 300, 144, 34, false)).toEqual({ flip: true, up: false, right: false });
    expect(captionSide(frame, 30, 300, 144, 34, true)).toEqual({ flip: true, up: false, right: true });
  });

  it("stands above the lens near the window's foot, and stays put when neither side has room", () => {
    expect(captionSide(frame, 600, 750, 144, 34, false).up).toBe(true);
    expect(captionSide({ w: 100, h: 768 }, 50, 300, 144, 34, false).flip).toBe(false);
  });
});
