// How a project stands, in words read from what is in it (ADR 0106): the head's steps and every list say the
// same, and nothing reads "In use" that has nothing to use.
import { afterEach, describe, expect, it } from "vitest";
import type { SpaceSummary } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { lifeOf } from "../places/parts";
import { howItStands, projectSteps } from "./Head";

const project = (over: Partial<SpaceSummary> = {}): SpaceSummary => ({
  id: "spc_a", name: "Six Ways", brief: "", apps: [], hue: 210, created: "", updated: "", counts: { episodes: 2, facts: 1 }, ...over,
});
const sub = (p: SpaceSummary | null, id: string) => projectSteps(p, "develop").find((s) => s.id === id)?.sub;

afterEach(() => setLocale("en"));

describe("how a project stands", () => {
  it.each<[string, Partial<SpaceSummary>, string]>([
    ["with something in it", {}, "In use"],
    ["with nothing in it", { empty: true }, "Empty so far"],
    ["open-ended, before its first goal is done", { life: "open", goals: { done: 0, of: 7 } }, "0 of 7 goals done"],
    ["open-ended, with one goal", { life: "open", goals: { done: 1, of: 1 } }, "1 of 1 goal done"],
    ["open-ended, with no goal", { life: "open" }, "No goals yet"],
  ])("%s", (_, over, words) => {
    expect(howItStands(project(over))).toBe(words);
    expect([sub(project(over), "use"), lifeOf(project(over))]).toEqual([words, words]);
  });

  it("leaves what the person said themselves as it is", () => {
    for (const over of [{ empty: true }, { life: "open", goals: { done: 0, of: 7 } }] as Partial<SpaceSummary>[]) {
      expect([sub(project({ ...over, phase: "delivered" }), "use"), lifeOf(project({ ...over, phase: "delivered" }))]).toEqual(["Delivered", "Delivered"]);
      expect(lifeOf(project({ ...over, phase: "closed" }))).toBe("Closed");
    }
  });

  it("says before the signature when a project comes into use, and that nothing is set up", () => {
    expect([sub(null, "build"), sub(null, "use")]).toEqual(["Questions", "After you sign"]);
  });

  it("says that a folder whose onboarding nobody signed is not set up, whatever was said in it", () => {
    const p = project({ onboarding: true });
    expect([sub(p, "build"), sub(p, "use"), lifeOf(p)]).toEqual(["Questions", "After you sign", "Not set up yet"]);
    expect(projectSteps(p).find((s) => s.id === "build")?.done).toBe(false);
  });

  it("counts in Arabic too", () => {
    setLocale("ar");
    expect(howItStands(project({ life: "open", goals: { done: 2, of: 7 } }))).toBe("أُنجز 2 من 7 أهداف");
    expect(howItStands(project({ empty: true }))).toBe("فارغ حتى الآن");
  });
});
