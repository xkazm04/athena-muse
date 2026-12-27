// Starts the desktop app in a dev mode (ADR 0065). The words combine:
//   inspect    elements carry their source; in a window press ; then i, right-click to copy it
//   empty      a fresh data folder and fresh window storage, as a first-time person starts;
//              model keys and engine choices in the shell are left out, so the first run asks
//   keep-keys  with empty: keep the shell's model keys and engine choices
//   showcase   the five prototype projects on a fresh folder of their own, seeded by
//              scripts/showcase_fixture.py and played by the scripted engine, labelled simulated (ADR 0098);
//              no model key reaches it, and the window opens on the projects, not the first run
//   browser    with showcase or empty: the daemon and the window's dev server in a browser instead of the app
//   plan       say what would start, and start nothing
// With ATHENA_LIVE_FROM an empty run has her ears and her quick voice from that folder, and downloads neither
// (scripts/live_files.py).
// `pnpm app:inspect`, `pnpm app:empty`, `pnpm app:empty:inspect`, `pnpm app:empty:browser`, `pnpm app:showcase`
// and `pnpm app:showcase:browser` name the common ones.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const WORDS = ["inspect", "empty", "keep-keys", "showcase", "browser", "plan"];

/** What a first-time person has none of: the shell's engine keys, choices, models and addresses. */
export const ENGINE_ENV = [
  "META_API_KEY",
  "ANTHROPIC_API_KEY",
  "ATHENA_ENGINE",
  "ATHENA_MODEL",
  "META_MODEL",
  "META_BASE_URL",
  "ANTHROPIC_BASE_URL",
  "ATHENA_LOCAL_URL",
  "ATHENA_LOCAL_MODEL",
  "ATHENA_CLAUDE_TOOLS",
];

/** Where empty runs keep their data folders: one per run, the older ones cleared at the next. */
export const EMPTY_ROOT = join(tmpdir(), "athena-empty");
/** Where showcase runs keep theirs, apart from the empty runs' and never a person's own folder. */
export const SHOWCASE_ROOT = join(tmpdir(), "athena-showcase");
/** A browser showcase: the daemon's loopback port, and the window's dev server (an origin it allows). */
export const SHOWCASE_PORTS = { daemon: 8790, window: 1420 };
/** A browser's empty run: ports of its own, so that it stands beside an app that is open. */
export const EMPTY_PORTS = { daemon: 8791, window: 1421 };

