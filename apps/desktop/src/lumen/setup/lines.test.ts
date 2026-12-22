// @vitest-environment node
// Every line Athena says in the setup has a voice line (voicelines). The setup says nothing but through
// `speak(Line)` (run.ts), a phase's `hi` and a step's `said` are typed `Line`, and `line()` takes only a key
// whose `.say` is in the catalog: this reads the setup's sources to hold that, and finds each key's voice
// line in English and in Arabic.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ar } from "../locale/ar";
import { en } from "../locale/en";

const dir = fileURLToPath(new URL(".", import.meta.url));
const sources = readdirSync(dir)
  .filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."))
  .map((f) => ({ f, src: readFileSync(join(dir, f), "utf8") }));

describe("every line she says in the setup", () => {
  it("is said through speak(), the one place the setup speaks", () => {
    const other = sources.flatMap(({ f, src }) => [...src.matchAll(/\b(?:lm\(\)|lm)\.say\(|\bsay\(\s*t\(/g)].map(() => f));
    expect(other).toEqual(["run.ts"]);
    expect(sources.find((s) => s.f === "run.ts")!.src).toMatch(/export function speak\(said: Line/);
  });

  it("names a key whose voice line is in English and in Arabic", () => {
    const keys = new Set(sources.flatMap(({ src }) => [...src.matchAll(/\bline\("([\w.]+)"/g)].map((m) => m[1]!)));
    expect(keys.size).toBeGreaterThan(40);
    const english = en as Record<string, unknown>;
    const arabic = ar as Record<string, unknown>;
    expect([...keys].filter((k) => !(`${k}.say` in english) || !(`${k}.say` in arabic))).toEqual([]);
  });
});
