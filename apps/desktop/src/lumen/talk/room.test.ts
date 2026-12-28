// A talk fits the place it is put in, and is loaded only where one begins.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { roomOf } from "./room";
import { KINDS, STEPS } from "./testing/steps";

const HERE = import.meta.dirname;
const LUMEN = join(HERE, "..");

describe("the room of a talk", () => {
  it("is its own place's, not the window's", () => {
    expect(roomOf(1440, 900, null).as).toBe("wide");
    expect(roomOf(1280, 720, null).as).toBe("wide");
    expect(roomOf(720, 900, null).as).toBe("half");
    expect(roomOf(640, 720, null).as).toBe("half");
    expect(roomOf(372, 720, null).as).toBe("slim");
  });
  it.each(KINDS)("leaves more than half of the height under the line for %s", (kind) => {
    for (const [w, h] of [[1280, 720], [640, 720], [372, 720]] as const) {
      const { line } = roomOf(w, h, STEPS.en[kind]);
      expect(line).toBeGreaterThan(h * 0.25);
      expect(line).toBeLessThan(h * 0.5);
    }
  });
});

it("nobody takes the page of a talk but its door, so the window does not load it at the start", () => {
  const files = readdirSync(LUMEN, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
  const takes = files.filter((f) => /from "[^"]*talk\/page\//.test(readFileSync(join(LUMEN, f), "utf8")));
  expect(takes).toEqual([]);
  const door = readFileSync(join(HERE, "index.ts"), "utf8");
  expect(door).toContain('import("./page/Talk")');
  // everything else it hands out is a type
  expect(door.match(/^export (?!type|const Talk)/gm)).toBeNull();
});