/** A run's id from its start time: sortable, and safe in a folder name and a storage key. */
export function runId(now = new Date()) {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

/**
 * What to start for `words`: the Tauri CLI's arguments, the environment, and for an empty run its data
 * folder and the names of the variables left out (never their values). Pure.
 */
export function plan(words, env, { root, now = new Date() } = {}) {
  const unknown = words.filter((w) => !WORDS.includes(w));
  if (unknown.length) return { error: `Unknown word: ${unknown.join(", ")}. Use any of: ${WORDS.join(", ")}.` };
  const has = (w) => words.includes(w);
  if (has("keep-keys") && !has("empty")) return { error: "keep-keys only goes with empty." };
  if (has("showcase") && has("empty")) return { error: "showcase starts its own fresh folder; leave out empty." };
  if (has("browser") && !has("showcase") && !has("empty")) return { error: "browser only goes with showcase or empty." };
  const args = ["dev"];
  if (has("inspect")) args.push("--config", "src-tauri/tauri.inspect.conf.json");
  const out = { args, env: { ...env }, dataDir: null, run: null, left: [], fill: null, seed: null, daemon: null, browser: null };
  if (has("empty") || has("showcase")) {
    out.run = runId(now);
    out.dataDir = join(root ?? (has("showcase") ? SHOWCASE_ROOT : EMPTY_ROOT), out.run);
    out.env.ATHENA_DATA_DIR = out.dataDir;
    out.env.VITE_ATHENA_EMPTY_RUN = out.run;
    if (!has("keep-keys")) {
      // Windows spells a variable in any case; a copy of the environment keeps the spelling it found.
      for (const name of Object.keys(out.env)) {
        if (ENGINE_ENV.includes(name.toUpperCase())) {
          delete out.env[name];
          out.left.push(name);
        }
      }
    }
  }
  if (has("empty") && env.ATHENA_LIVE_FROM)
    out.fill = { command: "uv", args: ["run", "python", "scripts/live_files.py", "--from", env.ATHENA_LIVE_FROM, "--data", out.dataDir] };
  if (has("empty") && has("browser")) {
    const origin = `http://localhost:${EMPTY_PORTS.window}`;
    out.env.ATHENA_EXTRA_ORIGINS = origin;
    out.daemon = { command: "uv", args: ["run", "athena-daemon", "--data", out.dataDir, "--port", String(EMPTY_PORTS.daemon), "--no-peer"] };
    out.browser = { port: EMPTY_PORTS.window, origin };
  }
  if (has("showcase")) {
    out.env.ATHENA_ENGINE = "scripted";
    out.env.VITE_ATHENA_SHOWCASE = "1";
    // Run from the repository's root, before the window: the five projects through the daemon's own code.
    out.seed = { command: "uv", args: ["run", "python", "scripts/showcase_fixture.py", out.dataDir] };
    if (has("browser")) {
      const origin = `http://localhost:${SHOWCASE_PORTS.window}`;
      out.seed.args.push("--serve", String(SHOWCASE_PORTS.daemon), "--origin", origin);
      out.browser = { port: SHOWCASE_PORTS.window, origin };
    }
  }
  return out;
}

/** Clears the data folders of earlier empty runs; one still open by an app is left. */
function clearEarlierRuns(root, keep) {
  let names = [];
  try {
    names = readdirSync(root);
  } catch {
    return;
  }
  for (const name of names) {
    if (name === keep) continue;
    try {
      rmSync(join(root, name), { recursive: true, force: true });
    } catch {
      // an empty app still running holds its folder; the next run tries again
    }
  }
}

/** Runs one child to its end; answers its exit code. */
function run(command, args, options) {
  return new Promise((done) => {
    const child = spawn(command, args, { ...options, stdio: "inherit" });
    child.on("exit", (code, signal) => done(signal ? 1 : (code ?? 0)));
  });
}

async function main() {
  const words = process.argv.slice(2);
  const p = plan(words, process.env);
  if (p.error) {
    console.error(p.error);
    process.exit(2);
  }
  const app = join(dirname(fileURLToPath(import.meta.url)), "..");
  const repo = join(app, "..", "..");
  const showcase = words.includes("showcase");
  if (words.includes("inspect")) console.log("Inspect mode: in a window press ; then i, then right-click an element.");
  if (p.dataDir) {
    console.log(`${showcase ? "Showcase" : "Empty"} run ${p.run}: data in ${p.dataDir}`);
    console.log(p.left.length ? `Left out of the environment: ${p.left.join(", ")}` : "No model keys in the environment.");
  }
  if (p.fill) console.log(`${p.fill.command} ${p.fill.args.join(" ")}`);
  const serves = p.seed ?? p.daemon;
  if (serves) console.log(`${serves.command} ${serves.args.join(" ")}`);
  console.log(p.browser ? `vite --port ${p.browser.port}` : `tauri ${p.args.join(" ")}`);
  if (words.includes("plan")) return;
  if (p.dataDir) {
    clearEarlierRuns(showcase ? SHOWCASE_ROOT : EMPTY_ROOT, p.run);
    mkdirSync(p.dataDir, { recursive: true });
  }
  if (p.fill) {
    // it refuses the folder of an Athena somebody uses, which it knows by this name: this one nobody has used yet
    const filled = await run(p.fill.command, p.fill.args, { cwd: repo, env: { ...p.env, ATHENA_DATA_DIR: undefined } });
    if (filled !== 0) process.exit(filled);
  }
  if (p.browser) {
    // The seed serves the folder once it is seeded and prints the window's address; an empty folder is served as it
    // is, under a token of this run. Both stop together.
    if (p.daemon) p.env.ATHENA_TOKEN = randomBytes(24).toString("base64url");
    const daemon = spawn(serves.command, serves.args, { cwd: repo, env: p.env, stdio: "inherit" });
    const vite = join(app, "node_modules", "vite", "bin", "vite.js");
    const window = spawn(process.execPath, [vite, "--port", String(p.browser.port), "--strictPort"], { cwd: app, env: p.env, stdio: "inherit" });
    const stop = (code) => {
      daemon.kill();
      window.kill();
      process.exit(code);
    };
    daemon.on("exit", (code) => stop(code ?? 1));
    window.on("exit", (code) => stop(code ?? 0));
    process.on("SIGINT", () => stop(0));
    if (p.daemon) console.log(`open ${p.browser.origin}/?daemon=${encodeURIComponent(`http://127.0.0.1:${EMPTY_PORTS.daemon}`)}&token=${p.env.ATHENA_TOKEN}`);
    return;
  }
  if (p.seed) {
    const seeded = await run(p.seed.command, p.seed.args, { cwd: repo, env: p.env });
    if (seeded !== 0) process.exit(seeded);
  }
  const cli = join(app, "node_modules", "@tauri-apps", "cli", "tauri.js");
  const child = spawn(process.execPath, [cli, ...p.args], { cwd: app, env: p.env, stdio: "inherit" });
  child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
