// Every gate in one command, side by side, ending in one table (AGENTS.md, "Commands").
//
//   node scripts/gates.mjs                  all of them
//   node scripts/gates.mjs --only mypy,ruff some of them (`pytest` is every shard)
//   node scripts/gates.mjs --rust           and the shell's cargo check
//   node scripts/gates.mjs --shards 4       fewer test processes, for a computer shared with other work
//   node scripts/gates.mjs --changed        only what can be affected by what changed since the last recorded run
//   node scripts/gates.mjs --help           these lines, and nothing run; an option not named here ends it too
//   node scripts/gates.mjs --plan           how the test files are dealt, and nothing run (with --changed: which and why)
//
// `--changed` is for the way there; before a merge the full run stays the rule. Each full run records what every test
// file really used, and each test of one that takes long (scripts/reach.py), and leaves that where every worktree of the
// repository finds it: a new worktree's first `--changed` goes by it. A `--changed` records what it ran in its turn, so
// the next one has only what changed since then to run. It always says what it left out.
//
// The Python tests are dealt over shards by what each test took last time (runs/gates/times.json, not committed), the
// longest first; one never timed counts as the average. A file's tests stay together unless the file would hold up a
// shard on its own: then they are dealt too (scripts/shard.py), and a test no record knows runs with the file's first
// part. Each part's whole output is kept in runs/gates/<part>.log. Exit 1 when any part failed.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const OUT = join(ROOT, "runs", "gates");
const TIMES = join(OUT, "times.json");

const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);

/** `units`, each with its `seconds`, over `n` piles: the longest first, and each to the pile with the least so far. */
function piles(units, n) {
  const all = Array.from({ length: Math.max(1, Math.min(n, units.length)) }, () => ({ units: [], seconds: 0 }));
  for (const u of [...units].sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name))) {
    const least = all.reduce((a, b) => (b.seconds < a.seconds ? b : a));
    least.units.push(u);
    least.seconds += u.seconds;
  }
  return all;
}

/** A file is dealt test by test when it takes more than this part of what one shard has to do, and this many seconds. */
const SPLIT = { part: 1 / 3, seconds: 10 };

/** `files` dealt over at most `n` shards by `times` (seconds of each test, by file). Of a file named in `only` the
 *  tests to `take` run and those merely `known` do not. Each shard: its files, its seconds, and for a file of which
 *  it runs a part, which one (scripts/shard.py). */
export function deal(files, times, n, only = {}) {
  const cost = (f) => sum(Object.entries(times[f] ?? {}).filter(([t]) => !only[f] || only[f].take.includes(t)).map(([, s]) => s));
  const known = files.map(cost).filter((s) => s > 0);
  const average = known.length ? sum(known) / known.length : 1;
  const seconds = Object.fromEntries(files.map((f) => [f, cost(f) || average]));
  const most = Math.max(SPLIT.seconds, (sum(Object.values(seconds)) / n) * SPLIT.part);
  const units = files.flatMap((file) => {
    const all = [...new Set([...Object.keys(times[file] ?? {}), ...(only[file]?.known ?? [])])];
    const take = only[file]?.take ?? all;
    const whole = { name: file, file, seconds: seconds[file], part: only[file] ? { take, known: all, rest: true } : null };
    if (n < 2 || take.length < 2 || seconds[file] <= most) return [whole];
    const tests = take.map((name) => ({ name, seconds: times[file]?.[name] ?? 0 }));
    return piles(tests, Math.ceil(seconds[file] / most)).map((p, i) => ({
      name: `${file} ${i}`,
      file,
      seconds: p.seconds,
      part: { take: p.units.map((u) => u.name), known: all, rest: i === 0 },
    }));
  });
  return piles(units, n).map((p) => {
    const parts = {};
    for (const { file, part } of p.units.filter((u) => u.part)) {
      const had = parts[file];
      parts[file] = had ? { ...had, take: [...had.take, ...part.take], rest: had.rest || part.rest } : part;
    }
    return { files: [...new Set(p.units.map((u) => u.file))], seconds: Math.round(p.seconds * 100) / 100, parts };
  });
}

const readTimes = (file) => {
  try {
    const times = JSON.parse(readFileSync(file, "utf8"));
    // one number for a file is an older record's
    return Object.fromEntries(Object.entries(times).filter(([, tests]) => typeof tests === "object"));
  } catch {
    return {};
  }
};

