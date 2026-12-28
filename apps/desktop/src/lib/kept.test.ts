import { describe, expect, it } from "vitest";
import { kept } from "./kept";

const list = () => [
  { id: "a", n: 1 },
  { id: "b", n: 2 },
];
const id = (x: { id: string }) => x.id;

describe("a list read again", () => {
  it("is the same list when nothing in it changed", () => {
    const before = list();
    expect(kept(before, list(), id)).toBe(before);
  });

  it("keeps the items that say the same and takes the one that changed", () => {
    const before = list();
    const next = kept(before, [{ id: "a", n: 1 }, { id: "b", n: 3 }], id);
    expect(next).not.toBe(before);
    expect(next[0]).toBe(before[0]);
    expect(next[1]).toEqual({ id: "b", n: 3 });
  });

  it("follows the new order, and an item that went", () => {
    const before = list();
    expect(kept(before, [list()[1]!, list()[0]!], id)).toEqual([before[1], before[0]]);
    expect(kept(before, [list()[1]!], id)).toEqual([before[1]]);
  });
});
