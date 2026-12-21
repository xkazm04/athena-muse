import { describe, expect, it } from "vitest";
import type { EngineStatus } from "../../lib/contract";
import { classify, keptHere } from "./probe";

describe("a key kept here", () => {
  it("is one saved into Athena, wherever it rests, and never one from the environment", () => {
    expect(["sealed", "file", "memory"].every((k) => keptHere(k as EngineStatus["key"]))).toBe(true);
    expect(keptHere("env")).toBe(false);
    expect(keptHere("absent")).toBe(false);
    expect(keptHere(undefined)).toBe(false);
  });
});

describe("the probe's words", () => {
  it("classifies the daemon's probe words", () => {
    expect(classify({ ok: true })).toBe("ok");
    expect(classify({ ok: false, error: "Meta refused the key" })).toBe("invalid");
    expect(classify({ ok: false, error: "Could not reach Meta" })).toBe("network");
    expect(classify({ ok: false, error: "Meta answered with an error (500)" })).toBe("failed");
  });
});
