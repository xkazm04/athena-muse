// The two threads that are one (braid.ts) cross in turn.

import { expect, it } from "vitest";
import { braidOf } from "./braid";

const numbers = (path: string) => (path.match(/-?\d+\.\d/g) ?? []).map(Number);

it("the two threads cross as often as they should, once this one over and once the other", () => {
  const { lays } = braidOf(800, 300, 4);
  expect(lays.filter((l) => l.over).map((l) => l.whose)).toEqual(["hers", "yours", "hers", "yours"]);
  expect(numbers(lays.flatMap((l) => l.hairs).join("")).every(Number.isFinite)).toBe(true);
});
