import { describe, expect, it } from "vitest";
import type { Box, View } from "../../../canvas/types";
import { meet } from "../../../canvas/camera";
import { chipAt, chipBox } from "./outside";

const view: View = { size: { w: 1280, h: 720 }, insets: { top: 0, right: 384, bottom: 44, left: 0 } };
const size = { w: 190, h: 52 };
const at = { x: 884, y: 414 };

describe("what lies outside the window is said at its edge", () => {
  it("stands where it points when nothing is there", () => expect(chipAt("right", at, size, view, [], [])).toEqual(at));
  it("goes along the edge to where it covers nothing, and not off the window", () => {
    const name: Box = { x: 600, y: 380, w: 200, h: 50 };
    const thing: Box = { x: 800, y: 100, w: 80, h: 380 };
    const spot = chipAt("right", at, size, view, [name], [thing]);
    const box = chipBox("right", spot, size);
    expect([meet(box, name), meet(box, thing), spot.x]).toEqual([false, false, 884]);
    expect(box.y + box.h).toBeLessThanOrEqual(676);
  });
  it("covers a card before it covers a name", () => {
    const name: Box = { x: 600, y: 380, w: 200, h: 50 };
    const everywhere: Box = { x: 0, y: 0, w: 1280, h: 720 };
    const spot = chipAt("right", at, size, view, [name], [everywhere]);
    expect(meet(chipBox("right", spot, size), name)).toBe(false);
  });
});
