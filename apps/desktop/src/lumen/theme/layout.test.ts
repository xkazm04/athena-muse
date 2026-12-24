// @vitest-environment node
// The layout constants have one home (theme/layout.ts, COMPOSING.md "Layout constants"): every reading width
// a sheet reads is one the module sets on the frame, and none is typed into a sheet.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { READING, READING_VARS } from "./layout";

const lumen = fileURLToPath(new URL("..", import.meta.url));
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : n.endsWith(".css") ? [join(dir, n)] : []));
const sheets = walk(lumen).map((p) => readFileSync(p, "utf8"));

describe("the layout constants", () => {
  it("sets every reading width a sheet reads, as a custom property on the frame", () => {
    const read = new Set(sheets.flatMap((css) => [...css.matchAll(/var\(--lm-read-([a-z]+)\)/g)].map((m) => m[1]!)));
    expect(read.size).toBeGreaterThan(0);
    for (const k of read) expect(Object.keys(READING), k).toContain(k);
    expect(READING_VARS).toMatchObject({ "--lm-read-table": READING.table, "--lm-read-prose": READING.prose });
  });

  it("is the only place a reading width is defined", () => {
    for (const css of sheets) expect(css).not.toMatch(/--lm-read-[a-z]+\s*:/);
  });
});
