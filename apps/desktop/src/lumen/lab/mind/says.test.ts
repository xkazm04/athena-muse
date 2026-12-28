import { describe, expect, it } from "vitest";
import type { LabChange } from "../../../lib/contract";
import { reachOf } from "../views/reach";
import { wouldOf } from "../views/would";
import { wouldSay, type Words } from "./says";
import { aLab, aPoint } from "./testing/designs";

const lab = aLab({ points: ["w", "x", "y", "z"].map((id) => aPoint(id, "a", { name: `Point ${id}` })) });
const say = (changes: LabChange[], extra: Record<string, string> = {}): Words => wouldSay(wouldOf(lab, reachOf(lab), changes), (id) => extra[id] ?? lab.points.find((p) => p.id === id)?.name);
const read = (words: Words) => words.map((w) => (typeof w === "string" ? w : `[${w.name}]`)).join("").trim();

describe("what an answer would do", () => {
  it("names the area it opens and how much comes in it, and each name is a way there", () => {
    const words = say(
      [
        { do: "area_add", id: "n", name: "Ready-made program", about: "" },
        ...["p", "q", "r"].map((id): LabChange => ({ do: "point_add", id, area: "n", name: id, text: "" }) as LabChange),
      ],
      { n: "Ready-made program" },
    );
    expect(read(words)).toBe("Opens the area [Ready-made program], 3 decisions.");
    expect(words.filter((w) => typeof w !== "string").map((w) => (w as { id: string }).id)).toEqual(["n"]);
  });
  it("names the first of many and counts the rest", () => {
    expect(read(say(["w", "x", "y", "z"].map((id): LabChange => ({ do: "point_out", id }) as LabChange)))).toBe("Takes out [Point w], [Point x] and 2 more.");
  });
  it("says so when nothing follows from it", () => {
    expect(read(say([]))).toBe("Nothing in the design changes.");
  });
});
