import { describe, expect, it } from "vitest";
import type { LabBeside, LabFact, LabFactIs } from "../../lib/contract";
import { apartIn, factsAt, pointsApart, sidesOf, unread } from "./beside";

const fact = (key: string, stands: LabFactIs, points: string[] = []): LabFact => ({ key, name: key, area: "Play", asks: "", words: "It is so.", state: "decided", stands, points });
const beside: LabBeside = {
  tool: "PoF",
  address: "http://127.0.0.1:3001",
  game: "ovens",
  title: "Ovens",
  at: "2026-12-30T10:00:00Z",
  facts: [fact("a", "same", ["p_1"]), fact("b", "differs", ["p_1", "p_2"]), fact("c", "theirs", ["p_3"]), fact("d", "missing"), fact("e", "new"), fact("f", "open"), fact("g", "apart")],
};
const keys = (of: LabFact[]) => of.map((f) => f.key).join("");

describe("the tool beside a design", () => {
  it("puts each decision under what the person can do about it, and leaves none out", () => {
    const s = sidesOf(beside);
    expect([s.apart, s.missing, s.fresh, s.same, s.open].map(keys)).toEqual(["bc", "d", "e", "ag", "f"]);
    expect([apartIn(beside), unread(beside)]).toEqual([3, 2]);
  });
  it("knows what it says at a point, and which points do not agree", () => {
    expect(keys(factsAt({ beside }, "p_1"))).toBe("ab");
    expect([...pointsApart({ beside })]).toEqual(["p_1", "p_3"]);
    expect([factsAt({}, "p_1"), pointsApart({}).size]).toEqual([[], 0]);
  });
});
