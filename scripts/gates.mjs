// Every gate in one command, side by side, ending in one table (AGENTS.md, "Commands").
//
//   node scripts/gates.mjs                  all of them
//   node scripts/gates.mjs --only mypy,ruff some of them (`pytest` is every shard)
//   node scripts/gates.mjs --rust           and the shell's cargo check
//   node scripts/gates.mjs --shards 4       fewer test processes, for a computer shared with other work
//   node scripts/gates.mjs --plan           how the test files are dealt, and nothing run
//
// The Python tests are dealt over shards by what each file took last time (runs/gates/times.json, not
// committed), the longest first; a file never timed counts as the average. A file's tests stay together.
// Each part's whole output is kept in runs/gates/<part>.log. Exit 1 when any part failed.

import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const OUT = join(ROOT, "runs", "gates");
const TIMES = join(OUT, "times.json");

/** `files` dealt over at most `n` shards, the longest first and each to the shard with the least so far. */
export function deal(files, times, n) {
  const known = files.map((f) => times[f]).filter((t) => t > 0);
  const average = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
  const cost = (f) => (times[f] > 0 ? times[f] : average);
  const shards = Array.from({ length: Math.max(1, Math.min(n, files.length)) }, () => ({ files: [], seconds: 0 }));
  for (const f of [...files].sort((a, b) => cost(b) - cost(a) || a.localeCompare(b))) {
    const least = shards.reduce((a, b) => (b.seconds < a.seconds ? b : a));
    least.files.push(f);
    least.seconds += cost(f);
  }
  return shards;
}

/** Seconds per test file from a junit report's text, and how many tests it holds. */
export function timesOf(xml) {
  const seconds = {};
  let tests = 0;
  for (const m of xml.matchAll(/<testcase\b[^>]*>/g)) {
    const file = /\bclassname="tests\.(test_\w+)/.exec(m[0])?.[1];
    if (!file) continue;
    tests++;
    seconds[`tests/${file}.py`] = (seconds[`tests/${file}.py`] ?? 0) + Number(/\btime="([\d.]+)"/.exec(m[0])?.[1] ?? 0);
  }
  return { seconds, tests };
}

const readTimes = () => {
  try {
    return JSON.parse(readFileSync(TIMES, "utf8"));
  } catch {
    return {};
  }
};

function parts(shards) {
  const uv = (...a) => ["uv", ["run", "--no-sync", ...a]];
  const desktop = (script) => ["pnpm", ["-C", "apps/desktop", script]];
  return [
    { name: "docs", run: ["node", ["scripts/check.mjs"]] },
    { name: "ruff", run: uv("ruff", "check", "src", "tests") },
    { name: "format", run: uv("ruff", "format", "--check", "src", "tests") },
    { name: "mypy", run: uv("mypy") },
    { name: "typecheck", run: desktop("typecheck") },
    { name: "lint", run: desktop("lint") },
    { name: "vitest", run: desktop("test") },
    ...shards.map((s, i) => ({
      name: `pytest-${i + 1}`,
      junit: join(OUT, `pytest-${i + 1}.xml`),
      run: uv("pytest", "-q", "-p", "no:cacheprovider", `--junitxml=${join(OUT, `pytest-${i + 1}.xml`)}`, ...s.files),
    })),
  ];
}

const live = new Set();
/** Ends a part and everything it started: on Windows ending the wrapper alone leaves its child running. */
function end(child) {
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
  else {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // it ended already
    }
  }
}

function start(part) {
  const log = join(OUT, `${part.name}.log`);
  const began = Date.now();
  return new Promise((done) => {
    const fd = openSync(log, "w");
    const [cmd, args] = part.run;
    // pnpm is a script on Windows, which only a shell starts; no argument here holds a space
    const shell = process.platform === "win32" && cmd === "pnpm";
    const child = spawn(shell ? [cmd, ...args].join(" ") : cmd, shell ? [] : args, { cwd: ROOT, stdio: ["ignore", fd, fd], shell, detached: process.platform !== "win32" });
    live.add(child);
    const over = (code) => {
      live.delete(child);
      done({ ...part, code, log, seconds: (Date.now() - began) / 1000 });
    };
    child.on("error", () => over(127));
    child.on("exit", (code) => over(code ?? 1));
  });
}

