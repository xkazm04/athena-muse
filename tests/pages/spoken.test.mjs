// How a figure is said, held to the table that the daemon's twin is held to as well (`tests/test_pages_spoken.py`).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
await import("../../src/athena/pages/frame/spoken.js");
const { loose, harder, beside, near, said, put } = globalThis.athenaSpoken, table = JSON.parse(readFileSync(new URL("./spoken.json", import.meta.url), "utf8"));

test("only what comes out of a division may be said with fewer digits: no money, and nothing that keeps somebody safe", () => {
  assert.deepEqual(Object.fromEntries(Object.keys(table.loose).map((k) => [k, loose(table.stand, k)])), table.loose);
});
test("the time that is left is said shorter, and what is needed in it as more", () => {
  assert.deepEqual(Object.fromEntries(Object.keys(table.harder).map((k) => [k, harder(table.stand, k)])), table.harder);
});
test("a figure is compared with what is counted in the same thing", () => {
  for (const c of table.beside) assert.deepEqual(beside(table.stand, c.key, c.values, c.figures), c.are, c.key);
});
test("no rounding turns not enough into enough, or something into none", () => {
  for (const [n, others, said, digits, about, way] of table.near) assert.deepEqual(near(n, others, way), { n: said, digits, about }, `${n} beside ${others}`);
});
test("the word for about stands once", () => {
  for (const [text, name, number, about, language, said] of table.put) assert.equal(put(text, name, number, about, language), said);
});
test("a figure is said whole where it counts whole things, and as it is where it was entered, measured or is a share", () => {
  for (const [key, n, is] of table.said) { const now = said(table.stand, key, {}, { [key]: n }); assert.deepEqual(now && [now.n, now.digits, now.about], is, `${key} ${n}`); }
});
