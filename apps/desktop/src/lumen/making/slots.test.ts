// Nothing moves under the eye while pictures come (ADR 0192).
import { describe, expect, it } from "vitest";
import type { MakingChosen } from "../../lib/contract";
import { largestIn, standingIn, type Room } from "./layout";
import { slotsOf } from "./slots";
import { makingOf, pictureOf } from "./testing";

const face: MakingChosen = { colour: "cyan", crop: "face" };
const bust: MakingChosen = { colour: "cyan", crop: "bust" };
const round = (...pictures: ReturnType<typeof pictureOf>[]) => ({ ...makingOf().rounds[0]!, pictures });

describe("the places of a round", () => {
  it("are kept by what comes into them, in whatever order it comes", () => {
    const begun = slotsOf([], round(), [face, bust]);
    const one = slotsOf(begun, round(pictureOf("b", bust)), [face]);
    expect(one.map((s) => s.place)).toEqual(begun.map((s) => s.place));
    expect(one.map((s) => s.key)).toEqual([begun[0]!.key, "b"]);
    const two = slotsOf(one, round(pictureOf("b", bust), pictureOf("a", face)));
    expect(two.map((s) => s.key)).toEqual(["a", "b"]);
  });

  it("are left by one that failed, and two that are tried alike have one each", () => {
    const begun = slotsOf([], round(), [face, face, bust]);
    expect(new Set(begun.map((s) => s.place)).size).toBe(3);
    expect(slotsOf(begun, round(pictureOf("a", face))).map((s) => s.key)).toEqual(["a"]);
  });

  it("wait for nothing once nothing is drawn", () => {
    const ended = slotsOf(slotsOf([], round(), [face, bust]), round(pictureOf("a", face)), undefined);
    expect(ended.every((s) => s.picture)).toBe(true);
  });

  it("take what the daemon says of a picture later", () => {
    const was = slotsOf([], round(pictureOf("a")));
    expect(slotsOf(was, round(pictureOf("a", undefined, { fits: false, why_not: "edge" })))[0]!.picture!.why_not).toBe("edge");
  });
});

describe("where they stand", () => {
  const room: Room = { width: 1280, line: 504, words: 110, top: 62, from: 186, to: 1256 };
  const edges = (n: number, large: number | null) => {
    const { w } = largestIn(room);
    return standingIn(room, n, large).map(({ x, k }) => [x - (w * k) / 2, x + (w * k) / 2] as const);
  };
  it.each([1, 2, 3, 4, 6])("%i of them lie side by side in the room, whichever is large", (n) => {
    for (const large of [null, ...Array.from({ length: n }, (_, i) => i)]) {
      const all = edges(n, large);
      expect(all[0]![0]).toBeGreaterThanOrEqual(room.from - 1);
      expect(all[n - 1]![1]).toBeLessThanOrEqual(room.to + 1);
      for (let i = 1; i < n; i++) expect(all[i]![0]).toBeGreaterThan(all[i - 1]![1]);
    }
  });
});
