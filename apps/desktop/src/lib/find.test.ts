import { expect, it } from "vitest";
import type { SpaceSummary } from "./contract";
import { finder, fold } from "./find";

const named = (name: string, brief = "") => ({ name, brief }) as SpaceSummary;

it("compares words without case, accents or the written variants of Arabic letters", () => {
  expect(fold("Caf\u00e9")).toBe("cafe");
  expect(fold("\u0645\u0643\u062a\u0628\u0629")).toBe(fold("\u0645\u0643\u062a\u0628\u0647"));
});

it("finds what holds every word, in the name or the brief, and nothing is asked by an empty box", () => {
  expect(finder("  ")).toBeNull();
  const finds = finder("reno terrace")!;
  expect(finds(named("Caf\u00e9 R\u00e9nov\u00e9", "the terrace"))).toBe(true);
  expect(finds(named("Caf\u00e9 R\u00e9nov\u00e9"))).toBe(false);
});
