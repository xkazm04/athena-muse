// @vitest-environment node
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { plan, runId, type Plan } from "../../../scripts/app.mjs";

const now = new Date("2026-12-21T15:04:05.678Z");
const root = join("tmp", "athena-empty");
/** The plan for `words`, or the test fails with the launcher's refusal. */
function made(words: string[]): Plan {
  const p = plan(words, shell, { root, now });
  if ("error" in p) throw new Error(p.error);
  return p;
}

const shell = { PATH: "p", META_API_KEY: "k", Anthropic_Api_Key: "a", ATHENA_ENGINE: "muse", HOME: "h" };

describe("the dev-mode launcher", () => {
  it("starts the app as it is with no words", () => {
    expect(plan([], shell, { root, now })).toMatchObject({ args: ["dev"], dataDir: null, env: shell, left: [] });
  });

  it("serves the inspect dev server for inspect", () => {
    const p = plan(["inspect"], shell, { root, now });
    expect(p).toMatchObject({ args: ["dev", "--config", "src-tauri/tauri.inspect.conf.json"], dataDir: null });
  });

  it("gives an empty run a fresh data folder, its own window storage and no model keys", () => {
    const p = made(["empty"]);
    expect(p.run).toBe("20261221T150405Z");
    expect(p.dataDir).toBe(join(root, "20261221T150405Z"));
    expect(p.env.ATHENA_DATA_DIR).toBe(p.dataDir);
    expect(p.env.VITE_ATHENA_EMPTY_RUN).toBe(p.run);
    expect(p.env).not.toHaveProperty("META_API_KEY");
    expect(p.env).not.toHaveProperty("Anthropic_Api_Key");
    expect(p.env).not.toHaveProperty("ATHENA_ENGINE");
    expect(p.env).toMatchObject({ PATH: "p", HOME: "h" });
    expect(p.left).toEqual(["META_API_KEY", "Anthropic_Api_Key", "ATHENA_ENGINE"]);
  });

  it("keeps the shell's keys when asked, and combines with inspect", () => {
    const p = made(["empty", "inspect", "keep-keys"]);
    expect(p.env).toMatchObject({ META_API_KEY: "k", ATHENA_ENGINE: "muse" });
    expect(p.left).toEqual([]);
    expect(p.args).toContain("--config");
  });

  it("refuses a word it does not know, and keep-keys without empty", () => {
    expect(plan(["fresh"], shell)).toEqual({ error: expect.stringContaining("Unknown word: fresh") });
    expect(plan(["keep-keys"], shell)).toEqual({ error: "keep-keys only goes with empty." });
  });

  it("names a run by its start, to the second", () => {
    expect(runId(now)).toBe("20261221T150405Z");
  });
});
