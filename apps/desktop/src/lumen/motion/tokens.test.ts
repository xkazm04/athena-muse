// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EASE, TIME } from "./tokens";

const css = readFileSync(fileURLToPath(new URL("../theme/tokens.css", import.meta.url)), "utf8");
const token = (name: string) => new RegExp(`--lm-${name}:\\s*([^;]+);`).exec(css)?.[1];
const bezier = (ease: readonly number[]) => `cubic-bezier(${ease.join(", ")})`;

describe("the motion of the app, in its two homes", () => {
  it("says the same in tokens.css and in tokens.ts", () => {
    for (const [role, seconds] of Object.entries(TIME)) expect(token(`t-${role}`), role).toBe(`calc(${seconds}s * var(--lm-tempo))`);
    expect(token("ease")).toBe(bezier(EASE.settle));
    expect(token("ease-leave")).toBe(bezier(EASE.leave));
  });

  it("goes faster than it comes", () => {
    expect(TIME.leave).toBeLessThan(TIME.enter * 0.6);
    expect(TIME.leave).toBeLessThan(TIME.settle);
  });
});
