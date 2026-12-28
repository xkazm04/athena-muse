// One version in every file that declares it.
//
//   node scripts/release/version.mjs --check   every place says the same, or each that does not is named
//   node scripts/release/version.mjs 0.2.0     writes it everywhere (the desktop's contract by its own script)
//
// The check is part of the docs gate (scripts/check.mjs).

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Where each version stands: what comes before it. The first is the one the others are held to. */
const PLACES = [
  ["apps/desktop/src-tauri/tauri.conf.json", /^( {2}"version": ")/m],
  ["apps/desktop/src-tauri/Cargo.toml", /^(\[package\]\r?\nname = "athena-desktop"\r?\nversion = ")/m],
  ["apps/desktop/src-tauri/Cargo.lock", /^(name = "athena-desktop"\r?\nversion = ")/m],
  ["apps/desktop/package.json", /^( {2}"version": ")/m],
  ["package.json", /^( {2}"version": ")/m],
  ["pyproject.toml", /^(\[project\]\r?\nname = "athena"\r?\nversion = ")/m],
  ["uv.lock", /^(name = "athena"\r?\nversion = ")/m],
  ["src/athena/contracts/base.py", /^(VERSION = ")/m],
];
/** Written by scripts/contract_ts.py from the Python side. */
const GENERATED = ["apps/desktop/src/lib/contract.ts", /^(export const VERSION = ")/m];

const upTo = (before) => new RegExp(`${before.source}([^"]*)"`, before.flags);

/** What each place under `root` declares; null where there is none. */
export function declared(root) {
  return [...PLACES, GENERATED].map(([file, before]) => {
    const path = join(root, file);
    return { file, version: existsSync(path) ? (upTo(before).exec(readFileSync(path, "utf8"))?.[2] ?? null) : null };
  });
}

/** What is wrong, in words; empty when every place agrees. */
export function differing(root) {
  const all = declared(root);
  const [first] = all;
  return all.filter((d) => d.version === null || d.version !== first.version).map((d) => `${d.file} says ${d.version === null ? "no version" : d.version}, ${first.file} says ${first.version}`);
}

function write(root, version) {
  for (const [file, before] of PLACES) {
    const path = join(root, file);
    const text = readFileSync(path, "utf8");
    if (!before.test(text)) throw new Error(`${file} declares no version where one is expected`);
    writeFileSync(path, text.replace(upTo(before), (_, kept) => `${kept}${version}"`));
  }
  const made = spawnSync("uv", ["run", "--no-sync", "python", "scripts/contract_ts.py"], { cwd: root, encoding: "utf8" });
  if (made.status !== 0) throw new Error(`scripts/contract_ts.py: ${made.error?.message ?? made.stderr}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
  const [word, ...more] = process.argv.slice(2);
  if (more.length || !word || (word !== "--check" && !/^\d+\.\d+\.\d+$/.test(word))) {
    console.error("node scripts/release/version.mjs --check | X.Y.Z");
    process.exit(2);
  }
  if (word !== "--check") write(root, word);
  const wrong = differing(root);
  if (wrong.length) console.error(wrong.join("\n"));
  else console.log(`every file declares ${declared(root)[0].version}`);
  process.exit(wrong.length ? 1 : 0);
}
