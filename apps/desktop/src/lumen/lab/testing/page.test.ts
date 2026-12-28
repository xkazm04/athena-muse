// The page scripts/lab_fit.mjs opens never reaches a person: no build entry names it, and nothing of the app
// imports what stands in this folder.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const APP = resolve(__dirname, "../../../..");
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]));

describe("the simulated labs", () => {
  it("are in no build entry", () => {
    const config = readFileSync(join(APP, "vite.config.ts"), "utf8");
    const entries = /input: \{([^}]*)\}/.exec(config)?.[1];
    expect(entries).toBeTruthy();
    expect(entries).not.toMatch(/lab\.html|testing/);
  });
  it("are imported by tests and by their own page only", () => {
    const from = files(join(APP, "src"))
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !relative(__dirname, f).match(/^[^.]/))
      .filter((f) => /lab\/testing|["']\.\/testing\//.test(readFileSync(f, "utf8")));
    expect(from.map((f) => relative(APP, f))).toEqual([]);
  });
});
