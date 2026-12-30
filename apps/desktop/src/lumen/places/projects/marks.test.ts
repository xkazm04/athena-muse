import { describe, expect, it } from "vitest";
import { nearestTo, towards } from "./marks";

describe("the hand and the arrows", () => {
  const marks = [{ id: "a", x: 0, y: 0 }, { id: "b", x: 100, y: 4 }, { id: "c", x: 40, y: 90 }, { id: "d", x: 10, y: 30 }];
  it("mean the nearest mark, and none that is too far", () => {
    expect(nearestTo(marks, 92, 8, 24)?.id).toBe("b");
    expect(nearestTo(marks, 60, 40, 24)).toBeUndefined();
  });
  it("go to the nearest one in their direction", () => {
    expect(towards(marks, marks[0]!, "ArrowRight")?.id).toBe("b");
    expect(towards(marks, marks[0]!, "ArrowDown")?.id).toBe("d");
    expect(towards(marks, marks[0]!, "ArrowUp")).toBeUndefined();
    expect(towards(marks, marks[1]!, "ArrowLeft")?.id).toBe("a");
  });
});
