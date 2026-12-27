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

  it("seeds a showcase on its own fresh folder, on the scripted engine, with no model key and no first run", () => {
    const p = made(["showcase"]);
    expect(p.dataDir).toBe(join(root, "20261221T150405Z"));
    expect(p.env).toMatchObject({ ATHENA_DATA_DIR: p.dataDir, ATHENA_ENGINE: "scripted", VITE_ATHENA_SHOWCASE: "1", VITE_ATHENA_EMPTY_RUN: p.run });
    expect(p.env).not.toHaveProperty("META_API_KEY");
    expect(p.left).toEqual(["META_API_KEY", "Anthropic_Api_Key", "ATHENA_ENGINE"]);
    expect(p.seed).toEqual({ command: "uv", args: ["run", "python", "scripts/showcase_fixture.py", p.dataDir] });
    expect(p.args).toEqual(["dev"]);
    expect(p.browser).toBeNull();
  });

  it("serves a showcase to a browser: the seed serves the folder for the window's dev server", () => {
    const p = made(["showcase", "browser"]);
    expect(p.seed?.args.slice(-4)).toEqual(["--serve", "8790", "--origin", "http://localhost:1420"]);
    expect(p.browser).toEqual({ port: 1420, origin: "http://localhost:1420" });
  });

  it("serves an empty run to a browser beside an app that is open: ports of its own, no key and no seed", () => {
    const p = made(["empty", "browser"]);
    expect(p.seed).toBeNull();
    expect(p.daemon).toEqual({ command: "uv", args: ["run", "athena-daemon", "--data", p.dataDir, "--port", "8791", "--no-peer"] });
    expect(p.browser).toEqual({ port: 1421, origin: "http://localhost:1421" });
    expect(p.env).toMatchObject({ ATHENA_EXTRA_ORIGINS: "http://localhost:1421", VITE_ATHENA_EMPTY_RUN: p.run });
    expect(p.env).not.toHaveProperty("META_API_KEY");
    expect(p.env).not.toHaveProperty("VITE_ATHENA_SHOWCASE");
  });

  it("puts her ears into an empty run from a folder that has them, and only when one is named", () => {
    expect(made(["empty"]).fill).toBeNull();
    const p = plan(["empty"], { ...shell, ATHENA_LIVE_FROM: "there" }, { root, now });
    expect("error" in p ? null : p.fill?.args).toEqual(["run", "python", "scripts/live_files.py", "--from", "there", "--data", join(root, "20261221T150405Z")]);
    expect(plan(["showcase"], { ...shell, ATHENA_LIVE_FROM: "there" }, { root, now })).toMatchObject({ fill: null });
  });

  it("keeps a showcase off a person's folder: never with empty, and browser only with one of the two", () => {
    expect(plan(["showcase", "empty"], shell)).toEqual({ error: expect.stringContaining("leave out empty") });
    expect(plan(["browser"], shell)).toEqual({ error: "browser only goes with showcase or empty." });
    expect(plan(["showcase", "keep-keys"], shell)).toEqual({ error: "keep-keys only goes with empty." });
  });

  it("refuses a word it does not know, and keep-keys without empty", () => {
    expect(plan(["fresh"], shell)).toEqual({ error: expect.stringContaining("Unknown word: fresh") });
    expect(plan(["keep-keys"], shell)).toEqual({ error: "keep-keys only goes with empty." });
  });

  it("names a run by its start, to the second", () => {
    expect(runId(now)).toBe("20261221T150405Z");
  });
});
