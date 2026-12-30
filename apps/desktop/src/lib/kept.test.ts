import { describe, expect, it } from "vitest";
import { alike, kept } from "./kept";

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

describe("an answer read again", () => {
  const answer = () => ({ look: { theme: "dark", at: [1, 2] }, plans: [{ id: "a", left: 0.5 }, { id: "b", left: 0.2 }], name: null as string | null });

  it("is the same object when it says the same", () => {
    const before = answer();
    expect(alike(before, answer())).toBe(before);
    expect(alike(null, before)).toBe(before);
  });

  it("is new where it says something else, and the same everywhere beside", () => {
    const before = answer();
    const now = { ...answer(), name: "Jana" };
    now.plans[1]!.left = 0.1;
    const next = alike(before, now);
    expect(next).toEqual(now);
    expect(next.look).toBe(before.look);
    expect(next.plans[0]).toBe(before.plans[0]);
    expect(next.plans[1]).not.toBe(before.plans[1]);
  });

  it("follows what went, what came, and what is there without a value", () => {
    expect(alike({ a: 1, b: 2 } as object, { a: 1 })).toEqual({ a: 1 });
    expect(alike({ a: 1 } as object, { b: undefined })).toEqual({ b: undefined });
    expect(alike([1, 2], [1])).toEqual([1]);
    expect(alike({ a: [] as unknown }, { a: {} })).toEqual({ a: {} });
  });
});
