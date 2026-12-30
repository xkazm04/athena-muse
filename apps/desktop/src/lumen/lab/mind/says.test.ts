import { describe, expect, it } from "vitest";
import type { LabChange } from "../../../lib/contract";
import { reachOf } from "../views/reach";
import { wouldOf } from "../views/would";
import { didSay, shakenBy, wouldSay, type Words } from "./says";
import { aLab, aPoint } from "./testing/designs";

const lab = aLab({ points: ["w", "x", "y", "z"].map((id) => aPoint(id, "a", { name: `Point ${id}` })) });
const say = (changes: LabChange[], extra: Record<string, string> = {}): Words => wouldSay(wouldOf(lab, reachOf(lab), changes), (id) => extra[id] ?? lab.points.find((p) => p.id === id)?.name);
const read = (words: Words) => words.map((w) => (typeof w === "string" ? w : "id" in w ? `[${w.name}]` : `<and ${w.more.length} more>`)).join("").trim();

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
    expect(read(say(["w", "x", "y", "z"].map((id): LabChange => ({ do: "point_out", id }) as LabChange)))).toBe("Takes out [Point w], [Point x] <and 2 more>.");
    // what is counted can be asked for by name
    expect(say(["w", "x", "y", "z"].map((id): LabChange => ({ do: "point_out", id }) as LabChange)).flatMap((w) => (typeof w === "string" || !("more" in w) ? [] : w.more.map((m) => m.id)))).toEqual(["y", "z"]);
  });
  it("names both of a pair that would no longer fit, and what has to be looked at again", () => {
    expect(read(say([{ do: "clash", a: "w", b: "x", why: "Not both." }]))).toBe("These two would no longer fit each other: [Point w], [Point x].");
    const tied = { ...lab, links: [{ point: "y", on: "x", why: "" }] };
    expect(read(wouldSay(wouldOf(tied, reachOf(tied), [{ do: "point_out", id: "x", why: "" }]), (id) => tied.points.find((p) => p.id === id)?.name))).toBe("Takes out [Point x]. Look again at [Point y].");
  });
  it("an answer that was given says what it brought, what it took out by the name it had", () => {
    expect(read(didSay([{ id: "y", what: "shaken" }, { id: "gone", what: "out" }, { id: "x", what: "changed" }], (id) => (id === "gone" ? "The cloud" : `Point ${id}`)))).toBe("Changed: [Point x]. Left out: [The cloud]. Look at these again: [Point y].");
  });
  it("says which two go together again, and what settled it", () => {
    expect(read(didSay([], (id) => `Point ${id}`, [{ a: "x", b: "y", why: "The hall has a yard." }]))).toBe("[Point x], [Point y] no longer clash. The hall has a yard.");
  });
  it("and what rests on it is to be looked at again, once and only for this answer", () => {
    const again = new Map([["y", ["x"]], ["z", ["else"]], ["w", ["x"]]]);
    expect(shakenBy([{ id: "x", what: "changed" }, { id: "w", what: "shaken" }], again).map((c) => `${c.what} ${c.id}`)).toEqual(["changed x", "shaken w", "shaken y"]);
  });
  it("says so when nothing follows from it", () => {
    expect(read(say([]))).toBe("Nothing in the design changes.");
  });
});
