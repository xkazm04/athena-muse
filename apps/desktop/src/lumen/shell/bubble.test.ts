// @vitest-environment node
// Where her words stand: beside what she points at, else over her in the corner, and at rest in the dock.
import { describe, expect, it } from "vitest";
import { placeBubble } from "./Voice";

const frame = { w: 1280 };
const words = { w: 360, h: 120 };
const room = { top: 70, bottom: 680, end: 1260 };
/** She stands in the corner; read from the right, that is the other one. */
const HER = { x: 24, y: 700, w: 72 };
const MIRRORED = { x: 1184, y: 700, w: 72 };
const panel = { x: 400, y: 200, w: 300, h: 160, cx: 550, cy: 280 } as Parameters<typeof placeBubble>[3];

describe("her words", () => {
  it("come from her where she stands, with nothing to point at", () => {
    const p = placeBubble(frame, words, room, null, false, false, undefined, HER);
    expect(p).toEqual({ x: 24, y: 567, side: "b", tail: 36 });
    expect(p.y + words.h).toBeLessThan(HER.y); // over her, never on her
  });

  it("come from the other corner where the page is read from the right", () => {
    const p = placeBubble(frame, words, room, null, false, true, undefined, MIRRORED);
    expect([p.x, p.x + p.tail]).toEqual([MIRRORED.x + MIRRORED.w - words.w, MIRRORED.x + 36]);
  });

  it("stay beside what she points at, and leave the sheet alone", () => {
    expect(placeBubble(frame, words, room, panel, false, false, undefined, HER)).toMatchObject({ x: 718, side: "l" });
    const narrow = placeBubble(frame, { w: 900, h: 120 }, { ...room, end: 860 }, null, false, true, undefined, MIRRORED);
    expect(narrow.x).toBeLessThanOrEqual(20);
  });

  it("are not cut off at the top, however long", () => {
    expect(placeBubble(frame, { w: 360, h: 900 }, room, null, false, false, undefined, HER).y).toBe(room.top);
  });

  it("stand over the question box without a tail where she is not there", () => {
    expect(placeBubble(frame, words, room, null, false)).toEqual({ x: 460, y: 560, side: "none", tail: 0 });
  });

  it("rest on her line in the dock, whatever she pointed at", () => {
    const rest = { x: 108, bottom: 760 };
    for (const at of [null, panel]) expect(placeBubble(frame, words, room, at, true, false, rest, HER)).toEqual({ x: 108, y: 640, side: "none", tail: 0 });
  });
});
