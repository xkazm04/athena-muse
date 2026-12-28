// How the kinds are put on the shelves of the page of covers.
import { describe, expect, it } from "vitest";
import { rowsOf } from "./Two";

describe("the shelves", () => {
  it("take a kind into the first row that has room for it", () => {
    expect(rowsOf([500, 600, 300, 200], 1000, 20)).toEqual([0, 1, 0, 1]);
  });
  it("count the room between two kinds", () => {
    expect(rowsOf([500, 480], 1000, 20)).toEqual([0, 0]);
    expect(rowsOf([500, 481], 1000, 20)).toEqual([0, 1]);
  });
  it("have a row for one that is wider than the page", () => {
    expect(rowsOf([1200, 100], 1000, 20)).toEqual([0, 1]);
  });
});
