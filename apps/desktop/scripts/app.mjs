// Starts the desktop app in a dev mode (ADR 0065). The words combine:
//   inspect    elements carry their source; in a window press ; then i, right-click to copy it
//   empty      a fresh data folder and fresh window storage, as a first-time person starts;
//              model keys and engine choices in the shell are left out, so the first run asks
//   keep-keys  with empty: keep the shell's model keys and engine choices
//   plan       say what would start, and start nothing
// `pnpm app:inspect`, `pnpm app:empty` and `pnpm app:empty:inspect` name the common ones.
import { spawn } from "node:child_process";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const WORDS = ["inspect", "empty", "keep-keys", "plan"];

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

/** A run's id from its start time: sortable, and safe in a folder name and a storage key. */
export function runId(now = new Date()) {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

/**
 * What to start for `words`: the Tauri CLI's arguments, the environment, and for an empty run its data
 * folder and the names of the variables left out (never their values). Pure.
 */
export function plan(words, env, { root = EMPTY_ROOT, now = new Date() } = {}) {
  const unknown = words.filter((w) => !WORDS.includes(w));
  if (unknown.length) return { error: `Unknown word: ${unknown.join(", ")}. Use any of: ${WORDS.join(", ")}.` };
  const has = (w) => words.includes(w);
  if (has("keep-keys") && !has("empty")) return { error: "keep-keys only goes with empty." };
  const args = ["dev"];
  if (has("inspect")) args.push("--config", "src-tauri/tauri.inspect.conf.json");
  const out = { args, env: { ...env }, dataDir: null, run: null, left: [] };
  if (has("empty")) {
    out.run = runId(now);
    out.dataDir = join(root, out.run);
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

function main() {
  const words = process.argv.slice(2);
  const p = plan(words, process.env);
  if (p.error) {
    console.error(p.error);
    process.exit(2);
  }
  const app = join(dirname(fileURLToPath(import.meta.url)), "..");
  if (words.includes("inspect")) console.log("Inspect mode: in a window press ; then i, then right-click an element.");
  if (p.dataDir) {
    console.log(`Empty run ${p.run}: data in ${p.dataDir}`);
    console.log(p.left.length ? `Left out of the environment: ${p.left.join(", ")}` : "No model keys in the environment.");
  }
  console.log(`tauri ${p.args.join(" ")}`);
  if (words.includes("plan")) return;
  if (p.dataDir) {
    clearEarlierRuns(EMPTY_ROOT, p.run);
    mkdirSync(p.dataDir, { recursive: true });
  }
  const cli = join(app, "node_modules", "@tauri-apps", "cli", "tauri.js");
  const child = spawn(process.execPath, [cli, ...p.args], { cwd: app, env: p.env, stdio: "inherit" });
  child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
