// @vitest-environment node
// Nothing of a package runs in the window, and no script or style is made out of text (ADR 0121). The pattern is the one
// of gates/policy.test.ts, held here over the app's own renderer of packages as well, which is no source of `src`.

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const REFUSED = /new Function\(|\beval\(|text\/javascript|createElement\(["']style["']\)|<style[\s>]|\sstyle=["']/;
/** What would give a script or a worker an address of its own, or bring something from outside. */
const OUTSIDE = /createObjectURL|new Worker\(|importScripts|import\(|https?:\/\/(?!www\.w3\.org)|setTimeout\(\s*["'`]/;

it.each([
  ["src/lumen/athenas", "."],
  ["public/athenas/matter", "../../../public/athenas/matter"],
  ["public/athenas/matter/making", "../../../public/athenas/matter/making"],
])("%s makes no script out of text and reaches nowhere", (_, folder) => {
  const at = fileURLToPath(new URL(`${folder}/`, import.meta.url));
  const files = readdirSync(at).filter((f) => /\.(js|ts|tsx)$/.test(f) && !f.includes(".test."));
  expect(files.length).toBeGreaterThan(5);
  for (const refused of [REFUSED, OUTSIDE]) expect(files.filter((f) => refused.test(readFileSync(at + f, "utf8")))).toEqual([]);
});
