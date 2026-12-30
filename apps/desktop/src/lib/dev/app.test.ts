// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isLinked, plan, runId, type Plan } from "../../../scripts/app.mjs";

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
    expect(p.seed?.args.slice(-4)).toEqual(["--serve", "8793", "--origin", "http://localhost:1423"]);
    expect(p.browser).toEqual({ port: 1423, origin: "http://localhost:1423" });
  });

  it("seeds a made-up life like a showcase, with nothing in it that runs by itself, and serves it beside the others", () => {
    const p = made(["month"]);
    expect(p.env).toMatchObject({ ATHENA_DATA_DIR: p.dataDir, ATHENA_ENGINE: "scripted", ATHENA_TWIN_POLL: "0", VITE_ATHENA_SHOWCASE: "1", VITE_ATHENA_EMPTY_RUN: p.run });
    expect(p.env).not.toHaveProperty("META_API_KEY");
    expect(p.seed).toEqual({ command: "uv", args: ["run", "python", "scripts/home_fixture.py", p.dataDir, "month"] });
    expect(made(["showcase"]).env).not.toHaveProperty("ATHENA_TWIN_POLL");
    const served = made(["years", "browser"]);
    expect(served.seed?.args.slice(-5)).toEqual(["years", "--serve", "8792", "--origin", "http://localhost:1422"]);
    expect(served.browser).toEqual({ port: 1422, origin: "http://localhost:1422" });
    expect(made(["many"]).seed?.args.at(-1)).toBe("many");
    const roots = [["showcase"], ["empty"], ["evening"]].map((words) => plan(words, shell, { now }) as Plan);
    expect(new Set(roots.map((r) => r.dataDir)).size).toBe(3); // each clears only its own earlier runs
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

  it("keeps what is made up off a person's folder: one fresh folder at a time, and browser only with one of them", () => {
    expect(plan(["showcase", "empty"], shell)).toEqual({ error: expect.stringContaining("leave out empty") });
    expect(plan(["month", "showcase"], shell)).toEqual({ error: "showcase starts its own fresh folder; leave out month." });
    expect(plan(["month", "years"], shell)).toEqual({ error: "month starts its own fresh folder; leave out years." });
    expect(plan(["browser"], shell)).toEqual({ error: "browser only goes with showcase, empty, sample or a life." });
    expect(plan(["showcase", "keep-keys"], shell)).toEqual({ error: "keep-keys only goes with empty." });
  });

  it("opens the sample world as another app: its own name, folder, profile and ports, and nothing of the shell's that steers or unlocks", () => {
    const theirs = { ...shell, ATHENA_DATA_DIR: "the person's", OPENAI_API_KEY: "o", GH_TOKEN: "g", Claude_Code_Oauth_Token: "c", MY_PASSWORD: "w", VITE_X: "v" };
    const p = plan(["sample"], theirs, { root, now, linked: true });
    if ("error" in p) throw new Error(p.error);
    expect(p.dataDir).toBe(join(root, "data"));
    expect(p.env).toMatchObject({ PATH: "p", HOME: "h", ATHENA_DATA_DIR: p.dataDir, WEBVIEW2_USER_DATA_FOLDER: join(root, "webview"), VITE_ATHENA_SHOWCASE: "1" });
    expect(p.left.sort()).toEqual(["ATHENA_DATA_DIR", "ATHENA_ENGINE", "Anthropic_Api_Key", "Claude_Code_Oauth_Token", "GH_TOKEN", "META_API_KEY", "MY_PASSWORD", "OPENAI_API_KEY", "VITE_X"]);
    const secrets = ["k", "a", "o", "g", "c", "w", "v", "muse", "the person's"];
    expect(Object.values(p.env).filter((v) => secrets.includes(v ?? ""))).toEqual([]);
    expect(p.seed?.args.slice(2)).toEqual(["scripts/sample_world.py", p.dataDir, "--serve", "8861", "--origin", "http://localhost:5861"]);
    expect(p.args).toEqual(["dev", "--no-watch", "--config", join(root, "window.conf.json")]);
    expect(p.sample).toMatchObject({ window: true, fresh: false, says: { identifier: "ai.athena.sample", build: { devUrl: "http://localhost:5861", beforeDevCommand: "" } } });
  });

  it("keeps the sample world between runs, starts it over only when told, and shows it in a browser too", () => {
    const later = plan(["sample"], shell, { now: new Date("2027-03-01") }) as Plan;
    expect(later.dataDir).toBe((plan(["sample"], shell, { now }) as Plan).dataDir);
    expect(made(["sample", "fresh"]).sample?.fresh).toBe(true);
    expect(made(["sample", "browser"]).sample?.window).toBe(false);
    expect(plan(["fresh"], shell)).toEqual({ error: expect.stringContaining("fresh only goes with sample") });
    expect(plan(["sample", "month"], shell)).toEqual({ error: "sample starts its own fresh folder; leave out month." });
  });

  it("keeps a linked working copy off the person's own data, unless told so in words", () => {
    const refused = { error: expect.stringContaining("app:empty") };
    expect(plan([], shell, { linked: true })).toEqual(refused);
    expect(plan(["inspect"], shell, { linked: true })).toEqual(refused);
    expect(plan([], { ...shell, ATHENA_DATA_DIR: "" }, { linked: true })).toEqual(refused);
    // a folder of its own is no one's data, and the words are said
    expect(plan(["empty"], shell, { root, now, linked: true })).not.toHaveProperty("error");
    expect(plan([], { ...shell, Athena_Data_Dir: "there" }, { linked: true })).not.toHaveProperty("error");
    expect(plan(["inspect", "--own-data"], shell, { linked: true })).toMatchObject({ dataDir: null, args: ["dev", "--config", "src-tauri/tauri.inspect.conf.json"] });
    expect(plan(["--own-data"], shell, { linked: false })).toMatchObject({ args: ["dev"] });
  });

  it("knows a linked working copy from the checkout it belongs to", () => {
    const at = mkdtempSync(join(tmpdir(), "athena-linked-"));
    try {
      const git = (...args: string[]) => execFileSync("git", ["-C", at, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { stdio: "ignore" });
      expect(isLinked(at)).toBe(false); // no repository at all
      git("init", "-q", "main");
      git("-C", "main", "commit", "-q", "--allow-empty", "-m", "x");
      git("-C", "main", "worktree", "add", "-q", "--detach", "../copy");
      expect(isLinked(join(at, "main"))).toBe(false);
      expect(isLinked(join(at, "copy"))).toBe(true);
    } finally {
      rmSync(at, { recursive: true, force: true });
    }
  }, 60_000);

  it("refuses a word it does not know, and keep-keys without empty", () => {
    expect(plan(["sideways"], shell)).toEqual({ error: expect.stringContaining("Unknown word: sideways") });
    expect(plan(["keep-keys"], shell)).toEqual({ error: "keep-keys only goes with empty." });
  });

  it("names a run by its start, to the second", () => {
    expect(runId(now)).toBe("20261221T150405Z");
  });
});