const flag = (name) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? null : (process.argv[i + 1] ?? "");
};

async function main() {
  const files = readdirSync(join(ROOT, "tests")).filter((f) => /^test_\w+\.py$/.test(f)).map((f) => `tests/${f}`);
  // two thirds of the cores at most: a crowded computer makes the tests that wait on a clock fail
  const wanted = Number(flag("--shards") ?? Math.max(1, Math.min(8, Math.floor((availableParallelism() * 2) / 3) - 2)));
  if (!Number.isInteger(wanted) || wanted < 1) throw new Error("--shards takes a whole number from 1");
  const times = readTimes();
  const shards = deal(files, times, wanted);
  if (process.argv.includes("--plan")) {
    console.log(JSON.stringify(shards, null, 2));
    return 0;
  }
  let all = parts(shards);
  if (process.argv.includes("--rust")) all.push({ name: "cargo", run: ["cargo", ["check", "--manifest-path", "apps/desktop/src-tauri/Cargo.toml"]] });
  const only = flag("--only")?.split(",").filter(Boolean);
  if (only) {
    const unknown = only.filter((o) => !all.some((p) => p.name === o || p.name.startsWith(`${o}-`)));
    if (unknown.length || !only.length) throw new Error(`no such gate: ${unknown.join(", ") || "none named"}`);
    all = all.filter((p) => only.some((o) => p.name === o || p.name.startsWith(`${o}-`)));
  }

  mkdirSync(OUT, { recursive: true });
  for (const p of all) if (p.junit) rmSync(p.junit, { force: true });
  const began = Date.now();
  const results = await Promise.all(all.map(start));

  const seen = { ...times };
  const ran = new Set();
  let tests = 0;
  for (const r of results.filter((x) => x.junit)) {
    let report = { seconds: {}, tests: 0 };
    try {
      report = timesOf(readFileSync(r.junit, "utf8"));
    } catch {
      // it ended before it wrote one: its exit code says so
    }
    tests += report.tests;
    for (const [f, s] of Object.entries(report.seconds)) {
      seen[f] = Math.round(s * 100) / 100;
      ran.add(f);
    }
  }
  if (ran.size) writeFileSync(TIMES, JSON.stringify(Object.fromEntries(files.filter((f) => seen[f]).map((f) => [f, seen[f]])), null, 1));

  for (const r of results) console.log(`${r.code === 0 ? "ok    " : "FAILED"} ${r.name.padEnd(10)} ${r.seconds.toFixed(0).padStart(4)} s${r.code === 0 ? "" : `  exit ${r.code}, ${r.log}`}`);
  const failed = results.filter((r) => r.code !== 0);
  if (results.some((r) => r.junit)) {
    const missed = files.filter((f) => !ran.has(f));
    console.log(`${tests} Python tests in ${ran.size} of ${files.length} files`);
    if (missed.length) {
      console.log(`FAILED no test ran in: ${missed.join(", ")}`);
      failed.push({ name: "missed" });
    }
  }
  for (const r of failed.filter((x) => x.log)) console.log(`\n--- ${r.name}\n${readFileSync(r.log, "utf8").trimEnd().split("\n").slice(-25).join("\n")}`);
  console.log(`\n${failed.length ? `${failed.length} FAILED` : "every gate green"} in ${((Date.now() - began) / 1000).toFixed(0)} s`);
  return failed.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const s of ["SIGINT", "SIGTERM"])
    process.on(s, () => {
      for (const child of live) end(child);
      process.exit(130);
    });
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(String(e?.message ?? e));
      process.exit(2);
    },
  );
}