/** What git keeps for all worktrees of the repository: the last full run's record is left there (scripts/reach.py). */
function sharedFolder() {
  const done = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: ROOT, encoding: "utf8" });
  return done.status === 0 ? join(done.stdout.trim(), "athena-gates") : OUT;
}

const PYTHON = /^(src|tests|scripts)\/.*\.py$|^pyproject\.toml$|^uv\.lock$/;
const DESKTOP = /^apps\/desktop\/(?!src-tauri\/)|^pnpm-lock\.yaml$/;
/** Desktop files whose change can reach any of its tests: `vitest related` follows the imports of the rest. */
const DESKTOP_ALL = /^apps\/desktop\/(?!src\/)|^pnpm-lock\.yaml$/;

/** Whether a test that names `path` in its code can see a change of `file`: it is that one, or lies in that folder. */
const sees = (path, file) => file === path || file.startsWith(`${path}/`);

/** What `--changed` runs of each gate, given what `reach.py select` said and the desktop's tests that read files:
 *  each with what it names outside the desktop's own side. Those are run for a change there too. */
export function narrowed({ tests, only, all, changed, gates: failed }, reading) {
  const desktop = changed.filter((f) => DESKTOP.test(f));
  const again = (gate) => failed.includes(gate);
  const python = changed.some((f) => PYTHON.test(f));
  const outside = Object.keys(reading).filter((t) => reading[t].some((path) => changed.some((f) => sees(path, f))));
  const related = !desktop.length ? outside : desktop.some((f) => DESKTOP_ALL.test(f)) || again("vitest") ? null : [...new Set([...desktop, ...Object.keys(reading)])];
  return {
    why: all,
    tests: Object.keys(tests ?? {}),
    only: only ?? {},
    // null is the whole suite, a list the files `vitest related` starts from, an empty one nothing
    vitest: again("vitest") ? null : related,
    gates: ["docs", ...["ruff", "format", "mypy"].filter((g) => python || again(g)), ...["typecheck", "lint"].filter((g) => desktop.length || again(g))],
  };
}

