// @vitest-environment node
// What no page test can see, because jsdom lays nothing out: whether a camera can read the code.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./devices.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

it("draws a phone's code without a line around its squares, which would close it to one white square", () => {
  const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1]!.trim() === "[data-lumen] .lm-dv-qr");
  expect(rule?.[2]).toMatch(/stroke:\s*none;/);
});
