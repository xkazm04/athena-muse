import { beforeEach, describe, expect, it } from "vitest";
import type { EngineStatus } from "../lib/contract";
import { STORE_KEY } from "../lumen/setup/walk";
import { SKIP_KEY, markSkipped, needsSetup, readSkipped } from "./firstRun";

const noKey: EngineStatus = { engine: "muse", model: "muse-spark", key: "absent", simulated: false };
const ready: EngineStatus = { engine: "claude_code", model: "claude", key: "absent", simulated: false };
const blocked: EngineStatus = { ...ready, blocked: "Claude Code is not installed" };

beforeEach(() => localStorage.clear());

describe("the first run", () => {
  it("opens while Athena has no engine she can run", () => {
    expect(needsSetup(noKey)).toBe(true);
    expect(needsSetup(blocked)).toBe(true);
    expect(needsSetup(ready)).toBe(false);
  });

  it("stays shut when a free trial is used up: she can still be opened and read", () => {
    // the daemon says `blocked` only of a trial that has no pass here (tests/test_trial_standing.py)
    expect(needsSetup({ ...ready, engine: "athena_trial", model: "claude-sonnet-5-6" })).toBe(false);
  });

  it("stays shut once skipped on this computer", () => {
    markSkipped();
    expect(localStorage.getItem(SKIP_KEY)).toBe("1");
    expect(readSkipped()).toBe(true);
    expect(needsSetup(noKey)).toBe(false);
  });

  it("stays shut once the setup's engine step was signed here", () => {
    localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, done: { engine: true } }));
    expect(needsSetup(blocked)).toBe(false);
  });
});