/** What a test's code names of the daemon, the shell, the docs and the other tests, as paths of the repository. */
export function outsideOf(code) {
  const named = [...code.matchAll(/["'`](?:\.\.\/)*((?:src\/athena|src-tauri|docs|tests)(?:\/[^"'`$]*)?)["'`]/g)].map((m) => m[1].replace(/\/$/, ""));
  return [...new Set(named)].map((path) => (path.startsWith("src-tauri") ? `apps/desktop/${path}` : path));
}

/** The desktop's tests that read files or list them, which no import shows: each with what it reads outside. */
export function readingTests() {
  const folder = join(ROOT, "apps/desktop/src");
  const tests = readdirSync(folder, { recursive: true }).map((f) => `apps/desktop/src/${String(f).replaceAll("\\", "/")}`).filter((f) => /\.test\.tsx?$/.test(f));
  const read = tests.map((f) => [f, readFileSync(join(ROOT, f), "utf8")]).filter(([, code]) => /node:fs|import\.meta\.glob|\?raw/.test(code));
  return Object.fromEntries(read.map(([f, code]) => [f, outsideOf(code)]));
}

const reach = (...args) => {
  const done = spawnSync("uv", ["run", "--no-sync", "python", "scripts/reach.py", ...args], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
  if (done.status !== 0) throw new Error(`scripts/reach.py ${args[0]}: ${done.stderr}`);
  return done.stdout;
};

function parts(shards) {
  const uv = (...a) => ["uv", ["run", "--no-sync", ...a]];
  const desktop = (...script) => ["pnpm", ["-C", "apps/desktop", ...script]];
  // none of its rules looks past the file at hand, so a file that is the same has nothing new to say
  const cached = ["--cache", "--cache-strategy", "content", "--cache-location", "node_modules/.cache/eslint/"];
  return [
    { name: "docs", run: ["node", ["scripts/check.mjs"]] },
    { name: "ruff", run: uv("ruff", "check", "src", "tests", "services") },
    { name: "format", run: uv("ruff", "format", "--check", "src", "tests", "services") },
    { name: "mypy", run: uv("mypy") },
    { name: "typecheck", run: desktop("typecheck") },
    { name: "lint", run: desktop("lint", ...cached) },
    { name: "vitest", run: desktop("test") },
    ...shards.map((s, i) => ({
      name: `pytest-${i + 1}`,
      shard: s,
      spec: join(OUT, `shard-${i + 1}.json`),
      said: join(OUT, `said-${i + 1}.json`),
      reach: join(OUT, `reach-${i + 1}.json`),
      run: uv("pytest", "-q", "-p", "no:cacheprovider", "-p", "shard", "-p", "reach", ...s.files),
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
    const child = spawn(shell ? [cmd, ...args].join(" ") : cmd, shell ? [] : args, { cwd: part.cwd ?? ROOT, env: part.env ?? process.env, stdio: ["ignore", fd, fd], shell, detached: process.platform !== "win32" });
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

/** Every option, and whether a value follows it. */
const OPTIONS = { "--only": true, "--shards": true, "--rust": false, "--changed": false, "--plan": false, "--help": false, "-h": false };

/** What was typed that is no option, or null. A run of everything takes minutes: a slip must not start one. */
function unknownOption(typed) {
  for (let i = 0; i < typed.length; i++) {
    if (!Object.hasOwn(OPTIONS, typed[i])) return typed[i];
    if (OPTIONS[typed[i]]) i++;
  }
  return null;
}

async function main() {
  const typed = process.argv.slice(2);
  const slip = unknownOption(typed);
  if (slip !== null) throw new Error(`no such option: ${slip} (node scripts/gates.mjs --help names them all)`);
  if (typed.includes("--help") || typed.includes("-h")) {
    const lines = readFileSync(fileURLToPath(import.meta.url), "utf8").split(/\r?\n/);
    console.log(lines.filter((l) => l.startsWith("//   node ")).map((l) => l.slice(5)).join("\n"));
    return 0;
  }
  const files = readdirSync(join(ROOT, "tests")).filter((f) => /^test_\w+\.py$/.test(f)).map((f) => `tests/${f}`);
  // two thirds of the cores at most: a crowded computer makes the tests that wait on a clock fail
  const wanted = Number(flag("--shards") ?? Math.max(1, Math.min(8, Math.floor((availableParallelism() * 2) / 3) - 2)));
  if (!Number.isInteger(wanted) || wanted < 1) throw new Error("--shards takes a whole number from 1");
  const own = readTimes(TIMES);
  const times = Object.keys(own).length ? own : readTimes(join(sharedFolder(), "times.json"));
  const plan = process.argv.includes("--plan");
  let narrow = null;
  let picked = files;
  let onto = null; // the record a `--changed` started from
  if (process.argv.includes("--changed")) {
    if (flag("--only") !== null) throw new Error("--changed chooses the gates itself: leave out --only");
    const said = JSON.parse(reach("select"));
    if (said.tests === null) console.log(`${said.all}: this one runs everything, and is recorded`);
    else {
      narrow = narrowed(said, readingTests());
      onto = said.onto;
      picked = files.filter((f) => narrow.tests.includes(f));
      if (plan) {
        const only = Object.fromEntries(Object.entries(narrow.only).map(([f, o]) => [f, `${o.take.length} of ${o.known.length} tests`]));
        console.log(JSON.stringify({ changed: said.changed, all: said.all, tests: said.tests, only, vitest: narrow.vitest, gates: narrow.gates }, null, 2));
        return 0;
      }
    }
  }
  const shards = picked.length ? deal(picked, times, wanted, narrow?.only) : [];
  if (plan) {
    console.log(JSON.stringify(shards, null, 2));
    return 0;
  }
  let all = parts(shards);
  if (narrow) {
    all = all.filter((p) => p.shard || narrow.gates.includes(p.name) || (p.name === "vitest" && narrow.vitest?.length !== 0));
    if (narrow.vitest?.length) {
      const from = narrow.vitest.filter((f) => existsSync(join(ROOT, f))).map((f) => f.replace("apps/desktop/", ""));
      // by Vite's own program, not through a shell, whose line has a length
      Object.assign(all.find((p) => p.name === "vitest"), { cwd: join(ROOT, "apps/desktop"), run: [process.execPath, ["node_modules/vitest/vitest.mjs", "related", "--run", "--passWithNoTests", ...from]] });
    }
    const share = sum(files.flatMap((f) => Object.values(times[f] ?? {})));
    const part = sum(picked.flatMap((f) => Object.entries(times[f] ?? {}).filter(([t]) => !narrow.only[f] || narrow.only[f].take.includes(t)).map(([, s]) => s)));
    const some = picked.filter((f) => narrow.only[f]).length;
    console.log(`running ${picked.length} of ${files.length} Python test files${some ? `, of ${some} only some tests` : ""} (${share ? Math.round((part / share) * 100) : 0}% of their time)${narrow.why ? `, because of ${narrow.why}` : ""}`);
    const left = ["ruff", "format", "mypy", "typecheck", "lint", "vitest"].filter((g) => !all.some((p) => p.name === g));
    console.log(`left out: ${files.length - picked.length} Python test files${narrow.vitest?.length ? ", desktop tests that import nothing changed" : ""}, cargo`);
    // a gate that was green a moment ago is not run again, however much of its side is still uncommitted
    console.log(left.length ? `nothing of theirs changed since the run that is recorded: ${left.join(", ")}\n` : "");
  }
  if (process.argv.includes("--rust")) all.push({ name: "cargo", run: ["cargo", ["check", "--manifest-path", "apps/desktop/src-tauri/Cargo.toml"]] });
  const only = flag("--only")?.split(",").filter(Boolean);
  if (only) {
    const unknown = only.filter((o) => !all.some((p) => p.name === o || p.name.startsWith(`${o}-`)));
    if (unknown.length || !only.length) throw new Error(`no such gate: ${unknown.join(", ") || "none named"}`);
    all = all.filter((p) => only.some((o) => p.name === o || p.name.startsWith(`${o}-`)));
  }

  mkdirSync(OUT, { recursive: true });
  const whole = !narrow && !only; // a run of everything stands on its own, and other worktrees may go by it
  for (const p of all.filter((x) => x.shard)) {
    for (const f of [p.said, p.reach]) rmSync(f, { force: true });
    writeFileSync(p.spec, JSON.stringify({ said: p.said, parts: p.shard.parts }));
    p.env = { ...process.env, PYTHONPATH: join(ROOT, "scripts"), ATHENA_SHARD: p.spec, ATHENA_REACH: only ? "" : p.reach };
  }
  if (whole) reach("note"); // `select` noted it for a `--changed`
  const began = Date.now();
  const results = await Promise.all(all.map(start));

  const took = {};
  const broken = results.filter((r) => !r.shard && r.code !== 0).map((r) => r.name);
  const cut = []; // shards that ended before they said anything: their exit code tells the person
  for (const r of results.filter((x) => x.shard)) {
    try {
      const said = JSON.parse(readFileSync(r.said, "utf8"));
      for (const [f, tests] of Object.entries(said.seconds)) took[f] = { ...took[f], ...tests };
      for (const [f, tests] of Object.entries(said.failed)) broken.push(...tests.map((t) => `${f}::${t}`));
    } catch {
      cut.push(r.name);
      broken.push(...r.shard.files.map((f) => `${f}::`));
    }
  }
  const ran = new Set(Object.keys(took));
  const tests = sum(Object.values(took).map((t) => Object.keys(t).length));
  if (ran.size) {
    const seen = (f) => (took[f] && !narrow?.only[f] && !cut.length ? took[f] : { ...times[f], ...took[f] });
    writeFileSync(TIMES, JSON.stringify(Object.fromEntries(files.map((f) => [f, seen(f)]).filter(([, s]) => Object.keys(s).length)), null, 1));
  }
  // what a `--changed` that was cut short did not say is not known: the record it began with stays
  const records = results.filter((r) => r.shard && existsSync(r.reach)).map((r) => r.reach);
  if (whole) reach("keep", ...records, "--failed", ...broken);
  else if (narrow && !cut.length) reach("keep", ...records, "--onto", onto, "--failed", ...broken);

  for (const r of results) console.log(`${r.code === 0 ? "ok    " : "FAILED"} ${r.name.padEnd(10)} ${r.seconds.toFixed(0).padStart(4)} s${r.code === 0 ? "" : `  exit ${r.code}, ${r.log}`}`);
  const failed = results.filter((r) => r.code !== 0);
  if (results.some((r) => r.shard)) {
    const missed = picked.filter((f) => !ran.has(f));
    const each = results.filter((r) => r.shard).map((r) => r.seconds);
    const even = Math.max(...each) / (sum(each) / each.length);
    console.log(`${tests} Python tests in ${ran.size} of ${picked.length} files, the longest shard ${even.toFixed(1)} times the mean`);
    if (missed.length) {
      console.log(`FAILED no test ran in: ${missed.join(", ")}`);
      failed.push({ name: "missed" });
    }
  }
  for (const r of failed.filter((x) => x.log)) console.log(`\n--- ${r.name}\n${readFileSync(r.log, "utf8").trimEnd().split("\n").slice(-25).join("\n")}`);
  console.log(`\n${failed.length ? `${failed.length} FAILED` : narrow ? "green, for what changed" : "every gate green"} in ${((Date.now() - began) / 1000).toFixed(0)} s`);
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
