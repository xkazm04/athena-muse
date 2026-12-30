import { describe, expect, it } from "vitest";
import { parseHash, type Route } from "../../main/route";
import { courseOf, offsets, samePage } from "./course";

const way = (from: string, to: string) => courseOf(parseHash(from), parseHash(to));

describe("the way from one page to the next", () => {
  it.each([
    ["#home", "#projects", "deeper"],
    ["#projects", "#projects/spc_1", "deeper"],
    ["#projects", "#p/spc_1/use", "deeper"],
    ["#projects/spc_1", "#projects/spc_1/memory", "across"],
    ["#projects/spc_1", "#projects/spc_1/twin", "deeper"],
    ["#projects/spc_1/twin", "#projects/spc_1/twin/voice", "deeper"],
    ["#home", "#start", "deeper"],
    ["#projects/spc_1/twin/draft/d1", "#projects/spc_1", "back"],
    ["#p/spc_1/develop", "#home", "back"],
    ["#settings/look", "#home", "back"],
    ["#p/spc_1/build", "#p/spc_1/use", "onward"],
    ["#p/spc_1/use", "#p/spc_1/develop", "onward"],
    ["#p/spc_1/develop", "#projects/spc_1", "onward"],
    ["#p/spc_1/develop", "#p/spc_1/build", "before"],
    ["#p/spc_1/use", "#p/spc_2/use", "across"],
    ["#settings", "#devices", "across"],
    ["#athena", "#projects", "across"],
  ])("%s to %s is %s", (from, to, course) => {
    expect(way(from, to)).toBe(course);
  });

  it("is none on one page: what changes in it is its own to show", () => {
    expect(way("#settings", "#settings/look")).toBeNull();
    expect(way("#athena", "#athena/you")).toBeNull();
    expect(way("#setup/engine", "#setup/tone")).toBeNull();
    expect(way("#avatar", "#avatar/light")).toBeNull();
    expect(samePage(parseHash("#start"), parseHash("#build/b1"))).toBe(true);
  });

  it("knows a place it was never told about by its address: under home, beside the others", () => {
    // no line of course.ts names Think lab
    const unnamed: Route = { view: "lab" };
    expect(courseOf({ view: "home" }, unnamed)).toBe("deeper");
    expect(courseOf(unnamed, { view: "home" })).toBe("back");
    expect(courseOf(unnamed, { view: "devices" })).toBe("across");
  });

  it("comes from the other side where the page reads from the right", () => {
    const [left, right] = [offsets("onward", false), offsets("onward", true)];
    expect(right.from[0]).toBe(-left.from[0]);
    expect(right.to[0]).toBe(-left.to[0]);
    expect(offsets("deeper", true)).toEqual(offsets("deeper", false));
    // the two ways of a pair are each other's mirror: there and back is one movement
    expect(offsets("before", false).from[0]).toBe(-left.from[0]);
  });
});
